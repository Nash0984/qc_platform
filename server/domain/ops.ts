// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Operating-requirement checks: refuses to start if the database belongs to another environment or agency, scans non-production databases for real-looking identifiers, records agreed targets, test evidence, releases and security incidents, then reports status against the targets. Until the State agrees a target, a provisional value stands in and is labelled provisional.
 * @module domain/ops
 * @see DE-10.1; DE-10.2; DE-10.3; DE-10.5; DE-6.1; DE-6.5; DE-6.7; DE-6.8
 * @remarks
 * Data handled: the scan reads case data and user emails only to count SSN-like patterns and non-synthetic emails and returns case ids and counts, not the values; ops records hold report references and summaries; an incident summary must not hold client names or numbers.
 * Access: `ops:manage` to set targets, record evidence and keep the incident register; `ops:release` to record releases (approver must be someone else); `ops:read` to read targets, releases, incidents and status; the startup check and scan are run by the system.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { diffDays, todayYmd } from "./deadlines.js";

export const TARGETS = [
  "availability_pct",
  "backup_interval_hours",
  "rpo_minutes",
  "rto_minutes",
  "restore_test_interval_days",
  "scan_fix_days_critical",
  "scan_fix_days_high",
  "scan_fix_days_moderate",
  "scan_fix_days_low",
  "pen_test_interval_days",
  "incident_notify_hours",
  "incident_drill_interval_days",
] as const;
type Target = (typeof TARGETS)[number];
/**
 * DE-10.5: stand-in values used until the State agrees its own. They follow common practice for a system like this
 * (federal cloud and tax-data rules for fix times and the incident notice) and are labelled provisional everywhere they show.
 * An agreed target recorded with `setTarget` always replaces the stand-in.
 */
export const PROVISIONAL_TARGETS: Record<Target, number> = {
  availability_pct: 99.5,
  backup_interval_hours: 24,
  rpo_minutes: 1440,
  rto_minutes: 480,
  restore_test_interval_days: 90,
  scan_fix_days_critical: 15,
  scan_fix_days_high: 30,
  scan_fix_days_moderate: 90,
  scan_fix_days_low: 180,
  pen_test_interval_days: 365,
  incident_notify_hours: 24,
  incident_drill_interval_days: 365,
};
const SEVERITIES = ["critical", "high", "moderate", "low"] as const;
const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Writes the environment and agency marker during explicit database provisioning. */
export async function configureDeploymentMarker(
  db: Queryable,
  cfg: AgencyConfig,
): Promise<void> {
  const m = await one<{
    environment: "production" | "test" | "training";
    agency_id: string;
  }>(db, "SELECT environment, agency_id FROM deployment_marker");
  if (!m) {
    for (const t of ["users", "cases", "audit_log"]) {
      const other = await one<{ n: number }>(
        db,
        `SELECT count(*)::int AS n FROM ${t} WHERE agency_id <> $1`,
        [cfg.agencyId],
      );
      if (other && other.n > 0)
        throw new Error(
          `Refusing to configure this database: table ${t} holds rows for another agency.`,
        );
    }
    await db.query(
      "INSERT INTO deployment_marker (environment, agency_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [cfg.environment, cfg.agencyId],
    );
    const configured = await one<{
      environment: "production" | "test" | "training";
      agency_id: string;
    }>(db, "SELECT environment, agency_id FROM deployment_marker");
    if (
      configured?.environment !== cfg.environment ||
      configured.agency_id !== cfg.agencyId
    )
      throw new Error(
        "The deployment marker was concurrently configured for a different environment or agency; no reassignment was made.",
      );
  } else if (
    m.environment !== cfg.environment ||
    m.agency_id !== cfg.agencyId
  ) {
    throw new Error(
      `Refusing to configure: this database is the ${m.environment} database for "${m.agency_id}", but the configuration says ${cfg.environment} for "${cfg.agencyId}".`,
    );
  }
}

/**
 * DE-10.1 and 10.2: read-only startup guard for deployment and agency identity.
 * A missing marker must be written by explicit provisioning, never by app startup.
 */
