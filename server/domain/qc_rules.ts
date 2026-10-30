// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads QC parameters (disposition days, error tolerance, arbitration period and holidays, cost-share tiers, sample-size bands, line-label values, corrective action trigger thresholds) from rule records as of a sample month, and turns a missing rule into a clear domain error. Also lists rules used below the minimum evidence tier as provisional.
 * @module domain/qc_rules
 * @see 7 USC 2013(a)(2)(B); 7 CFR 275.16(b); rule ids qc.* and snap.param.*
 * @remarks
 * Data handled: none - rule parameters only; no personal data.
 * Access: none - read-only lookups; callers enforce access.
 */
import type {Db} from '../db/client.js';
import {evaluate} from '../rules/evaluate.js';
import {loadRuleSet} from '../rules/store.js';
import type {RuleSet} from '../rules/ruleset.js';
import {RuleError, type TraceEntry} from '../rules/types.js';
import {rulesInForceOnForSampleMonth, type RuleContext} from './calc.js';
import type {HolidayRules} from './deadlines.js';
import {DomainError} from './errors.js';
import type {Band} from './sampling.js';

/** A threshold read from a rule record, with where it comes from. */
export interface RuleThreshold {
  value: number;
  ruleId: string;
  citation: string;
  /** The jurisdiction whose record gave the value. */
  jurisdiction: string;
}
export type CorrectiveActionTriggerKey =
  'paymentErrorRate' | 'negativeErrorRate' | 'notCompleteShare';

/** Evidence tier above which a rule counts as provisional. Tier 2 rules still compute, and the case reports them. */
const MIN_TIER = 1;

/**
 * Reads QC parameters from rule records, as of a sample month. This is the one place that turns a missing rule into a domain error,
 * so services never touch rule ids directly except through the methods here.
 */
export class QcRules {
  constructor(
    private rules: RuleSet,
    private jurisdiction?: string,
  ) {}
  static async fromDb(
    db: Pick<Db, 'query'>,
    jurisdiction?: string,
  ): Promise<QcRules> {
    return new QcRules(await loadRuleSet(db), jurisdiction);
  }
  /** Re-reads the rules after a change. */
  async reload(db: Pick<Db, 'query'>): Promise<void> {
    this.rules = await loadRuleSet(db);
  }

  /** Context for calc() and variance(). Rules below the minimum tier are used but listed by provisional(). */
  context(sampleMonth: string): RuleContext {
    return {
      rules: this.rules,
      scope: {
        rulesInForceOn: rulesInForceOnForSampleMonth(sampleMonth),
        jurisdiction: this.jurisdiction,
      },
      minTier: MIN_TIER,
      enforceTier: false,
    };
  }
  private value<T>(id: string, sampleMonth: string): T {
    return this.valueAt<T>(id, rulesInForceOnForSampleMonth(sampleMonth));
  }
  private valueAt<T>(id: string, rulesInForceOn: string): T {
    try {
      return evaluate(
        this.rules,
        {},
        {rulesInForceOn, jurisdiction: this.jurisdiction},
        [id],
      ).values[id] as T;
    } catch (e) {
      if (e instanceof RuleError && e.code === 'no_rule')
        throw new DomainError('no_parameters', e.message, 409);
      throw e;
    }
  }

