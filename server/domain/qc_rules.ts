// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads QC parameters (disposition days, the days to answer a Regional Office records request, error tolerance, arbitration period and holidays, cost-share tiers, sample-size bands, line-label values) from rule records as of a sample month. Reads the sampling yes-or-no records (no substitution, reselected cases reviewed each time, FNA approval for an alternative design, undersampling made up within the fiscal year) and refuses a record that says what the regulation does not allow. Reads the 7 CFR 275.16(b) corrective action test record, its items and its percent thresholds, and runs it one item at a time through the rule engine. Runs the 7 CFR 275.12(d)(2) variance exclusion test records on a reviewer's facts (the 120-day window from the day-count record or the OBBB end dates, the agency's early-start setting, real calendar dates only), the 7 CFR 275.13(c)(2) SAVE test and the 7 CFR 275.13(e)(1) not-complete test of a negative case, and lists the exclusions with their titles and citations. Turns a missing, ambiguous or out-of-range rule, or an unknown jurisdiction, into a domain error that says what to fix. Also lists rules used below the minimum evidence tier as provisional.
 * @module domain/qc_rules
 * @see 7 USC 2013(a)(2)(B); 7 CFR 275.11(b)(4), 275.11(c)(1), 275.11(c)(2); 7 CFR 275.12(d)(2); 7 CFR 275.21(b)(3); 7 CFR 275.13(c)(2), 275.13(e)(1); 7 CFR 275.16(b); rule ids qc.* and snap.param.*
 * @remarks
 * Data handled: rule parameters, and the yes-or-no facts and dates a reviewer recorded for an exclusion or a negative case (no names or other direct identifiers).
 * Access: none - read-only lookups; callers enforce access.
 */
import type { Db } from "../db/client.js";
import { evaluate } from "../rules/evaluate.js";
import { personApproval } from "../rules/provenance.js";
import { approverOf } from "../rules/sources.js";
import { loadRuleSet } from "../rules/store.js";
import type { RuleSet } from "../rules/ruleset.js";
import {
  RuleError,
  type Expr,
  type Facts,
  type RuleRecord,
  type TraceEntry,
} from "../rules/types.js";
import {
  EngineMismatch,
  rulesInForceOnForSampleMonth,
  type RuleContext,
} from "./calc.js";
import { solve } from "../rules/solve.js";
import { addDays, type HolidayRules } from "./deadlines.js";
import { DomainError } from "./errors.js";
import {
  DATED_EXCLUSIONS,
  EXCLUSION_LABELS,
  EXCLUSIONS,
  NEW_PROVISION_RULE,
  newProvisionFacts,
  type Exclusion,
} from "./findings.js";
import type { Band } from "./sampling.js";

/** Reads the value an evaluation computed for `id`. Reads own properties only, so an id such as "constructor" gives undefined, never an Object.prototype value. */
const ownValue = (values: Record<string, unknown>, id: string): unknown =>
  Object.hasOwn(values, id)
    ? Object.getOwnPropertyDescriptor(values, id)?.value
    : undefined;

/** A percent from 0 to 100. Only asPercent makes one, so a value of this type has been checked. */
export type Percent = number & { readonly __percent: unique symbol };
/** Bounds of a percent: math, not a rule. */
export const PERCENT_MIN = 0;
export const PERCENT_MAX = 100;
/** The number as a Percent, or null when it is not a finite number from 0 to 100. */
export const asPercent = (v: unknown): Percent | null =>
  typeof v === "number" &&
  Number.isFinite(v) &&
  v >= PERCENT_MIN &&
  v <= PERCENT_MAX
    ? (v as Percent)
    : null;

/** A threshold read from a rule record, with where it comes from. */
export interface RuleThreshold {
  value: Percent;
  ruleId: string;
  /** The record's title, shown as the item's label. */
  title: string;
  citation: string;
  /** The jurisdiction whose record gave the value. */
  jurisdiction: string;
}
/** One item of the corrective action test, as the test record's expression lists it. */
export type CorrectiveActionItem =
  | { kind: "tested"; factId: string; threshold: RuleThreshold }
  | { kind: "person"; factId: string };
