// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Account management under NIST 800-53 AC-2 with the FedRAMP Moderate values: switches off accounts unused for 90 days after warning the person, and revokes service keys unused as long; tells the security role about account changes (AC-2(h)) and unusual use of privileged accounts (AC-2(12)); opens and records access reviews (AC-2(j)). When the account turned off was the last active holder of gate HG-14's role, the notice says so and names the recovery step (npm run admin:create -- --security-manager).
 * @module domain/account_watch
 * @see NIST SP 800-53 Rev. 5 AC-2(3), AC-2(h), AC-2(j), AC-2(12); FedRAMP Rev. 5 Moderate baseline parameters; docs/ACCOUNT_MANAGEMENT.md
 * @remarks
 * Data handled: staff names, email addresses and roles; dates of last use; counts of reads per day. For privileged accounts, the network (IPv4 /24 or IPv6 /48) and browser family of each sign-in, kept here only as keyed hashes; the browser family also appears in the notice text. The raw address and browser string stay in the sessions table, as before. No case data.
 * Access: the scheduler runs it as the system. Notices and reviews are read with access:notices (security manager, security auditor) and acted on with access:review (security manager). Nobody sees or closes a notice about themselves, or reviews their own access. Removing access in a review needs a fresh second-factor check.
 */
import { createHmac, hkdfSync, randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import { type AgencyConfig, roleName } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { AuthService } from "../auth/service.js";
import type { Principal } from "../policy/permissions.js";
import { resolveProvider } from "./notify/providers.js";
import { DomainError } from "./cases.js";
import { todayYmd } from "./deadlines.js";

interface AuditEventRow {
  seq: number;
  ts: Date;
  actor_id: string | null;
  action: string;
  resource_id: string | null;
  outcome: string;
  detail: string;
}

const DAY = 86_400_000;
type Kind = "account_change" | "unusual_use" | "inactivity" | "access_review";

/** Subject line of every security notice emailed to staff. */
const SECURITY_NOTICE_SUBJECT = "Security notice";
/** Reads, prints and exports counted for the bulk-read signal (a Postgres and JavaScript regular expression). */
const READ_ACTION =
  /^(case\.(read|list|file\.print)|report\.[a-z_.]+\.read)$|export/;

/** Local calendar date, weekday (1 Monday to 7 Sunday) and "HH:MM" of a moment in the State's time zone. */
export function localParts(
  d: Date,
  timeZone: string,
): { date: string; weekday: number; hhmm: string } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const weekday =
    ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(parts.weekday) +
    1;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday,
    hhmm: `${parts.hour}:${parts.minute}`,
  };
}

/** The network a sign-in came from: an IPv4 /24 or an IPv6 /48. Finer detail is not used (AC-2(12) privacy guidance). */
export function networkOf(ip: string | null | undefined): string | null {
  if (!ip) return null;
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.\d{1,3}$/.exec(ip);
  if (v4) return `${v4[1]}.${v4[2]}.${v4[3]}.0/24`;
  if (!ip.includes(":")) return null;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = [
    ...h,
    ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill("0"),
    ...t,
  ];
  return (
    full
      .slice(0, 3)
      .map((x) => Number.parseInt(x === "" ? "0" : x, 16).toString(16))
      .join(":") + "::/48"
  );
}

/** The browser family and operating system of a sign-in, without version numbers. */
export function deviceOf(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const browser = ua.includes("Edg/")
    ? "Edge"
    : ua.includes("Firefox/")
      ? "Firefox"
      : /Chrome\/|CriOS\//.test(ua)
        ? "Chrome"
        : ua.includes("Safari/")
          ? "Safari"
          : "Other";
  const os = ua.includes("Windows")
    ? "Windows"
    : /iPhone|iPad/.test(ua)
      ? "iOS"
      : /Mac OS X|Macintosh/.test(ua)
        ? "macOS"
        : ua.includes("Android")
          ? "Android"
          : ua.includes("CrOS")
            ? "ChromeOS"
            : ua.includes("Linux")
              ? "Linux"
              : "Other";
  return `${browser} on ${os}`;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

interface AuditDetail {
  reason?: string;
  via?: string;
  lastDecider?: boolean;
  removed?: string[];
  fields?: string[];
  added?: string[];
  roles?: string[];
  expiresAt?: string;
  method?: string;
  locked?: boolean;
  why?: string;
}

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x): x is string => typeof x === "string");

