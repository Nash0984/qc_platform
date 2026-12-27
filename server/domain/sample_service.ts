// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sampling and the payment error rate: sets the monthly sampling frame and annual plan (a formula, or an alternative design with the FNA approval reference), loads the sample list of drawn records and refuses a row that would replace a drawn household, reads the plan with the cases drawn so far, the year's reviews that are not on the sample list, and a notice when the list falls further behind the plan than the agency's undersampling limit, and computes the agency-weighted payment error rate beside the FNA-published rate with the cost-share tier it implies.
 * @module domain/sample_service
 * @see 7 CFR 275.11(a)(2), 275.11(b), 275.11(b)(4), 275.11(c)(1), 275.11(c)(2); 7 CFR 275.23(b)(2); settings/data/snap-state-error-rates.json
 * @remarks
 * Data handled: review numbers and case numbers on the sample list, universe counts and aggregate dollars; no names, SSN or addresses; every change is audited.
 * Access: `sample:manage` (a person) to set frames, plans and lists; `sample:manage` or statewide analytics access to read the plan; any person for the rate, but its facts need statewide access.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { QcRules } from "./qc_rules.js";
import type { OfficialRates } from "./official_rates.js";
import type { DataDictionaryService } from "./data_dictionary.js";
import { costShare, costShareRateFiscalYear } from "./costshare.js";
import {
  fiscalYearOf,
  monthsOfFiscalYear,
  requiredSample,
  weightedRate,
} from "./sampling.js";

const MONTH = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const TYPE = z.enum(["Active", "Negative"]);
/** Sample designs: the two formulas of 7 CFR 275.11(b), and an alternative design under 275.11(b)(4). */
export const FORMULAS = ["standard", "reduced", "alternative"] as const;
type Formula = (typeof FORMULAS)[number];
/** `sampling.undersampleLimitPct` is in percent of the plan's share so far. */
const PERCENT = 100;
/** Longest FNA approval reference kept: a letter number or memo title, not the letter. */
const APPROVAL_REF_MAX = 200;
interface FactSource {
  paymentErrorFacts(p: Principal): Promise<
    {
      sampleMonth: string;
      allot: number;
      over: number;
      under: number;
      rated: boolean;
    }[]
  >;
}
const pct = (x: number | null) =>
  x === null ? null : Math.round(x * 100_0000) / 1_0000; // percent with four decimals, for display of a computed fraction