  /** Days a State has to determine eligibility and give the household an opportunity to participate (7 CFR 273.2(g)). */
  processingDays(rulesInForceOn: string): number {
    return this.valueAt<number>('snap.app.processing_days', rulesInForceOn);
  }
  /** How many numeric parameters are in force on a date, and how many of those are not yet checked against their source. */
  figureCounts(rulesInForceOn: string): {inForce: number; unchecked: number} {
    const all = Object.values(this.parametersInForce(rulesInForceOn));
    return {
      inForce: all.length,
      unchecked: all.filter(x => !x.verified).length,
    };
  }
  dispositionDays(sampleMonth: string): number {
    return this.value<number>('qc.disposition_days', sampleMonth);
  }
  toleranceCents(sampleMonth: string): number {
    try {
      return this.value<number>('snap.param.tolerance', sampleMonth);
    } catch (e) {
      if (e instanceof DomainError && e.code === 'no_parameters')
        throw new DomainError(
          'tolerance_not_published',
          `The QC error tolerance threshold for sample month ${sampleMonth} has not been published by FNA and has not been entered, so this review cannot be completed.`,
          409,
        );
      throw e;
    }
  }
  /** The tolerance in force for a sample month, or null when FNS has not published one and none has been entered. */
  toleranceCentsOrNull(sampleMonth: string): number | null {
    try {
      return this.toleranceCents(sampleMonth);
    } catch (e) {
      if (e instanceof DomainError && e.code === 'tolerance_not_published')
        return null;
      throw e;
    }
  }
  anyElementNatures(sampleMonth: string): number[] {
    return this.value<number[]>('qc.any_element_natures', sampleMonth);
  }
  arbitration(sampleMonth: string): {
    periodDays: number;
    holidayRules: HolidayRules;
  } {
    return {
      periodDays: this.value<number>('qc.arbitration_days', sampleMonth),
      holidayRules: this.value<HolidayRules>('qc.holiday_rules', sampleMonth),
    };
  }
  /** State share tiers of benefit costs by payment error rate. Throws no_parameters until a checked rule is loaded. */
  /** State share tiers in force on a date. Before fiscal year 2028 none are, and that is said plainly rather than as a missing-parameter error. */
  costShareTiers(rulesInForceOn: string): {minPer: number; sharePct: number}[] {
    try {
      return this.valueAt('snap.cost_share.tiers', rulesInForceOn);
    } catch (e) {
      if (e instanceof DomainError && e.code === 'no_parameters')
        throw new DomainError(
          'cost_share_not_in_effect',
          `No State cost-share tiers are in force on ${rulesInForceOn}. The statute (7 USC 2013(a)(2)(B)) applies beginning fiscal year 2028; choose fiscal year 2028 or later.`,
          422,
        );
      throw e;
    }
  }
  /** The federal share of State administrative costs in force on a date. The State pays the rest. Recorded only from fiscal year 2027, so an earlier date is refused. */
  federalAdminSharePct(rulesInForceOn: string): number {
    try {
      return this.valueAt<number>(
        'snap.admin.federal_share_pct',
        rulesInForceOn,
      );
    } catch (e) {
      if (e instanceof DomainError && e.code === 'no_parameters')
        throw new DomainError(
          'admin_share_not_recorded',
          'The share of administrative costs is recorded only from fiscal year 2027 (7 USC 2025(a)). Choose fiscal year 2027 or later.',
          422,
        );
      throw e;
    }
  }
  /** Sample-size bands for a case type and formula, as of a date, with the tier of the rule they come from. */
  sampleRule(
    caseType: 'Active' | 'Negative',
    formula: 'standard' | 'reduced',
    rulesInForceOn: string,
  ): {bands: Band[]; ruleId: string; tier: number} {
    const ruleId = `qc.sample.${caseType === 'Active' ? 'active' : 'negative'}.${formula}`;
    const {bands} = this.valueAt<{bands: Band[]}>(ruleId, rulesInForceOn);
    return {
      bands,
      ruleId,
      tier: this.rules.resolve(ruleId, {
        rulesInForceOn,
        jurisdiction: this.jurisdiction,
      }).rule.source.tier,
    };
  }
  /**
   * The three 7 CFR 275.16(b) corrective action thresholds for a sample month, from the qc.cap.* records.
   * Each is resolved for this jurisdiction through the rule set, so a nearer jurisdiction's record wins over the federal one, and the result names whose record was used.
   */
  correctiveActionThresholds(
    sampleMonth: string,
  ): Record<CorrectiveActionTriggerKey, RuleThreshold> {
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    const read = (ruleId: string): RuleThreshold => {
      const value = this.valueAt<number>(ruleId, at);
      const {rule} = this.rules.resolve(ruleId, {
        rulesInForceOn: at,
        jurisdiction: this.jurisdiction,
      });
      return {
        value,
        ruleId,
        citation: rule.source.citation,
        jurisdiction: rule.jurisdiction,
      };
    };
    return {
      paymentErrorRate: read('qc.cap.payment_error_trigger_pct'),
      negativeErrorRate: read('qc.cap.negative_error_trigger_pct'),
      notCompleteShare: read('qc.cap.not_complete_trigger_pct'),
    };
  }
  caseloadChangeTolerancePct(rulesInForceOn: string): number {
    return this.valueAt<number>(
      'qc.sample.caseload_change_tolerance_pct',
      rulesInForceOn,
    );
  }
  /** Every parameter in force on a date, for the rules screens. */
  parametersInForce(rulesInForceOn: string): Record<
    string,
    {
      value: unknown;
      unit: string;
      source: string;
      tier: number;
      verified: boolean;
    }
  > {
    const out: Record<
      string,
      {
        value: unknown;
        unit: string;
        source: string;
        tier: number;
        verified: boolean;
      }
    > = {};
    for (const id of this.rules.activeIds({
      rulesInForceOn,
      jurisdiction: this.jurisdiction,
    })) {
      const {rule} = this.rules.resolve(id, {
        rulesInForceOn,
        jurisdiction: this.jurisdiction,
      });
      if (rule.kind === 'parameter')
        out[id] = {
          value: rule.value,
          unit: rule.unit,
          source: rule.source.citation,
          tier: rule.source.tier,
          verified: rule.source.tier <= 1,
        };
    }
    return out;
  }
  /** Values that put the line labels on the computation sheet. */
  labelParams(sampleMonth: string) {
    return {
      earnedDeductionPct: this.value<number>(
        'snap.param.earned_ded_pct',
        sampleMonth,
      ),
      medStdCents: this.value<number>(
        'snap.param.medical_threshold',
        sampleMonth,
      ),
      excessShelterPct: this.value<number>(
        'snap.param.shelter_threshold_pct',
        sampleMonth,
      ),
      netIncomeFactorPct: this.value<number>(
        'snap.param.net_income_pct',
        sampleMonth,
      ),
    };
  }
  /** Rules used in a computation whose evidence tier is below the minimum, so the screen can say the result is provisional. */
  static provisional(
    trace: TraceEntry[],
  ): {id: string; title: string; tier: number; citation: string}[] {
    return trace
      .filter(t => t.belowTier)
      .map(t => ({
        id: t.id,
        title: t.title,
        tier: t.tier,
        citation: t.citation,
      }));
  }
}
