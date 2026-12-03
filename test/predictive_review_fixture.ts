// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Stores explicit multi-year closed QC reviews with independently countable outcomes.
 * @module predictive_review_fixture
 * @remarks Data handled: fabricated households in the caller's disposable database only.
 * Access: test-only; never called at startup.
 */
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import type {apiEnv} from './support.js';
import {calc} from '../server/domain/calc.js';
import {readRuleFiles, ruleKey} from '../server/rules/store.js';
import type {RuleRecord} from '../server/rules/types.js';

type Env = Awaited<ReturnType<typeof apiEnv>>;

/**
 * Each year: three household bands, each with 200 high-wage and 200 zero-wage cases.
 * In each band high-wage cases have 120 wage errors + 20 shelter errors; zero-wage
 * cases have 20 wage errors + 20 shelter errors. No case has both errors.
 * Thus a high-wage flag has general TP=420, FP=180; wage TP=360, FP=240.
 */
export async function storePredictiveReviews(
  e: Env,
  years = [2023, 2024, 2025],
) {
  await createCaseEligibilityScenario(e, {caseCount: 0});
  // Explicitly authorized test-only parameters. Do not backdate product policy
  // or represent these copied values as the federal amounts for earlier years.
  const earliest = new Map<string, RuleRecord>();
  for (const {rule} of readRuleFiles()) {
    if (
      rule.kind !== 'parameter' ||
      rule.status !== 'active' ||
      !rule.id.startsWith('snap.')
    )
      continue;
    const key = `${rule.jurisdiction}:${rule.id}`;
    if (
      !earliest.has(key) ||
      rule.effective.from < earliest.get(key)!.effective.from
    )
      earliest.set(key, rule);
  }
  for (const rule of earliest.values()) {
    if (rule.effective.from <= '2023-01-01') continue;
    const end = new Date(`${rule.effective.from}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() - 1);
    const fixture: RuleRecord = {
      ...rule,
      title: `Test-only dated input: ${rule.id}`,
      effective: {from: '2023-01-01', to: end.toISOString().slice(0, 10)},
      source: {
        citation: 'Isolated workflow test input; not historical federal policy',
        tier: 2,
      },
      notes:
        'Copied calculation values for code verification only; no policy or predictive-effectiveness claim.',
    };
    await e.db.query(
      `INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
       VALUES ($1,$2,$3,$4,$5,$6,2,$7,$8,$9)`,
      [
        ruleKey(fixture),
        fixture.id,
        fixture.jurisdiction,
        fixture.program,
        fixture.kind,
        fixture.status,
        fixture.effective.from,
        fixture.effective.to,
        JSON.stringify(fixture),
      ],
    );
  }
  await e.qc.reload(e.db);
  for (const year of years) await appendPredictiveReviewYear(e, year);
}

export async function appendPredictiveReviewYear(
  e: Env,
  year: number,
  frozenAt?: string,
) {
  await storePredictiveReviewRows(e, predictiveReviewRows(year, frozenAt));
}

export function predictiveReviewRows(year: number, frozenAt?: string) {
  return [1, 2, 4].flatMap(hh =>
    Array.from({length: 400}, (_, i) => {
      const high = i < 200;
      const wage = high ? i % 10 < 6 : i % 10 === 0;
      const shelter = i % 10 === 9;
      const code = wage ? 311 : shelter ? 363 : null;
      return {
        id: `qc-${year}-${hh}-${i}`,
        month: `${year}-06`,
        item8: code ? 2 : 1,
        cents: code ? 20000 : 0,
        frozen_at: frozenAt ?? `${year}-08-01T12:00:00Z`,
        data: JSON.stringify({
          face: {program: 'SNAP', hh},
          ew: {
            hh,
            ed: false,
            cat: false,
            earned: high ? hh * 100000 : 0,
            unearned: 0,
            medical: 0,
            depcare: 0,
            child: 0,
            rent: 0,
            util: 0,
            homeless: false,
          },
          sq: {
            hh,
            ed: false,
            cat: false,
            earned: 0,
            unearned: 0,
            medical: 0,
            depcare: 0,
            child: 0,
            rent: 0,
            util: 0,
            homeless: false,
          },
          authorized: {cents: 30000, restoredCents: 0, source: 'intake'},
          findings: code ? [{elem: code, amount: 20000}] : [],
        }),
      };
    }),
  );
}

export async function storePredictiveReviewRows(
  e: Env,
  rows: ReturnType<typeof predictiveReviewRows>,
  stage: 'cleared' | 'released' = 'cleared',
) {
  calc(JSON.parse(rows[0].data).ew, e.qc.context(rows[0].month));
  await e.db.transaction(async tx => {
    await tx.query(
      `INSERT INTO cases (id,agency_id,review_no,case_number,case_type,sample_month,office,stage,disposition,item8,error_amount,due_date,data,created_at)
       SELECT id,$2,id,id,'Active',month,'Test County',stage_mark($3),'1',item8,cents,(month||'-01')::date,data,(month||'-15T12:00:00Z')::timestamptz
       FROM jsonb_to_recordset($1::jsonb) AS r(id text,month text,data text,item8 int,cents bigint)`,
      [JSON.stringify(rows), e.cfg.agencyId, stage],
    );
    await tx.query(
      `INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by,frozen_at)
       SELECT id,1,$2,item8,30000,cents,false,repeat('a',64),'[]',repeat('a',64),'test',frozen_at::timestamptz
       FROM jsonb_to_recordset($1::jsonb) AS r(id text,item8 int,cents bigint,frozen_at text)`,
      [JSON.stringify(rows), e.cfg.agencyId],
    );
  });
}
