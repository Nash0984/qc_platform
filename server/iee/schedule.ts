// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scheduled loads of eligibility-system extracts: a State sets a daily time and where the two extract files are (a folder the deployment names, or an https address on its allowed list). Each run reads both files, loads them under the approved mapping, records the result, and logs it. A source that keeps failing is paused, and a failed load never changes data already loaded.
 * @module iee/schedule
 * @see X-4.4; X-4.2; gate HG-11
 * @remarks
 * Data handled: schedule labels, state code, file names or https addresses, run times and the result of the last run (status, extract id, a short message). The extract text itself passes through memory only, as for a manual load. Passwords and tokens are never stored here: https headers come from the deployment's environment (QCP_IEE_HEADERS), and the folder and allowed hosts come from QCP_IEE_ROOT and QCP_IEE_HOSTS.
 * Access: `iee:configure` to create a schedule; a different person with `iee:load` to turn it on (either may turn it off); `iee:load` to run it now; `iee:read` to list. Timed runs act as the system and are recorded against the person who turned the schedule on. Denials are audited.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "../domain/errors.js";
import { toYmd } from "../domain/deadlines.js";
import {
  CircuitBreaker,
  ConnectorError,
  httpConnector,
  pathConnector,
  redact,
  type FetchLike,
  type IeeConnector,
} from "./connector.js";
import { prepareLoad } from "./load_extract.js";
import { ExtractRefused } from "./readers.js";
import type { MappingRegistry } from "./field_mapping_approvals.js";
import type { IeeExtractStore } from "./saved_extracts.js";

const MAX_BYTES = 64 * 1024 * 1024,
  TIMEOUT_MS = 60_000,
  MAX_ATTEMPTS_PER_DAY = 3;
const Create = z
  .object({
    stateCode: z.string().regex(/^[A-Za-z]{2}$/),
    label: z.string().trim().min(3).max(80),
    kind: z.enum(["path", "http"]),
    casesSource: z.string().trim().min(1).max(500),
    membersSource: z.string().trim().min(1).max(500),
    /** Time of day in UTC, 24-hour, for example 06:30. */
    runAt: z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/),
  })
  .strict();