/** Sampling and the payment error rate: the monthly frame, the annual sample size from 7 CFR 275.11(b), the sample list, and the agency-computed weighted rate set beside what FNA published. */
export class SampleService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: FactSource,
    private qc: QcRules,
    private official: OfficialRates,
    private dict?: Pick<DataDictionaryService, "problems">,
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
      resourceType: "sample",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private log(
    p: Principal,
    action: string,
    rid: string | undefined,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "sample",
      resourceId: rid,
      outcome: "success",
      detail,
    });
  }
  private manage(p: Principal, action: string) {
    if (p.kind !== "human" || !this.policy.has(p, "sample:manage"))
      return this.deny(p, action, "requires sample:manage as a person");
    return undefined;
  }

  async setFrame(p: Principal, input: unknown) {
    await this.manage(p, "sample.frame.set");
    const b = z
      .object({
        sampleMonth: MONTH,
        caseType: TYPE,
        universeSize: z.number().int().min(0).max(5_000_000),
      })
      .strict()
      .parse(input);
    const prev = await one<{ universe_size: number }>(
      this.db,
      "SELECT universe_size FROM sample_frames WHERE agency_id=$1 AND sample_month=$2 AND case_type=$3",
      [this.t, b.sampleMonth, b.caseType],
    );
    await this.db.query(
      "INSERT INTO sample_frames (agency_id,sample_month,case_type,universe_size,set_by) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (agency_id,sample_month,case_type) DO UPDATE SET universe_size=$4, set_by=$5, set_at=now()",
      [this.t, b.sampleMonth, b.caseType, b.universeSize, p.id],
    );
    await this.log(p, "sample.frame.set", `${b.sampleMonth}/${b.caseType}`, {
      universeSize: b.universeSize,
      previous: prev?.universe_size ?? null,
    });
  }

  /** Loads the drawn records for a month. All or nothing; a record already loaded the same way is skipped, one that conflicts is refused. */
  async loadList(p: Principal, input: unknown) {
    await this.manage(p, "sample.list.load");
    const b = z
      .object({
        sampleMonth: MONTH,
        caseType: TYPE,
        records: z
          .array(
            z
              .object({
                reviewNo: z.string().regex(/^\d{6}$/),
                caseNumber: z.string().trim().min(1).max(40),
                householdId: z.string().min(1).max(40).optional(),
                clientId: z.string().min(1).max(40).optional(),
              })
              .strict(),
          )
          .min(1)
          .max(20_000),
      })
      .strict()
      .parse(input);
    const bad = await this.dict?.problems(b.records);
    if (bad?.length)
      throw new DomainError(
        "bad_identifiers",
        `The file does not match the State's data dictionary. Nothing was loaded. ${bad.slice(0, 5).join("; ")}${bad.length > 5 ? `; and ${bad.length - 5} more` : ""}`,
        422,
      );
    const seen = new Set<string>();
    for (const r of b.records) {
      if (seen.has(r.reviewNo))
        throw new DomainError(
          "duplicate_in_file",
          `Review number ${r.reviewNo} appears twice in the file`,
          422,
        );
      seen.add(r.reviewNo);
    }
    // 7 CFR 275.11(c)(1): read where a loaded row could replace a drawn household.
    const noSubstitution = this.qc.substitutionRule(b.sampleMonth);
    const out = await this.db.transaction(async (tx) => {
      let added = 0,
        skipped = 0;
      for (const r of b.records) {
        const ex = await one<{
          sample_month: string;
          case_type: "Active" | "Negative";
          case_number: string;
        }>(
          tx,
          "SELECT sample_month, case_type, case_number FROM sample_list WHERE agency_id=$1 AND review_no=$2",
          [this.t, r.reviewNo],
        );
        if (ex) {
          if (
            ex.sample_month === b.sampleMonth &&
            ex.case_type === b.caseType &&
            ex.case_number === r.caseNumber
          ) {
            skipped++;
            continue;
          }
          throw new DomainError(
            "conflict",
            `Review number ${r.reviewNo} is already on the list for ${ex.sample_month}, ${ex.case_type}, case ${ex.case_number}. A household drawn for the sample cannot be replaced (${noSubstitution.citation}: "substitutions are not acceptable"). Nothing in this file was loaded. Remove that row from the file, or give a new draw its own review number, then load the file again.`,
            409,
          );
        }
        await tx.query(
          "INSERT INTO sample_list (agency_id,sample_month,case_type,review_no,case_number,household_id,client_id,loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            this.t,
            b.sampleMonth,
            b.caseType,
            r.reviewNo,
            r.caseNumber,
            r.householdId ?? null,
            r.clientId ?? null,
            p.id,
          ],
        );
        added++;
      }
      return { added, skipped };
    });
    await this.log(p, "sample.list.load", `${b.sampleMonth}/${b.caseType}`, {
      ...out,
      ruleId: noSubstitution.ruleId,
    });
    return out;
  }

  /**
   * Sets the annual plan. With the standard or reduced formula the minimum sample size follows from the average monthly caseload and the rule in force for the year.
   * With an alternative design (7 CFR 275.11(b)(4)) the regulation gives no formula, so the plan takes the sample size FNA approved and, when the record says approval is needed, the approval's reference.
   */
  async setPlan(p: Principal, input: unknown) {
    await this.manage(p, "sample.plan.set");
    const b = z
      .object({
        fiscalYear: z.number().int().min(2000).max(2100),
        caseType: TYPE,
        avgMonthlyCaseload: z.number().int().min(0).max(5_000_000),
        formula: z.enum(FORMULAS).default("standard"),
        reliabilityStatement: z.boolean().default(false),
        fnaApprovalRef: z
          .string()
          .trim()
          .min(1)
          .max(APPROVAL_REF_MAX)
          .optional(),
        requiredAnnual: z.number().int().min(1).max(5_000_000).optional(),
      })
      .strict()
      .parse(input);
    if (b.formula === "reduced" && !b.reliabilityStatement)
      throw new DomainError(
        "reliability_statement_required",
        "The reduced formula needs the sampling-plan statement that the sample size will not be used to challenge error rates (7 CFR 275.11(a)(2)(iii) and (iv))",
        422,
      );
    const rulesInForceOn = `${b.fiscalYear - 1}-10-01`;
    let rule: { ruleId: string; tier: number };
    let required: number;
    if (b.formula === "alternative") {
      const alt = this.qc.alternativeDesignRule(rulesInForceOn);
      if (alt.requiresApproval && !b.fnaApprovalRef)
        throw new DomainError(
          "invalid",
          "An alternative sample design needs FNA approval (7 CFR 275.11(b)(4)). Enter the reference of the FNA approval letter, then save the plan again.",
          422,
        );
      if (b.requiredAnnual === undefined)
        throw new DomainError(
          "invalid",
          "An alternative sample design has no formula in 7 CFR 275.11(b)(4). Enter the annual sample size FNA approved, then save the plan again.",
          422,
        );
      rule = alt;
      required = b.requiredAnnual;
    } else {
      if (b.requiredAnnual !== undefined || b.fnaApprovalRef !== undefined)
        throw new DomainError(
          "invalid",
          `The ${b.formula} formula sets the sample size from the caseload (7 CFR 275.11(b)), and needs no FNA approval. Leave out the sample size and the approval reference, or choose the alternative design.`,
          422,
        );
      const sized = this.qc.sampleRule(b.caseType, b.formula, rulesInForceOn);
      rule = sized;
      required = requiredSample(sized.bands, b.avgMonthlyCaseload);
    }
    const ref = b.fnaApprovalRef ?? null;
    await this.db.query(
      `INSERT INTO sample_plans (agency_id,fiscal_year,case_type,avg_monthly_caseload,formula,required_annual,rule_id,rule_tier,reliability_statement,set_by,fna_approval_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (agency_id,fiscal_year,case_type) DO UPDATE SET avg_monthly_caseload=$4, formula=$5, required_annual=$6, rule_id=$7, rule_tier=$8, reliability_statement=$9, set_by=$10, fna_approval_ref=$11, set_at=now()`,
      [
        this.t,
        b.fiscalYear,
        b.caseType,
        b.avgMonthlyCaseload,
        b.formula,
        required,
        rule.ruleId,
        rule.tier,
        b.reliabilityStatement,
        p.id,
        ref,
      ],
    );
    await this.log(p, "sample.plan.set", `FY${b.fiscalYear}/${b.caseType}`, {
      ...b,
      required,
      ruleId: rule.ruleId,
      ruleTier: rule.tier,
    });
    return {
      requiredAnnual: required,
      monthlyTarget: Math.ceil(required / 12),
      ruleId: rule.ruleId,
      ruleTier: rule.tier,
    };
  }

  /** The plan with what has happened against it: frames set, reviews completed, and whether caseload growth means a larger sample (275.11(b)(3)). */
  async plan(
    p: Principal,
    fiscalYear: number,
    caseType: "Active" | "Negative" = "Active",
  ) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "sample:manage") ||
        this.policy.analyticsScope(p) === "state"
      )
    )
      return this.deny(p, "sample.plan.read", "statewide access is required");
    const plan = await one<{
      agency_id: string;
      fiscal_year: number;
      case_type: "Active" | "Negative";
      avg_monthly_caseload: number;
      formula: Formula;
      required_annual: number;
      rule_id: string;
      rule_tier: number;
      reliability_statement: boolean;
      fna_approval_ref: string | null;
      set_by: string;
      set_at: Date;
    }>(
      this.db,
      "SELECT * FROM sample_plans WHERE agency_id=$1 AND fiscal_year=$2 AND case_type=$3",
      [this.t, fiscalYear, caseType],
    );
    const months = monthsOfFiscalYear(fiscalYear);
    const frames = await q<{ sample_month: string; universe_size: number }>(
      this.db,
      "SELECT sample_month, universe_size FROM sample_frames WHERE agency_id=$1 AND case_type=$2 AND sample_month = ANY($3)",
      [this.t, caseType, months],
    );
    const list = await q<{
      sample_month: string;
      listed: number;
      received: number;
    }>(
      this.db,
      "SELECT sample_month, count(*)::int AS listed, count(case_id)::int AS received FROM sample_list WHERE agency_id=$1 AND case_type=$2 AND sample_month = ANY($3) GROUP BY sample_month",
      [this.t, caseType, months],
    );
    const fmap = new Map(
      frames.map((f) => [f.sample_month, Number(f.universe_size)]),
    );
    const lmap = new Map(list.map((l) => [l.sample_month, l]));
    // QC reviews in this year's sample months that are not on the loaded sample list do not count as drawn. Say so, so "drawn to date 0" is not read as "no reviews".
    const inYear = await one<{ reviews: number; off_list: number }>(
      this.db,
      "SELECT count(*)::int AS reviews, count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM sample_list s WHERE s.agency_id=c.agency_id AND s.review_no=c.review_no))::int AS off_list FROM cases c WHERE c.agency_id=$1 AND c.case_type=$2 AND c.kind='qc' AND c.sample_month = ANY($3)",
      [this.t, caseType, months],
    );
    const reviewsInThisYear = inYear?.reviews ?? 0,
      notOnSampleList = inYear?.off_list ?? 0;
    const undersampling = this.undersampling(
      fiscalYear,
      months,
      lmap,
      plan?.required_annual ?? 0,
    );
    let growth: {
      actualAvg: number;
      pctOverEstimate: number;
      largerSampleRequired: boolean;
      requiredAtActual: number | null;
    } | null = null;
    if (plan && fmap.size) {
      const actualAvg = Math.round(
        [...fmap.values()].reduce((a, b) => a + b, 0) / fmap.size,
      );
      const over =
        plan.avg_monthly_caseload > 0
          ? ((actualAvg - plan.avg_monthly_caseload) /
              plan.avg_monthly_caseload) *
            100
          : 0;
      const larger =
        over > this.qc.caseloadChangeTolerancePct(`${fiscalYear - 1}-10-01`);
      growth = {
        actualAvg,
        pctOverEstimate: Math.round(over * 100) / 100,
        largerSampleRequired: larger,
        // An alternative design has no formula to size the sample at the actual caseload; FNA approves its size.
        requiredAtActual:
          larger && plan.formula !== "alternative"
            ? requiredSample(
                this.qc.sampleRule(
                  caseType,
                  plan.formula,
                  `${fiscalYear - 1}-10-01`,
                ).bands,
                actualAvg,
              )
            : null,
      };
    }
    return {
      fiscalYear,
      caseType,
      plan: plan
        ? {
            avgMonthlyCaseload: plan.avg_monthly_caseload,
            formula: plan.formula,
            requiredAnnual: plan.required_annual,
            monthlyTarget: Math.ceil(plan.required_annual / 12),
            ruleId: plan.rule_id,
            ruleTier: plan.rule_tier,
            reliabilityStatement: plan.reliability_statement,
            fnaApprovalRef: plan.fna_approval_ref,
          }
        : null,
      months: months.map((m) => ({
        month: m,
        universe: fmap.get(m) ?? null,
        listed: lmap.get(m)?.listed ?? 0,
        received: lmap.get(m)?.received ?? 0,
      })),
      growth,
      ...undersampling,
      reviewsInThisYear,
      notOnSampleList,
      offListNotice: notOnSampleList
        ? `${notOnSampleList} of the ${reviewsInThisYear} ${caseType} reviews with a sample month in fiscal year ${fiscalYear} are not on the loaded sample list, so they are not counted as drawn and the shortfall cannot be checked. Load the sample list for those months.`
        : null,
    };
  }

  /**
   * 7 CFR 275.11(c)(2): "Excessive undersampling must be corrected during the annual review period."
   * The plan's share so far is the annual size times the fiscal-year months from October through the latest month with a list, over 12.
   * The shortfall is that share, rounded up to whole cases, less the rows drawn so far. Past `sampling.undersampleLimitPct` percent of the share it is excessive,
   * and the notice says how many cases to add before the fiscal year ends. Neither 7 CFR 275 nor Handbook 310 says what "excessive" is, so the agency sets it.
   */
  private undersampling(
    fiscalYear: number,
    months: string[],
    lmap: Map<string, { listed: number }>,
    requiredAnnual: number,
  ): {
    drawnToDate: number;
    undersampledBy: number;
    undersampleNotice: string | null;
  } {
    const drawnToDate = [...lmap.values()].reduce((a, l) => a + l.listed, 0);
    const monthsPassed =
      months.findLastIndex((m) => (lmap.get(m)?.listed ?? 0) > 0) + 1;
    const share = (requiredAnnual * monthsPassed) / months.length;
    const undersampledBy = Math.max(0, Math.ceil(share) - drawnToDate);
    const pctShort = share > 0 ? (undersampledBy / share) * PERCENT : 0;
    const rule =
      pctShort > this.cfg.sampling.undersampleLimitPct
        ? this.qc.undersamplingRule(`${fiscalYear - 1}-10-01`)
        : null;
    const noun = undersampledBy === 1 ? "case" : "cases";
    return {
      drawnToDate,
      undersampledBy,
      undersampleNotice: rule
        ? `The sample list is ${undersampledBy} ${noun} short of the plan so far this fiscal year. Draw ${undersampledBy} more ${noun} at random from the whole frame before fiscal year ${fiscalYear} ends, as ${rule.citation} requires.`
        : null,
    };
  }

  /** The agency-computed weighted payment error rate for a fiscal year, with FNA's published figures for the same year beside it. */
  async paymentErrorRate(p: Principal, fiscalYear: number) {
    if (p.kind !== "human")
      return this.deny(p, "sample.rate.read", "people only");
    const allFacts = await this.cases.paymentErrorFacts(p);
    const computeYear = async (fy: number) => {
      const facts = allFacts.filter((f) => fiscalYearOf(f.sampleMonth) === fy);
      const unrated = facts.filter((f) => !f.rated).length;
      const frames = await q<{ sample_month: string; universe_size: number }>(
        this.db,
        "SELECT sample_month, universe_size FROM sample_frames WHERE agency_id=$1 AND case_type='Active' AND sample_month = ANY($2)",
        [this.t, monthsOfFiscalYear(fy)],
      );
      const universe = Object.fromEntries(
        frames.map((f) => [f.sample_month, Number(f.universe_size)]),
      );
      return {
        unrated,
        computed: weightedRate(
          facts.filter((f) => f.rated),
          universe,
        ),
      };
    };
    const { unrated, computed } = await computeYear(fiscalYear);
    const state = this.cfg.brand.jurisdictionId;
    const published = state ? this.official.forState(state, fiscalYear) : null;
    const national = this.official.forNation(fiscalYear);
    const rulesInForceOn = `${fiscalYear}-09-30`;
    const rateFiscalYear = costShareRateFiscalYear(fiscalYear);
    const computedPct = computed.rate === null ? null : computed.rate * 100;
    let costShareResult: {
      computed:
        | { inForce: true; sharePct: number; tier: string }
        | { inForce: false; code: string }
        | null;
      published:
        | { inForce: true; sharePct: number; tier: string }
        | { inForce: false; code: string }
        | null;
      rateYearMapping: string;
    };
    try {
      const tiers = this.qc.costShareTiers(rulesInForceOn);
      const rateYear = await computeYear(rateFiscalYear);
      const rateComputedPct =
        rateYear.computed.rate === null ? null : rateYear.computed.rate * 100;
      const ratePublished = state
        ? this.official.forState(state, rateFiscalYear)
        : null;
      const toTier = (rate: number | null) => {
        if (rate === null) return null;
        const c = costShare(rate, 0, tiers);
        return { inForce: true as const, sharePct: c.sharePct, tier: c.tier };
      };
      costShareResult = {
        computed: toTier(rateComputedPct),
        published: toTier(ratePublished?.pct ?? null),
        rateYearMapping: `FY${rateFiscalYear}`,
      };
    } catch (e) {
      if (e instanceof DomainError && e.code === "cost_share_not_in_effect") {
        const notInForce = { inForce: false as const, code: e.code };
        costShareResult = {
          computed: computedPct === null ? null : notInForce,
          published: published === null ? null : notInForce,
          rateYearMapping: `FY${rateFiscalYear}`,
        };
      } else {
        throw e;
      }
    }
    await this.log(p, "sample.rate.read", `FY${fiscalYear}`, {
      completed: computed.completed,
      missingFrames: computed.missingFrames,
    });
    return {
      fiscalYear,
      method: "state_weighted_before_federal_regression",
      jurisdiction: state ?? null,
      computed: {
        ...computed,
        overPct: pct(computed.overRate),
        underPct: pct(computed.underRate),
        ratePct: pct(computed.rate),
        unratedReviews: unrated,
      },
      published: {
        state: published,
        national: national,
        stateRankLowToHigh:
          published && state ? this.rank(fiscalYear, state) : null,
      },
      comparison: {
        computedMinusPublishedPoints:
          computedPct !== null && published
            ? Math.round((computedPct - published.pct) * 100) / 100
            : null,
        computedMinusNationalPoints:
          computedPct !== null && national
            ? Math.round((computedPct - national.pct) * 100) / 100
            : null,
        publishedToNationalPct:
          published && national
            ? Math.round((published.pct / national.pct) * 10000) / 100
            : null,
      },
      costShare: costShareResult,
    };
  }
  private rank(
    fy: number,
    state: string,
  ): { position: number; of: number } | null {
    const all = this.official.allStates(fy).sort((a, b) => a.pct - b.pct);
    const i = all.findIndex((x) => x.jurisdiction === state);
    return i < 0 ? null : { position: i + 1, of: all.length };
  }
}
