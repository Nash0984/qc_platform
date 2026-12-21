// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The living policy manual: any policy document is cut into pages by a split profile kept in the database, read as a book with the rules built from each section shown beside its text, searched by passage, compared edition to edition, flagged by staff when a page is unclear or wrong, and linked to the tests and screens built from each section.
 * @module domain/manual
 * @see X-19.1; X-19.2; X-19.3; X-19.4
 * @remarks
 * Data handled: public policy text, rule records and staff notes; a flag may name a case id; no client personal data; every change is audited.
 * Access: loading an edition of a manual already loaded compares it with the one it replaces and alerts the directors. `case:read:assigned`, `config:read` or `param:propose` to read, search and flag; `param:propose` to change split profiles, load a book and link tests or screens to a section; the HG-7 gate (director, step-up, not the person who raised it) to decide a flag.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { loadRuleRecords, type RuleRecord } from "../rules/index.js";
import {
  approverOf,
  loadSourceManifest,
  sourcesDir,
} from "../rules/sources.js";
import {
  splitDocument,
  passagesOf,
  profileProblems,
  linkRules,
  diffEditions,
  type ManualPage,
  type SplitProfile,
} from "../manual/pages.js";
import { Bm25, type Chunk } from "./policy_chat/retrieval.js";
import type { AlertService } from "./alerts.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const text = (max: number) => z.string().trim().max(max);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const LoadSchema = z
  .object({
    family: text(120).min(2),
    title: text(200).min(2),
    edition: text(60).min(1),
    profileId: text(80).min(1),
    effectiveOn: isoDate.optional(),
    sourceId: text(120).optional(),
    text: z.string().max(5_000_000).optional(),
  })
  .strict()
  .refine(
    (b) => !!b.sourceId !== !!b.text,
    "Give either a stored source or the text, not both",
  );
export const FlagSchema = z
  .object({
    pageId: text(200),
    note: text(2000).min(5),
    caseId: text(80).optional(),
  })
  .strict();

