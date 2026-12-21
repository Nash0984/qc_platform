// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Generates desk aids and training handouts from the rule store: each prints the rules in force with their values, sources and rule editions, the manual section that cites each rule, and the training module that uses the aid. When a rule changes, the aid gets a new edition and its module is flagged for review.
 * @module domain/desk_aids
 * @see X-19.13; X-17.1
 * @remarks
 * Data handled: public policy text and rule records, desk aid records and training module flags; no client personal data. Every create and edition change is audited.
 * Access: `training:author` creates an aid; `training:author`, `training:manage` or `training:verify` marks a module flag reviewed; any signed-in person reads and prints an aid.
 */
import { usd } from "./lines.js";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { loadRuleRecords, RuleSet, type RuleRecord } from "../rules/index.js";
import { citedPages, type ManualPage } from "../manual/pages.js";
import { DomainError } from "./errors.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** A page of a current manual edition, with the book it belongs to. */
export interface ManualSection extends ManualPage {
  book: string;
  edition: string;
}
export interface DeskAidEntry {
  ruleId: string;
  title: string;
  /** False when no active rule with this id is in force on the date for this State. */
  inForce: boolean;
  value?: string;
  citation?: string;
  /** The rule's edition: its start date and a hash of everything that sets what it says. Any change to the rule changes it. */
  ruleEdition?: string;
  manual: { book: string; edition: string; section: string; title: string }[];
}
export interface DeskAid {
  title: string;
  kind: "desk_aid" | "handout";
  rulesInForceOn: string;
  /** Hash of every entry's rule edition and manual section. It changes when any rule or cited manual page changes. */
  edition: string;
  entries: DeskAidEntry[];
  module: { id: string; code: string; title: string; href: string } | null;
  /** The aid as plain text, ready to print. */
  text: string;
}

/** The rule in force for a jurisdiction on a date: the nearest jurisdiction's rule over the ones above it. Rules from jurisdictions below it are left out, because an aid serves the whole jurisdiction. */
function pick(
  rules: RuleSet,
  id: string,
  rulesInForceOn: string,
  jurisdiction?: string,
): RuleRecord | undefined {
  try {
    return rules.resolve(id, { rulesInForceOn, jurisdiction }).rule;
  } catch {
    return undefined;
  }
}

/** A rule's edition: start date, then a short hash of the fields that set what the rule says. */
export function ruleEdition(r: RuleRecord): string {
  const body = JSON.stringify({
    id: r.id,
    jurisdiction: r.jurisdiction,
    title: r.title,
    effective: r.effective,
    unit: r.unit,
    value: r.value ?? null,
    expr: r.expr ?? null,
    status: r.status,
    citation: r.source.citation,
    snippet: r.source.snippetHash ?? r.source.snippet ?? null,
  });
  return `${r.effective.from}.${sha(body).slice(0, 10)}`;
}

function valueText(r: RuleRecord): string {
  const v = r.value;
  if (r.kind !== "parameter" || v === undefined)
    return "Worked out by the rules engine. See the source.";
  if (typeof v === "number") {
    if (r.unit === "cents") return usd(v);
    if (r.unit === "percent") return `${v}%`;
    if (["days", "months", "count"].includes(r.unit)) return `${v} ${r.unit}`;
  }
  // A table of amounts by key, such as the standard deduction by household size.
  if (
    r.unit === "cents" &&
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.values(v).every((x) => typeof x === "number")
  )
    return Object.entries(v as Record<string, number>)
      .map(([k, c]) => `${k}: ${usd(c)}`)
      .join("; ");
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 300 ? `${s.slice(0, 297)}...` : s;
}