/** The corrective action test in force for a sample month: its record, its items in record order, and a check that runs the record for one item. */
export interface CorrectiveActionTest {
  ruleId: string;
  citation: string;
  jurisdiction: string;
  items: CorrectiveActionItem[];
  /** Runs the whole test record through the rule engine with only this fact able to make it true. */
  meets(factId: string, value: Percent): boolean;
  /**
   * Asks Z3 the same question as meets() for the same facts. A different answer throws EngineMismatch; missing facts throw FactsNeeded.
   * Returns the answer with the hashes that let it be checked again.
   */
  prove(
    factId: string,
    value: Percent,
  ): Promise<{ met: boolean; ruleSetHash: string; scriptSha256: string }>;
  /** True when a figure below this threshold record still leaves the item for a person to check. */
  belowNeedsPerson(thresholdRuleId: string): boolean;
}

/** An entry of the agency setting `qcVarianceExclusion.earlyImplementation` (7 CFR 275.12(d)(2)(vii)(A)). */
export interface EarlyStart {
  provision: string;
  date: string;
  noticeDate: string;
}
/** What `exclusionTest` found for one recorded exclusion. */
export interface ExclusionResult {
  met: boolean;
  citation: string;
  title: string;
  problem?: string;
  /** The rules the test ran, as the rule engine traced them. */
  trace?: TraceEntry[];
  /** For a new-rule exclusion: the first and last day of the window used. */
  window?: { start: string; end: string };
  /** For the (vii) exclusion: the early-start setting entry that moved the window, or null when the required date was used. */
  earlyImplementation?: EarlyStart | null;
}
/** The fact that names the rule change of a new-rule exclusion, matched against the early-start setting. */
const PROVISION_FACT = "v.provision";
/** Matches a provision name the reviewer gave against a setting entry: spaces at the ends and letter case do not matter. */
const sameProvision =
  (given: unknown) =>
  (configured: string): boolean =>
    typeof given === "string" &&
    given.trim().toLowerCase() === configured.trim().toLowerCase();
const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day as YYYY-MM-DD. Date.parse rolls 2025-02-30 over to March 2, so the day must also read back unchanged. */
const isCalendarDate = (v: string): boolean =>
  YMD.test(v) &&
  !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
/** HTTP statuses for a rule set that cannot answer (conflict) and for a request the rules refuse. */
const CONFLICT = 409;
const UNPROCESSABLE = 422;
export const CORRECTIVE_ACTION_TEST_RULE = "qc.cap.state_level_action_required";
/** Sampling records the sample service reads where they apply (7 CFR 275.11(b)(4) and (c)(1)). */
const ALTERNATIVE_DESIGN_RULE =
  "qc.sample.alternative_design_requires_fns_approval";
const SUBSTITUTION_RULE = "qc.sample.substitution_allowed";
const RESELECTION_RULE = "qc.sample.reselected_case_reviewed_each_time";
/** 7 CFR 275.11(c)(2): excessive undersampling is corrected within the annual review period. */
const UNDERSAMPLING_RULE = "qc.sample.undersampling_correction_required";
/**
 * 7 CFR 275.16(b)(2) covers "the causes of other errors/deficiencies detected through quality control, including error rates of 1 percent or more in negative cases".
 * A negative case error rate under the threshold does not clear the item, so a person checks it. No rule record field says this yet (.handoff/backlog.md).
 */
const BELOW_NEEDS_PERSON = new Set(["qc.cap.negative_error_trigger_pct"]);
/** A figure below every percent, so no other numeric item of the test record can be met while one item is checked. */
const BELOW_ANY_PERCENT = PERCENT_MIN - 1;

/** Evidence tier above which a rule counts as provisional. Tier 2 rules still compute, and the case reports them. */
const MIN_TIER = 1;

/**
 * The ids of rules a case result may not rest on: evidence tier 2 or 3 with no named person who checked them. Screens still compute with such rules and label the result provisional,
 * but a cleared case is a finding, so clearing refuses it. A tier 2 rule a person has approved (an implementation helper no source states) is allowed; its record names that person.
 */
export function unsignedWeakRules(trace: TraceEntry[]): string[] {
  return [
    ...new Set(
      trace
        .filter((t) => t.tier > MIN_TIER && !personApproval(t.verifiedBy))
        .map((t) => t.id),
    ),
  ];
}

/**
 * Reads QC parameters from rule records, as of a sample month. This is the one place that turns a missing rule into a domain error,
 * so services never touch rule ids directly except through the methods here.
 */