export async function assertDeployment(
  db: Db,
  cfg: AgencyConfig,
): Promise<void> {
  const m = await one<{
    environment: "production" | "test" | "training";
    agency_id: string;
  }>(db, "SELECT environment, agency_id FROM deployment_marker");
  if (!m)
    throw new Error(
      "This database has no deployment marker. Run npm run agency:configure before starting the application.",
    );
  if (m.environment !== cfg.environment || m.agency_id !== cfg.agencyId)
    throw new Error(
      `Refusing to start: this database is the ${m.environment} database for "${m.agency_id}", but the configuration says ${cfg.environment} for "${cfg.agencyId}".`,
    );
  for (const t of ["users", "cases", "audit_log"]) {
    const other =
      t === "users"
        ? await one<{ n: number }>(
            db,
            `SELECT count(*)::int AS n FROM ${t} WHERE agency_id <> $1`,
            [cfg.agencyId],
          )
        : await one<{ n: number }>(
            db,
            `SELECT count(*)::int AS n
               FROM ${t} t
              WHERE t.agency_id <> $1
                AND NOT (
                  t.agency_id LIKE 'practice:%'
                  AND EXISTS (
                    SELECT 1
                      FROM practice_accounts pa
                     WHERE pa.agency_id = $1
                       AND (
                         t.agency_id = 'practice:' || pa.user_id
                         OR t.agency_id LIKE 'practice:' || pa.user_id || ':v%'
                       )
                  )
                )`,
            [cfg.agencyId],
          );
    if (other && other.n > 0)
      throw new Error(
        `Refusing to start: table ${t} holds rows for another agency.`,
      );
  }
}

/** DE-10.3: look for anything in a non-production database that is not marked synthetic or masked. */
export async function scanForProductionIdentifiers(db: Db, cfg: AgencyConfig) {
  if (cfg.environment === "production")
    throw new DomainError(
      "production",
      "This scan is for test and training databases.",
      400,
    );
  const cases = await q<{ id: string; case_number: string; data: string }>(
    db,
    "SELECT id, case_number, data FROM cases WHERE agency_id=$1",
    [cfg.agencyId],
  );
  const synthetic = /^(SYN-|T[0-9a-f]{9}$)/;
  const ssn = /\b\d{3}[-.\s]\d{2}[-.\s]\d{4}\b/;
  const notMarked = cases
    .filter((c) => !synthetic.test(c.case_number))
    .map((c) => c.id);
  const ssnLike = cases.filter((c) => ssn.test(c.data)).map((c) => c.id);
  const emails = Number(
    (await one<{ n: number }>(
      db,
      "SELECT count(*)::int AS n FROM users WHERE agency_id=$1 AND email !~ '@(example\\.invalid|demo\\.example|example\\.test)$'",
      [cfg.agencyId],
    ))!.n,
  );
  return {
    clean: !notMarked.length && !ssnLike.length && emails === 0,
    casesNotMarkedSynthetic: notMarked.length,
    casesWithSsnPattern: ssnLike.length,
    usersWithRealLookingEmail: emails,
    examples: notMarked.slice(0, 10),
  };
}