/** Builds a desk aid or handout from the rule store and the current manual editions. Pure: the same rules and pages always give the same aid. */
export function generateDeskAid(i: {
  title: string;
  kind: "desk_aid" | "handout";
  ruleIds: string[];
  rulesInForceOn: string;
  jurisdiction?: string;
  rules: RuleRecord[];
  manual: ManualSection[];
  module?: { id: string; code: string; title: string } | null;
}): DeskAid {
  const set = new RuleSet(i.rules);
  const entries: DeskAidEntry[] = i.ruleIds.map((id) => {
    const r = pick(set, id, i.rulesInForceOn, i.jurisdiction);
    if (!r) return { ruleId: id, title: id, inForce: false, manual: [] };
    const cites = [
      r.source.citation,
      ...(r.source.governing ?? []).map((g) => g.citation),
    ].join(" ; ");
    return {
      ruleId: id,
      title: r.title,
      inForce: true,
      value: valueText(r),
      citation: r.source.citation,
      ruleEdition: ruleEdition(r),
      manual: citedPages(cites, i.manual)
        .map((p) => p as ManualSection)
        .map((p) => ({
          book: p.book,
          edition: p.edition,
          section: p.section,
          title: p.title,
          hash: p.hash,
        }))
        .sort(
          (a, b) =>
            a.book.localeCompare(b.book) || a.section.localeCompare(b.section),
        )
        .map(({ hash: _h, ...m }) => m),
    };
  });
  const pageHashes = i.manual
    .filter((p) =>
      entries.some((e) =>
        e.manual.some((m) => m.book === p.book && m.section === p.section),
      ),
    )
    .map((p) => `${p.book}|${p.edition}|${p.section}|${p.hash}`)
    .sort(comparePaths);
  const edition = sha(
    JSON.stringify({
      rules: entries.map((e) => [e.ruleId, e.ruleEdition ?? "none"]),
      pages: pageHashes,
    }),
  ).slice(0, 12);
  const module = i.module ? { ...i.module, href: "#/training" } : null;
  const kindName = i.kind === "handout" ? "Training handout" : "Desk aid";
  const text = [
    `${i.title}`,
    `${kindName}. Rules in force on ${i.rulesInForceOn}. Aid edition ${edition}.`,
    module
      ? `Used in training module ${module.code}: ${module.title}.`
      : "Not linked to a training module.",
    "",
    ...entries.flatMap((e) =>
      e.inForce
        ? [
            e.title,
            `  Value: ${e.value}`,
            `  Source: ${e.citation}`,
            `  Rule edition: ${e.ruleEdition}`,
            ...(e.manual.length
              ? e.manual.map(
                  (m) =>
                    `  Manual: ${m.book} (${m.edition}) section ${m.section}, ${m.title}`,
                )
              : ["  Manual: no current manual section cites this rule."]),
            "",
          ]
        : [
            `${e.ruleId}: no rule with this id is in force on ${i.rulesInForceOn}. Ask your policy lead before using this aid.`,
            "",
          ],
    ),
  ].join("\n");
  return {
    title: i.title,
    kind: i.kind,
    rulesInForceOn: i.rulesInForceOn,
    edition,
    entries,
    module,
    text,
  };
}

const CreateSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    kind: z.enum(["desk_aid", "handout"]).default("desk_aid"),
    ruleIds: z.array(z.string().trim().min(1).max(120)).min(1).max(40),
    moduleId: z.string().max(80).optional(),
  })
  .strict();