const parse = (s: string | null): AuditDetail => {
  try {
    const raw: unknown = JSON.parse(s ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const rec = raw as Record<string, unknown>;
    return {
      reason: typeof rec.reason === "string" ? rec.reason : undefined,
      via: typeof rec.via === "string" ? rec.via : undefined,
      lastDecider:
        typeof rec.lastDecider === "boolean" ? rec.lastDecider : undefined,
      removed: isStringArray(rec.removed) ? rec.removed : undefined,
      fields: isStringArray(rec.fields) ? rec.fields : undefined,
      added: isStringArray(rec.added) ? rec.added : undefined,
      roles: isStringArray(rec.roles) ? rec.roles : undefined,
      expiresAt: typeof rec.expiresAt === "string" ? rec.expiresAt : undefined,
      method: typeof rec.method === "string" ? rec.method : undefined,
      locked: typeof rec.locked === "boolean" ? rec.locked : undefined,
      why: typeof rec.why === "string" ? rec.why : undefined,
    };
  } catch {
    return {};
  }
};

/**
 * Account management under NIST 800-53 AC-2, run by the scheduler every 5 minutes and safe to run often.
 * - Inactivity (AC-2(3)(d)): warns the person 14 and 3 days before, and switches the account off after 90 days unused; service keys unused as long are revoked.
 * - Account changes (AC-2(h)): read from the audit log, so every path (administrator, SCIM, break-glass, review, inactivity) is covered,
 *   and told to the security role well inside 8 hours.
 * - Unusual use of privileged accounts (AC-2(12)): new network or browser, outside work hours, bulk reads, repeated refusals,
 *   a privileged role granted, the break-glass account switched on or used, a new sign-in method, a lock-out after wrong passwords or app codes.
 * - A sign-in reset after a lost passkey or security key (AC-2(h)), for every account.
 * - Access reviews (AC-2(j)): opens a review of privileged accounts every 3 months and of the rest every 12.
 */
export class AccountWatch {
  private key: Buffer;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
    dataKey: Buffer,
  ) {
    // A key of its own for the sign-in hashes, derived from the data key (RFC 5869), so the hashes never share a key with sealed secrets.
    this.key = Buffer.from(
      hkdfSync(
        "sha256",
        dataKey,
        Buffer.alloc(0),
        "qcp sign-in profile v1",
        32,
      ),
    );
  }

  private get am() {
    return this.cfg.accountManagement;
  }

  /** One run of everything. A lease row stops two servers from running it at the same time; it is given back when the run ends. */
  async run(now = new Date()): Promise<{ ran: boolean }> {
    if (!(await this.lease(now))) return { ran: false };
    try {
      await this.inactivity(now);
      await this.unusedKeys(now);
      await this.reviews(now);
      await this.scanSignIns(now);
      await this.scanAudit(now);
      await this.bulkReads(now);
      await this.setState("account_watch_last_run", now.toISOString());
    } finally {
      await this.setState("account_watch_lease", new Date(0).toISOString());
    }
    return { ran: true };
  }

  private async lease(now: Date): Promise<boolean> {
    // 15 minutes covers a slow run.
    const until = new Date(now.getTime() + 15 * 60_000).toISOString();
    const r = await one<{ value: string }>(
      this.db,
      `INSERT INTO job_state (agency_id, name, value) VALUES ($1,'account_watch_lease',$2)
       ON CONFLICT (agency_id, name) DO UPDATE SET value=EXCLUDED.value WHERE job_state.value < $3 RETURNING value`,
      [this.cfg.agencyId, until, now.toISOString()],
    );
    return !!r;
  }
  private async getState(name: string): Promise<string | null> {
    return (
      (
        await one<{ value: string }>(
          this.db,
          "SELECT value FROM job_state WHERE agency_id=$1 AND name=$2",
          [this.cfg.agencyId, name],
        )
      )?.value ?? null
    );
  }
  private async setState(name: string, value: string) {
    await this.db.query(
      "INSERT INTO job_state (agency_id, name, value) VALUES ($1,$2,$3) ON CONFLICT (agency_id, name) DO UPDATE SET value=EXCLUDED.value",
      [this.cfg.agencyId, name, value],
    );
  }

  // ---------- who is who ----------

  /** Ids of privileged accounts: holders of a privileged role, the break-glass account and service accounts. */
  async privilegedIds(): Promise<Set<string>> {
    const rows = await q<{ id: string }>(
      this.db,
      `SELECT DISTINCT u.id FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND (ur.role_id = ANY($2) OR u.kind='service' OR lower(u.email)=lower($3))`,
      [
        this.cfg.agencyId,
        this.am.privilegedRoles,
        this.cfg.breakGlass?.email ?? "",
      ],
    );
    return new Set(rows.map((r) => r.id));
  }
  /** Roles as the State names them ("QC Director"), the same names the screens use. */
  private roleNames(roles: string[]): string {
    return roles.map((r) => roleName(this.cfg, r)).join(", ");
  }
  private async nameOf(id: string | null): Promise<string> {
    if (!id) return "Someone";
    return (
      (
        await one<{ display_name: string }>(
          this.db,
          "SELECT display_name FROM users WHERE id=$1",
          [id],
        )
      )?.display_name ?? "An account"
    );
  }
  /** Active holders of the roles, minus the subject. */
  private async holders(
    roles: string[],
    except: string | null,
  ): Promise<string[]> {
    if (!roles.length) return [];
    const rows = await q<{ id: string }>(
      this.db,
      `SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND u.status='active' AND u.kind='human' AND ur.role_id = ANY($2) AND u.id <> $3`,
      [this.cfg.agencyId, roles, except ?? ""],
    );
    return rows.map((r) => r.id);
  }

  // ---------- telling the security role ----------

  /**
   * Records one notice for the security role and tells each person in it (in the app, and by email when the State has a provider).
   * The dedupe key makes a repeat a no-op. Nobody is told about themselves; with nobody left, the fallback roles are told.
   */
  async tell(n: {
    kind: Kind;
    signal: string;
    subject: string | null;
    message: string;
    key: string;
    at: Date;
    detail?: Record<string, unknown>;
  }): Promise<boolean> {
    const id = randomUUID();
    let to = await this.holders(this.am.notifyRoles, n.subject);
    if (!to.length) to = await this.holders(this.am.fallbackRoles, n.subject);
    // The notice, who it goes to and its audit entry commit together: a crash cannot leave a notice that nobody was told about.
    const notify = await this.db.transaction(async (tx) => {
      const made = await one<{ id: string }>(
        tx,
        `INSERT INTO security_notices (id, agency_id, kind, signal, subject_user_id, message, detail, dedupe_key, happened_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (agency_id, dedupe_key) DO NOTHING RETURNING id`,
        [
          id,
          this.cfg.agencyId,
          n.kind,
          n.signal,
          n.subject,
          n.message,
          JSON.stringify(n.detail ?? {}),
          n.key,
          n.at,
        ],
      );
      if (!made) return null;
      for (const uid of to)
        await tx.query(
          "INSERT INTO security_notice_recipients (notice_id, user_id, email) VALUES ($1,$2,'pending')",
          [id, uid],
        );
      // Nobody to tell is itself a security failure: it is logged as one and goes out with the security-log export.
      return this.audit.appendIn(tx, {
        actorId: "system",
        actorRoles: ["service"],
        action: "security.notice",
        resourceType: "user",
        resourceId: n.subject ?? undefined,
        outcome: to.length ? "success" : "failure",
        detail: {
          kind: n.kind,
          signal: n.signal,
          told: to.length,
          ...(to.length ? {} : { why: "nobody holds a notice role" }),
        },
      });
    });
    if (!notify) return false;
    notify();
    for (const uid of to)
      await this.db.query(
        "UPDATE security_notice_recipients SET email=$3 WHERE notice_id=$1 AND user_id=$2",
        [id, uid, await this.email(uid, `Security notice: ${n.message}`)],
      );
    return true;
  }

  /** Emails carry the notice text only: a staff name and what happened, never case data. */
  private async email(
    userId: string,
    body: string,
  ): Promise<"sent" | "failed" | "not_configured"> {
    const provider = this.cfg.messageProvider;
    if (!provider) return "not_configured";
    const u = await one<{ email: string }>(
      this.db,
      "SELECT email FROM users WHERE id=$1 AND status='active'",
      [userId],
    );
    if (!u) return "failed";
    try {
      await resolveProvider(provider).send({
        to: u.email,
        subject: SECURITY_NOTICE_SUBJECT,
        body,
        language: "en",
        channel: "email",
      });
      return "sent";
    } catch {
      return "failed";
    }
  }
  private async emailPerson(to: string, body: string) {
    const provider = this.cfg.messageProvider;
    if (!provider) return;
    try {
      await resolveProvider(provider).send({
        to,
        subject: SECURITY_NOTICE_SUBJECT,
        body,
        language: "en",
        channel: "email",
      });
    } catch {
      /* the notice also waits in the app */
    }
  }

  // ---------- AC-2(3)(d): inactivity ----------

  /** Whether the account holds a role in accountManagement.privilegedRoles, which comes back on only through an approved role request (gate HG-14). */
  private async holdsPrivileged(userId: string): Promise<boolean> {
    return !!(await one(
      this.db,
      "SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id = ANY($2)",
      [userId, this.am.privilegedRoles],
    ));
  }

  /** The inactivity clock never starts before the first run, so switching this on never switches off old accounts without warning first. */
  private async clockStart(now: Date): Promise<Date> {
    let start = await this.getState("inactivity_start");
    if (!start)
      await this.setState("inactivity_start", (start = now.toISOString()));
    return new Date(start);
  }

  async inactivity(now: Date): Promise<{ warned: number; disabled: number }> {
    const { disableAfterDays: limit, warnDaysBefore } = this.am.inactivity;
    const start = await this.clockStart(now);
    const rows = await q<{ id: string; email: string; since: Date }>(
      this.db,
      `SELECT id, email, COALESCE(last_active_at, created_at) AS since FROM users
        WHERE agency_id=$1 AND status='active' AND kind='human' AND lower(email) <> lower($2)`,
      [this.cfg.agencyId, this.cfg.breakGlass?.email ?? ""],
    );
    let warned = 0,
      disabled = 0;
    const warningsToInsert = [];
    for (const u of rows) {
      const since = new Date(
        Math.max(new Date(u.since).getTime(), start.getTime()),
      );
      const idle = Math.floor((now.getTime() - since.getTime()) / DAY);
      if (idle >= limit) {
        if (
          await this.auth.disableAccount(u.id, {
            actorId: "system",
            reason: `Not used for ${idle} days (limit ${limit})`,
          })
        ) {
          disabled++;
          await this.emailPerson(
            u.email,
            (await this.holdsPrivileged(u.id))
              ? `Your QC account was turned off because it was not used for ${limit} days. It has a privileged role, so to use it again an administrator sends a role request and ${this.auth.deciderWords()} approves it.`
              : `Your QC account was turned off because it was not used for ${limit} days. To use it again, ask your supervisor to have it turned back on.`,
          );
        }
        continue;
      }
      for (const before of warnDaysBefore) {
        if (idle < limit - before) continue;
        const left = limit - idle;
        const message = `Your account has not been used for ${idle} days. Sign in within ${left} day${left === 1 ? "" : "s"} or it will be turned off.`;
        warningsToInsert.push({
          id: randomUUID(),
          agencyId: this.cfg.agencyId,
          userId: u.id,
          message,
          dedupeKey: `inactivity:${u.id}:${since.toISOString()}:${before}`,
          idle,
          left,
          email: u.email,
        });
      }
    }

    if (warningsToInsert.length > 0) {
      const BATCH_SIZE = 1000;
      for (let i = 0; i < warningsToInsert.length; i += BATCH_SIZE) {
        const batch = warningsToInsert.slice(i, i + BATCH_SIZE);
        const values = [];
        const params = [];
        let pIdx = 1;
        for (const w of batch) {
          values.push(
            `($${pIdx++}, $${pIdx++}, $${pIdx++}, 'inactivity_warning', $${pIdx++}, $${pIdx++})`,
          );
          params.push(w.id, w.agencyId, w.userId, w.message, w.dedupeKey);
        }

        const r = await this.db.query<{ dedupe_key: string }>(
          `INSERT INTO account_notices (id, agency_id, user_id, kind, message, dedupe_key) VALUES ${values.join(",")} ON CONFLICT (agency_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING dedupe_key`,
          params,
        );

        if (r.rows.length) {
          const insertedDedupes = new Set(r.rows.map((row) => row.dedupe_key));
          for (const w of batch) {
            if (insertedDedupes.has(w.dedupeKey)) {
              warned++;
              await this.emailPerson(w.email, w.message);
              await this.audit.append({
                actorId: "system",
                actorRoles: ["service"],
                action: "user.inactivity_warning",
                resourceType: "user",
                resourceId: w.userId,
                outcome: "success",
                detail: { idleDays: w.idle, daysLeft: w.left },
              });
            }
          }
        }
      }
    }
    return { warned, disabled };
  }

  /** Service accounts' API keys unused for as many days are revoked (AC-2(3)(d) for non-user accounts, whose period the provider sets). */
  async unusedKeys(now: Date): Promise<number> {
    const limit = this.am.inactivity.disableAfterDays;
    const start = await this.clockStart(now);
    const keys = await q<{
      id: string;
      user_id: string;
      label: string | null;
      since: Date;
    }>(
      this.db,
      `SELECT k.id, k.user_id, k.label, COALESCE(k.last_used_at, k.created_at) AS since FROM api_keys k JOIN users u ON u.id=k.user_id
        WHERE u.agency_id=$1 AND k.revoked_at IS NULL`,
      [this.cfg.agencyId],
    );
    let n = 0;
    for (const k of keys) {
      const idle = Math.floor(
        (now.getTime() -
          Math.max(new Date(k.since).getTime(), start.getTime())) /
          DAY,
      );
      if (idle < limit) continue;
      const notify = await this.db.transaction(async (tx) => {
        const hit = await one(
          tx,
          "UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND revoked_at IS NULL RETURNING id",
          [k.id],
        );
        if (!hit) return null;
        return this.audit.appendIn(tx, {
          actorId: "system",
          actorRoles: ["service"],
          action: "apikey.revoke",
          resourceType: "user",
          resourceId: k.user_id,
          outcome: "success",
          detail: { key: k.id, reason: `Not used for ${idle} days` },
        });
      });
      if (!notify) continue;
      notify();
      n++;
      await this.tell({
        kind: "inactivity",
        signal: "key_revoked",
        subject: k.user_id,
        at: now,
        key: `key:${k.id}:revoked`,
        message: `An API key for ${await this.nameOf(k.user_id)} (${k.label ?? "no label"}) was revoked because it was not used for ${idle} days.`,
      });
    }
    return n;
  }

  // ---------- sign-ins: new network or browser, outside work hours ----------

  private keyed(kind: string, value: string) {
    return createHmac("sha256", this.key)
      .update(`${this.cfg.agencyId}|${kind}|${value}`)
      .digest("hex")
      .slice(0, 40);
  }
  private inHours(d: Date): boolean {
    const w = this.am.workHours;
    const p = localParts(d, w.timeZone);
    return w.days.includes(p.weekday) && p.hhmm >= w.start && p.hhmm < w.end;
  }

  async scanSignIns(now: Date): Promise<void> {
    const from =
      (await this.getState("signin_cursor")) ??
      new Date(now.getTime() - 8 * 3600_000).toISOString();
    // Sign-in times come from two clocks (the server's and the database's) and can commit late, so each run re-reads 15 minutes
    // before its cursor. Re-reading is harmless: the profile update and every notice key are idempotent.
    const rows = await q<{
      user_id: string;
      ip: string | null;
      ua: string | null;
      mfa_at: Date;
    }>(
      this.db,
      `SELECT s.user_id, s.ip, s.ua, s.mfa_at FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE u.agency_id=$1 AND s.stage='full' AND s.mfa_at > $2 AND s.mfa_at <= $3 ORDER BY s.mfa_at LIMIT 5000`,
      [
        this.cfg.agencyId,
        new Date(new Date(from).getTime() - 15 * 60_000).toISOString(),
        now.toISOString(),
      ],
    );
    if (!rows.length) return this.setState("signin_cursor", from);
    const privileged = await this.privilegedIds();
    for (const s of rows) {
      const at = new Date(s.mfa_at);
      if (!privileged.has(s.user_id)) continue;
      for (const [kind, value] of [
        ["network", networkOf(s.ip)],
        ["device", deviceOf(s.ua)],
      ] as const) {
        if (!value) continue;
        const hash = this.keyed(kind, value);
        const known = await q<{ value_hash: string; last_seen: Date }>(
          this.db,
          "SELECT value_hash, last_seen FROM sign_in_profiles WHERE agency_id=$1 AND user_id=$2 AND kind=$3",
          [this.cfg.agencyId, s.user_id, kind],
        );
        const seen = known.find((k) => k.value_hash === hash);
        const recent =
          seen &&
          Math.abs(at.getTime() - new Date(seen.last_seen).getTime()) <=
            this.am.newNetworkDays * DAY;
        // The first sign-in ever has nothing to compare with, so only later ones can be new.
        if (known.length && !recent)
          await this.tell({
            kind: "unusual_use",
            signal: kind === "network" ? "new_network" : "new_device",
            subject: s.user_id,
            at,
            key: `${kind}:${s.user_id}:${hash}:${todayYmd(this.am.workHours.timeZone, at)}`,
            message:
              kind === "network"
                ? `${await this.nameOf(s.user_id)} signed in to a privileged account from a network not seen for them in the last ${this.am.newNetworkDays} days.`
                : `${await this.nameOf(s.user_id)} signed in to a privileged account from a browser or device (${value}) not seen for them in the last ${this.am.newNetworkDays} days.`,
            detail: kind === "device" ? { device: value } : {},
          });
        await this.db.query(
          `INSERT INTO sign_in_profiles (agency_id, user_id, kind, value_hash, first_seen, last_seen) VALUES ($1,$2,$3,$4,$5,$5)
           ON CONFLICT (agency_id, user_id, kind, value_hash) DO UPDATE SET last_seen=GREATEST(sign_in_profiles.last_seen, EXCLUDED.last_seen)`,
          [this.cfg.agencyId, s.user_id, kind, hash, at],
        );
      }
      if (!this.inHours(at)) await this.offHours(s.user_id, at);
    }
    const last = new Date(rows[rows.length - 1].mfa_at).toISOString();
    await this.setState("signin_cursor", last > from ? last : from);
  }
  private async offHours(userId: string, at: Date) {
    // Service accounts run on schedules at any hour, so work hours apply to people only.
    if (
      (
        await one<{ kind: string }>(
          this.db,
          "SELECT kind FROM users WHERE id=$1",
          [userId],
        )
      )?.kind !== "human"
    )
      return;
    const w = this.am.workHours;
    const p = localParts(at, w.timeZone);
    await this.tell({
      kind: "unusual_use",
      signal: "off_hours",
      subject: userId,
      at,
      key: `off_hours:${userId}:${p.date}`,
      message: `${await this.nameOf(userId)} used a privileged account outside work hours (${p.date} ${p.hhmm}, ${w.timeZone}).`,
    });
  }

  // ---------- the audit log: account changes and the other signals ----------

  async scanAudit(now: Date): Promise<void> {
    let cursor: string | null = await this.getState("audit_cursor");
    if (cursor === null) {
      // First run: look back 8 hours, the AC-2(h) window, rather than through all history.
      const r = await one<{ seq: string }>(
        this.db,
        "SELECT COALESCE(MIN(seq)-1, (SELECT COALESCE(MAX(seq),0) FROM audit_log WHERE agency_id=$1)) AS seq FROM audit_log WHERE agency_id=$1 AND ts > $2",
        [this.cfg.agencyId, new Date(now.getTime() - 8 * 3600_000)],
      );
      cursor = String(r?.seq ?? 0);
    }
    const privileged = await this.privilegedIds();
    // Audit entries are numbered inside the audit lock, so numbers commit in order and a cursor on them misses nothing.
    // Up to 50 batches a run (250,000 entries); anything left is reported as a lag, and the next run carries on.
    for (let batch = 0; batch < 50; batch++) {
      const rows: AuditEventRow[] = await q<AuditEventRow>(
        this.db,
        "SELECT seq, ts, actor_id, action, resource_id, outcome, detail FROM audit_log WHERE agency_id=$1 AND seq > $2 ORDER BY seq LIMIT 5000",
        [this.cfg.agencyId, cursor],
      );
      if (!rows.length) break;
      await this.auditBatch(rows, privileged);
      cursor = String(rows[rows.length - 1].seq);
      await this.setState("audit_cursor", cursor);
    }
    await this.setState("audit_cursor", cursor);
    const behind = await one<{ ts: string | null }>(
      this.db,
      "SELECT min(ts) AS ts FROM audit_log WHERE agency_id=$1 AND seq > $2",
      [this.cfg.agencyId, cursor],
    );
    if (behind?.ts && now.getTime() - new Date(behind.ts).getTime() > 3600_000)
      await this.audit.append({
        actorId: "system",
        actorRoles: ["service"],
        action: "security.watch_lag",
        outcome: "failure",
        detail: { oldestUnreadAt: new Date(behind.ts).toISOString() },
      });
  }

  private async auditBatch(
    rows: AuditEventRow[],
    privileged: Set<string>,
  ): Promise<void> {
    const privRoles = new Set(this.am.privilegedRoles);
    const win = this.am.refusals.windowMinutes * 60_000;
    const counted = new Set<string>();
    for (const r of rows) {
      const at = new Date(r.ts);
      const d = parse(r.detail);
      const ok = r.outcome === "success";
      // AC-2(h): account changes, for every account.
      if (r.action === "user.disable" && ok && r.resource_id)
        await this.tell({
          kind: "account_change",
          signal: "disabled",
          subject: r.resource_id,
          at,
          key: `audit:${r.seq}`,
          message: `${await this.nameOf(r.resource_id)}'s account was turned off${d.reason ? `. Reason: ${d.reason}` : d.via === "scim" ? " by the agency's sign-in system" : ""}.${d.lastDecider ? ` Nobody active is ${this.auth.deciderWords()} now, so nobody can approve privileged role requests. Ask the team that runs the server to run npm run admin:create with the new person's email after --email, their full name after --name, and --security-manager (docs/AUTH_DESIGN.md, "The first security manager").` : ""}`,
          detail: { reason: d.reason ?? d.via ?? null },
        });
      if (r.action === "user.roles" && ok && r.resource_id && d.removed?.length)
        await this.tell({
          kind: "account_change",
          signal: "roles_removed",
          subject: r.resource_id,
          at,
          key: `audit:${r.seq}:removed`,
          message: `${await this.nameOf(r.resource_id)} no longer has these roles: ${this.roleNames(d.removed)}.`,
          detail: { removed: d.removed },
        });
      // A security manager removed a person's passkeys and app so they can register a new one (gate HG-13).
      if (r.action === "auth.mfa.reset" && ok && r.resource_id)
        await this.tell({
          kind: "account_change",
          signal: "sign_in_reset",
          subject: r.resource_id,
          at,
          key: `audit:${r.seq}`,
          message: `${await this.nameOf(r.resource_id)}'s sign-in was reset by ${await this.nameOf(r.actor_id)}. They must register a new passkey or security key. Reason: ${d.reason ?? "none given"}.`,
          detail: { reason: d.reason ?? null },
        });
      if (r.action === "user.update" && ok && r.resource_id && d.fields) {
        const moved = d.fields.filter((f) =>
          /office|manager|department|staff/i.test(f),
        );
        if (moved.length)
          await this.tell({
            kind: "account_change",
            signal: "transferred",
            subject: r.resource_id,
            at,
            key: `audit:${r.seq}`,
            message: `${await this.nameOf(r.resource_id)}'s ${moved.join(", ")} changed in the agency's sign-in system. Check that their access still fits the new job.`,
            detail: { fields: moved },
          });
      }
      // AC-2(12): a privileged role given to anyone, at creation or later.
      const gained =
        r.action === "user.roles"
          ? d.added
          : r.action === "user.create"
            ? d.roles
            : undefined;
      if (ok && r.resource_id && gained?.some((x) => privRoles.has(x))) {
        const roles = gained.filter((x) => privRoles.has(x));
        await this.tell({
          kind: "unusual_use",
          signal: "privileged_role_granted",
          subject: r.resource_id,
          at,
          key: `audit:${r.seq}:granted`,
          message:
            r.action === "user.create"
              ? `A new account for ${await this.nameOf(r.resource_id)} was made with a privileged role: ${this.roleNames(roles)}.`
              : `${await this.nameOf(r.resource_id)} was given a privileged role: ${this.roleNames(roles)}.`,
          detail: { roles },
        });
      }
      if (r.action === "breakglass.enable" && ok)
        await this.tell({
          kind: "unusual_use",
          signal: "break_glass_enabled",
          subject: null,
          at,
          key: `audit:${r.seq}`,
          message: `The emergency (break-glass) account was switched on${d.expiresAt ? ` until ${d.expiresAt.slice(0, 16).replace("T", " ")} UTC` : ""}.`,
        });
      if (r.action === "breakglass.use") {
        const bg = await one<{ id: string }>(
          this.db,
          "SELECT id FROM users WHERE agency_id=$1 AND lower(email)=lower($2)",
          [this.cfg.agencyId, this.cfg.breakGlass?.email ?? ""],
        );
        await this.tell({
          kind: "unusual_use",
          signal: "break_glass_used",
          subject: bg?.id ?? null,
          at,
          key: `audit:${r.seq}`,
          message: "The emergency (break-glass) account was used to sign in.",
        });
      }
      const actor: string | null =
        r.actor_id && r.actor_id !== "system" && r.actor_id !== "scim"
          ? r.actor_id
          : null;
      if (!actor || !privileged.has(actor)) continue;
      // From here on: signals about privileged accounts only.
      if (ok && r.action === "auth.mfa.enroll")
        await this.tell({
          kind: "unusual_use",
          signal: "authenticator_added",
          subject: actor,
          at,
          key: `audit:${r.seq}`,
          message: `${await this.nameOf(actor)} added a sign-in method (${d.method ?? "authenticator"}) to a privileged account.`,
        });
      if (
        (r.action === "auth.login" || r.action.startsWith("auth.mfa.")) &&
        !ok &&
        (d.locked === true || d.why === "locked")
      )
        await this.tell({
          kind: "unusual_use",
          signal: "locked_out",
          subject: actor,
          at,
          key: `locked:${actor}:${at.toISOString().slice(0, 13)}`,
          message: `${await this.nameOf(actor)}'s privileged account was locked after failed sign-ins.`,
        });
      if (ok && !r.action.startsWith("auth.") && !this.inHours(at))
        await this.offHours(actor, at);
      if (r.outcome === "deny" || r.outcome === "failure") {
        const bucket = Math.floor(at.getTime() / win);
        if (counted.has(`${actor}:${bucket}`)) continue;
        const n = await one<{ n: number }>(
          this.db,
          "SELECT count(*)::int AS n FROM audit_log WHERE agency_id=$1 AND actor_id=$2 AND outcome IN ('deny','failure') AND ts > $3 AND ts <= $4",
          [this.cfg.agencyId, actor, new Date(at.getTime() - win), at],
        );
        if ((n?.n ?? 0) >= this.am.refusals.count) {
          counted.add(`${actor}:${bucket}`);
          await this.tell({
            kind: "unusual_use",
            signal: "repeated_refusals",
            subject: actor,
            at,
            key: `refusals:${actor}:${bucket}`,
            message: `${await this.nameOf(actor)} was refused ${n!.n} times in ${this.am.refusals.windowMinutes} minutes on a privileged account.`,
            detail: { count: n!.n },
          });
        }
      }
    }
  }

  // ---------- bulk reads ----------

  async bulkReads(now: Date): Promise<void> {
    const { factor, minimum, baselineDays } = this.am.bulk;
    // Hourly is enough for a daily count, and keeps the 30-day read off most runs.
    const last = await this.getState("bulk_last");
    if (
      last &&
      now.getTime() >= new Date(last).getTime() &&
      now.getTime() - new Date(last).getTime() < 3600_000
    )
      return;
    await this.setState("bulk_last", now.toISOString());
    const tz = this.am.workHours.timeZone;
    const ids = [...(await this.privilegedIds())];
    if (!ids.length) return;
    const rows = await q<{ actor_id: string; ts: Date }>(
      this.db,
      "SELECT actor_id, ts FROM audit_log WHERE agency_id=$1 AND actor_id = ANY($2) AND outcome='success' AND ts > $3 AND action ~ $4",
      [
        this.cfg.agencyId,
        ids,
        new Date(now.getTime() - (baselineDays + 2) * DAY),
        READ_ACTION.source,
      ],
    );
    const today = localParts(now, tz).date;
    const per = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const day = localParts(new Date(r.ts), tz).date;
      const m = per.get(r.actor_id) ?? new Map<string, number>();
      m.set(day, (m.get(day) ?? 0) + 1);
      per.set(r.actor_id, m);
    }
    for (const [uid, days] of per) {
      const n = days.get(today) ?? 0;
      if (n < minimum) continue;
      // Days with no reads count as zero, so a person who rarely reads has a low usual day.
      const past: number[] = [];
      for (let i = 1; i <= baselineDays; i++)
        past.push(
          days.get(localParts(new Date(now.getTime() - i * DAY), tz).date) ?? 0,
        );
      const usual = median(past);
      if (n >= Math.max(minimum, factor * usual))
        await this.tell({
          kind: "unusual_use",
          signal: "bulk_reads",
          subject: uid,
          at: now,
          key: `bulk:${uid}:${today}`,
          message: `${await this.nameOf(uid)} read or exported ${n} records today on a privileged account. Their usual day is ${usual}.`,
          detail: { count: n, usual },
        });
    }
  }

  // ---------- AC-2(j): access reviews ----------

  async reviews(now: Date): Promise<void> {
    const { privilegedMonths, otherMonths, daysToComplete } = this.am.reviews;
    const privileged = await this.privilegedIds();
    for (const [scope, months] of [
      ["privileged", privilegedMonths],
      ["standard", otherMonths],
    ] as const) {
      const last = await one<{
        id: string;
        agency_id: string;
        scope: "privileged" | "standard";
        opened_at: Date;
        due_at: Date;
        completed_at: Date | null;
      }>(
        this.db,
        "SELECT * FROM access_reviews WHERE agency_id=$1 AND scope=$2 ORDER BY opened_at DESC LIMIT 1",
        [this.cfg.agencyId, scope],
      );
      const next = last
        ? new Date(
            new Date(last.opened_at).setUTCMonth(
              new Date(last.opened_at).getUTCMonth() + months,
            ),
          )
        : now;
      if (next > now) continue;
      const id = randomUUID();
      const due = new Date(now.getTime() + daysToComplete * DAY);
      const accounts = await q<{
        id: string;
        last_active_at: Date | null;
        roles: string;
      }>(
        this.db,
        `SELECT u.id, u.last_active_at, COALESCE((SELECT string_agg(role_id, ',' ORDER BY role_id) FROM user_roles WHERE user_id=u.id), '') AS roles
           FROM users u WHERE u.agency_id=$1 AND u.status='active'`,
        [this.cfg.agencyId],
      );
      const items = accounts.filter(
        (a) => privileged.has(a.id) === (scope === "privileged"),
      );
      const notify = await this.db.transaction(async (tx) => {
        await tx.query(
          "INSERT INTO access_reviews (id, agency_id, scope, opened_at, due_at, completed_at) VALUES ($1,$2,$3,$4,$5,$6)",
          [id, this.cfg.agencyId, scope, now, due, items.length ? null : now],
        );
        for (const a of items)
          await tx.query(
            "INSERT INTO access_review_items (review_id, user_id, roles, privileged, last_active_at) VALUES ($1,$2,$3,$4,$5)",
            [id, a.id, a.roles, scope === "privileged", a.last_active_at],
          );
        return this.audit.appendIn(tx, {
          actorId: "system",
          actorRoles: ["service"],
          action: "access_review.open",
          resourceType: "access_review",
          resourceId: id,
          outcome: "success",
          detail: { scope, accounts: items.length },
        });
      });
      notify();
      if (items.length)
        await this.tell({
          kind: "access_review",
          signal: "review_opened",
          subject: null,
          at: now,
          key: `review:${id}:opened`,
          message: `A ${scope === "privileged" ? "privileged" : "yearly"} access review of ${items.length} account${items.length === 1 ? "" : "s"} is open. Finish it by ${todayYmd(this.am.workHours.timeZone, due)}.`,
        });
    }
    const late = await q<{
      id: string;
      scope: "privileged" | "standard";
      due_at: Date;
    }>(
      this.db,
      "SELECT id, scope, due_at FROM access_reviews WHERE agency_id=$1 AND completed_at IS NULL AND due_at < $2",
      [this.cfg.agencyId, now],
    );
    for (const r of late)
      await this.tell({
        kind: "access_review",
        signal: "review_overdue",
        subject: null,
        at: now,
        key: `review:${r.id}:overdue`,
        message: `The ${r.scope === "privileged" ? "privileged" : "yearly"} access review was due on ${todayYmd(this.am.workHours.timeZone, new Date(r.due_at))} and is not finished.`,
      });
  }

  // ---------- screens ----------

  private can(p: Principal, perm: string) {
    return p.kind === "human" && this.auth.policy.has(p, perm);
  }
  private async deny(
    p: Principal,
    action: string,
    why = "not permitted",
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      outcome: "deny",
      detail: { why },
    });
    throw new DomainError("forbidden", "Not permitted", 403);
  }

  /** Notices for the security role, newest first. A person never sees notices about themselves here. */
  async notices(p: Principal, open: boolean) {
    if (!this.can(p, "access:notices"))
      return this.deny(p, "security.notice.list");
    return q<{
      id: string;
      kind: "account_change" | "unusual_use" | "inactivity" | "access_review";
      signal: string;
      message: string;
      happenedAt: Date;
      createdAt: Date;
      acknowledgedAt: Date | null;
      acknowledgedBy: string | null;
      subject: string | null;
      told: number;
    }>(
      this.db,
      `SELECT n.id, n.kind, n.signal, n.message, n.happened_at AS "happenedAt", n.created_at AS "createdAt", n.acknowledged_at AS "acknowledgedAt",
              a.display_name AS "acknowledgedBy", s.display_name AS "subject",
              (SELECT count(*)::int FROM security_notice_recipients r WHERE r.notice_id=n.id) AS "told"
         FROM security_notices n LEFT JOIN users a ON a.id=n.acknowledged_by LEFT JOIN users s ON s.id=n.subject_user_id
        WHERE n.agency_id=$1 AND ($4::boolean OR n.subject_user_id IS NULL OR n.subject_user_id <> $2) AND ($3::boolean = false OR n.acknowledged_at IS NULL)
        ORDER BY n.created_at DESC LIMIT 500`,
      [this.cfg.agencyId, p.id, open, this.auth.policy.isSoftwareOwner(p)],
    );
  }
  async acknowledge(p: Principal, id: string) {
    if (!this.can(p, "access:review"))
      return this.deny(p, "security.notice.acknowledge");
    const n = await one<{ subject_user_id: string | null }>(
      this.db,
      "SELECT subject_user_id FROM security_notices WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!n) throw new DomainError("not_found", "Notice not found", 404);
    if (n.subject_user_id === p.id && !this.auth.policy.soloOwner(p))
      return this.deny(
        p,
        "security.notice.acknowledge",
        "notice about the caller",
      );
    await this.db.query(
      "UPDATE security_notices SET acknowledged_at=now(), acknowledged_by=$2 WHERE id=$1 AND acknowledged_at IS NULL",
      [id, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "security.notice.acknowledge",
      resourceType: "security_notice",
      resourceId: id,
      outcome: "success",
    });
  }

  async reviewList(p: Principal) {
    if (!this.can(p, "access:notices"))
      return this.deny(p, "access_review.list");
    return q<{
      id: string;
      scope: "privileged" | "standard";
      openedAt: Date;
      dueAt: Date;
      completedAt: Date | null;
      accounts: number;
      decided: number;
      removed: number;
    }>(
      this.db,
      `SELECT r.id, r.scope, r.opened_at AS "openedAt", r.due_at AS "dueAt", r.completed_at AS "completedAt",
              (SELECT count(*)::int FROM access_review_items i WHERE i.review_id=r.id) AS "accounts",
              (SELECT count(*)::int FROM access_review_items i WHERE i.review_id=r.id AND i.decision IS NOT NULL) AS "decided",
              (SELECT count(*)::int FROM access_review_items i WHERE i.review_id=r.id AND i.decision='remove') AS "removed"
         FROM access_reviews r WHERE r.agency_id=$1 ORDER BY r.opened_at DESC LIMIT 40`,
      [this.cfg.agencyId],
    );
  }
  async reviewItems(p: Principal, reviewId: string) {
    if (!this.can(p, "access:notices"))
      return this.deny(p, "access_review.read");
    const r = await one<{ id: string }>(
      this.db,
      "SELECT id FROM access_reviews WHERE id=$1 AND agency_id=$2",
      [reviewId, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Review not found", 404);
    return q<{
      userId: string;
      name: string;
      email: string;
      kind: "human" | "service";
      status: "active" | "disabled" | "pending";
      office: string | null;
      roles: string;
      privileged: boolean;
      lastActiveAt: Date | null;
      decision: "keep" | "remove" | null;
      decidedBy: string | null;
      decidedAt: Date | null;
      note: string | null;
      self: boolean | null;
    }>(
      this.db,
      `SELECT i.user_id AS "userId", u.display_name AS "name", u.email, u.kind, u.status, u.office, i.roles, i.privileged, u.last_active_at AS "lastActiveAt",
              i.decision, d.display_name AS "decidedBy", i.decided_at AS "decidedAt", i.note, (i.user_id = $2) AS "self"
         FROM access_review_items i JOIN users u ON u.id=i.user_id LEFT JOIN users d ON d.id=i.decided_by
        WHERE i.review_id=$1 ORDER BY i.decision NULLS FIRST, u.display_name`,
      [reviewId, p.id],
    );
  }

  /**
   * Keep or remove one account. Remove switches it off now, with the review as the reason, and needs a fresh second-factor check.
   * Nobody decides on their own account, and a removal that would leave fewer than two people to receive security notices is refused.
   */
  async decide(
    p: Principal,
    reviewId: string,
    userId: string,
    decision: "keep" | "remove",
    note?: string,
  ) {
    if (!this.can(p, "access:review"))
      return this.deny(p, "access_review.decide");
    if (userId === p.id && !this.auth.policy.soloOwner(p)) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "access_review.decide",
        resourceType: "user",
        resourceId: userId,
        outcome: "deny",
        detail: { why: "own account" },
      });
      throw new DomainError(
        "self",
        "Someone else must review your own access",
        403,
      );
    }
    if (decision === "remove") {
      if (!this.auth.policy.hasFreshStepUp(p)) {
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "access_review.decide",
          resourceType: "user",
          resourceId: userId,
          outcome: "deny",
          detail: { why: "step-up needed" },
        });
        throw new DomainError(
          "step_up_required",
          "Confirm it is you before removing access",
          401,
        );
      }
      if (
        (await this.auth.watchersLeftWithout(userId)) < 2 &&
        (await this.isWatcher(userId))
      ) {
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "access_review.decide",
          resourceType: "user",
          resourceId: userId,
          outcome: "deny",
          detail: { why: "too few left to receive security notices" },
        });
        throw new DomainError(
          "last_watchers",
          "Removing this account would leave fewer than two people to receive security notices. Give another person the security manager or security auditor role first.",
          409,
        );
      }
    }
    const r = await one<{ completed_at: Date | null }>(
      this.db,
      "SELECT completed_at FROM access_reviews WHERE id=$1 AND agency_id=$2",
      [reviewId, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Review not found", 404);
    if (r.completed_at)
      throw new DomainError("closed", "This review is finished", 409);
    const hit = await one<{ user_id: string }>(
      this.db,
      "UPDATE access_review_items SET decision=$3, decided_by=$4, decided_at=now(), note=$5, solo_owner_approval=$6 WHERE review_id=$1 AND user_id=$2 AND decision IS NULL RETURNING user_id",
      [
        reviewId,
        userId,
        decision,
        p.id,
        note ?? null,
        userId === p.id && this.auth.policy.soloOwner(p),
      ],
    );
    if (!hit)
      throw new DomainError(
        "decided",
        "This account is already decided in this review",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "access_review.decide",
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: {
        review: reviewId,
        decision,
        soloOwnerApproval: userId === p.id && this.auth.policy.soloOwner(p),
      },
    });
    if (decision === "remove")
      await this.auth.disableAccount(userId, {
        actorId: p.id,
        reason: `Access review: ${note ?? "access no longer needed"}`,
      });
    const left = await one<{ n: number }>(
      this.db,
      "SELECT count(*)::int AS n FROM access_review_items WHERE review_id=$1 AND decision IS NULL",
      [reviewId],
    );
    if ((left?.n ?? 1) === 0) {
      await this.db.query(
        "UPDATE access_reviews SET completed_at=now() WHERE id=$1 AND completed_at IS NULL",
        [reviewId],
      );
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "access_review.complete",
        resourceType: "access_review",
        resourceId: reviewId,
        outcome: "success",
      });
    }
  }
  private async isWatcher(userId: string): Promise<boolean> {
    const roles = [...this.am.notifyRoles, ...this.am.fallbackRoles];
    return !!(await one(
      this.db,
      "SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id = ANY($2)",
      [userId, roles],
    ));
  }
}