/** Records and checks for the operating requirements. Targets are what the state agreed; none has a built-in value. */
export class OpsService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }
  /** Today's date in the agency's time zone (accountManagement.workHours.timeZone). */
  private today(): string {
    return todayYmd(this.cfg.accountManagement.workHours.timeZone);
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
      resourceType: "ops",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private async need(p: Principal, perm: string, action: string) {
    if (p.kind !== "human" || !this.policy.has(p, perm))
      await this.deny(p, action, `no permission (${perm})`);
  }
  private log(
    p: Principal,
    action: string,
    id: string,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "ops",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }

  async setTarget(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, "ops:manage", "ops.target");
    const b = z
      .object({
        name: z.enum(TARGETS),
        value: z.number().positive(),
        agreementRef: z.string().trim().min(3).max(200),
        agreedOn: ymd,
      })
      .strict()
      .parse(input);
    if (b.name === "availability_pct" && b.value > 100)
      throw new DomainError(
        "bad_value",
        "Availability is a percentage up to 100",
        400,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO ops_targets (id,agency_id,name,value,agreement_ref,agreed_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        id,
        this.cfg.agencyId,
        b.name,
        b.value,
        b.agreementRef,
        b.agreedOn,
        p.id,
      ],
    );
    await this.log(p, "ops.target", id, { name: b.name, value: b.value });
    return { id };
  }
  /** The latest agreed value of each target. A target the State has not agreed shows its provisional value, marked provisional. */
  async targets(p: Principal): Promise<
    Record<
      string,
      {
        value: number;
        agreementRef: string | null;
        agreedOn: string | null;
        provisional: boolean;
      }
    >
  > {
    await this.need(p, "ops:read", "ops.targets");
    const rows = await q<{
      name:
        | "availability_pct"
        | "backup_interval_hours"
        | "rpo_minutes"
        | "rto_minutes"
        | "restore_test_interval_days"
        | "scan_fix_days_critical"
        | "scan_fix_days_high"
        | "scan_fix_days_moderate"
        | "scan_fix_days_low"
        | "pen_test_interval_days"
        | "incident_notify_hours"
        | "incident_drill_interval_days";
      value: number;
      agreementRef: string;
      agreedOn: string;
    }>(
      this.db,
      'SELECT DISTINCT ON (name) name, value::float AS value, agreement_ref AS "agreementRef", to_char(agreed_on,\'YYYY-MM-DD\') AS "agreedOn" FROM ops_targets WHERE agency_id=$1 ORDER BY name, agreed_on DESC, created_at DESC',
      [this.cfg.agencyId],
    );
    const out: Record<
      string,
      {
        value: number;
        agreementRef: string | null;
        agreedOn: string | null;
        provisional: boolean;
      }
    > = Object.fromEntries(
      TARGETS.map((t) => [
        t,
        {
          value: PROVISIONAL_TARGETS[t],
          agreementRef: null,
          agreedOn: null,
          provisional: true,
        },
      ]),
    );
    for (const r of rows)
      if (r.name in out)
        out[r.name] = {
          value: r.value,
          agreementRef: r.agreementRef,
          agreedOn: r.agreedOn,
          provisional: false,
        };
    return out;
  }
  async recordEvidence(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, "ops:manage", "ops.evidence");
    const b = z
      .object({
        kind: z.enum([
          "dependency_scan",
          "code_scan",
          "pen_test",
          "restore_test",
          "incident_drill",
          "tls_scan",
          "encryption_check",
          "backup_run",
        ]),
        performedOn: ymd,
        performedBy: z.string().trim().min(2).max(200),
        result: z.enum(["pass", "fail", "findings"]),
        findingsOpen: z.number().int().min(0).optional(),
        findingsBySeverity: z
          .record(
            z.enum(SEVERITIES),
            z.object({ open: z.number().int().min(1), oldest: ymd }).strict(),
          )
          .optional(),
        restoreMinutes: z.number().int().min(0).optional(),
        notifyMinutes: z.number().int().min(0).optional(),
        reportRef: z.string().trim().min(3).max(300),
        summary: z.string().trim().min(10).max(2000),
      })
      .strict()
      .parse(input);
    if (b.kind === "restore_test" && b.restoreMinutes === undefined)
      throw new DomainError(
        "needs_time",
        "A restore test records how long the restore took",
        400,
      );
    if (b.kind === "incident_drill" && b.notifyMinutes === undefined)
      throw new DomainError(
        "needs_time",
        "An incident drill records how long it took to notify the state",
        400,
      );
    if (
      ["dependency_scan", "code_scan"].includes(b.kind) &&
      b.result !== "pass" &&
      !Object.keys(b.findingsBySeverity ?? {}).length
    )
      throw new DomainError(
        "needs_severity",
        "List the open problems by severity, with the date the oldest was found",
        400,
      );
    if (b.performedOn > this.today())
      throw new DomainError("future", "The date cannot be in the future", 400);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO ops_evidence (id,agency_id,kind,performed_on,performed_by,result,findings_open,findings_by_severity,restore_minutes,notify_minutes,report_ref,summary,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)",
      [
        id,
        this.cfg.agencyId,
        b.kind,
        b.performedOn,
        b.performedBy,
        b.result,
        b.findingsOpen ??
          (b.findingsBySeverity
            ? Object.values(b.findingsBySeverity).reduce(
                (n, v) => n + v.open,
                0,
              )
            : null),
        b.findingsBySeverity ? JSON.stringify(b.findingsBySeverity) : null,
        b.restoreMinutes ?? null,
        b.notifyMinutes ?? null,
        b.reportRef,
        b.summary,
        p.id,
      ],
    );
    await this.log(p, "ops.evidence", id, { kind: b.kind, result: b.result });
    return { id };
  }
  async recordRelease(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, "ops:release", "ops.release");
    const b = z
      .object({
        action: z.enum(["release", "rollback"]),
        version: z.string().trim().min(1).max(80),
        fromEnvironment: z.enum(["test", "training"]).optional(),
        rolledBackTo: z.string().trim().min(1).max(80).optional(),
        approvedBy: z.string().min(1),
        notes: z.string().trim().min(5).max(2000),
      })
      .strict()
      .parse(input);
    if (this.cfg.environment !== "production")
      throw new DomainError(
        "not_production",
        "Releases are recorded in the production deployment",
        409,
      );
    if (b.approvedBy === p.id)
      return this.deny(
        p,
        "ops.release",
        "the approver must be someone other than the person recording the release",
      );
    if (
      !(await one(
        this.db,
        "SELECT 1 FROM users WHERE id=$1 AND agency_id=$2 AND status='active'",
        [b.approvedBy, this.cfg.agencyId],
      ))
    )
      throw new DomainError("bad_approver", "Approver not found", 400);
    if (b.action === "rollback") {
      const prior = await one(
        this.db,
        "SELECT 1 FROM ops_releases WHERE agency_id=$1 AND (version=$2)",
        [this.cfg.agencyId, b.rolledBackTo],
      );
      if (!prior)
        throw new DomainError(
          "unknown_version",
          "Roll back only to a version that was released here",
          409,
        );
    }
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO ops_releases (id,agency_id,action,version,from_environment,rolled_back_to,approved_by,recorded_by,notes) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        b.action,
        b.version,
        b.fromEnvironment ?? null,
        b.rolledBackTo ?? null,
        b.approvedBy,
        p.id,
        b.notes,
      ],
    );
    await this.log(p, "ops.release", id, {
      action: b.action,
      version: b.version,
    });
    return { id };
  }
  async releases(p: Principal) {
    await this.need(p, "ops:read", "ops.releases");
    return q(
      this.db,
      'SELECT id, action, version, from_environment AS "fromEnvironment", rolled_back_to AS "rolledBackTo", approved_by AS "approvedBy", notes, created_at AS "at" FROM ops_releases WHERE agency_id=$1 ORDER BY created_at DESC LIMIT 200',
      [this.cfg.agencyId],
    );
  }

  /** DE-6.8: open a security incident. The clock to tell the State starts at the time it was detected. */
  async openIncident(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.need(p, "ops:manage", "ops.incident");
    const b = z
      .object({
        detectedAt: z.string().datetime({ offset: true }),
        severity: z.enum(["low", "moderate", "high", "critical"]),
        involvesClientData: z.boolean(),
        summary: z.string().trim().min(10).max(2000),
      })
      .strict()
      .parse(input);
    if (new Date(b.detectedAt).getTime() > Date.now() + 60_000)
      throw new DomainError("future", "The time cannot be in the future", 400);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO ops_incidents (id,agency_id,detected_at,severity,involves_client_data,summary,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [
        id,
        this.cfg.agencyId,
        b.detectedAt,
        b.severity,
        b.involvesClientData,
        b.summary,
        p.id,
      ],
    );
    await this.log(p, "ops.incident", id, {
      severity: b.severity,
      involvesClientData: b.involvesClientData,
    });
    return { id };
  }
  /** Adds to an incident: the time the State was told, a note, or the close. An update cannot be changed later. */
  async updateIncident(
    p: Principal,
    incidentId: string,
    input: unknown,
  ): Promise<{ id: string }> {
    await this.need(p, "ops:manage", "ops.incident.update");
    const b = z
      .object({
        kind: z.enum(["state_notified", "note", "closed"]),
        at: z.string().datetime({ offset: true }),
        note: z.string().trim().min(5).max(2000),
      })
      .strict()
      .parse(input);
    const inc = await one<{ detected_at: Date }>(
      this.db,
      "SELECT detected_at FROM ops_incidents WHERE id=$1 AND agency_id=$2",
      [incidentId, this.cfg.agencyId],
    );
    if (!inc) throw new DomainError("not_found", "Incident not found", 404);
    if (new Date(b.at).getTime() > Date.now() + 60_000)
      throw new DomainError("future", "The time cannot be in the future", 400);
    if (new Date(b.at) < new Date(inc.detected_at))
      throw new DomainError(
        "before_detected",
        "The time cannot be before the incident was detected",
        400,
      );
    const done = await q<{ kind: "state_notified" | "note" | "closed" }>(
      this.db,
      "SELECT kind FROM ops_incident_updates WHERE incident_id=$1 AND kind IN ('closed','state_notified')",
      [incidentId],
    );
    if (done.some((r) => r.kind === "closed"))
      throw new DomainError("closed", "This incident is closed", 409);
    if (
      b.kind === "state_notified" &&
      done.some((r) => r.kind === "state_notified")
    )
      throw new DomainError(
        "already_notified",
        "The State has already been told about this incident",
        409,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO ops_incident_updates (id,agency_id,incident_id,kind,at,note,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, this.cfg.agencyId, incidentId, b.kind, b.at, b.note, p.id],
    );
    await this.log(p, "ops.incident.update", id, { incidentId, kind: b.kind });
    return { id };
  }
  /** Incidents with the deadline for telling the State and where each stands against it. */
  async incidents(p: Principal) {
    await this.need(p, "ops:read", "ops.incidents");
    const hours = (await this.targets(p)).incident_notify_hours.value;
    const rows = await q<{
      id: string;
      detectedAt: Date;
      severity: "low" | "moderate" | "high" | "critical";
      involvesClientData: boolean;
      summary: string;
      stateNotifiedAt: Date | null;
      closedAt: Date | null;
    }>(
      this.db,
      `SELECT i.id, i.detected_at AS "detectedAt", i.severity, i.involves_client_data AS "involvesClientData", i.summary,
      (SELECT min(at) FROM ops_incident_updates u WHERE u.incident_id=i.id AND u.kind='state_notified') AS "stateNotifiedAt",
      (SELECT min(at) FROM ops_incident_updates u WHERE u.incident_id=i.id AND u.kind='closed') AS "closedAt"
      FROM ops_incidents i WHERE i.agency_id=$1 ORDER BY i.detected_at DESC LIMIT 200`,
      [this.cfg.agencyId],
    );
    return rows.map((r) => {
      const dueAt = new Date(
        new Date(r.detectedAt).getTime() + hours * 3_600_000,
      );
      const told = r.stateNotifiedAt ? new Date(r.stateNotifiedAt) : null;
      const notice = told
        ? told <= dueAt
          ? "State told in time"
          : "State told late"
        : dueAt.getTime() < Date.now()
          ? "Notice overdue"
          : "Notice due";
      return {
        ...r,
        noticeDueAt: dueAt.toISOString(),
        notice,
        closed: !!r.closedAt,
      };
    });
  }

  /** Where each requirement stands today, measured against the targets (agreed, or provisional until agreed). */
  async status(p: Principal) {
    await this.need(p, "ops:read", "ops.status");
    const T = await this.targets(p);
    const today = this.today();
    const latest = async (kinds: string[]) =>
      one<{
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
        findingsOpen: number | null;
        findingsBySeverity: unknown;
        restoreMinutes: number | null;
        notifyMinutes: number | null;
        ref: string;
      }>(
        this.db,
        'SELECT kind, to_char(performed_on,\'YYYY-MM-DD\') AS on, result, findings_open AS "findingsOpen", findings_by_severity AS "findingsBySeverity", restore_minutes AS "restoreMinutes", notify_minutes AS "notifyMinutes", report_ref AS ref FROM ops_evidence WHERE agency_id=$1 AND kind = ANY($2) ORDER BY performed_on DESC, created_at DESC LIMIT 1',
        [this.cfg.agencyId, kinds],
      );
    type Evidence = NonNullable<Awaited<ReturnType<typeof latest>>>;
    const scanDeps = await latest(["dependency_scan"]),
      scanCode = await latest(["code_scan"]),
      pen = await latest(["pen_test"]),
      restore = await latest(["restore_test"]),
      drill = await latest(["incident_drill"]),
      tls = await latest(["tls_scan"]),
      enc = await latest(["encryption_check"]),
      backup = await latest(["backup_run"]);
    const v = (n: Target) => T[n].value;
    /** Adds "provisional target" to a verdict when any target it used has not yet been agreed. */
    const verdict = (ok: boolean, used: Target[]) =>
      `${ok ? "meets target" : "does not meet target"}${used.some((n) => T[n].provisional) ? " (provisional target)" : ""}`;
    const scanRow = (s: Evidence | null | undefined) => {
      if (!s) return { status: "no report on file" };
      const by = (s.findingsBySeverity ?? {}) as Record<
        string,
        { open: number; oldest: string }
      >;
      const late = SEVERITIES.filter(
        (sev) =>
          by[sev] &&
          diffDays(today, by[sev].oldest) > v(`scan_fix_days_${sev}` as Target),
      );
      return {
        ...s,
        late,
        status: verdict(
          late.length === 0,
          SEVERITIES.map((sev) => `scan_fix_days_${sev}` as Target),
        ),
      };
    };
    /** A check that must be repeated: how old the latest is against the interval. */
    const due = (
      e: Evidence | null | undefined,
      interval: Target,
      label: string,
    ) =>
      !e
        ? { status: `no ${label} on file` }
        : {
            ...e,
            status: verdict(diffDays(today, e.on) <= v(interval), [interval]),
          };
    return {
      environment: this.cfg.environment,
      targets: T,
      scans: { dependencies: scanRow(scanDeps), code: scanRow(scanCode) },
      penTest: due(pen, "pen_test_interval_days", "report"),
      backup: !backup
        ? { status: "no backup record on file" }
        : {
            ...backup,
            status: verdict(
              diffDays(today, backup.on) <=
                Math.ceil(v("backup_interval_hours") / 24),
              ["backup_interval_hours"],
            ),
          },
      restore: !restore
        ? { status: "no restore test on file" }
        : {
            ...restore,
            status: verdict(
              restore.restoreMinutes! <= v("rto_minutes") &&
                restore.result === "pass" &&
                diffDays(today, restore.on) <= v("restore_test_interval_days"),
              ["rto_minutes", "restore_test_interval_days"],
            ),
          },
      incidentDrill: !drill
        ? { status: "no drill on file" }
        : {
            ...drill,
            status: verdict(
              drill.notifyMinutes! <= v("incident_notify_hours") * 60 &&
                diffDays(today, drill.on) <= v("incident_drill_interval_days"),
              ["incident_notify_hours", "incident_drill_interval_days"],
            ),
          },
      /** DE-6.1: the latest report that connections are encrypted and that storage encryption is on for this environment. */
      transport: tls
        ? {
            ...tls,
            status:
              tls.result === "pass"
                ? "on file, passed"
                : "on file, did not pass",
          }
        : { status: "no report on file" },
      storageEncryption: enc
        ? {
            ...enc,
            status:
              enc.result === "pass"
                ? "on file, passed"
                : "on file, did not pass",
          }
        : { status: "no report on file" },
      incidents: {
        overdue: (await this.incidents(p)).filter(
          (i) => i.notice === "Notice overdue" && !i.closed,
        ).length,
      },
      lastRelease:
        (await one(
          this.db,
          "SELECT action, version, created_at AS at FROM ops_releases WHERE agency_id=$1 ORDER BY created_at DESC LIMIT 1",
          [this.cfg.agencyId],
        )) ?? null,
      /** AC-2: the account watch runs every 5 minutes on a server with QCP_SCHEDULER=1. Older than 15 minutes means nothing is running it. */
      accountWatch: await (async () => {
        const r = await one<{ value: string }>(
          this.db,
          "SELECT value FROM job_state WHERE agency_id=$1 AND name='account_watch_last_run'",
          [this.cfg.agencyId],
        );
        if (!r) return { running: false, status: "has never run" };
        const late = Date.now() - new Date(r.value).getTime() > 15 * 60_000;
        return {
          lastRun: r.value,
          running: !late,
          status: late ? "not running" : "running",
        };
      })(),
    };
  }
}