/** Stores desk aids, regenerates them from the rule store, and flags the training module of any aid whose edition changed. */
export class DeskAidService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private today: () => string,
  ) {
    this.policy = new Policy(cfg);
  }

  private can(p: Principal, ...perms: string[]) {
    return p.kind === "human" && perms.some((x) => this.policy.has(p, x));
  }
  private async deny(p: Principal, action: string, id?: string) {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "desk_aid",
      resourceId: id,
      outcome: "deny",
      detail: { reason: "no permission" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to do this. Ask your training lead.",
      403,
    );
  }

  private async manual(): Promise<ManualSection[]> {
    const rows = await q<{
      id: string;
      book_id: string;
      section: string;
      title: string;
      body: string;
      hash: string;
      book: string;
      edition: string;
    }>(
      this.db,
      "SELECT g.id, g.book_id, g.section, g.title, g.body, g.hash, k.title AS book, k.edition FROM manual_pages g JOIN manual_books k ON k.id=g.book_id WHERE k.agency_id=$1 AND k.status='current' ORDER BY k.title, g.ordinal",
      [this.cfg.agencyId],
    );
    return rows.map((r) => ({
      id: r.id,
      docId: r.book_id,
      section: r.section,
      title: r.title,
      text: r.body,
      hash: r.hash,
      book: r.book,
      edition: r.edition,
    }));
  }
  private async moduleOf(id: string | null) {
    if (!id) return null;
    const m = await one<{ id: string; code: string; title: string }>(
      this.db,
      "SELECT id, code, title FROM training_modules WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!m)
      throw new DomainError("not_found", "Training module not found", 404);
    return {
      id: m.id,
      code: m.code,
      title: m.title,
    };
  }
  private async build(
    row: {
      title: string;
      kind: "desk_aid" | "handout";
      rule_ids: string;
      module_id: string | null;
    },
    rules?: RuleRecord[],
  ) {
    return generateDeskAid({
      title: row.title,
      kind: row.kind,
      ruleIds: JSON.parse(row.rule_ids),
      rulesInForceOn: this.today(),
      jurisdiction: this.cfg.brand.jurisdictionId,
      rules: rules ?? (await loadRuleRecords(this.db)),
      manual: await this.manual(),
      module: await this.moduleOf(row.module_id),
    });
  }
  private static editions(aid: DeskAid): Record<string, string> {
    return Object.fromEntries(
      aid.entries.map((e) => [e.ruleId, e.ruleEdition ?? "none"]),
    );
  }

  /** Records a new aid built from rules that exist in the store, optionally linked to the training module that uses it. */
  async create(
    p: Principal,
    input: unknown,
  ): Promise<DeskAid & { id: string }> {
    if (!this.can(p, "training:author")) await this.deny(p, "desk_aid.create");
    const b = CreateSchema.parse(input);
    const rules = await loadRuleRecords(this.db);
    const unknown = b.ruleIds.filter((id) => !rules.some((r) => r.id === id));
    if (unknown.length)
      throw new DomainError(
        "not_found",
        `No rule in the rule store has the id ${unknown.join(", ")}. Check the rule ids.`,
        404,
      );
    const row = {
      title: b.title,
      kind: b.kind,
      rule_ids: JSON.stringify([...new Set(b.ruleIds)]),
      module_id: b.moduleId ?? null,
    };
    const aid = await this.build(row, rules);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO desk_aids (id,agency_id,kind,title,rule_ids,module_id,edition,rule_editions,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        row.kind,
        row.title,
        row.rule_ids,
        row.module_id,
        aid.edition,
        JSON.stringify(DeskAidService.editions(aid)),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "desk_aid.create",
      resourceType: "desk_aid",
      resourceId: id,
      outcome: "success",
      detail: {
        edition: aid.edition,
        ruleIds: JSON.parse(row.rule_ids),
        moduleId: row.module_id,
      },
    });
    return { id, ...aid };
  }

  async list(p: Principal) {
    if (p.kind !== "human") await this.deny(p, "desk_aid.list");
    return q(
      this.db,
      'SELECT a.id, a.kind, a.title, a.edition, a.module_id AS "moduleId", m.code AS "moduleCode", a.generated_at AS "generatedAt" FROM desk_aids a LEFT JOIN training_modules m ON m.id=a.module_id WHERE a.agency_id=$1 ORDER BY a.title',
      [this.cfg.agencyId],
    );
  }

  /** Generates the aid from the rule store as it is now. If its edition changed since it was last generated, the new edition is kept and its module is flagged. */
  async get(p: Principal, id: string) {
    if (p.kind !== "human") await this.deny(p, "desk_aid.read", id);
    const row = await one<{
      id: string;
      agency_id: string;
      kind: "desk_aid" | "handout";
      title: string;
      rule_ids: string;
      module_id: string | null;
      edition: string;
      rule_editions: string;
      created_by: string;
      created_at: Date;
      generated_at: Date;
    }>(this.db, "SELECT * FROM desk_aids WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!row) throw new DomainError("not_found", "Desk aid not found", 404);
    const aid = await this.build(row);
    const flag = await this.recordEdition(row, aid, p.id);
    return { id, ...aid, ...(flag ? { moduleFlagged: flag } : {}) };
  }

  /** Called after a rule change is approved: regenerates every aid that prints the rule, so its module is flagged without waiting for someone to open the aid. */
  async ruleChanged(ruleId: string, actorId: string) {
    const rows = await q<{
      id: string;
      agency_id: string;
      kind: "desk_aid" | "handout";
      title: string;
      rule_ids: string;
      module_id: string | null;
      edition: string;
      rule_editions: string;
      created_by: string;
      created_at: Date;
      generated_at: Date;
    }>(
      this.db,
      "SELECT * FROM desk_aids WHERE agency_id=$1 AND rule_ids::jsonb ? $2",
      [this.cfg.agencyId, ruleId],
    );
    const rules = await loadRuleRecords(this.db);
    for (const row of rows)
      await this.recordEdition(row, await this.build(row, rules), actorId);
    return rows.length;
  }

  /** Open flags on training modules: an aid the module uses has a new edition. */
  async flags(p: Principal, moduleId?: string) {
    if (p.kind !== "human") await this.deny(p, "desk_aid.flags");
    return q<{
      id: string;
      moduleId: string;
      moduleCode: string;
      moduleTitle: string;
      deskAidId: string;
      deskAidTitle: string;
      oldEdition: string;
      newEdition: string;
      ruleIds: string;
      status: "open" | "reviewed";
      raisedAt: Date;
    }>(
      this.db,
      `SELECT f.id, f.module_id AS "moduleId", m.code AS "moduleCode", m.title AS "moduleTitle", f.desk_aid_id AS "deskAidId", a.title AS "deskAidTitle", f.old_edition AS "oldEdition", f.new_edition AS "newEdition", f.rule_ids AS "ruleIds", f.status, f.raised_at AS "raisedAt"
      FROM training_modules_to_review f JOIN training_modules m ON m.id=f.module_id JOIN desk_aids a ON a.id=f.desk_aid_id
      WHERE f.agency_id=$1 AND f.status='open' AND ($2::text IS NULL OR f.module_id=$2) ORDER BY f.raised_at DESC`,
      [this.cfg.agencyId, moduleId ?? null],
    ).then((rows) =>
      rows.map((r) => ({ ...r, ruleIds: JSON.parse(r.ruleIds) })),
    );
  }

  /** A training lead has checked the module against the new edition. */
  async reviewFlag(p: Principal, flagId: string) {
    if (!this.can(p, "training:author", "training:manage", "training:verify"))
      await this.deny(p, "desk_aid.flag.review", flagId);
    const r = await this.db.query(
      "UPDATE training_modules_to_review SET status='reviewed' WHERE id=$1 AND agency_id=$2 AND status='open'",
      [flagId, this.cfg.agencyId],
    );
    if (!r.affectedRows)
      throw new DomainError("not_found", "No open flag with that id", 404);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "desk_aid.flag.review",
      resourceType: "training",
      resourceId: flagId,
      outcome: "success",
      detail: {},
    });
    return { id: flagId, status: "reviewed" as const };
  }

  private async recordEdition(
    row: {
      id: string;
      edition: string;
      rule_editions: string;
      module_id: string | null;
    },
    aid: DeskAid,
    actorId: string,
  ): Promise<{ moduleId: string; flagId: string } | null> {
    if (aid.edition === row.edition) return null;
    const before: Record<string, string> = JSON.parse(row.rule_editions);
    const after = DeskAidService.editions(aid);
    const changed = Object.keys(after).filter((k) => before[k] !== after[k]);
    const flagId = randomUUID();
    await this.db.transaction(async (tx) => {
      await tx.query(
        "UPDATE desk_aids SET edition=$2, rule_editions=$3, generated_at=now() WHERE id=$1",
        [row.id, aid.edition, JSON.stringify(after)],
      );
      if (row.module_id)
        await tx.query(
          "INSERT INTO training_modules_to_review (id,agency_id,module_id,desk_aid_id,old_edition,new_edition,rule_ids) VALUES ($1,$2,$3,$4,$5,$6,$7)",
          [
            flagId,
            this.cfg.agencyId,
            row.module_id,
            row.id,
            row.edition,
            aid.edition,
            JSON.stringify(changed),
          ],
        );
    });
    await this.audit.append({
      actorId,
      action: "desk_aid.edition",
      resourceType: "desk_aid",
      resourceId: row.id,
      outcome: "success",
      detail: {
        oldEdition: row.edition,
        newEdition: aid.edition,
        changedRules: changed,
        moduleFlagged: row.module_id ?? null,
      },
    });
    return row.module_id ? { moduleId: row.module_id, flagId } : null;
  }
}
