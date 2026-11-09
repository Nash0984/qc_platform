// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Governed settings for the extra check list: whether it is on, which delivered rule list it uses and which rule roles are active. A change that turns the screen on must rest on passing evidence. A change is proposed by the administrator, approved by the State QC Director (gate HG-10, fresh second factor, never on their own proposal), versioned, and refused if the active settings moved since it was proposed. One QC Director can switch the screen off at once with a reason (emergency off); switching it back on takes the full path. With no approved settings the screen is off.
 * @module domain/second_look_settings
 * @see docs/SECOND_LOOK_DESIGN.md; HG-10; SOD-5; 7 CFR 275.11 to 275.12
 * @remarks
 * Turning the screen on, or changing a list that is already on, needs stored evidence (back-test, hold-out, fairness) that passes every promotion gate, checked when proposed and again at approval, with the approver a different person from both the proposer and the person who prepared the evidence. Turning the screen off needs no evidence. The chosen list and, for a learned list, its model card and scoring code are checked against the manifest digests and the running code when proposed and again at approval; a mismatch refuses the change and says to publish the list again. A change that names evidence is refused, at proposal and at approval, when the list's digest is not the one the evidence scored (`rules_sha256`), or the running scoring code is not the code that scored it (`code_sha256`).
 * Turning a list on also needs an open record in the model source register (domain/model_sources) for the source the delivery folder's manifest names, checked when proposed and again at approval.
 * Data handled: a list file name, rule roles, reasons and user ids; no case or personal data. Every step is audited.
 * Access: `second_look:configure` to propose or withdraw (the proposer only); `second_look:configure` or `second_look:read` to view; gate HG-10 to approve or reject.
 */
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import {validateText as text} from './validation.js';
import {
  loadDeliveredList,
  RuleListError,
  runningCodeSha256,
  SECOND_LOOK_DIR,
  type RuleList,
} from './second_look_rules.js';
import {
  SecondLookEvidenceService,
  type EvidenceRecord,
} from './second_look_evidence.js';
import {ModelSourceService} from './model_sources.js';