export class ManualService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private alerts?: Pick<AlertService, "raiseManual">,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
    step = false,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "manual",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError(
      step ? "step_up_required" : "forbidden",
      why,
      step ? 401 : 403,
    );
  }
  private readable(p: Principal) {
    return (
      p.kind === "human" &&
      (this.policy.has(p, "case:read:assigned") ||
        this.policy.has(p, "config:read") ||
        this.policy.has(p, "param:propose"))
    );
  }
  private async need(p: Principal, action: string) {
    if (!this.readable(p))
      await this.deny(p, action, undefined, "no permission to read the manual");
  }

  // ---------- split profiles ----------
  async profiles(p: Principal) {
    await this.need(p, "manual.profiles");
    return q(
      this.db,
      'SELECT id, name, profile, updated_at AS "updatedAt" FROM manual_profiles WHERE agency_id=$1 ORDER BY name',
      [this.cfg.agencyId],
    );
  }

  async saveProfile(
    p: Principal,
    b: { id?: string; name: string; profile: unknown },
  ): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "manual.profile.save",
        b.id,
        "no permission to change split profiles",
      );
    const name = String(b.name ?? "").trim();
    if (name.length < 2 || name.length > 120)
      throw new DomainError(
        "bad_value",
        "Give the profile a name of 2 to 120 characters",
        400,
      );
    const bad = profileProblems(b.profile);
    if (bad.length) throw new DomainError("bad_value", bad[0], 400);
    const id = b.id ?? randomUUID();
    await this.db.query(
      `INSERT INTO manual_profiles (id,agency_id,name,profile,updated_by) VALUES ($1,$2,$3,$4::jsonb,$5)
      ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, profile=EXCLUDED.profile, updated_by=EXCLUDED.updated_by, updated_at=now() WHERE manual_profiles.agency_id=EXCLUDED.agency_id`,
      [id, this.cfg.agencyId, name, JSON.stringify(b.profile), p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.profile.save",
      resourceType: "manual_profile",
      resourceId: id,
      outcome: "success",
      detail: { name },
    });
    return { id };
  }

  // ---------- books ----------
  /** Cut a document into pages and keep them. An earlier edition of the same manual is marked superseded; its pages stay, so editions can be compared and old cases keep the text they were read against. */
  async loadBook(
    p: Principal,
    input: unknown,
  ): Promise<{ id: string; pages: number }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "manual.load",
        undefined,
        "no permission to load a manual",
      );
    const b = LoadSchema.parse(input);
    const prof = await one<{ profile: unknown }>(
      this.db,
      "SELECT profile FROM manual_profiles WHERE id=$1 AND agency_id=$2",
      [b.profileId, this.cfg.agencyId],
    );
    if (!prof)
      throw new DomainError("not_found", "Split profile not found", 404);
    let raw = b.text ?? "";
    if (b.sourceId) {
      const d = loadSourceManifest().find((s) => s.id === b.sourceId);
      if (!d)
        throw new DomainError(
          "not_found",
          "No stored source has that name",
          404,
        );
      raw = readFileSync(join(sourcesDir(), d.textFile ?? d.file!), "utf8");
    }
    if (
      await one(
        this.db,
        "SELECT 1 FROM manual_books WHERE agency_id=$1 AND family=$2 AND edition=$3",
        [this.cfg.agencyId, b.family, b.edition],
      )
    )
      throw new DomainError("duplicate", "This edition is already loaded", 409);
    const id = randomUUID();
    let pages: ManualPage[];
    try {
      pages = splitDocument(id, raw, prof.profile as SplitProfile, b.title);
    } catch (e) {
      throw new DomainError("bad_value", (e as Error).message, 400);
    }
    if (!pages.length)
      throw new DomainError(
        "no_pages",
        "The profile found no pages in this document. Check the heading pattern.",
        400,
      );
    const sha = "sha256:" + createHash("sha256").update(raw).digest("hex");
    const prior = await one<{ id: string }>(
      this.db,
      "SELECT id FROM manual_books WHERE agency_id=$1 AND family=$2 AND status='current'",
      [this.cfg.agencyId, b.family],
    );
    await this.db.query(
      "UPDATE manual_books SET status='superseded' WHERE agency_id=$1 AND family=$2 AND status='current'",
      [this.cfg.agencyId, b.family],
    );
    await this.db.query(
      "INSERT INTO manual_books (id,agency_id,title,family,edition,source_id,profile_id,text_sha256,effective_on,loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.cfg.agencyId,
        b.title,
        b.family,
        b.edition,
        b.sourceId ?? null,
        b.profileId,
        sha,
        b.effectiveOn ?? null,
        p.id,
      ],
    );
    if (pages.length) {
      await this.db.query(
        "INSERT INTO manual_pages (id,agency_id,book_id,section,title,ordinal,body,hash) SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::int[], $7::text[], $8::text[])",
        [
          pages.map((pg) => pg.id),
          pages.map(() => this.cfg.agencyId),
          pages.map(() => id),
          pages.map((pg) => pg.section),
          pages.map((pg) => pg.title),
          pages.map((_, i) => i + 1),
          pages.map((pg) => pg.text),
          pages.map((pg) => pg.hash),
        ],
      );
      const allPassages = pages.flatMap((pg) =>
        passagesOf(pg).map((ps) => ({ pg, ps })),
      );
      if (allPassages.length) {
        await this.db.query(
          "INSERT INTO manual_passages (id,agency_id,page_id,ordinal,body) SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::int[], $5::text[])",
          [
            allPassages.map((x) => x.ps.id),
            allPassages.map(() => this.cfg.agencyId),
            allPassages.map((x) => x.pg.id),
            allPassages.map((x) => x.ps.ordinal),
            allPassages.map((x) => x.ps.text),
          ],
        );
      }
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.load",
      resourceType: "manual_book",
      resourceId: id,
      outcome: "success",
      detail: { family: b.family, edition: b.edition, pages: pages.length },
    });
    // A new edition of a manual already loaded is compared with the one it replaces; each rule it touches goes on the director's list, and directors are alerted.
    if (prior) {
      const cmp = await this.compare(p, prior.id, id, true);
      if (cmp.changed.length || cmp.added.length || cmp.removed.length)
        await this.alerts?.raiseManual(
          id,
          `${b.family} ${b.edition}`,
          `${cmp.changed.length} section(s) changed, ${cmp.added.length} added, ${cmp.removed.length} removed. ${cmp.raised} rule(s) need review before use. Open Policy manual, Flags and changes.`,
        );
    }
    return { id, pages: pages.length };
  }

  async books(p: Principal) {
    await this.need(p, "manual.books");
    return q(
      this.db,
      `SELECT b.id, b.title, b.family, b.edition, b.status, b.effective_on AS "effectiveOn", b.loaded_at AS "loadedAt", (SELECT count(*) FROM manual_pages g WHERE g.book_id=b.id)::int AS pages
      FROM manual_books b WHERE b.agency_id=$1 ORDER BY b.family, b.loaded_at DESC`,
      [this.cfg.agencyId],
    );
  }

  private async pagesOf(bookId: string): Promise<ManualPage[]> {
    return (
      await q<{
        id: string;
        book_id: string;
        section: string;
        title: string;
        body: string;
        hash: string;
      }>(
        this.db,
        "SELECT id, book_id, section, title, body, hash FROM manual_pages WHERE book_id=$1 AND agency_id=$2 ORDER BY ordinal",
        [bookId, this.cfg.agencyId],
      )
    ).map((r) => ({
      id: r.id,
      docId: r.book_id,
      section: r.section,
      title: r.title,
      text: r.body,
      hash: r.hash,
    }));
  }
  private ruleView(r: RuleRecord) {
    return {
      id: r.id,
      title: r.title,
      kind: r.kind,
      unit: r.unit,
      value: r.value ?? null,
      expr: r.expr ?? null,
      effective: r.effective,
      status: r.status,
      tier: r.source.tier,
      approvedBy: approverOf(r.source),
      citation: r.source.citation,
      jurisdiction: r.jurisdiction,
    };
  }

  /** The whole book in reading order: every page with its text, the rules built from it (the rule records themselves), and its open flags. Rules that name no page are listed at the end. */
  async book(p: Principal, id: string) {
    await this.need(p, "manual.book");
    const b = await one<{
      id: string;
      title: string;
      family: string;
      edition: string;
      status: "current" | "superseded";
      effectiveOn: Date | null;
      sha256: string;
    }>(
      this.db,
      'SELECT id, title, family, edition, status, effective_on AS "effectiveOn", text_sha256 AS sha256 FROM manual_books WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!b) throw new DomainError("not_found", "Book not found", 404);
    const pages = await this.pagesOf(id);
    const rules = await loadRuleRecords(this.db);
    const { byPage } = linkRules(rules, pages);
    // A rule is "not placed" only when no current manual cites it, so a book is not blamed for rules that belong to another manual.
    const current = await q<{
      id: string;
      book_id: string;
      section: string;
      title: string;
      body: string;
      hash: string;
    }>(
      this.db,
      "SELECT g.id, g.book_id, g.section, g.title, g.body, g.hash FROM manual_pages g JOIN manual_books k ON k.id=g.book_id WHERE k.agency_id=$1 AND k.status='current'",
      [this.cfg.agencyId],
    );
    const { unlinked } = linkRules(
      rules,
      current.map((r) => ({
        id: r.id,
        docId: r.book_id,
        section: r.section,
        title: r.title,
        text: r.body,
        hash: r.hash,
      })),
    );
    const byId = new Map(rules.map((r) => [r.id, r]));
    const flags = await q<{ pageId: string; n: number }>(
      this.db,
      "SELECT page_id AS \"pageId\", count(*)::int AS n FROM manual_flags f WHERE agency_id=$1 AND status='open' AND page_id = ANY($2::text[]) GROUP BY page_id",
      [this.cfg.agencyId, pages.map((x) => x.id)],
    );
    const open = new Map(flags.map((f) => [f.pageId, f.n]));
    const links = await q<{
      id: string;
      section: string;
      kind: "test" | "screen";
      ref: string;
      label: string;
    }>(
      this.db,
      "SELECT id, section, kind, ref, label FROM manual_links WHERE agency_id=$1 AND family=$2 ORDER BY kind, label",
      [this.cfg.agencyId, b.family],
    );
    return {
      ...b,
      pages: pages.map((pg) => ({
        id: pg.id,
        section: pg.section,
        title: pg.title,
        text: pg.text,
        openFlags: open.get(pg.id) ?? 0,
        links: links
          .filter((l) => l.section === pg.section)
          .map(({ section: _s, ...l }) => l),
        rules: (byPage.get(pg.id) ?? []).map((rid) =>
          this.ruleView(byId.get(rid)!),
        ),
      })),
      notPlaced: unlinked.map((rid) => this.ruleView(byId.get(rid)!)),
    };
  }

  // ---------- tests and screens built from a section (X-19.1) ----------
  /** Record that a test or a screen was built from a section. Kept by manual family and section number, so it carries over to the next edition. */
  async addLink(p: Principal, input: unknown): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "manual.link",
        undefined,
        "no permission to link tests or screens",
      );
    const b = z
      .object({
        pageId: text(80),
        kind: z.enum(["test", "screen"]),
        ref: text(200).min(2),
        label: text(120).min(2),
      })
      .strict()
      .parse(input);
    const pg = await one<{ section: string; family: string }>(
      this.db,
      "SELECT g.section, k.family FROM manual_pages g JOIN manual_books k ON k.id=g.book_id WHERE g.id=$1 AND k.agency_id=$2",
      [b.pageId, this.cfg.agencyId],
    );
    if (!pg) throw new DomainError("not_found", "Page not found", 404);
    if (b.kind === "screen" && !b.ref.startsWith("#/"))
      throw new DomainError(
        "bad_ref",
        "A screen address starts with #/, for example #/payment-error-rate",
        400,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO manual_links (id,agency_id,family,section,kind,ref,label,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (agency_id,family,section,kind,ref) DO UPDATE SET label=EXCLUDED.label",
      [
        id,
        this.cfg.agencyId,
        pg.family,
        pg.section,
        b.kind,
        b.ref,
        b.label,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.link.add",
      resourceType: "manual",
      outcome: "success",
      detail: {
        family: pg.family,
        section: pg.section,
        kind: b.kind,
        ref: b.ref,
      },
    });
    return { id };
  }

  /**
   * Links tests and screens to pages in bulk from the candidates file (tools/list_manual_links.ts). A section links only when exactly one page in a current manual has that section number; none or several are reported back and nothing is guessed.
   */
  async importLinks(
    p: Principal,
    input: unknown,
  ): Promise<{
    linked: number;
    unmatched: {
      ref: string;
      section: string;
      why: "no_page" | "several_pages";
    }[];
  }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "manual.link",
        undefined,
        "no permission to link tests or screens",
      );
    const items = z
      .array(
        z
          .object({
            kind: z.enum(["test", "screen"]),
            ref: text(200).min(2),
            label: text(120).min(2),
            sections: z.array(text(40)).min(1).max(40),
          })
          .strict(),
      )
      .max(500)
      .parse(input);
    const pages = await q<{ section: string; family: string }>(
      this.db,
      "SELECT g.section, k.family FROM manual_pages g JOIN manual_books k ON k.id=g.book_id WHERE k.agency_id=$1 AND k.status='current'",
      [this.cfg.agencyId],
    );
    let linked = 0;
    const unmatched: {
      ref: string;
      section: string;
      why: "no_page" | "several_pages";
    }[] = [];
    for (const it of items) {
      if (it.kind === "screen" && !it.ref.startsWith("#/"))
        throw new DomainError(
          "bad_ref",
          "A screen address starts with #/, for example #/payment-error-rate",
          400,
        );
      for (const sec of it.sections) {
        const hit = pages.filter((g) => g.section === sec);
        if (hit.length !== 1) {
          unmatched.push({
            ref: it.ref,
            section: sec,
            why: hit.length ? "several_pages" : "no_page",
          });
          continue;
        }
        await this.db.query(
          "INSERT INTO manual_links (id,agency_id,family,section,kind,ref,label,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (agency_id,family,section,kind,ref) DO UPDATE SET label=EXCLUDED.label",
          [
            randomUUID(),
            this.cfg.agencyId,
            hit[0].family,
            sec,
            it.kind,
            it.ref,
            it.label,
            p.id,
          ],
        );
        linked++;
      }
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.link.import",
      resourceType: "manual",
      outcome: "success",
      detail: { items: items.length, linked, unmatched: unmatched.length },
    });
    return { linked, unmatched };
  }

  async removeLink(p: Principal, id: string): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "manual.link",
        undefined,
        "no permission to link tests or screens",
      );
    await this.db.query(
      "DELETE FROM manual_links WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.link.remove",
      resourceType: "manual",
      resourceId: id,
      outcome: "success",
    });
  }

  // ---------- retrieval ----------
  /** Best passages for a question over the current edition of every manual, with the page each came from. Plain keyword (BM25) ranking, as policy chat uses; no vector index is configured. */
  async search(p: Principal, question: string, k = 6): Promise<Chunk[]> {
    await this.need(p, "manual.search");
    return this.chunksFor(question, k);
  }

  /** Chat uses the latest dated edition in effect for each family, not the last load. */
  private chunkIndexes = new Map<string, Bm25>();
  async chunksFor(question: string, k = 6, on?: string): Promise<Chunk[]> {
    const books = await q<{ id: string }>(
      this.db,
      on
        ? `SELECT DISTINCT ON (family) id FROM manual_books
           WHERE agency_id=$1 AND (effective_on <= $2::date OR (effective_on IS NULL AND status='current'))
           ORDER BY family, effective_on DESC NULLS LAST, loaded_at DESC, id`
        : `SELECT id FROM manual_books
           WHERE agency_id=$1 AND status='current' ORDER BY id`,
      on ? [this.cfg.agencyId, on] : [this.cfg.agencyId],
    );
    if (!books.length) return [];
    const ids = books.map((b) => b.id).sort(comparePaths);
    const fp = ids.join(",");
    let index = this.chunkIndexes.get(fp);
    if (!index) {
      const rows = await q<{
        id: string;
        body: string;
        section: string;
        title: string;
        book: string;
        edition: string;
        effective_on: string | null;
      }>(
        this.db,
        `SELECT s.id, s.body, g.section, g.title, b.title AS book, b.edition, b.effective_on::text
         FROM manual_passages s JOIN manual_pages g ON g.id=s.page_id JOIN manual_books b ON b.id=g.book_id
         WHERE b.agency_id=$1 AND b.id = ANY($2::text[])`,
        [this.cfg.agencyId, ids],
      );
      const chunks: Chunk[] = rows.map((r) => ({
        id: `manual:${r.id}`,
        kind: "source",
        label: `${r.book}, ${r.edition}, ${r.section} ${r.title}`,
        text: r.body,
        citation: `${r.book} (${r.edition}) section ${r.section}`,
        authority: {
          kind: "manual",
          edition: r.edition,
          ...(r.effective_on ? { effectiveFrom: r.effective_on } : {}),
        },
      }));
      index = new Bm25(chunks);
      if (this.chunkIndexes.size >= 8) {
        const oldest = this.chunkIndexes.keys().next().value;
        if (oldest !== undefined) this.chunkIndexes.delete(oldest);
      }
      this.chunkIndexes.set(fp, index);
    }
    return index
      .search(question, Math.min(Math.max(k, 1), 12))
      .map((h) => h.chunk);
  }

  // ---------- flags (X-19.4) and edition changes (X-19.2) ----------
  async flag(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, "manual.flag");
    const b = FlagSchema.parse(input);
    if (
      !(await one(
        this.db,
        "SELECT 1 FROM manual_pages WHERE id=$1 AND agency_id=$2",
        [b.pageId, this.cfg.agencyId],
      ))
    )
      throw new DomainError("not_found", "Page not found", 404);
    if (
      b.caseId &&
      !(await one(this.db, "SELECT 1 FROM cases WHERE id=$1 AND agency_id=$2", [
        b.caseId,
        this.cfg.agencyId,
      ]))
    )
      throw new DomainError("not_found", "Case not found", 404);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO manual_flags (id,agency_id,page_id,kind,note,case_id,raised_by) VALUES ($1,$2,$3,'unclear_or_wrong',$4,$5,$6)",
      [id, this.cfg.agencyId, b.pageId, b.note, b.caseId ?? null, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.flag",
      resourceType: "manual_flag",
      resourceId: id,
      outcome: "success",
      detail: { pageId: b.pageId, caseId: b.caseId ?? null },
    });
    return { id };
  }

  /** The approval list: flags with the page, its book and the case reference. */
  async flags(p: Principal, status?: string) {
    await this.need(p, "manual.flags");
    const rows = await q<{
      id: string;
      kind: "unclear_or_wrong" | "edition_change";
      note: string;
      status: "open" | "accepted" | "dismissed";
      ruleId: string | null;
      caseId: string | null;
      raisedAt: Date;
      raisedById: string;
      raisedBy: string | null;
      pageId: string;
      section: string;
      pageTitle: string;
      book: string;
      edition: string;
      decisionNote: string | null;
      decidedAt: Date | null;
    }>(
      this.db,
      `SELECT f.id, f.kind, f.note, f.status, f.rule_id AS "ruleId", f.case_id AS "caseId", f.raised_at AS "raisedAt", f.raised_by AS "raisedById", ru.display_name AS "raisedBy", g.id AS "pageId", g.section, g.title AS "pageTitle", b.title AS book, b.edition,
        f.decision_note AS "decisionNote", f.decided_at AS "decidedAt"
      FROM manual_flags f JOIN manual_pages g ON g.id=f.page_id JOIN manual_books b ON b.id=g.book_id LEFT JOIN users ru ON ru.id=f.raised_by
      WHERE f.agency_id=$1 AND ($2::text IS NULL OR f.status=$2) ORDER BY f.raised_at DESC LIMIT 300`,
      [this.cfg.agencyId, status ?? null],
    );
    // Say, per flag, whether this person may decide it, so the screen shows buttons only to someone who can (a step-up prompt still comes from the server).
    return rows.map((r) => {
      const d = this.policy.canDecide(p, "HG-7", { proposedBy: r.raisedById });
      const { raisedById: _raisedById, ...rest } = r;
      return {
        ...rest,
        canDecide: d.allow || !!d.needsStepUp,
        blockedBy: d.allow || d.needsStepUp ? null : d.reason,
      };
    });
  }

  async decideFlag(
    p: Principal,
    id: string,
    b: { accept: boolean; note: string },
  ): Promise<{ status: "accepted" | "dismissed" }> {
    const f = await one<{
      id: string;
      agency_id: string;
      page_id: string;
      kind: "unclear_or_wrong" | "edition_change";
      note: string;
      case_id: string | null;
      rule_id: string | null;
      status: "open" | "accepted" | "dismissed";
      raised_by: string;
      raised_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
    }>(this.db, "SELECT * FROM manual_flags WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!f) throw new DomainError("not_found", "Flag not found", 404);
    const dec = this.policy.canDecide(p, "HG-7", { proposedBy: f.raised_by });
    if (!dec.allow)
      return this.deny(
        p,
        "manual.flag.decide",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    const note = String(b.note ?? "")
      .trim()
      .slice(0, 2000);
    if (note.length < 5) throw new DomainError("text_required", "Say why", 400);
    const status = b.accept ? "accepted" : "dismissed";
    const u = await this.db.query(
      "UPDATE manual_flags SET status=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='open'",
      [id, status, p.id, note],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This flag has already been decided",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "manual.flag.decide",
      resourceType: "manual_flag",
      resourceId: id,
      outcome: "success",
      detail: { status },
    });
    return { status };
  }

  /**
   * What a newer edition changes: the pages added, removed and changed, the rules built from the changed pages, and the open cases those rules apply to.
   * With `raise`, each such rule is put on the approval list as an edition-change flag, so it is reviewed before use.
   */
  async compare(p: Principal, oldId: string, newId: string, raise = false) {
    await this.need(p, "manual.compare");
    if (raise && (p.kind !== "human" || !this.policy.has(p, "param:propose")))
      return this.deny(
        p,
        "manual.compare",
        newId,
        "no permission to send changes for review",
      );
    const [a, b] = [await this.pagesOf(oldId), await this.pagesOf(newId)];
    if (!a.length || !b.length)
      throw new DomainError("not_found", "Book not found", 404);
    const d = diffEditions(
      a.map((x) => ({ ...x, id: x.section })),
      b,
    );
    const rules = await loadRuleRecords(this.db);
    const { byPage } = linkRules(rules, b);
    const byId = new Map(rules.map((r) => [r.id, r]));
    const touched = [...d.changed.map((c) => c.after), ...d.added];
    const impact: {
      pageId: string;
      section: string;
      ruleId: string;
      title: string;
      openCases: number;
    }[] = [];
    for (const pg of touched)
      for (const rid of byPage.get(pg.id) ?? []) {
        const r = byId.get(rid)!;
        const n = await one<{ n: number }>(
          this.db,
          "SELECT count(*)::int AS n FROM cases WHERE agency_id=$1 AND cleared_at IS NULL AND (sample_month || '-01')::date >= $2::date AND ($3::date IS NULL OR (sample_month || '-01')::date <= $3::date)",
          [this.cfg.agencyId, r.effective.from, r.effective.to ?? null],
        );
        impact.push({
          pageId: pg.id,
          section: pg.section,
          ruleId: rid,
          title: r.title,
          openCases: n?.n ?? 0,
        });
      }
    let raised = 0;
    if (raise)
      for (const i of impact) {
        if (
          await one(
            this.db,
            "SELECT 1 FROM manual_flags WHERE page_id=$1 AND rule_id=$2 AND status='open'",
            [i.pageId, i.ruleId],
          )
        )
          continue;
        await this.db.query(
          "INSERT INTO manual_flags (id,agency_id,page_id,kind,note,rule_id,raised_by) VALUES ($1,$2,$3,'edition_change',$4,$5,$6)",
          [
            randomUUID(),
            this.cfg.agencyId,
            i.pageId,
            `Section ${i.section} changed in the newer edition. Check rule ${i.ruleId} before using it.`,
            i.ruleId,
            p.id,
          ],
        );
        raised++;
      }
    if (raise)
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "manual.compare.raise",
        resourceType: "manual_book",
        resourceId: newId,
        outcome: "success",
        detail: { raised },
      });
    return {
      added: d.added.map((x) => ({ section: x.section, title: x.title })),
      removed: d.removed.map((x) => ({ section: x.section, title: x.title })),
      changed: d.changed.map((c) => ({
        section: c.after.section,
        title: c.after.title,
      })),
      impact,
      raised,
    };
  }
}
