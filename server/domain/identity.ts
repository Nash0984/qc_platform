// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Household members and the person index number: stores each member, links the same person across cases, and proposes (never auto-applies) near matches for a supervisor to confirm.
 * @module domain/identity
 * @remarks
 * Data handled: names are sealed (AES-256-GCM); date of birth and SSN last four are kept only as keyed hashes and are never returned.
 * Access: `intake:write` to add members; `cases.get` visibility to read them (a grade read, `case:read:grade`, may read but not add); `person:review` (supervisor, director) to confirm or undo a match.
 */
import { createHmac, hkdfSync, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { open, seal } from "../auth/crypto.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** A person number as people see it: P0000123. Issued once, never reused, never shared across States. */
export const formatPersonNo = (n: number) => `P${String(n).padStart(7, "0")}`;
export const parsePersonNo = (s: string): number | null => {
  const m = /^P(\d{7})$/.exec(s);
  return m ? Number(m[1]) : null;
};

/** Bump when the derived key changes; rows record the version that made their hashes so they can be rebuilt. */
const HASH_VERSION = 1;
const normName = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
const FACTS = z
  .record(z.string(), z.union([z.boolean(), z.number().finite(), z.string()]))
  .refine(
    (o) => Object.keys(o).every((k) => k.startsWith("m.")),
    'Every key must start with "m."',
  );
const MemberIn = z
  .object({
    relationship: z.string().trim().min(1).max(40),
    givenName: z.string().trim().min(1).max(80),
    familyName: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((s) => normName(s).length > 0, "Family name needs letters"),
    dob: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine(
        (s) =>
          !Number.isNaN(Date.parse(s)) &&
          new Date(s).toISOString().startsWith(s),
        "Not a real date",
      )
      .optional(),
    ssnLast4: z
      .string()
      .regex(/^\d{4}$/)
      .optional(),
    facts: FACTS.default({}),
  })
  .strict();

interface CaseReader {
  get(p: Principal, id: string, opts?: { review?: boolean }): Promise<unknown>;
  list(p: Principal): Promise<{ id: string }[]>;
}
type Matcher = "dob" | "ssn4" | "family";

/** Household members and the person index number. Exact matches share a number; near matches are only proposed, and a person decides. */
export class IdentityService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseReader,
    private key: Buffer,
  ) {
    this.policy = new Policy(cfg);
  }
  private get t() {
    return this.cfg.agencyId;
  }

  /** One key per kind, derived from the data key, so a hash of a date of birth can never be compared with a hash of anything else. */
  private hash(kind: "dob" | "ssn4" | "family", value: string): string {
    const k = Buffer.from(
      hkdfSync(
        "sha256",
        this.key,
        Buffer.from(this.t),
        Buffer.from(`qcp-person-v${HASH_VERSION}-${kind}`),
        32,
      ),
    );
    return createHmac("sha256", k).update(value).digest("hex");
  }
  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "person",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private log(
    p: Principal,
    action: string,
    rid: string,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "person",
      resourceId: rid,
      outcome: "success",
      detail,
    });
  }
  private async mint(tx: Pick<Db, "query">): Promise<number> {
    const r = await one<{ n: number }>(
      tx,
      "INSERT INTO person_counters (agency_id, last_no) VALUES ($1, 1) ON CONFLICT (agency_id) DO UPDATE SET last_no = person_counters.last_no + 1 RETURNING last_no AS n",
      [this.t],
    );
    const n = r!.n;
    await tx.query(
      "INSERT INTO person_index (agency_id, person_no) VALUES ($1,$2)",
      [this.t, n],
    );
    return n;
  }
  private current =
    "SELECT DISTINCT ON (member_id) member_id, event, person_no FROM person_links WHERE agency_id=$1 ORDER BY member_id, seq DESC";

  /** Adds people to a case. Each gets a person number: the existing one when name, date of birth and SSN last four all match, otherwise a new one. */
  async addMembers(p: Principal, caseId: string, input: unknown) {
    if (!this.policy.has(p, "intake:write"))
      return this.deny(p, "member.add", "no intake permission");
    const members = z.array(MemberIn).min(1).max(30).parse(input);
    const c = await one<{ id: string }>(
      this.db,
      "SELECT id FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.t],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const out = await this.db.transaction(async (tx) => {
      const made: { id: string; personNo: string; matched: boolean }[] = [];
      for (const m of members) {
        const id = randomUUID();
        const fh = this.hash("family", normName(m.familyName)),
          dh = m.dob ? this.hash("dob", m.dob) : null,
          sh = m.ssnLast4 ? this.hash("ssn4", m.ssnLast4) : null;
        await tx.query(
          "INSERT INTO household_members (id,agency_id,case_id,relationship,given_enc,family_enc,family_hash,dob_hash,ssn4_hash,facts,created_by,hash_version) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
          [
            id,
            this.t,
            caseId,
            m.relationship,
            seal(this.key, m.givenName),
            seal(this.key, m.familyName),
            fh,
            dh,
            sh,
            JSON.stringify(m.facts),
            p.id,
            HASH_VERSION,
          ],
        );
        let no: number | null = null;
        if (dh && sh) {
          const hit = await one<{ person_no: number }>(
            tx,
            `SELECT c.person_no FROM (${this.current}) c JOIN household_members h ON h.id=c.member_id WHERE c.event='link' AND h.id<>$2 AND h.hash_version=$6 AND h.dob_hash=$3 AND h.ssn4_hash=$4 AND h.family_hash=$5 ORDER BY c.person_no LIMIT 1`,
            [this.t, id, dh, sh, fh, HASH_VERSION],
          );
          no = hit?.person_no ?? null;
        }
        const matched = no !== null;
        if (no === null) no = await this.mint(tx);
        await tx.query(
          "INSERT INTO person_links (agency_id,member_id,event,person_no,method,actor_id) VALUES ($1,$2,$3,$4,$5,$6)",
          [this.t, id, "link", no, matched ? "exact" : "new", p.id],
        );
        made.push({ id, personNo: formatPersonNo(no), matched });
      }
      return made;
    });
    await this.log(p, "member.add", caseId, {
      count: out.length,
      linked: out.filter((o) => o.matched).length,
    });
    return out;
  }

  /** The people on a case, with person numbers. Names are shown only to someone who can open the case; dates of birth and SSN digits are never returned. */
  async members(p: Principal, caseId: string) {
    await this.cases.get(p, caseId, { review: true }); // throws when the case is not theirs to see; a grade read (DQ-1) may look
    const rows = await q<{
      id: string;
      relationship: string;
      given_enc: string;
      family_enc: string;
      facts: string;
      has_dob: boolean;
      has_ssn4: boolean;
      person_no: number | null;
    }>(
      this.db,
      `SELECT h.id, h.relationship, h.given_enc, h.family_enc, h.facts, h.dob_hash IS NOT NULL AS has_dob, h.ssn4_hash IS NOT NULL AS has_ssn4, c.person_no
      FROM household_members h LEFT JOIN (${this.current}) c ON c.member_id=h.id AND c.event='link' WHERE h.case_id=$2 AND h.agency_id=$1 ORDER BY h.created_at, h.id`,
      [this.t, caseId],
    );
    return rows.map((r) => ({
      id: r.id,
      personNo: r.person_no ? formatPersonNo(r.person_no) : null,
      relationship: r.relationship,
      givenName: open(this.key, r.given_enc),
      familyName: open(this.key, r.family_enc),
      hasDob: r.has_dob,
      hasSsnLast4: r.has_ssn4,
      facts: JSON.parse(r.facts),
    }));
  }

  /** Members in the shape the eligibility check reads. */
  async eligibilityMembers(p: Principal, caseId: string) {
    return (await this.members(p, caseId)).map((m) => ({
      id: m.id,
      facts: m.facts as Record<string, boolean | number | string>,
    }));
  }

  /** Near matches for a member: two of the three identifiers agree, but not all three. Nothing is linked from here. */
  async proposals(p: Principal, memberId: string) {
    const me = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      relationship: string;
      given_enc: string;
      family_enc: string;
      family_hash: string | null;
      dob_hash: string | null;
      ssn4_hash: string | null;
      hash_version: number;
      facts: string;
      created_by: string;
      created_at: Date;
      person_no: number | null;
    }>(
      this.db,
      "SELECT h.*, c.person_no FROM household_members h LEFT JOIN (" +
        this.current +
        ") c ON c.member_id=h.id AND c.event='link' WHERE h.id=$2 AND h.agency_id=$1",
      [this.t, memberId],
    );
    if (!me) throw new DomainError("not_found", "Member not found", 404);
    await this.cases.get(p, me.case_id);
    const rows = await q<{
      person_no: number;
      case_id: string;
      dob_hash: string | null;
      ssn4_hash: string | null;
      family_hash: string | null;
    }>(
      this.db,
      `SELECT c.person_no, h.case_id, h.dob_hash, h.ssn4_hash, h.family_hash FROM (${this.current}) c JOIN household_members h ON h.id=c.member_id
      WHERE c.event='link' AND h.id<>$2 AND c.person_no IS DISTINCT FROM $3 AND ((h.dob_hash=$4 AND h.family_hash=$5) OR (h.dob_hash=$4 AND h.ssn4_hash=$6) OR (h.ssn4_hash=$6 AND h.family_hash=$5))`,
      [
        this.t,
        memberId,
        me.person_no,
        me.dob_hash,
        me.family_hash,
        me.ssn4_hash,
      ],
    );
    const byPerson = new Map<
      number,
      { matched: Set<Matcher>; cases: Set<string> }
    >();
    for (const r of rows) {
      const e = byPerson.get(r.person_no) ?? {
        matched: new Set<Matcher>(),
        cases: new Set<string>(),
      };
      if (me.dob_hash && r.dob_hash === me.dob_hash) e.matched.add("dob");
      if (me.ssn4_hash && r.ssn4_hash === me.ssn4_hash) e.matched.add("ssn4");
      if (r.family_hash === me.family_hash) e.matched.add("family");
      e.cases.add(r.case_id);
      byPerson.set(r.person_no, e);
    }
    const visible = new Set((await this.cases.list(p)).map((c) => c.id));
    return [...byPerson]
      .filter(([, e]) => e.matched.size === 2)
      .map(([no, e]) => ({
        personNo: formatPersonNo(no),
        matchedOn: [...e.matched].sort(comparePaths),
        differsOn: (["dob", "ssn4", "family"] as Matcher[]).filter(
          (k) => !e.matched.has(k),
        ),
        caseIds: [...e.cases].filter((c) => visible.has(c)),
        otherCases:
          e.cases.size - [...e.cases].filter((c) => visible.has(c)).length,
      }));
  }

  /** A person says these two are the same person. The member takes the other number; the old number stays on record. */
  async confirm(p: Principal, memberId: string, input: unknown) {
    if (p.kind !== "human" || !this.policy.has(p, "person:review"))
      return this.deny(
        p,
        "person.confirm",
        "requires person:review as a person",
      );
    const b = z
      .object({
        personNo: z.string(),
        reason: z.string().trim().min(3).max(300),
      })
      .strict()
      .parse(input);
    const no = parsePersonNo(b.personNo);
    if (no === null)
      throw new DomainError(
        "bad_person_no",
        "Person number looks like P0000123",
        422,
      );
    const props = await this.proposals(p, memberId);
    if (!props.some((x) => x.personNo === b.personNo))
      throw new DomainError(
        "not_proposed",
        "That person was not proposed for this member",
        422,
      );
    await this.db.query(
      "INSERT INTO person_links (agency_id,member_id,event,person_no,method,actor_id,reason) VALUES ($1,$2,'link',$3,'confirmed',$4,$5)",
      [this.t, memberId, no, p.id, b.reason],
    );
    await this.log(p, "person.confirm", memberId, { personNo: b.personNo });
  }

  /** Undoes a link. The member gets a fresh number of its own; the earlier links stay in the history. */
  async unlink(p: Principal, memberId: string, input: unknown) {
    if (p.kind !== "human" || !this.policy.has(p, "person:review"))
      return this.deny(
        p,
        "person.unlink",
        "requires person:review as a person",
      );
    const b = z
      .object({ reason: z.string().trim().min(3).max(300) })
      .strict()
      .parse(input);
    const me = await one<{ case_id: string }>(
      this.db,
      "SELECT case_id FROM household_members WHERE id=$1 AND agency_id=$2",
      [memberId, this.t],
    );
    if (!me) throw new DomainError("not_found", "Member not found", 404);
    await this.cases.get(p, me.case_id);
    const out = await this.db.transaction(async (tx) => {
      const cur = await one<{ person_no: number | null; event: string }>(
        tx,
        "SELECT event, person_no FROM person_links WHERE member_id=$1 ORDER BY seq DESC LIMIT 1",
        [memberId],
      );
      if (cur?.event !== "link")
        throw new DomainError(
          "not_linked",
          "This member has no person number to undo",
          409,
        );
      await tx.query(
        "INSERT INTO person_links (agency_id,member_id,event,method,actor_id,reason) VALUES ($1,$2,'unlink','undone',$3,$4)",
        [this.t, memberId, p.id, b.reason],
      );
      const no = await this.mint(tx);
      await tx.query(
        "INSERT INTO person_links (agency_id,member_id,event,person_no,method,actor_id) VALUES ($1,$2,'link',$3,'new',$4)",
        [this.t, memberId, no, p.id],
      );
      return { was: cur.person_no!, now: no };
    });
    await this.log(p, "person.unlink", memberId, {
      was: formatPersonNo(out.was),
      now: formatPersonNo(out.now),
    });
    return { personNo: formatPersonNo(out.now) };
  }

  /** Every case a person appears in, limited to the cases the caller may open. */
  async person(p: Principal, personNo: string) {
    const no = parsePersonNo(personNo);
    if (no === null)
      throw new DomainError(
        "bad_person_no",
        "Person number looks like P0000123",
        422,
      );
    const rows = await q<{ case_id: string; relationship: string }>(
      this.db,
      `SELECT h.case_id, h.relationship FROM (${this.current}) c JOIN household_members h ON h.id=c.member_id WHERE c.event='link' AND c.person_no=$2`,
      [this.t, no],
    );
    if (!rows.length)
      throw new DomainError("not_found", "No such person number", 404);
    const visible = new Set((await this.cases.list(p)).map((c) => c.id));
    return {
      personNo,
      cases: rows
        .filter((r) => visible.has(r.case_id))
        .map((r) => ({ caseId: r.case_id, relationship: r.relationship })),
      hiddenCases: rows.filter((r) => !visible.has(r.case_id)).length,
    };
  }
}