export interface ScheduleEnv {
  root?: string;
  hosts: string[];
  headers: Record<string, Record<string, string>>;
}
/** Reads the deployment's settings for scheduled loads. Nothing here is stored in the database. */
export function scheduleEnvFromProcess(
  env: NodeJS.ProcessEnv = process.env,
): ScheduleEnv {
  let headers: Record<string, Record<string, string>> = {};
  try {
    if (env.QCP_IEE_HEADERS) headers = JSON.parse(env.QCP_IEE_HEADERS);
  } catch {
    /* bad JSON: no headers, the load will fail with a clear message */
  }
  return {
    root: env.QCP_IEE_ROOT || undefined,
    hosts: (env.QCP_IEE_HOSTS ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
    headers,
  };
}

interface ScheduleRow {
  id: string;
  agency_id: string;
  state_code: string;
  label: string;
  kind: "path" | "http";
  cases_source: string;
  members_source: string;
  run_at: string;
  enabled: boolean;
  created_by: string;
  enabled_by: string | null;
  created_at: Date;
  last_attempt_on: Date | null;
  attempts_today: number;
  last_status: "ok" | "unchanged" | "failed" | null;
  last_message: string | null;
  last_extract_id: string | null;
  last_run_at: Date | null;
}
export class IeeScheduleService {
  private policy: Policy;
  private breakers = new Map<string, CircuitBreaker>();
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private registry: MappingRegistry,
    private store: IeeExtractStore,
    private caseKey: () => string,
    private env: () => ScheduleEnv,
    private fetchImpl: FetchLike,
  ) {
    this.policy = new Policy(cfg);
  }
  private get t() {
    return this.cfg.agencyId;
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
      resourceType: "iee_schedule",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private shape(r: ScheduleRow) {
    return {
      id: r.id,
      stateCode: r.state_code,
      label: r.label,
      kind: r.kind,
      casesSource: r.cases_source,
      membersSource: r.members_source,
      runAt: r.run_at,
      enabled: r.enabled,
      lastStatus: r.last_status,
      lastMessage: r.last_message,
      lastExtractId: r.last_extract_id,
      lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
    };
  }

  async list(p: Principal) {
    if (p.kind !== "human" || !this.policy.has(p, "iee:read"))
      return this.deny(
        p,
        "iee.schedule.list",
        "no permission to read IEE schedules",
      );
    return (
      await q<ScheduleRow>(
        this.db,
        "SELECT * FROM iee_schedules WHERE agency_id=$1 ORDER BY label",
        [this.t],
      )
    ).map((r) => this.shape(r));
  }

  /** Checks where the files are before the schedule is saved, so a mistake shows up now and not at 6 a.m. */
  private checkSources(kind: "path" | "http", sources: string[]): void {
    const env = this.env();
    if (kind === "path") {
      if (!env.root)
        throw new DomainError(
          "no_folder",
          "This deployment has no folder set for scheduled loads (QCP_IEE_ROOT).",
          409,
        );
      for (const s of sources)
        if (s.startsWith("/") || s.split(/[\\/]/).includes(".."))
          throw new DomainError(
            "invalid",
            "Write the file name inside the folder, without .. or a leading slash",
            400,
          );
      return;
    }
    for (const s of sources) {
      let u: URL;
      try {
        u = new URL(s);
      } catch {
        throw new DomainError(
          "invalid",
          "Write each source as a full https address",
          400,
        );
      }
      if (u.protocol !== "https:")
        throw new DomainError(
          "invalid",
          "Only https addresses are allowed",
          400,
        );
      if (!env.hosts.includes(u.host.toLowerCase()))
        throw new DomainError(
          "host_not_allowed",
          `${u.host} is not on this deployment's list of allowed hosts (QCP_IEE_HOSTS)`,
          409,
        );
    }
  }

  async create(p: Principal, input: unknown): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:configure"))
      return this.deny(
        p,
        "iee.schedule.create",
        "no permission to configure IEE schedules",
      );
    const b = Create.parse(input);
    const state = b.stateCode.toUpperCase();
    this.checkSources(b.kind, [b.casesSource, b.membersSource]);
    if (
      await one(
        this.db,
        "SELECT 1 FROM iee_schedules WHERE agency_id=$1 AND label=$2",
        [this.t, b.label],
      )
    )
      throw new DomainError(
        "duplicate",
        "A schedule with this name already exists",
        409,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO iee_schedules (id,agency_id,state_code,label,kind,cases_source,members_source,run_at,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.t,
        state,
        b.label,
        b.kind,
        b.casesSource,
        b.membersSource,
        b.runAt,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.schedule.create",
      resourceType: "iee_schedule",
      resourceId: id,
      outcome: "success",
      detail: { label: b.label, state, kind: b.kind, runAt: b.runAt },
    });
    return { id };
  }

  /** Turning a schedule on needs a person who may load extracts (iee:load), who is not the author. The administrator who sets it up cannot start it. Turning it off is open to either. */
  async setEnabled(p: Principal, id: string, enabled: boolean): Promise<void> {
    const ok =
      p.kind === "human" &&
      (enabled
        ? this.policy.has(p, "iee:load")
        : this.policy.has(p, "iee:load") ||
          this.policy.has(p, "iee:configure"));
    if (!ok)
      return this.deny(
        p,
        "iee.schedule.enable",
        enabled
          ? "only someone who may load extracts can turn a schedule on"
          : "no permission to change IEE schedules",
      );
    const s = await one<ScheduleRow>(
      this.db,
      "SELECT * FROM iee_schedules WHERE id=$1 AND agency_id=$2",
      [id, this.t],
    );
    if (!s) throw new DomainError("not_found", "Schedule not found", 404);
    if (enabled && s.created_by === p.id)
      return this.deny(
        p,
        "iee.schedule.enable",
        "the person who wrote a schedule cannot turn it on",
      );
    if (enabled && !(await this.registry.active(s.state_code)))
      throw new DomainError(
        "no_mapping",
        `No mapping is approved for ${s.state_code}. A director must approve one first`,
        409,
      );
    await this.db.query(
      "UPDATE iee_schedules SET enabled=$2, enabled_by=$3, attempts_today=0 WHERE id=$1",
      [id, enabled, enabled ? p.id : s.enabled_by],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: enabled ? "iee.schedule.enable" : "iee.schedule.disable",
      resourceType: "iee_schedule",
      resourceId: id,
      outcome: "success",
      detail: { label: s.label },
    });
  }

  private connector(s: ScheduleRow, source: string): IeeConnector {
    const env = this.env();
    if (s.kind === "path")
      return pathConnector({ root: env.root ?? "", file: source });
    const host = new URL(source).host.toLowerCase();
    if (!env.hosts.includes(host))
      throw new ConnectorError(
        "bad_config",
        "the host is no longer on the allowed list",
      );
    return httpConnector({
      url: source,
      headers: env.headers[host],
      fetchImpl: this.fetchImpl,
    });
  }

  /** Runs one schedule now. Returns what happened; it never throws for a source problem, because a source outage must not stop other schedules. */
  private async execute(
    s: ScheduleRow,
    who: string,
    actor: { id: string; roles: string[] },
  ): Promise<{
    status: "ok" | "unchanged" | "failed";
    message: string;
    extractId: string | null;
  }> {
    let status: "ok" | "unchanged" | "failed" = "failed",
      message: string,
      extractId: string | null = null;
    try {
      const active = await this.registry.active(s.state_code);
      if (!active)
        throw new DomainError(
          "no_mapping",
          `No mapping is approved for ${s.state_code}`,
          409,
        );
      let br = this.breakers.get(s.id);
      if (!br) {
        br = new CircuitBreaker();
        this.breakers.set(s.id, br);
      }
      const read = (src: string) =>
        br.run(() =>
          this.connector(s, src).read({
            timeoutMs: TIMEOUT_MS,
            maxBytes: MAX_BYTES,
          }),
        );
      const cases = await read(s.cases_source),
        members = await read(s.members_source);
      const input = prepareLoad(
        active.mapping,
        { cases, members },
        `schedule:${s.label}`,
        this.caseKey(),
      );
      const r = await this.store.recordScheduled(input, s.label, who);
      extractId = r.id;
      status = r.alreadyLoaded ? "unchanged" : "ok";
      message = r.alreadyLoaded
        ? "The files had not changed since the last load."
        : `Loaded ${r.nCases} case(s); ${r.nRejects} row(s) rejected.`;
    } catch (e) {
      message =
        e instanceof ConnectorError
          ? `Could not read the source (${e.code.replace(/_/g, " ")}): ${redact(e.message)}`
          : e instanceof ExtractRefused
            ? `The extract was refused and nothing was loaded: ${e.reason.replace(/_/g, " ")}`
            : e instanceof DomainError
              ? e.message
              : "The load failed.";
    }
    await this.db.query(
      "UPDATE iee_schedules SET last_status=$2, last_message=$3, last_extract_id=$4, last_run_at=now() WHERE id=$1",
      [s.id, status, message, extractId],
    );
    await this.audit.append({
      actorId: actor.id,
      actorRoles: actor.roles,
      action: "iee.schedule.run",
      resourceType: "iee_schedule",
      resourceId: s.id,
      outcome: status === "failed" ? "failure" : "success",
      detail: { label: s.label, status, extractId, message },
    });
    return { status, message, extractId };
  }

  /** A person runs a schedule now (iee:load). A manual run does not count against the day's retries. */
  async runNow(p: Principal, id: string) {
    if (p.kind !== "human" || !this.policy.has(p, "iee:load"))
      return this.deny(
        p,
        "iee.schedule.run",
        "no permission to load an IEE extract",
      );
    const s = await one<ScheduleRow>(
      this.db,
      "SELECT * FROM iee_schedules WHERE id=$1 AND agency_id=$2",
      [id, this.t],
    );
    if (!s) throw new DomainError("not_found", "Schedule not found", 404);
    return this.execute(s, p.id, { id: p.id, roles: p.roles });
  }

  /** The timer calls this. Each enabled schedule runs once its time has passed today, is retried up to three times if it fails, and is left alone once it has worked. */
  async runDue(now = new Date()): Promise<{ ran: number; failed: number }> {
    const today = toYmd(now),
      hhmm = now.toISOString().slice(11, 16);
    const rows = await q<ScheduleRow & { enabled_by: string }>(
      this.db,
      "SELECT * FROM iee_schedules WHERE agency_id=$1 AND enabled AND enabled_by IS NOT NULL AND run_at <= $2",
      [this.t, hhmm],
    );
    let ran = 0,
      failed = 0;
    for (const s of rows) {
      // One statement decides and claims the attempt, so two servers or two timer ticks cannot both start the same load.
      const claimed = await one<{ id: string }>(
        this.db,
        `UPDATE iee_schedules SET last_attempt_on=$2,
           attempts_today = CASE WHEN last_attempt_on = $2 THEN attempts_today + 1 ELSE 1 END
         WHERE id=$1 AND (last_attempt_on IS DISTINCT FROM $2
           OR (last_status = 'failed' AND attempts_today < $3))
         RETURNING id`,
        [s.id, today, MAX_ATTEMPTS_PER_DAY],
      );
      if (!claimed) continue;
      const r = await this.execute(s, s.enabled_by, {
        id: `schedule:${s.label}`,
        roles: ["service"],
      });
      ran++;
      if (r.status === "failed") failed++;
    }
    return { ran, failed };
  }
}