export type RuleRoles = 'core' | 'core,buffer';
export interface SecondLookSettings {
  version: number;
  enabled: boolean;
  listFile: string;
  roles: ('core' | 'buffer')[];
  rolesText: RuleRoles;
  /** The evidence the approval rested on; null when the screen is off. */
  evidenceId: string | null;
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
  status: 'proposed' | 'active' | 'superseded' | 'rejected' | 'withdrawn';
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
  version: number | null;
  base_version: number;
  enabled: boolean;
  list_file: string;
  roles: 'core' | 'core,buffer';
  reason: string;
  status: 'proposed' | 'active' | 'superseded' | 'rejected' | 'withdrawn';
  proposed_by: string;
  proposed_at: Date;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  evidence_id: string | null;
  emergency: boolean;
}
const toChange = (
  r: SettingsRow & {proposed_by_name?: string | null},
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
  status: r.status,
  proposedBy: r.proposed_by,
  proposedByName: r.proposed_by_name ?? null,
  proposedAt: new Date(r.proposed_at).toISOString(),
  decidedBy: r.decided_by,
  decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
  decisionNote: r.decision_note,
});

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
      resourceType: 'second_look_settings',
      resourceId: id,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError(
      step ? 'step_up_required' : 'forbidden',
      why,
      step ? 401 : 403,
    );
  }
  private async row(id: string) {
    const r = await one<SettingsRow>(
      this.db,
      'SELECT * FROM second_look_settings WHERE id=$1 AND agency_id=$2',
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError('not_found', 'Change not found', 404);
    return r;
  }

  /** The settings in force now, or null when nothing has been approved: the screen is then off. */
  async current(): Promise<SecondLookSettings | null> {
    const r = await one<SettingsRow>(
      this.db,
      "SELECT * FROM second_look_settings WHERE agency_id=$1 AND status='active' ORDER BY version DESC LIMIT 1",
      [this.cfg.agencyId],
    );
    return r
      ? {
          version: r.version!,
          enabled: r.enabled,
          listFile: r.list_file,
          roles: r.roles.split(',') as ('core' | 'buffer')[],
          rolesText: r.roles,
          evidenceId: r.evidence_id ?? null,
        }
      : null;
  }

  /** Refuses a list that is not a delivered list, whose file or model card does not match the digest in the manifest, or that was published by other scoring code. `next` says what the person does then. */
  private checkList(listFile: string, next: string): RuleList {
    try {
      return loadDeliveredList(this.dir, listFile);
    } catch (e) {
      throw new DomainError(
        'bad_list',
        `That rule list cannot be used: ${e instanceof RuleListError ? e.message : 'it is not one of the delivered lists'}. ${next}`,
        400,
      );
    }
  }

  /**
   * Refuses to turn a list on when the delivery folder's manifest names a source (`source`) that has no open record in the model source register (X-3.5).
   * A folder whose manifest names no source holds only lists the agency learned from its own reviews, and needs no record.
   */
  private async checkSource(next: string): Promise<void> {
    let source: unknown;
    try {
      source = (
        JSON.parse(readFileSync(join(this.dir, 'MANIFEST.json'), 'utf8')) as {
          source?: unknown;
        }
      ).source;
    } catch {
      source = undefined;
    }
    if (source === undefined) return;
    if (
      typeof source !== 'string' ||
      !(await new ModelSourceService(this.db, this.cfg, this.audit).isRecorded(
        source,
      ))
    )
      throw new DomainError(
        'source_not_recorded',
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
        'list_changed',
        `The rule list ${JSON.stringify(ev.listFile)} was published again after this evidence was prepared, so the evidence does not describe it. ${next}`,
        409,
      );
    if (ev.codeSha256 !== runningCodeSha256())
      throw new DomainError(
        'list_changed',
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
    },
  ): Promise<{id: string}> {
    if (p.kind !== 'human' || !this.policy.has(p, 'second_look:configure'))
      return this.deny(
        p,
        'second_look.settings.propose',
        undefined,
        'no permission to propose extra check settings',
      );
    if (typeof input.enabled !== 'boolean')
      throw new DomainError(
        'bad_settings',
        'Say whether the extra check list is on or off',
        400,
      );
    const roles = (input.roles ?? 'core') as RuleRoles;
    if (roles !== 'core' && roles !== 'core,buffer')
      throw new DomainError(
        'bad_settings',
        'Rule roles must be core, or core and buffer',
        400,
      );
    const listFile = String(input.listFile ?? '');
    if (
      !/^([A-Za-z0-9_.-]+budget(05|10)|learned_[a-z0-9_]+)\.csv$/.test(listFile)
    )
      throw new DomainError(
        'bad_list',
        'List file name must end in budget05.csv or budget10.csv, or be a learned list',
        400,
      );
    const list = this.checkList(
      listFile,
      'Choose a delivered list, or publish this one again, then propose the change',
    );
    const why = text(
      input.reason,
      10,
      'Say why the screen settings are changing (at least 10 characters)',
    );
    const cur = await this.current();
    const base = cur?.version ?? 0;
    let evidenceId: string | null = null;
    if (input.enabled) {
      if (!input.evidenceId)
        throw new DomainError(
          'evidence_required',
          'Turning the extra check list on needs evidence: run the back-test on labelled cases first and name it',
          400,
        );
      const ev = await this.evidence.assertFits(
        String(input.evidenceId),
        listFile,
        roles,
      );
      const failed = this.evidence
        .check(ev, 'pending-approver', cur?.enabled === true)
        .gates.filter(g => !g.pass);
      if (failed.length)
        throw new DomainError(
          'evidence_failing',
          `The evidence does not pass: ${failed.map(g => `${g.id} (${g.detail})`).join('; ')}`,
          409,
        );
      this.checkScored(
        ev,
        list,
        'Prepare new evidence for the list as it is now, then propose the change',
      );
      evidenceId = ev.id;
      await this.checkSource('Then propose the change');
    }
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO second_look_settings (id, agency_id, base_version, enabled, list_file, roles, reason, proposed_by, evidence_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [
        id,
        this.cfg.agencyId,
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
      action: 'second_look.settings.propose',
      resourceType: 'second_look_settings',
      resourceId: id,
      outcome: 'success',
      detail: {
        enabled: input.enabled,
        list: listFile,
        roles,
        baseVersion: base,
        evidenceId,
      },
    });
    return {id};
  }

  async list(p: Principal): Promise<{
    current: SecondLookSettings | null;
    changes: SettingsChange[];
  }> {
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'second_look:configure') ||
        this.policy.has(p, 'second_look:read')
      )
    )
      return this.deny(
        p,
        'second_look.settings.read',
        undefined,
        'no permission to read extra check settings',
      );
    const rows = await q<SettingsRow & {proposed_by_name: string}>(
      this.db,
      'SELECT s.*, u.display_name AS proposed_by_name FROM second_look_settings s JOIN users u ON u.id=s.proposed_by WHERE s.agency_id=$1 ORDER BY s.proposed_at DESC, s.id',
      [this.cfg.agencyId],
    );
    return {current: await this.current(), changes: rows.map(toChange)};
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await this.row(id);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        'second_look.settings.withdraw',
        id,
        'only the person who proposed a change can withdraw it',
      );
    const u = await this.db.query(
      "UPDATE second_look_settings SET status='withdrawn', decided_by=$2, decided_at=now() WHERE id=$1 AND status='proposed'",
      [id, p.id],
    );
    if (!u.affectedRows)
      throw new DomainError(
        'wrong_state',
        'This change has already been decided',
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.settings.withdraw',
      resourceType: 'second_look_settings',
      resourceId: id,
      outcome: 'success',
    });
  }

  /**
   * Switches the screen off at once. One QC Director with a fresh second factor and a written reason; no second person and no evidence, because stopping a screen cannot raise anyone's risk.
   * Recorded as a new active version flagged `emergency`; turning the screen back on still needs evidence and a second person.
   */
  async emergencyOff(p: Principal, reason: string): Promise<{version: number}> {
    const dec = this.policy.canDecide(p, 'HG-10');
    if (!dec.allow)
      return this.deny(
        p,
        'second_look.settings.emergency_off',
        undefined,
        dec.reason,
        !!dec.needsStepUp,
      );
    const why = text(
      reason,
      10,
      'Say why the screen is being switched off now (at least 10 characters)',
    );
    const done = await this.db.transaction(async tx => {
      const cur = (
        await tx.query<SettingsRow>(
          "SELECT * FROM second_look_settings WHERE agency_id=$1 AND status='active' ORDER BY version DESC LIMIT 1",
          [this.cfg.agencyId],
        )
      ).rows[0];
      if (!cur?.enabled)
        throw new DomainError(
          'already_off',
          'The extra check list is already off',
          409,
        );
      const id = randomUUID();
      const next = (
        await tx.query<{v: number}>(
          'SELECT COALESCE(MAX(version),0)+1 AS v FROM second_look_settings WHERE agency_id=$1',
          [this.cfg.agencyId],
        )
      ).rows[0].v;
      await tx.query(
        'INSERT INTO second_look_settings (id, agency_id, base_version, enabled, list_file, roles, reason, proposed_by, emergency) VALUES ($1,$2,$3,false,$4,$5,$6,$7,true)',
        [
          id,
          this.cfg.agencyId,
          cur.version,
          cur.list_file,
          cur.roles,
          why,
          p.id,
        ],
      );
      await tx.query(
        "UPDATE second_look_settings SET status='superseded' WHERE agency_id=$1 AND status='active'",
        [this.cfg.agencyId],
      );
      await tx.query(
        "UPDATE second_look_settings SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, why],
      );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: 'second_look.settings.emergency_off',
        resourceType: 'second_look_settings',
        resourceId: id,
        outcome: 'success',
        detail: {version: next, list: cur.list_file, replaced: cur.version},
      });
      return {fin, next};
    });
    done.fin();
    return {version: done.next};
  }

  async decide(
    p: Principal,
    id: string,
    b: {approve: boolean; note?: string},
  ): Promise<{status: 'active' | 'rejected'; version?: number}> {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, 'HG-10', {
      proposedBy: r.proposed_by,
    });
    if (!dec.allow)
      return this.deny(
        p,
        b.approve
          ? 'second_look.settings.approve'
          : 'second_look.settings.reject',
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (r.status !== 'proposed')
      throw new DomainError(
        'wrong_state',
        'This change has already been decided',
        409,
      );
    const note = text(
      b.note,
      10,
      'Say why you are approving or rejecting this change (at least 10 characters)',
    );
    if (!b.approve) {
      const u = await this.db.query(
        "UPDATE second_look_settings SET status='rejected', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
        [id, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          'wrong_state',
          'This change has already been decided',
          409,
        );
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'second_look.settings.reject',
        resourceType: 'second_look_settings',
        resourceId: id,
        outcome: 'success',
      });
      return {status: 'rejected'};
    }
    if (((await this.current())?.version ?? 0) !== r.base_version)
      throw new DomainError(
        'stale',
        'The extra check list settings have changed since this was proposed. Reject it and propose again from the current settings',
        409,
      );
    let ev: EvidenceRecord | null = null;
    if (r.enabled) {
      if (!r.evidence_id)
        throw new DomainError(
          'evidence_required',
          'This change turns the extra check list on but names no evidence',
          409,
        );
      ev = await this.evidence.assertFits(r.evidence_id, r.list_file, r.roles);
      const failed = this.evidence
        .check(ev, p.id, (await this.current())?.enabled === true)
        .gates.filter(g => !g.pass);
      if (failed.length) {
        const why = `The evidence does not pass: ${failed.map(g => `${g.id} (${g.detail})`).join('; ')}`;
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: 'second_look.settings.approve',
          resourceType: 'second_look_settings',
          resourceId: id,
          outcome: 'deny',
          detail: {reason: why},
        });
        throw new DomainError('evidence_failing', why, 409);
      }
    }
    // Checked again at approval: the list, its card, the manifest or the running scoring code may have changed since it was proposed.
    const list = this.checkList(
      r.list_file,
      'Reject this change. Publish the list again, prepare new evidence, then propose the change again',
    );
    if (ev)
      this.checkScored(
        ev,
        list,
        'Reject this change. Prepare new evidence for the list as it is now, then propose the change again',
      );
    if (r.enabled)
      await this.checkSource(
        'Or reject this change if the list cannot be used',
      );
    const done = await this.db.transaction(async tx => {
      const live = (
        await tx.query<{v: number}>(
          "SELECT COALESCE(MAX(version),0) AS v FROM second_look_settings WHERE agency_id=$1 AND status='active'",
          [this.cfg.agencyId],
        )
      ).rows[0].v;
      if (live !== r.base_version)
        throw new DomainError(
          'stale',
          'The extra check list settings have changed since this was proposed. Reject it and propose again from the current settings',
          409,
        );
      const next = (
        await tx.query<{v: number}>(
          'SELECT COALESCE(MAX(version),0)+1 AS v FROM second_look_settings WHERE agency_id=$1',
          [this.cfg.agencyId],
        )
      ).rows[0].v;
      await tx.query(
        "UPDATE second_look_settings SET status='superseded' WHERE agency_id=$1 AND status='active'",
        [this.cfg.agencyId],
      );
      const u = await tx.query(
        "UPDATE second_look_settings SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          'wrong_state',
          'This change has already been decided',
          409,
        );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: 'second_look.settings.approve',
        resourceType: 'second_look_settings',
        resourceId: id,
        outcome: 'success',
        detail: {
          version: next,
          enabled: r.enabled,
          list: r.list_file,
          roles: r.roles,
          proposedBy: r.proposed_by,
          evidenceId: r.evidence_id ?? null,
        },
      });
      return {fin, next};
    });
    done.fin();
    return {status: 'active', version: done.next};
  }
}
