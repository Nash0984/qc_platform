// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the evidence package a State needs for its biennial review of the security of the systems that administer SNAP (7 CFR 277.18(m)): each area of the review, the controls that map to it, the live evidence on file, and the gaps. It reads only operating records and settings; it changes nothing.
 * @module domain/security_review
 * @see S-19; S-9; 7 CFR 277.18(m)
 * @remarks
 * Data handled: operating records only (scan, test, drill and incident summaries, targets, release versions, audit chain check result, role counts); no case data and no names.
 * Access: `ops:read`; each export is written to the audit log with who asked for it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { OpsService } from "./ops.js";

export interface Control {
  id: string;
  family: string;
  title: string;
  status:
    "implemented" | "partial" | "inherited" | "organizational" | "not_built";
  how: string;
  evidence: { type: "code" | "test" | "doc" | "ops"; ref: string }[];
}
export const CONTROL_FILE = join(
  import.meta.dirname,
  "..",
  "..",
  "settings",
  "compliance",
  "nist-800-53-moderate.json",
);
export const loadControls = (): {
  baseline: string;
  scope: string;
  controls: Control[];
} => JSON.parse(readFileSync(CONTROL_FILE, "utf8"));

/** The areas 7 CFR 277.18(m)(2)(ii) and (m)(3) name, each with the control families that answer it and the operating evidence kinds that prove it. */
const AREAS: {
  id: string;
  area: string;
  cite: string;
  families: string[];
  evidence: string[];
  outside?: string;
}[] = [
  {
    id: "physical",
    area: "Physical security",
    cite: "277.18(m)(3)",
    families: ["PE", "MP"],
    evidence: [],
    outside:
      "The hosting provider's physical security attestation. The product cannot produce it.",
  },
  {
    id: "software-data",
    area: "Software and data security",
    cite: "277.18(m)(2)(ii)",
    families: ["AC", "IA", "SC", "SI", "AU", "CM", "RA", "SA"],
    evidence: [
      "tls_scan",
      "encryption_check",
      "dependency_scan",
      "code_scan",
      "pen_test",
    ],
  },
  {
    id: "personnel",
    area: "Personnel security and practices",
    cite: "277.18(m)(3)",
    families: ["AT", "PS", "AC"],
    evidence: [],
  },
  {
    id: "contingency",
    area: "Contingency plans",
    cite: "277.18(m)(2)(ii)",
    families: ["CP", "IR"],
    evidence: ["backup_run", "restore_test", "incident_drill"],
  },
  {
    id: "operating",
    area: "Operating procedures",
    cite: "277.18(m)(3)",
    families: ["CM", "CA", "PL"],
    evidence: [],
  },
];

