// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks how the extra check list does on real cases, month by month, against the precision its approval evidence stated, and raises an alert when it falls short. Rates carry a Wilson 95% range, and months under 20 reviewed cases are labelled thin and never judged.
 * @module domain/model_monitoring
 * @see X-16.2; docs/SECOND_LOOK_DESIGN.md; HG-10
 * @remarks
 * Data handled: counts of reviewed flagged cases per sample month and rates only; no case content, names or amounts. Writes alerts and one audit entry per check.
 * Access: `second_look:read` or `second_look:configure` to view; `second_look:configure` to run the check and raise alerts (human only).
 */
import type {Db} from '../db/client.js';
import {one, q} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {DomainError} from './errors.js';
import {wilson, type Interval} from './second_look_backtest.js';
import type {AlertService} from './alerts.js';

/** Fewest reviewed flagged cases in a month before the month is judged. Fewer is a thin sample. */
export const THIN_REVIEWED = 20;
/** A month at or below the stated precision by more than this (absolute) is a warning. */
export const WARN_TOLERANCE = 0.1;

export type Level = 'thin' | 'ok' | 'warning' | 'alert';
export interface MonthHealth {
  month: string;
  reviewed: number;
  corrected: number;
  precision: Interval;
  level: Level;
  note: string;
}

/** Pure: judges one month against the stated precision. Alert: the stated figure sits above the month's whole range. Warning: the estimate is more than the tolerance under it. */
export function classifyMonth(
  corrected: number,
  reviewed: number,
  stated: number,
  tolerance = WARN_TOLERANCE,
): {level: Level; precision: Interval; note: string} {
  const precision = wilson(corrected, reviewed);
  const pct = (x: number | null) =>
    x === null ? 'n/a' : `${(x * 100).toFixed(0)}%`;
  if (reviewed < THIN_REVIEWED)
    return {
      level: 'thin',
      precision,
      note: `Only ${reviewed} flagged cases reviewed. Too few to judge.`,
    };
  const est = precision.estimate as number,
    high = precision.high as number;
  if (stated > high)
    return {
      level: 'alert',
      precision,
      note: `${pct(est)} of ${reviewed} flagged cases needed a correction (range ${pct(precision.low)} to ${pct(high)}). The approval evidence said ${pct(stated)}.`,
    };
  if (est < stated - tolerance)
    return {
      level: 'warning',
      precision,
      note: `${pct(est)} of ${reviewed} flagged cases needed a correction (range ${pct(precision.low)} to ${pct(high)}), under the ${pct(stated)} in the approval evidence. The range still includes it.`,
    };
  return {
    level: 'ok',
    precision,
    note: `${pct(est)} of ${reviewed} flagged cases needed a correction (range ${pct(precision.low)} to ${pct(high)}). In line with ${pct(stated)}.`,
  };
}

export interface MonitoringReport {
  listFile: string | null;
  statedPrecision: number | null;
  months: MonthHealth[];
  latest: MonthHealth | null;
  alertsRaised: number;
  note: string;
}

export class ModelMonitoringService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private alerts: AlertService,
  ) {
    this.policy = new Policy(cfg);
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
      resourceType: 'second_look_monitoring',
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError('forbidden', why, 403);
  }

  /** Precision the active list's approval evidence stated, or null when the screen is off or has no evidence. */
  private async stated(): Promise<{
    listFile: string;
    precision: number;
  } | null> {
    const r = await one<{list_file: string; backtest: unknown}>(
      this.db,
      "SELECT s.list_file, e.backtest FROM second_look_settings s LEFT JOIN second_look_evidence e ON e.id=s.evidence_id WHERE s.agency_id=$1 AND s.status='active' AND s.enabled ORDER BY s.version DESC LIMIT 1",
      [this.cfg.agencyId],
    );
    if (!r) return null;
    const bt =
      typeof r.backtest === 'string' ? JSON.parse(r.backtest) : r.backtest;
    const est = bt?.precision?.estimate;
    return typeof est === 'number'
      ? {listFile: r.list_file, precision: est}
      : null;
  }

  private async report(): Promise<Omit<MonitoringReport, 'alertsRaised'>> {
    const st = await this.stated();
    if (!st)
      return {
        listFile: null,
        statedPrecision: null,
        months: [],
        latest: null,
        note: 'The extra check list is off, or has no approval evidence. Nothing to track.',
      };
    const rows = await q<{
      month: string;
      disposition:
        'reviewed_no_issue' | 'reviewed_corrected' | 'not_reviewed' | null;
    }>(
      this.db,
      `
      SELECT r.sample_month AS month, (SELECT d.disposition FROM second_look_dispositions d WHERE d.run_id=w.run_id AND d.prediction_id=w.prediction_id ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) AS disposition
      FROM second_look_worklist w JOIN second_look_runs r ON r.id=w.run_id WHERE w.agency_id=$1 AND r.list_file=$2 AND w.arm='flagged'`,
      [this.cfg.agencyId, st.listFile],
    );
    const by = new Map<string, {reviewed: number; corrected: number}>();
    for (const x of rows) {
      if (
        x.disposition !== 'reviewed_no_issue' &&
        x.disposition !== 'reviewed_corrected'
      )
        continue;
      const m = by.get(x.month) ?? {reviewed: 0, corrected: 0};
      m.reviewed++;
      if (x.disposition === 'reviewed_corrected') m.corrected++;
      by.set(x.month, m);
    }
    const months: MonthHealth[] = [...by.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([month, v]) => ({
        month,
        reviewed: v.reviewed,
        corrected: v.corrected,
        ...classifyMonth(v.corrected, v.reviewed, st.precision),
      }));
    const judged = months.filter(m => m.level !== 'thin');
    return {
      listFile: st.listFile,
      statedPrecision: st.precision,
      months,
      latest: judged.length ? judged[judged.length - 1] : null,
      note: months.length
        ? 'Months under 20 reviewed flagged cases are thin and are not judged.'
        : 'No flagged case has been reviewed yet.',
    };
  }

  async view(p: Principal): Promise<Omit<MonitoringReport, 'alertsRaised'>> {
    if (
      p.kind !== 'human' ||
      !(
        this.policy.has(p, 'second_look:read') ||
        this.policy.has(p, 'second_look:configure')
      )
    )
      return this.deny(
        p,
        'second_look.monitoring.read',
        'no permission to read extra check monitoring',
      );
    return this.report();
  }

  /** Runs the check and raises one alert when the latest judged month is a warning or an alert. A level change raises a new alert. */
  async check(p: Principal): Promise<MonitoringReport> {
    if (p.kind !== 'human' || !this.policy.has(p, 'second_look:configure'))
      return this.deny(
        p,
        'second_look.monitoring.check',
        'no permission to run extra check monitoring',
      );
    const r = await this.report();
    let raised = 0;
    if (
      r.latest &&
      (r.latest.level === 'warning' || r.latest.level === 'alert')
    ) {
      raised = await this.alerts.raiseModel(
        `${r.listFile}:${r.latest.month}:${r.latest.level}`,
        `Extra check list ${r.latest.month}`,
        `${r.latest.level === 'alert' ? 'Accuracy alert' : 'Accuracy warning'}. ${r.latest.note} Collect new labelled cases and re-run the back-test before the list is used further.`,
      );
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'second_look.monitoring.check',
      resourceType: 'second_look_monitoring',
      outcome: 'success',
      detail: {
        list: r.listFile,
        months: r.months.length,
        latestLevel: r.latest?.level ?? null,
        alertsRaised: raised,
      },
    });
    return {...r, alertsRaised: raised};
  }
}
