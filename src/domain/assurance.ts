// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Read-only view for a State's independent QA contractor: the deployment's configuration, the rule editions in force, the test and scan results on record, and the change history (rule changes, policy documents, releases). It shows no case data. Every use is logged.
 * @module domain/assurance
 * @see X-21.4
 * @remarks
 * Data handled: configuration values that are not secrets, rule records, ops evidence and release records, rule change reasons and decisions; no case data and no personal data of clients.
 * Access: `assurance:read`, held by the qa_contractor role. The role is read-only by the configuration check, so it cannot write anything. Each read, and each refusal, is written to the audit chain with the section asked for.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { loadRuleRecords } from "../rules/index.js";
import { summarize } from "../routes/rules.js";

export const SECTIONS = ["configuration", "rules", "tests", "changes"] as const;

export class AssuranceService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private today: () => string,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    section: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "assurance.read",
      resourceType: "assurance",
      resourceId: section,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  async read(p: Principal, section: string) {
    if (!(SECTIONS as readonly string[]).includes(section))
      throw new DomainError(
        "bad_section",
        `Ask for one of: ${SECTIONS.join(", ")}`,
        400,
      );
    if (p.kind !== "human" || !this.policy.has(p, "assurance:read"))
      return this.deny(
        p,
        section,
        "only the independent QA contractor role reads this",
      );
    const t = this.cfg.agencyId;
    let out: unknown;
    if (section === "configuration") {
      const c = this.cfg;
      out = {
        agencyId: c.agencyId,
        environment: c.environment,
        brand: (({ emailSender: _e, ...b }) => b)(c.brand),
        roles: Object.fromEntries(
          Object.entries(c.roles).map(([id, r]) => [
            id,
            {
              kind: r.kind,
              readOnly: !!r.readOnly,
              casework: !!r.casework,
              permissions: r.permissions,
            },
          ]),
        ),
        roleExclusions: c.roleExclusions,
        stages: c.workflow.stages,
        humanGates: c.humanGates.map((g) => ({
          id: g.id,
          requiredRole: g.requiredRole,
        })),
        switches: await q(
          this.db,
          "SELECT * FROM feature_switches WHERE agency_id=$1 ORDER BY 1",
          [t],
        ).catch(() => []),
      };
    } else if (section === "rules") {
      const s = summarize(await loadRuleRecords(this.db), this.today());
      out = { health: s.health, editions: s.rows };
    } else if (section === "tests") {
      out = await q(
        this.db,
        `SELECT kind, to_char(performed_on,'YYYY-MM-DD') AS "performedOn", performed_by AS "performedBy", result, findings_open AS "findingsOpen", findings_by_severity AS "findingsBySeverity", restore_minutes AS "restoreMinutes", notify_minutes AS "notifyMinutes", report_ref AS "reportRef", summary FROM ops_evidence WHERE agency_id=$1 ORDER BY performed_on DESC LIMIT 500`,
        [t],
      );
    } else {
      out = {
        ruleChanges: await q(
          this.db,
          `SELECT id, rule_key AS "ruleKey", kind, changes, reason, status, proposed_by AS "proposedBy", proposed_at AS "proposedAt", decided_by AS "decidedBy", decided_at AS "decidedAt", decision_note AS "decisionNote" FROM rule_changes WHERE agency_id=$1 ORDER BY proposed_at DESC LIMIT 500`,
          [t],
        ),
        policyDocuments: await q(
          this.db,
          `SELECT identifier, title, issuer, doc_type AS "docType", status, effective_on::text AS "effectiveOn", registered_at AS "registeredAt", reviewed_at AS "reviewedAt", linked_changes AS "linkedChanges" FROM policy_documents WHERE agency_id=$1 ORDER BY registered_at DESC LIMIT 500`,
          [t],
        ),
        releases: await q(
          this.db,
          `SELECT action, version, from_environment AS "fromEnvironment", rolled_back_to AS "rolledBackTo", approved_by AS "approvedBy", notes, created_at AS "createdAt" FROM ops_releases WHERE agency_id=$1 ORDER BY created_at DESC LIMIT 500`,
          [t],
        ),
      };
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "assurance.read",
      resourceType: "assurance",
      resourceId: section,
      outcome: "success",
      detail: {},
    });
    return out;
  }
}