export class SecurityReviewService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private ops: OpsService,
  ) {
    this.policy = new Policy(cfg);
  }

  async build(p: Principal) {
    if (p.kind !== "human" || !this.policy.has(p, "ops:read")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "ops.security_review",
        resourceType: "ops",
        outcome: "deny",
        detail: { reason: "no permission (ops:read)" },
      });
      throw new DomainError(
        "forbidden",
        "You need permission to read operating records",
        403,
      );
    }
    const status = await this.ops.status(p);
    const evidence = await q<{
      kind:
        | "dependency_scan"
        | "code_scan"
        | "pen_test"
        | "restore_test"
        | "incident_drill"
        | "tls_scan"
        | "encryption_check"
        | "backup_run";
      on: string;
      result: "pass" | "fail" | "findings";
      ref: string;
      summary: string;
    }>(
      this.db,
      "SELECT kind, to_char(performed_on,'YYYY-MM-DD') AS \"on\", result, report_ref AS ref, summary FROM ops_evidence WHERE agency_id=$1 ORDER BY performed_on DESC, created_at DESC LIMIT 500",
      [this.cfg.agencyId],
    );
    const incidents = await this.ops.incidents(p);
    const chain = await this.audit.verify();
    const roles = await q<{ role: string; people: number }>(
      this.db,
      "SELECT ur.role_id AS role, count(*)::int AS people FROM user_roles ur JOIN users u ON u.id = ur.user_id WHERE u.agency_id=$1 AND u.status='active' GROUP BY ur.role_id ORDER BY ur.role_id",
      [this.cfg.agencyId],
    );
    const { controls, baseline } = loadControls();
    const latestOf = (kind: string) => evidence.find((e) => e.kind === kind);
    const areas = AREAS.map((a) => {
      const cs = controls.filter((c) => a.families.includes(c.family));
      const proofs = a.evidence.map((k) => {
        const e = latestOf(k);
        return e
          ? {
              kind: k,
              state: "on file" as const,
              on: e.on,
              result: e.result,
              ref: e.ref,
            }
          : { kind: k, state: "no evidence on file" as const };
      });
      const gaps = [
        ...proofs
          .filter((x) => x.state !== "on file")
          .map((x) => `No ${x.kind.replace(/_/g, " ")} record on file.`),
        ...proofs
          .filter((x) => x.result && x.result !== "pass")
          .map(
            (x) =>
              `Latest ${x.kind.replace(/_/g, " ")} did not pass (${x.on}).`,
          ),
        ...cs
          .filter((c) => c.status === "partial" || c.status === "not_built")
          .map((c) => `${c.id} ${c.title}: ${c.how}`),
        ...(a.outside ? [a.outside] : []),
      ];
      return {
        id: a.id,
        area: a.area,
        cite: a.cite,
        controls: cs.map((c) => ({
          id: c.id,
          title: c.title,
          status: c.status,
        })),
        operatingEvidence: proofs,
        outsideTheProduct: a.outside ?? null,
        gaps,
      };
    });
    const out = {
      generatedAt: new Date().toISOString(),
      environment: this.cfg.environment,
      agency: this.cfg.agencyId,
      regulation:
        "7 CFR 277.18(m): comprehensive security program, security plan, and a review of security at least every two years, kept for FNS inspection",
      baseline,
      areas,
      status: {
        penTest: status.penTest?.status,
        backup: status.backup?.status,
        restore: status.restore?.status,
        incidentDrill: status.incidentDrill?.status,
        transport: status.transport?.status,
        storageEncryption: status.storageEncryption?.status,
        scans: {
          dependencies: status.scans?.dependencies?.status,
          code: status.scans?.code?.status,
        },
        provisionalTargets: Object.entries(status.targets ?? {})
          .filter(([, v]) => v.provisional)
          .map(([k]) => k),
      },
      auditChain: { intact: chain.ok, recordsChecked: chain.checked },
      access: {
        roles,
        mfaRequiredForAll: this.cfg.auth.mfa.requiredForAll,
        mfaMethods: this.cfg.auth.mfa.methods,
        idleMinutes: this.cfg.auth.session.idleMinutes,
        absoluteHours: this.cfg.auth.session.absoluteHours,
        lockoutAfter: this.cfg.auth.lockout.maxFailures,
      },
      incidents: {
        total: incidents.length,
        open: incidents.filter((i) => !i.closed).length,
        noticeOverdue: incidents.filter(
          (i) => i.notice === "Notice overdue" && !i.closed,
        ).length,
      },
      controlCounts: controls.reduce(
        (n: Record<string, number>, c) => ({
          ...n,
          [c.status]: (n[c.status] ?? 0) + 1,
        }),
        {},
      ),
    };
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "ops.security_review",
      resourceType: "ops",
      outcome: "success",
      detail: {
        areas: areas.length,
        gaps: areas.reduce((n, a) => n + a.gaps.length, 0),
        auditChainIntact: chain.ok,
      },
    });
    return out;
  }
}

/** The package as a plain document the State can file or hand to reviewers. */
export function renderReviewMarkdown(
  r: Awaited<ReturnType<SecurityReviewService["build"]>>,
): string {
  const L: string[] = [
    "# Security review evidence package",
    "",
    `Generated ${r.generatedAt} for ${r.agency} (${r.environment}).`,
    "",
    `Basis: ${r.regulation}. Control baseline: ${r.baseline}.`,
    "",
    `The audit log chain is ${r.auditChain.intact ? "intact" : "BROKEN"} across ${r.auditChain.recordsChecked} records. ${r.status.provisionalTargets.length ? `${r.status.provisionalTargets.length} targets are still provisional and need the State's agreement.` : "All targets are agreed."}`,
    "",
  ];
  for (const a of r.areas) {
    L.push(
      `## ${a.area} (${a.cite})`,
      "",
      "| Control | Title | Status |",
      "| --- | --- | --- |",
      ...a.controls.map((c) => `| ${c.id} | ${c.title} | ${c.status} |`),
      "",
    );
    if (a.operatingEvidence.length)
      L.push(
        "Operating evidence:",
        ...a.operatingEvidence.map(
          (e) =>
            `- ${e.kind.replace(/_/g, " ")}: ${e.state === "on file" ? `${e.result} on ${e.on} (${e.ref})` : "none on file"}`,
        ),
        "",
      );
    L.push(
      a.gaps.length ? "Gaps:" : "No gaps found.",
      ...a.gaps.map((g) => `- ${g}`),
      "",
    );
  }
  L.push(
    "## Access",
    "",
    `- Second step required for everyone: ${r.access.mfaRequiredForAll ? "yes" : "no"} (${r.access.mfaMethods.join(", ")})`,
    `- Session ends after ${r.access.idleMinutes} idle minutes or ${r.access.absoluteHours} hours`,
    `- Account locks after ${r.access.lockoutAfter} failed sign-ins`,
    ...r.access.roles.map((x) => `- ${x.role}: ${x.people} active`),
    "",
    "## Incidents",
    "",
    `${r.incidents.total} recorded, ${r.incidents.open} open, ${r.incidents.noticeOverdue} with notice overdue.`,
    "",
  );
  return L.join("\n");
}
