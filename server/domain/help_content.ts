// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Help contacts and help topics for each role, kept in the database. One person proposes a whole new version; a State QC Director who did not propose it approves or rejects it (gate HG-12). Approval is refused if the version in force moved since the proposal. Until a State approves its own version, every role sees the built-in default contacts, which name teams but carry no numbers except the State's help line from the deployment file.
 * @module domain/help_content
 * @see claude/role-help-contacts-decisions-2026-10-15.md (project); HG-12; SOD-7
 * @remarks
 * Data handled: contact names, team names, work phone numbers, work email addresses, help topics, reasons and user ids. No case or personal data about households.
 * Access: any signed-in human reads their own resolved help; `help:propose` to propose, view drafts or withdraw (the proposer only); gate HG-12 to approve or reject.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";

/** A contact id that is filled in for each user from their staff record: the supervisor they report to. */
export const OWN_SUPERVISOR = "own_supervisor";

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .regex(/^https:\/\/[^\s@]+$/, "Use a plain https address");
const Contact = z.object({
  id: z
    .string()
    .regex(
      /^[a-z][a-z0-9_]{1,40}$/,
      "Contact ids use lower-case letters, digits and underscores",
    ),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  email: z.string().trim().max(200).email().optional(),
  url: httpsUrl.optional(),
  hours: z.string().trim().max(120).optional(),
});
const RoleHelp = z.object({
  contacts: z.array(z.string()).max(6),
  policyChat: z.boolean(),
  topics: z.array(z.string().trim().min(3).max(120)).max(6),
});
export const HelpBody = z.object({
  contacts: z.array(Contact).max(40),
  roles: z.record(z.string(), RoleHelp),
});
export type HelpBody = z.infer<typeof HelpBody>;

/** Built-in contacts and topics per role, as agreed on 2026-10-15. Teams only: a State adds its own numbers by proposing a version. */
export function defaultHelp(cfg: AgencyConfig): HelpBody {
  const b = cfg.brand as { helpPhone?: string; helpEmail?: string };
  const c = (id: string, name: string) => ({ id, name });
  const r = (contacts: string[], policyChat: boolean, topics: string[]) => ({
    contacts,
    policyChat,
    topics,
  });
  const body: HelpBody = {
    contacts: [
      {
        id: "state_qc_office",
        name: "State QC office",
        ...(b.helpPhone ? { phone: b.helpPhone } : {}),
        ...(b.helpEmail ? { email: b.helpEmail } : {}),
      },
      c("qc_director", "State QC director"),
      c("policy_unit", "Policy unit"),
      c("policy_unit_lead", "Policy unit lead"),
      c("fna_regional_office", "FNA regional office"),
      c("system_support", "System support"),
      c("training_director", "Training department director"),
      c("qa_liaison", "QA liaison"),
      c("program_manager", "Your program manager"),
      c("unit_supervisor", "Your unit supervisor"),
      c("call_center_supervisor", "Call center supervisor"),
      c("contract_manager", "Contract manager"),
      c("security_manager", "Security manager"),
      c("state_ciso", "State CISO office"),
    ],
    roles: {
      qc_reviewer: r([OWN_SUPERVISOR, "state_qc_office"], true, [
        "Case steps and what each one needs",
        "Recording findings",
        "Due dates",
      ]),
      qc_supervisor: r(
        ["qc_director", "state_qc_office", "policy_unit"],
        true,
        [
          "Assigning cases",
          "Supervisory review",
          "Interim deadlines",
          "Coaching",
        ],
      ),
      qc_director: r(["fna_regional_office", "policy_unit"], true, [
        "Payment error rate",
        "The Federal upload file",
        "Disputes",
        "Corrective actions",
      ]),
      policy_staff: r(["policy_unit_lead", "system_support"], true, [
        "Rule changes and sources",
        "Policy manual edits and approvals",
      ]),
      trainer: r(["training_director", "state_qc_office"], true, [
        "Training cases",
        "Coaching reports",
        "Error patterns",
      ]),
      iee_supervisor: r(
        ["qa_liaison", "state_qc_office", "policy_unit", "program_manager"],
        true,
        [
          "Findings for my unit",
          "Extra checks before approval",
          "Corrective actions",
        ],
      ),
      iee_worker: r(["unit_supervisor", "qa_liaison"], true, [
        "Findings for my work",
        "Extra checks before approval",
        "What to fix",
      ]),
      county_staff: r(["state_qc_office"], true, [
        "Error results for my office",
        "Corrective actions",
        "Extra checks before approval",
      ]),
      call_center_staff: r(["call_center_supervisor"], true, [
        "What an extra check means",
        "What to tell a caller",
      ]),
      fna_reviewer: r(["qc_director", "system_support"], false, [
        "Case files",
        "Federal re-review",
        "Disputes",
      ]),
      qa_contractor: r(
        ["contract_manager", "security_manager", "system_support"],
        false,
        ["Configuration", "Test results", "Change history"],
      ),
      system_admin: r(["system_support", "security_manager"], false, [
        "Accounts",
        "Configuration",
        "Releases",
        "Alerts",
      ]),
      security_auditor: r(["state_ciso", "system_support"], false, [
        "Audit chain checks",
        "Emergency access records",
      ]),
      security_manager: r(["state_ciso", "system_support"], false, [
        "Access changes",
        "Emergency access approvals",
      ]),
      qa_vendor: r(["contract_manager", "state_qc_office"], false, [
        "Assigned audits",
        "Scoring",
        "Escalations",
      ]),
    },
  };
  body.roles = Object.fromEntries(
    Object.entries(body.roles).filter(([k]) => cfg.roles[k]),
  );
  return body;
}