export class QcRules {
  constructor(
    private rules: RuleSet,
    private jurisdiction?: string,
    /** Deployment setting `solverTimeoutMs`: the longest one Z3 query may run when a case is decided. */
    private solverTimeoutMs?: number,
  ) {}
  static async fromDb(
    db: Pick<Db, "query">,
    jurisdiction?: string,
    solverTimeoutMs?: number,
  ): Promise<QcRules> {
    return new QcRules(await loadRuleSet(db), jurisdiction, solverTimeoutMs);
  }
  /** Re-reads the rules after a change. */
  async reload(db: Pick<Db, "query">): Promise<void> {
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
      solverTimeoutMs: this.solverTimeoutMs,
    };
  }
  private value<T>(id: string, sampleMonth: string): T {
    return this.valueAt<T>(id, rulesInForceOnForSampleMonth(sampleMonth));
  }
  private valueAt<T>(id: string, rulesInForceOn: string): T {
    return this.engine(
      () =>
        ownValue(
          evaluate(
            this.rules,
            {},
            { rulesInForceOn, jurisdiction: this.jurisdiction },
            [id],
          ).values,
          id,
        ) as T,
    );
  }
  /** Runs a rule engine call. Rule errors a person can fix become domain errors with a plain message, so none reaches the user as a server error. */
  private engine<T>(run: () => T): T {
    try {
      return run();
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
      if (e.code === "no_rule")
        throw new DomainError("no_parameters", e.message, CONFLICT);
      if (e.code === "unknown_jurisdiction")
        throw new DomainError(
          "invalid",
          `This agency's jurisdiction, ${this.jurisdiction ?? "none"}, is not in the jurisdiction list. Add it to the list, or fix the agency's jurisdiction setting.`,
          CONFLICT,
        );
      if (e.code === "ambiguous")
        throw new DomainError(
          "no_parameters",
          `${e.message}. Retire one of the two records, or give one an end date.`,
          CONFLICT,
        );
      throw e;
    }
  }

  /** Days a State has to determine eligibility and give the household an opportunity to participate (7 CFR 273.2(g)). */
  processingDays(rulesInForceOn: string): number {
    return this.valueAt<number>("snap.app.processing_days", rulesInForceOn);
  }
  /** The longest a household may have its fair hearing postponed, in days (7 CFR 273.15(c)(4), rule `snap.hearing.postponement_max_days`). */
  hearingPostponementMaxDays(rulesInForceOn: string): number {
    return this.valueAt<number>(
      "snap.hearing.postponement_max_days",
      rulesInForceOn,
    );
  }
  /** How many numeric parameters are in force on a date, and how many of those have no approver recorded. */
  figureCounts(rulesInForceOn: string): { inForce: number; unchecked: number } {
    const all = Object.values(this.parametersInForce(rulesInForceOn));
    return {
      inForce: all.length,
      unchecked: all.filter((x) => !x.verified).length, // no approver recorded
    };
  }
  /** Days the agency has to supply the FNS Regional Office with case records after a request, counted from the day the request was received (7 CFR 275.21(b)(3), rule `qc.report.records_to_regional_office_days`). Throws no_parameters when no such rule is in force on that date. */
  regionalRecordsDays(receivedDate: string): number {
    return this.valueAt<number>(
      "qc.report.records_to_regional_office_days",
      receivedDate,
    );
  }
  dispositionDays(sampleMonth: string): number {
    return this.value<number>("qc.disposition_days", sampleMonth);
  }
  toleranceCents(sampleMonth: string): number {
    try {
      return this.value<number>("snap.param.tolerance", sampleMonth);
    } catch (e) {
      if (e instanceof DomainError && e.code === "no_parameters")
        throw new DomainError(
          "tolerance_not_published",
          `The QC error tolerance threshold for sample month ${sampleMonth} has not been published by FNA and has not been entered, so this review cannot be completed.`,
          CONFLICT,
        );
      throw e;
    }
  }
  /** The tolerance in force for a sample month, or null when FNA has not published one and none has been entered. */
  toleranceCentsOrNull(sampleMonth: string): number | null {
    try {
      return this.toleranceCents(sampleMonth);
    } catch (e) {
      if (e instanceof DomainError && e.code === "tolerance_not_published")
        return null;
      throw e;
    }
  }
  anyElementNatures(sampleMonth: string): number[] {
    return this.value<number[]>("qc.any_element_natures", sampleMonth);
  }
  arbitration(sampleMonth: string): {
    periodDays: number;
    holidayRules: HolidayRules;
  } {
    return {
      periodDays: this.value<number>("qc.arbitration_days", sampleMonth),
      holidayRules: this.value<HolidayRules>("qc.holiday_rules", sampleMonth),
    };
  }
  /** State share tiers of benefit costs by payment error rate. Throws no_parameters until a checked rule is loaded. */
  /** State share tiers in force on a date. Before fiscal year 2030 none are, and that is said plainly rather than as a missing-parameter error. */
  costShareTiers(
    rulesInForceOn: string,
  ): { minPer: number; sharePct: number }[] {
    try {
      return this.valueAt("snap.cost_share.tiers", rulesInForceOn);
    } catch (e) {
      if (e instanceof DomainError && e.code === "no_parameters")
        throw new DomainError(
          "cost_share_not_in_effect",
          `No State cost-share tiers are in force on ${rulesInForceOn}. The statute (7 USC 2013(a)(2)(B)) applies beginning fiscal year 2030 (October 1, 2029). Choose fiscal year 2030 or later.`,
          UNPROCESSABLE,
        );
      throw e;
    }
  }
  /** The federal share of State administrative costs in force on a date. The State pays the rest. Recorded only from fiscal year 2027, so an earlier date is refused. */
  federalAdminSharePct(rulesInForceOn: string): number {
    try {
      return this.valueAt<number>(
        "snap.admin.federal_share_pct",
        rulesInForceOn,
      );
    } catch (e) {
      if (e instanceof DomainError && e.code === "no_parameters")
        throw new DomainError(
          "admin_share_not_recorded",
          "The share of administrative costs is recorded only from fiscal year 2027 (7 USC 2025(a)). Choose fiscal year 2027 or later.",
          UNPROCESSABLE,
        );
      throw e;
    }
  }
  /** Sample-size bands for a case type and formula, as of a date, with the tier of the rule they come from. */
  sampleRule(
    caseType: "Active" | "Negative",
    formula: "standard" | "reduced",
    rulesInForceOn: string,
  ): { bands: Band[]; ruleId: string; tier: number } {
    const ruleId = `qc.sample.${caseType === "Active" ? "active" : "negative"}.${formula}`;
    const { bands } = this.valueAt<{ bands: Band[] }>(ruleId, rulesInForceOn);
    return {
      bands,
      ruleId,
      tier: this.record(ruleId, rulesInForceOn).source.tier,
    };
  }
  /** The record behind an alternative sample design (7 CFR 275.11(b)(4)): whether the design needs FNA approval, with the record's id and tier for the plan. */
  alternativeDesignRule(rulesInForceOn: string): {
    requiresApproval: boolean;
    ruleId: string;
    tier: number;
  } {
    const ruleId = ALTERNATIVE_DESIGN_RULE;
    return {
      requiresApproval: this.yesNo(ruleId, rulesInForceOn),
      ruleId,
      tier: this.record(ruleId, rulesInForceOn).source.tier,
    };
  }
  /** 7 CFR 275.11(c)(1): a household drawn for the sample is never replaced. The record must say false; the citation goes in the refusal a person sees. */
  substitutionRule(sampleMonth: string): { ruleId: string; citation: string } {
    return this.fixedYesNo(
      SUBSTITUTION_RULE,
      rulesInForceOnForSampleMonth(sampleMonth),
      false,
      "a sampled household is never replaced: the sample list keeps every row as loaded",
    );
  }
  /** 7 CFR 275.11(c)(1): a case drawn again under a new review number is reviewed again. The record must say true. */
  reselectionRule(sampleMonth: string): { ruleId: string; citation: string } {
    return this.fixedYesNo(
      RESELECTION_RULE,
      rulesInForceOnForSampleMonth(sampleMonth),
      true,
      "each review number on the sample list becomes its own review, even when the case number was drawn before",
    );
  }
  /** 7 CFR 275.11(c)(2): whether excessive undersampling must be made up within the fiscal year. Null when the record says false; else the record's id and the citation for the notice a person sees. */
  undersamplingRule(
    rulesInForceOn: string,
  ): { ruleId: string; citation: string } | null {
    const ruleId = UNDERSAMPLING_RULE;
    if (!this.yesNo(ruleId, rulesInForceOn)) return null;
    return {
      ruleId,
      citation: this.record(ruleId, rulesInForceOn).source.citation.split(
        ",",
      )[0],
    };
  }
  /** A true-or-false parameter. A record of another kind is refused with what to fix. */
  private yesNo(id: string, rulesInForceOn: string): boolean {
    const v = this.valueAt<unknown>(id, rulesInForceOn);
    if (typeof v !== "boolean")
      throw new DomainError(
        "bad_value",
        `Rule "${id}" must be true or false. Fix the record, then try again.`,
        CONFLICT,
      );
    return v;
  }
  /** A true-or-false rule the platform is built to: the record must hold the value the regulation sets, or the work stops with what to fix. */
  private fixedYesNo(
    id: string,
    rulesInForceOn: string,
    expected: boolean,
    builtTo: string,
  ): { ruleId: string; citation: string } {
    const rule = this.record(id, rulesInForceOn);
    if (this.yesNo(id, rulesInForceOn) !== expected)
      throw new DomainError(
        "bad_value",
        `Rule "${id}" from ${rule.jurisdiction} says ${String(!expected)}, but ${builtTo} (${rule.source.citation.split(",")[0]}). Set the record back to ${String(expected)}, then try again.`,
        CONFLICT,
      );
    return { ruleId: id, citation: rule.source.citation.split(",")[0] };
  }
  /** A rule record in force for this jurisdiction on a date. */
  private record(id: string, rulesInForceOn: string): RuleRecord {
    return this.engine(() =>
      this.rules.resolve(id, {
        rulesInForceOn,
        jurisdiction: this.jurisdiction,
      }),
    ).rule;
  }
  /** A corrective action threshold. The record must be a percent above 0 and at most 100, or the test cannot run. */
  private threshold(id: string, rulesInForceOn: string): RuleThreshold {
    const rule = this.record(id, rulesInForceOn);
    const value = asPercent(this.valueAt<unknown>(id, rulesInForceOn));
    if (rule.unit !== "percent" || value === null || value <= PERCENT_MIN)
      throw new DomainError(
        "bad_value",
        `Rule "${id}" from ${rule.jurisdiction} must be a percent above 0 and at most 100. Fix the record, then test the corrective action triggers again.`,
        CONFLICT,
      );
    return {
      value,
      ruleId: id,
      title: rule.title,
      citation: rule.source.citation,
      jurisdiction: rule.jurisdiction,
    };
  }
  /** One part of the test record's "or": a bare fact goes to a person; a fact at or above a threshold record is tested. */
  private item(arg: Expr, rulesInForceOn: string): CorrectiveActionItem {
    if (typeof arg === "object" && "fact" in arg)
      return { kind: "person", factId: arg.fact };
    if (typeof arg === "object" && "op" in arg && arg.op === "ge") {
      const [f, r] = arg.args;
      if (
        typeof f === "object" &&
        "fact" in f &&
        typeof r === "object" &&
        "ref" in r
      )
        return {
          kind: "tested",
          factId: f.fact,
          threshold: this.threshold(r.ref, rulesInForceOn),
        };
    }
    throw new DomainError(
      "bad_value",
      `Rule "${CORRECTIVE_ACTION_TEST_RULE}" has a part the corrective action test cannot read: ${JSON.stringify(arg)}. Make each part a fact, or a fact at or above a threshold record.`,
      CONFLICT,
    );
  }
  /**
   * The 7 CFR 275.16(b) corrective action test for a sample month, read from the qc.cap.state_level_action_required record and its threshold records for this jurisdiction.
   * The items, their order, thresholds, titles and citations all come from the records. meets() runs the whole test record through the rule engine.
   */
  correctiveActionTest(sampleMonth: string): CorrectiveActionTest {
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    const rule = this.record(CORRECTIVE_ACTION_TEST_RULE, at);
    const expr = rule.expr;
    if (
      rule.unit !== "bool" ||
      typeof expr !== "object" ||
      !("op" in expr) ||
      expr.op !== "or"
    )
      throw new DomainError(
        "bad_value",
        `Rule "${CORRECTIVE_ACTION_TEST_RULE}" from ${rule.jurisdiction} must be a true-or-false "or" of its items. Fix the record, then test the corrective action triggers again.`,
        CONFLICT,
      );
    const items = expr.args.map((x) => this.item(x, at));
    const off: Facts = Object.fromEntries(
      items.map((i) => [
        i.factId,
        i.kind === "person" ? false : BELOW_ANY_PERCENT,
      ]),
    );
    const scope = { rulesInForceOn: at, jurisdiction: this.jurisdiction };
    const meets = (factId: string, value: Percent): boolean =>
      this.engine(
        () =>
          ownValue(
            evaluate(this.rules, { ...off, [factId]: value }, scope, [
              CORRECTIVE_ACTION_TEST_RULE,
            ]).values,
            CORRECTIVE_ACTION_TEST_RULE,
          ) === true,
      );
    return {
      ruleId: CORRECTIVE_ACTION_TEST_RULE,
      citation: rule.source.citation,
      jurisdiction: rule.jurisdiction,
      items,
      meets,
      prove: async (factId, value) => {
        if (this.solverTimeoutMs === undefined)
          throw new Error(
            "The corrective action test needs the solverTimeoutMs setting to ask Z3",
          );
        const steps = meets(factId, value);
        const z = await solve(
          this.rules,
          { ...off, [factId]: value },
          scope,
          [CORRECTIVE_ACTION_TEST_RULE],
          { timeoutMs: this.solverTimeoutMs },
        );
        const met = z.values[CORRECTIVE_ACTION_TEST_RULE];
        if (met !== steps)
          throw new EngineMismatch(CORRECTIVE_ACTION_TEST_RULE, met, steps);
        return {
          met,
          ruleSetHash: z.ruleSetHash,
          scriptSha256: z.scriptSha256,
        };
      },
      belowNeedsPerson: (id) => BELOW_NEEDS_PERSON.has(id),
    };
  }
  /**
   * Runs the test record of a 7 CFR 275.12(d)(2) variance exclusion on the facts a reviewer recorded. A yes-or-no fact left out counts as no.
   * For the new-rule exclusion (vii), the window starts on the required date and ends `qc.variance_exclusion.new_provision_days` days later; a State that told the Regional Office in writing before an early start (the agency setting `earlyImplementation`) starts on its own date ((vii)(A)).
   * For the OBBB memos the window runs from the earliest version's start date to the value in force on `decisionDay`, the end date FNA had set by then; early start and the day the agency put the change in effect do not apply.
   * `problem` says what to fix when a fact is missing or the exclusion's record is not in force for the sample month. Any other rule error (an unknown jurisdiction, two records in force, a bad value) is thrown as it is.
   * `window` and `earlyImplementation` say which dates and which setting entry decided a new-rule exclusion, and `trace` holds the rules the test ran, so a cleared result can be rebuilt.
   */
  exclusionTest(
    ex: Exclusion,
    sampleMonth: string,
    earlyImplementation: EarlyStart[],
    decisionDay: string,
  ): ExclusionResult {
    if (!Object.hasOwn(EXCLUSIONS, ex.rule))
      return {
        met: false,
        citation: "7 CFR 275.12(d)(2)",
        title: ex.rule,
        problem:
          "This is not one of the variance exclusions in 7 CFR 275.12(d)(2). Choose one from the list",
      };
    if (!this.inForce(ex.rule, rulesInForceOnForSampleMonth(sampleMonth)))
      // A record not in force for the sample month must not stop the case from opening; the check says what to do instead.
      return {
        met: false,
        citation: "7 CFR 275.12(d)(2)",
        title: EXCLUSION_LABELS[ex.rule] ?? ex.rule,
        problem: `The rule for this exclusion is not in force for sample month ${sampleMonth}. Choose another exclusion, or remove it`,
      };
    return this.runExclusion(ex, sampleMonth, earlyImplementation, decisionDay);
  }
  /** Whether a record is in force for this jurisdiction on a date. Only "no record in force" answers false; every other rule error is thrown through `engine`. */
  private inForce(id: string, rulesInForceOn: string): boolean {
    try {
      this.rules.resolve(id, {
        rulesInForceOn,
        jurisdiction: this.jurisdiction,
      });
      return true;
    } catch (e) {
      if (e instanceof RuleError && e.code === "no_rule") return false;
      return this.engine<boolean>(() => {
        throw e;
      });
    }
  }
  private runExclusion(
    ex: Exclusion,
    sampleMonth: string,
    earlyImplementation: EarlyStart[],
    decisionDay: string,
  ): ExclusionResult {
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    // The dated OBBB records are read as of the day of the QC decision: a later memo moves the end date for earlier sample months too.
    const recordDay = DATED_EXCLUSIONS.includes(ex.rule) ? decisionDay : at;
    const questions = EXCLUSIONS[ex.rule];
    const facts: Facts = {};
    for (const q of questions) {
      const v = Object.hasOwn(ex.facts, q.fact) ? ex.facts[q.fact] : undefined;
      if (q.kind === "yes_no") facts[q.fact] = v === true;
      else if (
        q.kind === "date" &&
        (typeof v !== "string" || !isCalendarDate(v))
      ) {
        const rule = this.record(ex.rule, recordDay);
        return {
          met: false,
          citation: rule.source.citation,
          title: rule.title,
          problem: `Enter the date as year-month-day for "${q.label}"`,
        };
      }
    }
    const dated = DATED_EXCLUSIONS.includes(ex.rule);
    const testId = dated ? NEW_PROVISION_RULE : ex.rule;
    let window: { start: string; end: string } | undefined;
    let early: EarlyStart | undefined;
    if (dated || ex.rule === NEW_PROVISION_RULE) {
      const s = (k: string) => ex.facts[k] as string;
      let start: string, end: string;
      if (dated) {
        start = this.firstDay(ex.rule);
        end = this.valueAt<string>(ex.rule, decisionDay);
      } else {
        const required = s("v.required_implementation_date");
        const named = sameProvision(ex.facts["v.provision"]);
        early = earlyImplementation.find(
          (e) =>
            named(e.provision) && e.date < required && e.noticeDate < e.date,
        );
        start = early ? early.date : required;
        end = addDays(
          start,
          this.valueAt<number>("qc.variance_exclusion.new_provision_days", at),
        );
      }
      window = { start, end };
      const w = newProvisionFacts({
        start,
        end,
        stateImplemented: dated ? start : s("v.state_implemented_date"),
        action: s("v.action_date"),
      });
      facts["v.within_120_days_of_implementation_date"] = w.within;
      facts["v.occurred_before_state_implemented"] = w.beforeState;
    }
    const rule = this.record(ex.rule, recordDay);
    const run = this.engine(() =>
      evaluate(
        this.rules,
        facts,
        { rulesInForceOn: at, jurisdiction: this.jurisdiction },
        [testId],
      ),
    );
    return {
      met: ownValue(run.values, testId) === true,
      citation: rule.source.citation,
      title: rule.title,
      trace: run.trace,
      ...(window ? { window, earlyImplementation: early ?? null } : {}),
    };
  }
  /** The first day any version of a record applies, which starts a dated exclusion's window. */
  private firstDay(id: string): string {
    return this.rules
      .all()
      .filter((r) => r.id === id)
      .map((r) => r.effective.from)
      .sort()[0];
  }
  /**
   * The 7 CFR 275.12(d)(2) exclusions a reviewer may record, with each one's plain name, its record's title and citation in force on a date, and the questions to answer.
   * The question that names the rule change offers the provisions in the agency's early-start setting. An exclusion whose record is not in force on the date is left out; the others still list.
   */
  exclusionList(rulesInForceOn: string, earlyImplementation: EarlyStart[]) {
    const provisions = [
      ...new Set(earlyImplementation.map((e) => e.provision)),
    ];
    return Object.entries(EXCLUSIONS).flatMap(([rule, questions]) => {
      if (!this.inForce(rule, rulesInForceOn)) return [];
      const r = this.record(rule, rulesInForceOn);
      return [
        {
          rule,
          label: EXCLUSION_LABELS[rule],
          title: r.title,
          citation: r.source.citation,
          questions: questions.map((q) =>
            q.fact === PROVISION_FACT ? { ...q, options: provisions } : q,
          ),
        },
      ];
    });
  }
  /**
   * The 7 CFR 275.13(e)(1) test for reporting a negative case not complete, run on the reason the reviewer chose: the case record was not found after all reasonable efforts,
   * or the review is late and FNA approved that before.
   */
  notCompleteAllowed(
    reason: "record_not_found" | "late_with_fna_approval",
    sampleMonth: string,
  ): boolean {
    const id = "qc.negative.not_completed_no_late_reason";
    const late = reason === "late_with_fna_approval";
    return (
      this.engine(() =>
        ownValue(
          evaluate(
            this.rules,
            {
              "v.record_not_located_after_reasonable_efforts": !late,
              "v.late_only": late,
              "v.fns_prior_approval": late,
            },
            {
              rulesInForceOn: rulesInForceOnForSampleMonth(sampleMonth),
              jurisdiction: this.jurisdiction,
            },
            [id],
          ).values,
          id,
        ),
      ) === true
    );
  }
  /** The 7 CFR 275.13(c)(2) SAVE test on a negative case, run on the facts the reviewer recorded; a fact left out counts as no. */
  negativeSaveExcluded(
    facts: Record<string, boolean>,
    sampleMonth: string,
  ): boolean {
    const id = "qc.negative.save_variance_excluded";
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    const rule = this.record(id, at);
    const f: Facts = Object.fromEntries(
      (rule.inputs ?? [])
        .filter((i) => i.startsWith("fact:"))
        .map((i) => i.slice(5))
        .map((k) => [k, Object.hasOwn(facts, k) && facts[k] === true]),
    );
    return (
      this.engine(() =>
        ownValue(
          evaluate(
            this.rules,
            f,
            { rulesInForceOn: at, jurisdiction: this.jurisdiction },
            [id],
          ).values,
          id,
        ),
      ) === true
    );
  }
  /** Rule trace for the negative-case decisions that evaluate stored rule records (SAVE exclusion and not-complete reasons). */
  negativeDecisionTrace(
    sampleMonth: string,
    input: {
      saveExclusion?: Record<string, boolean>;
      notCompleteReason?: "record_not_found" | "late_with_fna_approval";
    },
  ): TraceEntry[] {
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    const scope = { rulesInForceOn: at, jurisdiction: this.jurisdiction };
    const entries: TraceEntry[] = [];
    if (input.saveExclusion) {
      const id = "qc.negative.save_variance_excluded";
      const rule = this.record(id, at);
      const f: Facts = Object.fromEntries(
        (rule.inputs ?? [])
          .filter((i) => i.startsWith("fact:"))
          .map((i) => i.slice(5))
          .map((k) => [
            k,
            Object.hasOwn(input.saveExclusion!, k) &&
              input.saveExclusion![k] === true,
          ]),
      );
      entries.push(
        ...this.engine(() => evaluate(this.rules, f, scope, [id]).trace),
      );
    }
    if (input.notCompleteReason) {
      const id = "qc.negative.not_completed_no_late_reason";
      const late = input.notCompleteReason === "late_with_fna_approval";
      entries.push(
        ...this.engine(
          () =>
            evaluate(
              this.rules,
              {
                "v.record_not_located_after_reasonable_efforts": !late,
                "v.late_only": late,
                "v.fns_prior_approval": late,
              },
              scope,
              [id],
            ).trace,
        ),
      );
    }
    const seen = new Set<string>();
    return entries.filter((t) => !seen.has(t.id) && !!seen.add(t.id));
  }
  /** Checks a frozen case rule trace against current rule records so transmission refuses unsigned tier 2 or 3 rules. */
  unsignedWeakInFrozenTrace(
    entries: readonly { id: string; tier: number; verifiedBy?: string }[],
    sampleMonth: string,
  ): string[] {
    const at = rulesInForceOnForSampleMonth(sampleMonth);
    const scope = { rulesInForceOn: at, jurisdiction: this.jurisdiction };
    const checked = entries.map((t) => {
      try {
        const r = this.rules.resolve(t.id, scope).rule;
        return {
          id: r.id,
          tier: r.source.tier,
          verifiedBy: r.source.verifiedBy,
        } as TraceEntry;
      } catch {
        return {
          id: t.id,
          tier: t.tier,
          verifiedBy: t.verifiedBy,
        } as TraceEntry;
      }
    });
    return unsignedWeakRules(checked);
  }
  caseloadChangeTolerancePct(rulesInForceOn: string): number {
    return this.valueAt<number>(
      "qc.sample.caseload_change_tolerance_pct",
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
      approvedBy: string | null;
      verified: boolean;
    }
  > {
    const scope = { rulesInForceOn, jurisdiction: this.jurisdiction };
    return Object.fromEntries(
      this.rules
        .activeIds(scope)
        .map((id) => this.rules.resolve(id, scope).rule)
        .filter((rule) => rule.kind === "parameter")
        .map((rule) => [
          rule.id,
          {
            value: rule.value,
            unit: rule.unit,
            source: rule.source.citation,
            tier: rule.source.tier,
            approvedBy: approverOf(rule.source),
            verified: approverOf(rule.source) !== null,
          },
        ]),
    );
  }
  /** Values that put the line labels on the computation sheet. */
  labelParams(sampleMonth: string) {
    return {
      earnedDeductionPct: this.value<number>(
        "snap.param.earned_ded_pct",
        sampleMonth,
      ),
      medStdCents: this.value<number>(
        "snap.param.medical_threshold",
        sampleMonth,
      ),
      excessShelterPct: this.value<number>(
        "snap.param.shelter_threshold_pct",
        sampleMonth,
      ),
      netIncomeFactorPct: this.value<number>(
        "snap.param.net_income_pct",
        sampleMonth,
      ),
    };
  }
  /** Rules used in a computation whose evidence tier is below the minimum, so the screen can say the result is provisional. */
  static provisional(
    trace: TraceEntry[],
  ): { id: string; title: string; tier: number; citation: string }[] {
    return trace
      .filter((t) => t.belowTier)
      .map((t) => ({
        id: t.id,
        title: t.title,
        tier: t.tier,
        citation: t.citation,
      }));
  }
}
