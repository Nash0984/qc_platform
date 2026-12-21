// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Governed settings for the extra check list: whether it is on, which delivered rule list it uses and which rule roles are active. A change that turns the screen on must rest on passing evidence. A change is proposed by the administrator, approved by the State QC Director (gate HG-10, fresh second factor, never on their own proposal), versioned, and refused if the active settings moved since it was proposed. Each published FNS 380-1 element list has the same approval on its own, with its own versions (element_code), separate from the work list. One QC Director can switch the screen, or one element's list, off at once with a reason (emergency off); switching it back on takes the full path. With no approved settings the screen is off.
 * @module domain/second_look_settings
 * @see docs/SECOND_LOOK_DESIGN.md; HG-10; SOD-5; 7 CFR 275.11 to 275.12
 * @remarks
 * Turning the screen on, or changing a list that is already on, needs stored evidence (back-test, hold-out, fairness) that passes every promotion gate, checked when proposed and again at approval, with the approver a different person from both the proposer and the person who prepared the evidence. Turning the screen off needs no evidence. The chosen list and, for a learned list, its model card and scoring code are checked against the manifest digests and the running code when proposed and again at approval; a mismatch refuses the change and says to publish the list again. A change that names evidence is refused, at proposal and at approval, when the list's digest is not the one the evidence scored (`rules_sha256`), or the running scoring code is not the code that scored it (`code_sha256`).
 * Turning a list on also needs an open record in the model source register (domain/model_sources) for the source the delivery folder's manifest names, checked when proposed and again at approval.
 * Data handled: a list file name, rule roles, reasons and user ids; no case or personal data. Every step is audited.
 * Access: `second_look:configure` to propose or withdraw (the proposer only); `second_look:configure` or `second_look:read` to view; gate HG-10 to approve or reject.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { validateText as text } from "./validation.js";
import {
  loadDeliveredList,
  RuleListError,
  runningCodeSha256,
  SECOND_LOOK_DIR,
  type RuleList,
} from "./second_look_rules.js";
import {
  SecondLookEvidenceService,
  type EvidenceRecord,
} from "./second_look_evidence.js";
import { ModelSourceService } from "./model_sources.js";
import {
  isElementCode,
  loadElementLists,
  type DeliveredElementList,
} from "./second_look_elements.js";

export type RuleRoles = "core" | "core,buffer";
export interface SecondLookSettings {
  version: number;
  enabled: boolean;
  listFile: string;
  roles: ("core" | "buffer")[];
  rolesText: RuleRoles;
  /** The evidence the approval rested on; null when the screen is off. */
  evidenceId: string | null;
  /** The FNS 380-1 element this list is for; null for the work list. */
  elementCode: string | null;
}
export interface SettingsChange {
  id: string;
  version: number | null;
  baseVersion: number;
  enabled: boolean;
  listFile: string;
  roles: RuleRoles;
  reason: string;
  evidenceId: string | null;
  emergency: boolean;
  /** The element list this change is for; null for the work list. */
  elementCode: string | null;
  status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
  proposedBy: string;
  proposedByName: string | null;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}
interface SettingsRow {
  id: string;
  agency_id: string;
  element_code: string | null;
  version: number | null;
  base_version: number;
  enabled: boolean;
  list_file: string;
  roles: "core" | "core,buffer";
  reason: string;
  status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
  proposed_by: string;
  proposed_at: Date;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  evidence_id: string | null;
  emergency: boolean;
}
const toChange = (
  r: SettingsRow & { proposed_by_name?: string | null },
): SettingsChange => ({
  id: r.id,
  version: r.version,
  baseVersion: r.base_version,
  enabled: r.enabled,
  listFile: r.list_file,
  roles: r.roles,
  reason: r.reason,
  evidenceId: r.evidence_id ?? null,
  emergency: r.emergency,
  elementCode: r.element_code ?? null,
  status: r.status,
  proposedBy: r.proposed_by,
  proposedByName: r.proposed_by_name ?? null,
  proposedAt: new Date(r.proposed_at).toISOString(),
  decidedBy: r.decided_by,
  decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
  decisionNote: r.decision_note,
});

const toSettings = (r: SettingsRow): SecondLookSettings => ({
  version: r.version!,
  enabled: r.enabled,
  listFile: r.list_file,
  roles: r.roles.split(",") as ("core" | "buffer")[],
  rolesText: r.roles,
  evidenceId: r.evidence_id ?? null,
  elementCode: r.element_code ?? null,
});

/**
 * The element code a delivery folder's manifest gives a list file, or null for any other file (the work list).
 * Reads the manifest only; the list itself is checked where it is used.
 */