export interface ResolvedHelp {
  source: "approved" | "default";
  version: number | null;
  contacts: {
    name: string;
    phone?: string;
    email?: string;
    url?: string;
    hours?: string;
  }[];
  topics: string[];
  policyChat: boolean;
}

export class HelpContentService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  /** Refuses a body whose roles do not exist or whose roles name a contact that is not listed. */
  validate(input: unknown): HelpBody {
    const r = HelpBody.safeParse(input);
    if (!r.success)
      throw new DomainError(
        "bad_help",
        r.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
        400,
      );
    const ids = new Set(r.data.contacts.map((c) => c.id));
    if (ids.size !== r.data.contacts.length)
      throw new DomainError("bad_help", "Each contact needs its own id", 400);
    for (const [role, h] of Object.entries(r.data.roles)) {
      if (!Object.hasOwn(this.cfg.roles, role))
        throw new DomainError(
          "bad_help",
          `There is no role called ${role}`,
          400,
        );
      for (const c of h.contacts)
        if (c !== OWN_SUPERVISOR && !ids.has(c))
          throw new DomainError(
            "bad_help",
            `${role} names contact ${c}, which is not in the contact list`,
            400,
          );
    }
    return r.data;
  }

  private async active(): Promise<{ version: number; body: HelpBody } | null> {
    const r = await one<{ version: number; body: HelpBody }>(
      this.db,
      "SELECT version, body FROM help_content WHERE agency_id=$1 AND status='active' ORDER BY version DESC LIMIT 1",
      [this.cfg.agencyId],
    );
    return r ? { version: r.version, body: r.body } : null;
  }

  /** The help one user sees: contacts and topics for all their roles, in order, without repeats; their own supervisor filled in from their staff record. */
  async forUser(p: Principal): Promise<ResolvedHelp> {
    const cur = await this.active();
    const body = cur?.body ?? defaultHelp(this.cfg);
    const byId = new Map(body.contacts.map((c) => [c.id, c]));
    const out: ResolvedHelp = {
      source: cur ? "approved" : "default",
      version: cur?.version ?? null,
      contacts: [],
      topics: [],
      policyChat: false,
    };
    const seen = new Set<string>();
    for (const role of p.roles) {
      const h = body.roles[role];
      if (!h) continue;
      out.policyChat ||= h.policyChat;
      for (const t of h.topics) if (!out.topics.includes(t)) out.topics.push(t);
      for (const id of h.contacts) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (id === OWN_SUPERVISOR) {
          const s = await one<{ display_name: string; email: string }>(
            this.db,
            "SELECT s.display_name, s.email FROM users u JOIN users s ON s.id=u.supervisor_id WHERE u.id=$1 AND u.agency_id=$2",
            [p.id, this.cfg.agencyId],
          );
          if (s)
            out.contacts.push({
              name: `${s.display_name} (your supervisor)`,
              email: s.email,
            });
          continue;
        }
        const c = byId.get(id);
        if (!c) continue;
        const { id: _i, ...rest } = c;
        out.contacts.push(rest);
      }
    }
    return out;
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "help_content",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private canView(p: Principal) {
    return (
      p.kind === "human" &&
      (this.policy.has(p, "help:propose") ||
        p.roles.includes(this.policy.gate("HG-12").requiredRole))
    );
  }

  /** The version in force (or the default), and every proposal with its outcome. */
  async list(p: Principal) {
    if (!this.canView(p))
      return this.deny(
        p,
        "help.read_changes",
        undefined,
        "no permission to view help changes",
      );
    const cur = await this.active();
    const rows = await q<{
      id: string;
      agency_id: string;
      version: number | null;
      base_version: number;
      body: unknown;
      reason: string;
      status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
      proposed_by: string;
      proposed_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
      proposed_by_name: string;
    }>(
      this.db,
      "SELECT h.*, u.display_name AS proposed_by_name FROM help_content h JOIN users u ON u.id=h.proposed_by WHERE h.agency_id=$1 ORDER BY h.proposed_at DESC, h.id",
      [this.cfg.agencyId],
    );
    return {
      current: cur ?? { version: null, body: defaultHelp(this.cfg) },
      changes: rows.map((r) => ({
        id: r.id,
        version: r.version,
        baseVersion: r.base_version,
        body: r.body,
        reason: r.reason,
        status: r.status,
        proposedBy: r.proposed_by,
        proposedByName: r.proposed_by_name,
        proposedAt: new Date(r.proposed_at).toISOString(),
        decidedBy: r.decided_by,
        decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
        decisionNote: r.decision_note,
      })),
    };
  }

  async propose(
    p: Principal,
    input: { body: unknown; reason: string },
  ): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "help:propose"))
      return this.deny(
        p,
        "help.propose",
        undefined,
        "no permission to propose help changes",
      );
    const body = this.validate(input?.body);
    const reason = String(input?.reason ?? "")
      .trim()
      .slice(0, 2000);
    if (reason.length < 10)
      throw new DomainError(
        "reason_required",
        "Say why the help contacts are changing (at least 10 characters)",
        400,
      );
    const base = (await this.active())?.version ?? 0;
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO help_content (id, agency_id, base_version, body, reason, proposed_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [id, this.cfg.agencyId, base, JSON.stringify(body), reason, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "help.propose",
      resourceType: "help_content",
      resourceId: id,
      outcome: "success",
      detail: { baseVersion: base },
    });
    return { id };
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await one<{ proposed_by: string }>(
      this.db,
      "SELECT proposed_by FROM help_content WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Change not found", 404);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        "help.withdraw",
        id,
        "only the person who proposed a change can withdraw it",
      );
    const u = await this.db.query(
      "UPDATE help_content SET status='withdrawn', decided_by=$2, decided_at=now() WHERE id=$1 AND status='proposed'",
      [id, p.id],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "help.withdraw",
      resourceType: "help_content",
      resourceId: id,
      outcome: "success",
    });
  }

  async decide(
    p: Principal,
    id: string,
    b: { approve: boolean; note?: string },
  ): Promise<{ status: "active" | "rejected"; version?: number }> {
    const r = await one<{
      id: string;
      agency_id: string;
      version: number | null;
      base_version: number;
      body: unknown;
      reason: string;
      status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
      proposed_by: string;
      proposed_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
    }>(this.db, "SELECT * FROM help_content WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!r) throw new DomainError("not_found", "Change not found", 404);
    const dec = this.policy.canDecide(p, "HG-12", {
      proposedBy: r.proposed_by,
    });
    if (!dec.allow)
      return this.deny(
        p,
        b?.approve ? "help.approve" : "help.reject",
        id,
        dec.reason,
      );
    if (r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    const note = String(b?.note ?? "")
      .trim()
      .slice(0, 2000);
    if (note.length < 10)
      throw new DomainError(
        "reason_required",
        "Say why you are approving or rejecting this change (at least 10 characters)",
        400,
      );
    if (!b.approve) {
      await this.db.query(
        "UPDATE help_content SET status='rejected', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
        [id, p.id, note],
      );
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "help.reject",
        resourceType: "help_content",
        resourceId: id,
        outcome: "success",
      });
      return { status: "rejected" };
    }
    this.validate(r.body); // roles may have changed since it was proposed
    const done = await this.db.transaction(async (tx) => {
      const live = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0) AS v FROM help_content WHERE agency_id=$1 AND status='active'",
          [this.cfg.agencyId],
        )
      ).rows[0].v;
      if (live !== r.base_version)
        throw new DomainError(
          "stale",
          "The help contacts changed since this was proposed. Reject it and propose again from the current version",
          409,
        );
      const next = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0)+1 AS v FROM help_content WHERE agency_id=$1",
          [this.cfg.agencyId],
        )
      ).rows[0].v;
      await tx.query(
        "UPDATE help_content SET status='superseded' WHERE agency_id=$1 AND status='active'",
        [this.cfg.agencyId],
      );
      await tx.query(
        "UPDATE help_content SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, note],
      );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "help.approve",
        resourceType: "help_content",
        resourceId: id,
        outcome: "success",
        detail: { version: next, proposedBy: r.proposed_by },
      });
      return { fin, next };
    });
    done.fin();
    return { status: "active", version: done.next };
  }
}