export function elementCodeOf(dir: string, listFile: string): string | null {
  try {
    const m = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as {
      elements?: Record<string, string>;
      elementCandidates?: Record<string, string>;
    };
    return (
      m.elementCandidates?.[listFile] ??
      Object.entries(m.elements ?? {}).find(([, f]) => f === listFile)?.[0] ??
      null
    );
  } catch {
    return null;
  }
}

export class SecondLookSettingsService {
  readonly policy: Policy;
  readonly evidence: SecondLookEvidenceService;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private dir: string = SECOND_LOOK_DIR,
  ) {
    this.policy = new Policy(cfg);
    this.evidence = new SecondLookEvidenceService(db, cfg, audit, dir);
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
      resourceType: "second_look_settings",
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
  /** The element code of an emergency switch-off: null for the work list, otherwise a code in the dictionary. */
  private elementScope(elementCode: unknown): string | null {
    if (elementCode === undefined || elementCode === null || elementCode === "")
      return null;
    if (!isElementCode(elementCode))
      throw new DomainError(
        "bad_settings",
        "That is not an FNS 380-1 element code",
        400,
      );
    return elementCode;
  }

  private async row(id: string) {
    const r = await one<SettingsRow>(
      this.db,
      "SELECT * FROM second_look_settings WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Change not found", 404);
    return r;
  }

  /**
   * The settings in force now for one list, or null when nothing has been approved for it: the screen is then off.
   * With no element code this is the work list; with one, that element's own list.
   */
  async current(
    elementCode: string | null = null,
  ): Promise<SecondLookSettings | null> {
    const r = await one<SettingsRow>(
      this.db,
      "SELECT * FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NOT DISTINCT FROM $2 ORDER BY version DESC LIMIT 1",
      [this.cfg.agencyId, elementCode],
    );
    return r ? toSettings(r) : null;
  }

  /** The settings in force for each element list that has an approved setting, keyed by element code. */
  async elements(): Promise<Record<string, SecondLookSettings>> {
    const rows = await q<SettingsRow>(
      this.db,
      "SELECT * FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NOT NULL ORDER BY element_code",
      [this.cfg.agencyId],
    );
    return Object.fromEntries(
      rows.map((r) => [r.element_code!, toSettings(r)]),
    );
  }

  /**
   * The published list for one element code, or null for the work list. Refuses a code that is not an FNS 380-1 element, and a list that has no entry in the manifest or fails its digest check.
   * `next` says what the person does then.
   */
  private elementList(
    elementCode: unknown,
    next: string,
    listFile?: string,
  ): DeliveredElementList | null {
    if (elementCode === undefined || elementCode === null || elementCode === "")
      return null;
    if (!isElementCode(elementCode))
      throw new DomainError(
        "bad_settings",
        "That is not an FNS 380-1 element code",
        400,
      );
    let lists: DeliveredElementList[];
    try {
      lists = loadElementLists(
        this.dir,
        listFile ? new Set([listFile]) : undefined,
      );
    } catch (e) {
      throw new DomainError(
        "bad_list",
        `The element rule lists cannot be used: ${e instanceof Error ? e.message : "the manifest is not readable"}. ${next}`,
        400,
      );
    }
    const el = lists.find(
      (l) => l.code === elementCode && (!listFile || l.file === listFile),
    );
    if (!el)
      throw new DomainError(
        "bad_list",
        `Element ${elementCode} has no published rule list. Publish its list first. ${next}`,
        400,
      );
    return el;
  }

  /** Refuses a list that is not a delivered list, whose file or model card does not match the digest in the manifest, or that was published by other scoring code. For an element, the list must be that element's own. `next` says what the person does then. */
  private checkList(
    listFile: string,
    next: string,
    el: DeliveredElementList | null,
  ): RuleList {
    if (el) {
      if (el.file !== listFile)
        throw new DomainError(
          "bad_list",
          `${JSON.stringify(listFile)} is not the rule list of element ${el.code}. ${next}`,
          400,
        );
      return el.list;
    }
    if (elementCodeOf(this.dir, listFile))
      throw new DomainError(
        "bad_list",
        "An element candidate must be proposed in its own element scope.",
        400,
      );
    try {
      return loadDeliveredList(this.dir, listFile);
    } catch (e) {
      throw new DomainError(
        "bad_list",
        `That rule list cannot be used: ${e instanceof RuleListError ? e.message : "it is not one of the delivered lists"}. ${next}`,
        400,
      );
    }
  }

  /**
   * Refuses to turn a list on when the delivery folder's manifest names a source (`source`) that has no open record in the model source register (X-3.5).
   * A folder whose manifest names no source holds only lists the agency learned from its own reviews, and needs no record.
   */
  private async checkSource(listFile: string, next: string): Promise<void> {
    let source: unknown;
    try {
      const manifest = JSON.parse(
        readFileSync(join(this.dir, "MANIFEST.json"), "utf8"),
      ) as {
        source?: unknown;
        learned?: Record<string, { source?: unknown }>;
      };
      // Learned candidates use the agency's own closed reviews, not the
      // delivery source for sibling lists in the same manifest.
      source = Object.hasOwn(manifest.learned ?? {}, listFile)
        ? manifest.learned?.[listFile]?.source
        : manifest.source;
    } catch {
      source = undefined;
    }
    if (source === undefined) return;
    if (
      typeof source !== "string" ||
      !(await new ModelSourceService(this.db, this.cfg, this.audit).isRecorded(
        source,
      ))
    )
      throw new DomainError(
        "source_not_recorded",
        `The rule lists come from ${JSON.stringify(source)}, which has no open record in the model source register. Record its license or written permission first. ${next}`,
        409,
      );
  }

  /**
   * Refuses evidence that scored other bytes than the list has now (the list was published again after the evidence was prepared),
   * or that was scored by other scoring code than the code running now (`code_sha256`). Both are `list_changed`: the approved model changed.
   */
  private checkScored(ev: EvidenceRecord, list: RuleList, next: string): void {
    if (ev.rulesSha256 !== list.fileSha256)
      throw new DomainError(
        "list_changed",
        `The rule list ${JSON.stringify(ev.listFile)} was published again after this evidence was prepared, so the evidence does not describe it. ${next}`,
        409,
      );
    if (ev.codeSha256 !== runningCodeSha256())
      throw new DomainError(
        "list_changed",
        `The scoring code changed after this evidence for ${JSON.stringify(ev.listFile)} was prepared, so the evidence does not describe the code running now. ${next}`,
        409,
      );
  }

  async propose(
    p: Principal,
    input: {
      enabled: boolean;
      listFile: string;
      roles?: string;
      reason: string;
      evidenceId?: string;
      elementCode?: string | null;
    },
  ): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:configure"))
      return this.deny(
        p,
        "second_look.settings.propose",
        undefined,
        "no permission to propose SNAP QC review-prioritization settings",
      );
    if (typeof input.enabled !== "boolean")
      throw new DomainError(
        "bad_settings",
        "Say whether SNAP QC review prioritization is on or off",
        400,
      );
    const el = this.elementList(
      input.elementCode,
      "Choose a published element list, or publish it again, then propose the change",
      input.listFile,
    );
    const roles = (input.roles ?? (el ? "core,buffer" : "core")) as RuleRoles;
    if (roles !== "core" && roles !== "core,buffer")
      throw new DomainError(
        "bad_settings",
        "Rule roles must be core, or core and buffer",
        400,
      );
    if (el && roles !== "core,buffer")
      throw new DomainError(
        "bad_settings",
        "An element list is approved with rule roles core and buffer, the roles its evidence is checked with",
        400,
      );
    if (el && input.listFile !== undefined && input.listFile !== el.file)
      throw new DomainError(
        "bad_list",
        `${JSON.stringify(input.listFile)} is not the rule list of element ${el.code}, which is ${JSON.stringify(el.file)}`,
        400,
      );
    const listFile = el ? el.file : String(input.listFile ?? "");
    if (
      !/^([A-Za-z0-9_.-]+budget(05|10)|learned_[a-z0-9_]+)\.csv$/.test(listFile)
    )
      throw new DomainError(
        "bad_list",
        "List file name must end in budget05.csv or budget10.csv, or be a learned list",
        400,
      );
    const list = this.checkList(
      listFile,
      "Choose a delivered list, or publish this one again, then propose the change",
      el,
    );
    const why = text(
      input.reason,
      10,
      "Say why the screen settings are changing (at least 10 characters)",
    );
    const scope = el?.code ?? null;
    const cur = await this.current(scope);
    const base = cur?.version ?? 0;
    let evidenceId: string | null = null;
    if (input.enabled) {
      if (!input.evidenceId)
        throw new DomainError(
          "evidence_required",
          "Turning SNAP QC review prioritization on needs evidence: run the back-test on labelled cases first and name it",
          400,
        );
      const ev = await this.evidence.assertFits(
        String(input.evidenceId),
        listFile,
        roles,
      );
      const failed = this.evidence
        .check(ev, "pending-approver", cur?.enabled === true)
        .gates.filter((g) => !g.pass);
      if (failed.length)
        throw new DomainError(
          "evidence_failing",
          `The evidence does not pass: ${failed.map((g) => `${g.id} (${g.detail})`).join("; ")}`,
          409,
        );
      this.checkScored(
        ev,
        list,
        "Prepare new evidence for the list as it is now, then propose the change",
      );
      evidenceId = ev.id;
      await this.checkSource(listFile, "Then propose the change");
    }
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO second_look_settings (id, agency_id, element_code, base_version, enabled, list_file, roles, reason, proposed_by, evidence_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.cfg.agencyId,
        scope,
        base,
        input.enabled,
        listFile,
        roles,
        why,
        p.id,
        evidenceId,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "second_look.settings.propose",
      resourceType: "second_look_settings",
      resourceId: id,
      outcome: "success",
      detail: {
        enabled: input.enabled,
        list: listFile,
        roles,
        baseVersion: base,
        evidenceId,
        element: scope,
      },
    });
    return { id };
  }

  async list(p: Principal): Promise<{
    current: SecondLookSettings | null;
    elements: Record<string, SecondLookSettings>;
    changes: SettingsChange[];
  }> {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "second_look:configure") ||
        this.policy.has(p, "second_look:read")
      )
    )
      return this.deny(
        p,
        "second_look.settings.read",
        undefined,
        "no permission to read extra check settings",
      );
    const rows = await q<SettingsRow & { proposed_by_name: string }>(
      this.db,
      "SELECT s.*, u.display_name AS proposed_by_name FROM second_look_settings s JOIN users u ON u.id=s.proposed_by AND u.agency_id=s.agency_id WHERE s.agency_id=$1 ORDER BY s.proposed_at DESC, s.id",
      [this.cfg.agencyId],
    );
    return {
      current: await this.current(),
      elements: await this.elements(),
      changes: rows.map(toChange),
    };
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await this.row(id);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        "second_look.settings.withdraw",
        id,
        "only the person who proposed a change can withdraw it",
      );
    const u = await this.db.query(
      "UPDATE second_look_settings SET status='withdrawn', decided_by=$2, decided_at=now() WHERE id=$1 AND status='proposed'",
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
      action: "second_look.settings.withdraw",
      resourceType: "second_look_settings",
      resourceId: id,
      outcome: "success",
    });
  }

  /** Every writer of the active version takes the same agency/list lock. */
  private async lockScope(tx: Queryable, scope: string | null) {
    await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      JSON.stringify([this.cfg.agencyId, "second_look_settings", scope]),
    ]);
  }

  /**
   * Switches the screen off at once. One QC Director with a fresh second factor and a written reason; no second person and no evidence, because stopping a screen cannot raise anyone's risk.
   * Recorded as a new active version flagged `emergency`; turning the screen back on still needs evidence and a second person.
   */
  async emergencyOff(
    p: Principal,
    reason: string,
    elementCode: string | null = null,
  ): Promise<{ version: number }> {
    const dec = this.policy.canDecide(p, "HG-10");
    if (!dec.allow)
      return this.deny(
        p,
        "second_look.settings.emergency_off",
        undefined,
        dec.reason,
        !!dec.needsStepUp,
      );
    const why = text(
      reason,
      10,
      "Say why the screen is being switched off now (at least 10 characters)",
    );
    const scope = this.elementScope(elementCode);
    const done = await this.db.transaction(async (tx) => {
      await this.lockScope(tx, scope);
      const cur = (
        await tx.query<SettingsRow>(
          "SELECT * FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NOT DISTINCT FROM $2 ORDER BY version DESC LIMIT 1",
          [this.cfg.agencyId, scope],
        )
      ).rows[0];
      if (!cur?.enabled)
        throw new DomainError(
          "already_off",
          scope
            ? `The rule list for element ${scope} is already off`
            : "SNAP QC review prioritization is already off",
          409,
        );
      const id = randomUUID();
      const next = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0)+1 AS v FROM second_look_settings WHERE agency_id=$1 AND element_code IS NOT DISTINCT FROM $2",
          [this.cfg.agencyId, scope],
        )
      ).rows[0].v;
      await tx.query(
        "INSERT INTO second_look_settings (id, agency_id, element_code, base_version, enabled, list_file, roles, reason, proposed_by, emergency) VALUES ($1,$2,$3,$4,false,$5,$6,$7,$8,true)",
        [
          id,
          this.cfg.agencyId,
          scope,
          cur.version,
          cur.list_file,
          cur.roles,
          why,
          p.id,
        ],
      );
      await tx.query(
        "UPDATE second_look_settings SET status='superseded' WHERE agency_id=$1 AND status='active' AND element_code IS NOT DISTINCT FROM $2",
        [this.cfg.agencyId, scope],
      );
      await tx.query(
        "UPDATE second_look_settings SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, why],
      );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "second_look.settings.emergency_off",
        resourceType: "second_look_settings",
        resourceId: id,
        outcome: "success",
        detail: {
          version: next,
          list: cur.list_file,
          replaced: cur.version,
          element: scope,
        },
      });
      return { fin, next };
    });
    done.fin();
    return { version: done.next };
  }

  async decide(
    p: Principal,
    id: string,
    b: { approve: boolean; note?: string },
  ): Promise<{ status: "active" | "rejected"; version?: number }> {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-10", {
      proposedBy: r.proposed_by,
    });
    if (!dec.allow)
      return this.deny(
        p,
        b.approve
          ? "second_look.settings.approve"
          : "second_look.settings.reject",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This change has already been decided",
        409,
      );
    const note = text(
      b.note,
      10,
      "Say why you are approving or rejecting this change (at least 10 characters)",
    );
    if (!b.approve) {
      const u = await this.db.query(
        "UPDATE second_look_settings SET status='rejected', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
        [id, p.id, note],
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
        action: "second_look.settings.reject",
        resourceType: "second_look_settings",
        resourceId: id,
        outcome: "success",
      });
      return { status: "rejected" };
    }
    const scope = r.element_code;
    const el = this.elementList(
      scope,
      "Reject this change. Publish the list again, then propose the change again",
      r.list_file,
    );
    if (((await this.current(scope))?.version ?? 0) !== r.base_version)
      throw new DomainError(
        "stale",
        "SNAP QC review-prioritization settings have changed since this was proposed. Reject it and propose again from the current settings",
        409,
      );
    let ev: EvidenceRecord | null = null;
    if (r.enabled) {
      if (!r.evidence_id)
        throw new DomainError(
          "evidence_required",
          "This change turns SNAP QC review prioritization on but names no evidence",
          409,
        );
      ev = await this.evidence.assertFits(r.evidence_id, r.list_file, r.roles);
      const failed = this.evidence
        .check(
          ev,
          p.id,
          (await this.current(scope))?.enabled === true,
          this.policy.soloOwner(p),
        )
        .gates.filter((g) => !g.pass);
      if (failed.length) {
        const why = `The evidence does not pass: ${failed.map((g) => `${g.id} (${g.detail})`).join("; ")}`;
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "second_look.settings.approve",
          resourceType: "second_look_settings",
          resourceId: id,
          outcome: "deny",
          detail: { reason: why },
        });
        throw new DomainError("evidence_failing", why, 409);
      }
    }
    // Checked again at approval: the list, its card, the manifest or the running scoring code may have changed since it was proposed.
    const list = this.checkList(
      r.list_file,
      "Reject this change. Publish the list again, prepare new evidence, then propose the change again",
      el,
    );
    if (ev)
      this.checkScored(
        ev,
        list,
        "Reject this change. Prepare new evidence for the list as it is now, then propose the change again",
      );
    if (r.enabled)
      await this.checkSource(
        r.list_file,
        "Or reject this change if the list cannot be used",
      );
    const done = await this.db.transaction(async (tx) => {
      await this.lockScope(tx, scope);
      const live = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0) AS v FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NOT DISTINCT FROM $2",
          [this.cfg.agencyId, scope],
        )
      ).rows[0].v;
      if (live !== r.base_version)
        throw new DomainError(
          "stale",
          "SNAP QC review-prioritization settings have changed since this was proposed. Reject it and propose again from the current settings",
          409,
        );
      const next = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0)+1 AS v FROM second_look_settings WHERE agency_id=$1 AND element_code IS NOT DISTINCT FROM $2",
          [this.cfg.agencyId, scope],
        )
      ).rows[0].v;
      await tx.query(
        "UPDATE second_look_settings SET status='superseded' WHERE agency_id=$1 AND status='active' AND element_code IS NOT DISTINCT FROM $2",
        [this.cfg.agencyId, scope],
      );
      const u = await tx.query(
        "UPDATE second_look_settings SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          "wrong_state",
          "This change has already been decided",
          409,
        );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "second_look.settings.approve",
        resourceType: "second_look_settings",
        resourceId: id,
        outcome: "success",
        detail: {
          version: next,
          enabled: r.enabled,
          list: r.list_file,
          roles: r.roles,
          proposedBy: r.proposed_by,
          evidenceId: r.evidence_id ?? null,
          element: scope,
        },
      });
      return { fin, next };
    });
    done.fin();
    return { status: "active", version: done.next };
  }
}
