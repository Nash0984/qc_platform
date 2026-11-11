// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The one seed for test and training copies: demo users and synthetic cases (the fixtures the tests use, on fixed sample months, and the opt-in command that fills an empty training database, on sample months whose deadlines fall around the seed date), and the seeded-evidence builder that plants errors in county detail files to train and back-test a second-look rule list (`seed.ts evidence ...`). The product itself never creates demo data.
 * @module tools/demo/seed
 * @remarks
 * Data handled: synthetic test data only: fictional names, a shared demo password and generated case values, including income amounts and street addresses on a fictional Demo Street; county detail files (synthetic person rows) for the evidence builder, of which only household counts, income amounts and a county name are kept.
 * Access: none - start-up script; blocked when the environment is production.
 */
import {syncWorkflowMarks} from '../../server/domain/stages.js';
import {openLocalDb, type Db} from '../../server/db/client.js';
import {loadStateConfig, type AgencyConfig} from '../../server/config.js';
import {Audit} from '../../server/audit/chain.js';
import {AuthService} from '../../server/auth/service.js';
import {seedRules} from '../../server/rules/store.js';
import {bindAgency} from '../../server/db/agency.js';
import {QcRules} from '../../server/domain/qc_rules.js';
import {CaseService} from '../../server/domain/cases.js';
import {loadDataKey} from '../../server/auth/crypto.js';
import {calc, type Inputs} from '../../server/domain/calc.js';
import {
  addDays,
  disposalDeadline,
  todayYmd,
} from '../../server/domain/deadlines.js';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {
  backtest,
  wilson,
  type LabelledCase,
} from '../../server/domain/second_look_backtest.js';
import {
  FEATURE_NAMES,
  type FeatureSet,
} from '../../server/domain/second_look_features.js';
import {indexRules} from '../../server/domain/second_look_rules.js';
import {learnRules} from '../../server/domain/second_look_train.js';
import {
  ELEMENT_CODES,
  learnElementRules,
} from '../../server/domain/second_look_elements.js';
import {publishLearned} from '../../server/domain/second_look_publish.js';

export const DEMO_PASSWORD = 'Demo-Passphrase-2026!';
/** Eligibility-system staff. Their roles come from the eligibility system's own sign-in and cannot be granted by hand, so the seed creates them the way that sign-in does (`viaIdp`), with a staff id and a manager id. */
export const DEMO_IEE_STAFF = [
  {
    email: 'ieesupervisor@demo.example',
    name: 'Grace Lindqvist',
    role: 'iee_supervisor',
    staffRef: 'DEMO-S1',
    managerRef: undefined as string | undefined,
  },
  {
    email: 'ieeworker@demo.example',
    name: 'Victor Almeida',
    role: 'iee_worker',
    staffRef: 'DEMO-W1',
    managerRef: 'DEMO-S1',
  },
];
export const DEMO_USERS = [
  {
    email: 'supervisor@demo.example',
    name: 'Dana Whitfield',
    roles: ['qc_supervisor'],
    office: 'State QC Unit',
    staffRef: 'DEMO-QS1',
  },
  {
    email: 'reviewer1@demo.example',
    name: 'Rosa Alvarez',
    roles: ['qc_reviewer'],
    office: 'Riverside County',
    staffRef: 'DEMO-QR1',
  },
  {
    email: 'reviewer2@demo.example',
    name: 'Tom Brennan',
    roles: ['qc_reviewer'],
    office: 'Riverside County',
    staffRef: 'DEMO-QR2',
  },
  {
    email: 'director@demo.example',
    name: 'Marcus Hale',
    roles: ['qc_director'],
    office: 'State QC Unit',
  },
  {
    email: 'policy@demo.example',
    name: 'Priya Nair',
    roles: ['policy_staff'],
    office: 'State Policy',
  },
  {
    email: 'county@demo.example',
    name: 'Luis Ortega',
    roles: ['county_staff'],
    office: 'Riverside County',
  },
  {
    email: 'fns@demo.example',
    name: 'Federal Reviewer',
    roles: ['fna_reviewer'],
    office: 'FNA Regional Office',
  },
  {
    email: 'admin@demo.example',
    name: 'Sam Okafor',
    roles: ['system_admin'],
    office: 'IT',
  },
  {
    email: 'securitymgr@demo.example',
    name: 'Dana Whitfield',
    roles: ['security_manager'],
    office: 'Security',
  },
  {
    email: 'auditor@demo.example',
    name: 'Ines Duarte',
    roles: ['security_auditor'],
    office: 'Security',
  },
  {
    email: 'trainer@demo.example',
    name: 'Noor Haddad',
    roles: ['trainer'],
    office: 'State QC Unit',
  },
  {
    email: 'callcenter@demo.example',
    name: 'Elena Cruz',
    roles: ['call_center_staff'],
    office: 'Riverside County',
  },
  {
    email: 'qacontractor@demo.example',
    name: 'Owen Patel',
    roles: ['qa_contractor'],
    office: 'QA Contractor',
  },
  {
    email: 'qavendor@demo.example',
    name: 'Mei Tanaka',
    roles: ['qa_vendor'],
    office: 'QA Vendor',
  },
];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const OFFICES = [
  'Riverside County',
  'Lakeview County',
  'Harbor City',
  'Ridgeway County',
  'Summit County',
];
/** Demo local agency codes (380.A.LAC), one per office above, in the same order. Synthetic. */
const LOCAL_AGENCY_CODES = ['021', '034', '047', '058', '069'];
const NAMES = [
  'Alvarez',
  'Brooks',
  'Chen',
  'Diaz',
  'Evans',
  'Foster',
  'Garcia',
  'Hughes',
  'Ibrahim',
  'Jensen',
  'Khan',
  'Lopez',
  'Moore',
  'Nguyen',
  'Owens',
  'Patel',
  'Quinn',
  'Reyes',
  'Singh',
  'Turner',
  'Underwood',
  'Vance',
  'Walker',
  'Young',
];

/** Sample months for the test fixtures: fixed, so a test gives the same result on any day. */
const FIXTURE_MONTHS = ['2026-05', '2026-06', '2026-07', '2026-08'];

/** Days from the seed date to each training case's disposition deadline, in turn. Each deadline lands on or up to a month after its number, so 24 cases give 4 late by 1 to 31 days, 8 due within a month, 8 due in one to two months and 4 in two to three months. */
const DUE_SPREAD = [0, 30, 60, 0, 30, -31];

/** The earliest sample month whose disposition deadline (the month's last day plus the disposition days in force for that month, qc.disposition_days) is on or after `target`. */
function sampleMonthDueBy(
  target: string,
  dispositionDays: (sampleMonth: string) => number,
): string {
  const prev = (m: string) => {
    const [y, mo] = m.split('-').map(Number);
    return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`;
  };
  let month = target.slice(0, 7);
  for (let k = 0; k < 24; k++) {
    const before = prev(month);
    if (disposalDeadline(before, dispositionDays(before)) < target)
      return month;
    month = before;
  }
  throw new RangeError(`No sample month has a deadline near ${target}`);
}

/** Sample months for a training copy seeded on `today`: the deadlines follow DUE_SPREAD, so the copy shows a few late cases, some due soon and most on time, whatever day it is seeded. */
export function trainingSampleMonths(
  count: number,
  today: string,
  dispositionDays: (sampleMonth: string) => number,
): string[] {
  return Array.from({length: count}, (_, i) =>
    sampleMonthDueBy(
      addDays(today, DUE_SPREAD[i % DUE_SPREAD.length]),
      dispositionDays,
    ),
  );
}

/** True with probability `p` for a draw from `r`. Written as `p > r()` because lizard 1.24 reads `r() <` as a type argument and loses the function's end. */
function chance(r: () => number, p: number) {
  return p > r();
}

export function synthCase(i: number, seed = 7, sampleMonth?: string) {
  const month = sampleMonth ?? FIXTURE_MONTHS[i % FIXTURE_MONTHS.length];
  const r = rng(seed * 1000 + i);
  const hh = 1 + Math.floor(r() * 5);
  const earned = chance(r, 0.55) ? Math.round(700 + r() * 1500) : 0;
  const unearned = chance(r, 0.4) ? Math.round(300 + r() * 700) : 0;
  const rent = Math.round(450 + r() * 900),
    util = Math.round(80 + r() * 250);
  const ew: Inputs = {
    hh,
    ed: chance(r, 0.2),
    cat: chance(r, 0.8),
    earned: earned * 100,
    unearned: unearned * 100,
    medical: (chance(r, 0.15) ? Math.round(60 + r() * 200) : 0) * 100,
    depcare: (chance(r, 0.1) ? Math.round(100 + r() * 300) : 0) * 100,
    child: 0,
    rent: rent * 100,
    util: util * 100,
    homeless: false,
  };
  const sq = {...ew};
  const roll = r();
  if (roll < 0.3 && earned)
    sq.earned = Math.round(earned * (1.1 + r() * 0.5)) * 100;
  else if (roll < 0.4)
    sq.rent = Math.max(0, rent - Math.round(150 + r() * 250)) * 100;
  else if (roll < 0.5 && unearned)
    sq.unearned = (unearned + Math.round(60 + r() * 120)) * 100;
  return {
    type: 'Active' as const,
    reviewNo: String(260000 + i + 1).padStart(6, '0'),
    caseNumber: `SYN-${100000 + Math.floor(r() * 899999)}`,
    sampleMonth: month,
    office: OFFICES[i % OFFICES.length],
    localAgencyCode: LOCAL_AGENCY_CODES[i % OFFICES.length],
    face: {
      head: `${NAMES[i % NAMES.length]} household`,
      hh,
      program: 'SNAP',
      participation: 'Participating',
      address: `${100 + i} Demo Street, Demo City`,
    },
    ew,
    sq,
  };
}

// ---- Seeded evidence for the second-look rule list ----

/** Monthly error rates by calendar month from the FFY2023 self-calculated report (October to September). */
const FFY23_MONTHLY: Record<string, number> = {
  '10': 0.1387,
  '11': 0.1924,
  '12': 0.1013,
  '01': 0.1233,
  '02': 0.1283,
  '03': 0.161,
  '04': 0.0633,
  '05': 0.1023,
  '06': 0.1649,
  '07': 0.2166,
  '08': 0.1852,
  '09': 0.2594,
};
/** Mean error dollars per error case: FFY2025 sampled $171,359 at 12.33% over 83 error cases. */
const MEAN_ERROR_DOLLARS = 255;

/** Reads CSV with quoted fields, quoted commas and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else inQ = false;
      } else f += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') {
      row.push(f);
      f = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(f);
      f = '';
      if (row.length > 1) rows.push(row);
      row = [];
    } else f += ch;
  }
  if (f || row.length) {
    row.push(f);
    if (row.length > 1) rows.push(row);
  }
  return rows;
}
const money = (s: string) => {
  const n = Number(String(s ?? '').replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
/** Deterministic number in [0,1) from text and a salt, so a run repeats exactly. */
const u = (key: string, salt: string) =>
  parseInt(
    createHash('sha256')
      .update(key + '|' + salt)
      .digest('hex')
      .slice(0, 8),
    16,
  ) / 4294967296;

interface Household {
  id: string;
  county: string;
  size: number;
  earned: number;
  unearned: number;
  children: boolean;
  married: boolean;
  elderlyDisabled: boolean;
}

export function households(files: string[]): Household[] {
  const by = new Map<string, Household>();
  for (const file of files) {
    const rows = parseCsv(readFileSync(file, 'utf8'));
    const h = rows[0].map(x => x.trim());
    const ix = (n: string) => h.indexOf(n);
    const [iAg, iCounty, iAge, iEarn, iUn, iMar, iDis, iProg] = [
      'AG ID',
      'Res Jurisdiction',
      'Age',
      'Gross Earned Income',
      'Gross Unearned Income',
      'Marital Status',
      'Disability Status',
      'Program',
    ].map(ix);
    if ([iAg, iAge, iEarn, iUn].some(x => x < 0))
      throw new Error(`${file}: expected columns missing`);
    for (const r of rows.slice(1)) {
      if (iProg >= 0 && r[iProg] !== 'SNAP') continue;
      const id = r[iAg];
      if (!id) continue;
      const age = Number(r[iAge]);
      const hh = by.get(id) ?? {
        id,
        county: r[iCounty] || 'unknown',
        size: 0,
        earned: 0,
        unearned: 0,
        children: false,
        married: false,
        elderlyDisabled: false,
      };
      hh.size += 1;
      hh.earned += money(r[iEarn]);
      hh.unearned += money(r[iUn]);
      if (age < 18) hh.children = true;
      if (age >= 60 || (iDis >= 0 && /yes|disab/i.test(r[iDis] ?? '')))
        hh.elderlyDisabled = true;
      if (iMar >= 0 && /married/i.test(r[iMar] ?? '')) hh.married = true;
      by.set(id, hh);
    }
  }
  return [...by.values()];
}

/** Sample months FFY2023 to FFY2025 (Oct 2022 to Sep 2025). The detail files carry no sample month, so each household is assigned one by a fixed hash. */
const MONTHS = Array.from({length: 36}, (_, i) => {
  const m = (9 + i) % 12;
  const y = 2022 + Math.floor((9 + i) / 12);
  return `${y}-${String(m + 1).padStart(2, '0')}`;
});

/** Relative risk by exposure, from the element mix in the reports: wages and salaries 21% of errors, unearned income and household composition next. */
function relativeRisk(h: Household): number {
  return (
    (h.earned > 0 ? 1.8 : 1) *
    (h.unearned > 0 ? 1.4 : 1) *
    (h.size >= 4 ? 1.3 : 1) *
    (h.children ? 1.15 : 1)
  );
}

/** County names become County 01, County 02 and so on, in alphabetical order of the real names, so no output names a real county. */
export function abstractCounties(
  hhs: readonly Household[],
): Map<string, string> {
  const names = [...new Set(hhs.map(h => h.county))].sort();
  return new Map(
    names.map((n, i) => [n, `County ${String(i + 1).padStart(2, '0')}`]),
  );
}

/** States become State A, State B and so on. Every file read so far covers one state, so the lookup is empty and all counties are State A; a second state's counties would be listed here. */
const STATE_OF_COUNTY: Record<string, string> = {};
export const stateLabel = (county: string): string =>
  STATE_OF_COUNTY[county] ?? 'State A';

/**
 * Planted exposure per element code: how much more likely a household is to carry an error in that element. Codes not listed here get no link to any input on hand (shelter, utilities, reporting and the like need inputs the detail files lack), so a learner should find no rule for them.
 */
function elementWeight(code: string, h: Household): number {
  const kids = h.children,
    un = h.unearned > 0,
    earn = h.earned > 0;
  switch (code) {
    case '311':
      return earn ? 6 : 0.3;
    case '312':
      return earn && h.size <= 2 ? 5 : 0.3;
    case '314':
      return earn ? 2 : 0.3;
    case '331':
    case '333':
      return un && h.elderlyDisabled ? 6 : 0.3;
    case '344':
      return un && kids ? 5 : 0.3;
    case '350':
      return un && kids && !h.married ? 6 : 0.3;
    case '150':
      return h.size >= 4 ? 4 : kids ? 2.5 : 1;
    default:
      return 1;
  }
}
/** Picks the element codes of one planted error, from the household and a fixed hash. */
function pickElement(h: Household): string[] {
  const w = ELEMENT_CODES.map(e => elementWeight(e.code, h));
  const total = w.reduce((a, b) => a + b, 0);
  let t = u(h.id, 'element') * total;
  for (let i = 0; i < w.length; i++) {
    t -= w[i];
    if (t < 0) return [ELEMENT_CODES[i].code];
  }
  return [ELEMENT_CODES[ELEMENT_CODES.length - 1].code];
}
/** More synthetic households by resampling the real-shaped ones with new ids and incomes moved by up to 15 percent, so a run can reach a target number of errors per code. */
export function expandHouseholds(
  base: readonly Household[],
  target: number,
): Household[] {
  const out = [...base];
  for (let k = 0; out.length < target; k++) {
    const b = base[Math.floor(u(String(k), 'pick') * base.length)];
    const f = 0.85 + 0.3 * u(String(k), 'jit');
    out.push({
      ...b,
      id: `${b.id}~${k}`,
      earned: Math.round(b.earned * f),
      unearned: Math.round(b.unearned * f),
    });
  }
  return out;
}

export function seedCases(
  hhs: Household[],
  withElements = false,
): LabelledCase[] {
  const label = abstractCounties(hhs);
  const withMonth = hhs.map(h => ({
    h,
    month: MONTHS[Math.floor(u(h.id, 'month') * MONTHS.length)],
  }));
  const meanRisk = new Map<string, number>();
  for (const m of MONTHS) {
    const hs = withMonth.filter(x => x.month === m);
    meanRisk.set(
      m,
      hs.length ? hs.reduce((s, x) => s + relativeRisk(x.h), 0) / hs.length : 1,
    );
  }
  return withMonth.map(({h, month}) => {
    const p = Math.min(
      0.95,
      (FFY23_MONTHLY[month.slice(5)] * relativeRisk(h)) /
        (meanRisk.get(month) || 1),
    );
    const error = u(h.id, 'error') < p;
    const dollars = error
      ? Math.max(
          1,
          Math.round(-Math.log(1 - u(h.id, 'amt')) * MEAN_ERROR_DOLLARS),
        )
      : 0;
    const need = (n: string) => ({
      ok: false as const,
      needs: ['detail.' + n],
    });
    const v = (value: number) => ({ok: true as const, value});
    const f: Record<string, ReturnType<typeof v> | ReturnType<typeof need>> =
      {};
    for (const n of FEATURE_NAMES) f[n] = need(n);
    f.HH_size_n = v(h.size);
    f.earned_by_hh_size = v(h.earned / h.size);
    f.unearned_by_hh_size = v(h.unearned / h.size);
    f.gross_by_hh_size = v((h.earned + h.unearned) / h.size);
    f.children_i = v(h.children ? 1 : 0);
    f.married = v(h.married ? 1 : 0);
    f.elderly_disabled_i = v(h.elderlyDisabled ? 1 : 0);
    return {
      key: createHash('sha256').update(h.id).digest('hex').slice(0, 16),
      month,
      features: f as unknown as FeatureSet,
      error,
      errorDollars: dollars,
      groups: {
        county: label.get(h.county) ?? 'County ??',
        state: stateLabel(h.county),
      },
      ...(withElements && error ? {elements: pickElement(h)} : {}),
    };
  });
}

/** Command line for the second-look training run: `seed.ts evidence <out.json> [--elements <errors per code>] [--publish-to <dir>] <detail.csv>...`. */
function runEvidence(args: string[]) {
  const pi = args.indexOf('--publish-to');
  const publishDir = pi >= 0 ? args.splice(pi, 2)[1] : null;
  const ei = args.indexOf('--elements');
  const perCode = ei >= 0 ? Number(args.splice(ei, 2)[1]) : 0;
  const [out, ...files] = args;
  if (!out || !files.length) {
    console.error(
      'usage: tsx tools/demo/seed.ts evidence <out.json> [--elements <errors per code>] [--publish-to <dir>] <detail.csv>...',
    );
    process.exit(2);
  }
  const base = households(files);
  // 15 percent planted error rate on average, so this many households give about perCode errors for each code.
  const hhs = perCode
    ? expandHouseholds(base, Math.ceil((ELEMENT_CODES.length * perCode) / 0.15))
    : base;
  const cases = seedCases(hhs, perCode > 0);
  // One federal fiscal year each: train FFY2023, check on FFY2024, hold out FFY2025 untouched until the final score.
  const train = cases.filter(c => c.month < '2023-10');
  const val = cases.filter(c => c.month >= '2023-10' && c.month < '2024-10');
  const hold = cases.filter(c => c.month >= '2024-10');
  const {list, card} = learnRules({
    train,
    validation: val,
    provenance: 'seeded',
  });
  const bt = backtest(hold, indexRules(list, ['core']));
  const pct = (x: number | null) =>
    x === null ? 'n/a' : (100 * x).toFixed(1) + '%';
  const iv = (i: {
    estimate: number | null;
    low: number | null;
    high: number | null;
    n: number;
  }) => `${pct(i.estimate)} (${pct(i.low)} to ${pct(i.high)}, n=${i.n})`;
  writeFileSync(
    out,
    JSON.stringify({provenance: 'seeded', cases, card}, null, 1),
  );
  console.log(
    `SEEDED labels, not real accuracy. ${cases.length} households, ${wilson(cases.filter(c => c.error).length, cases.length).estimate?.toFixed(3)} planted error rate.`,
  );
  console.log(
    `train ${train.length}, validation ${val.length}, hold-out ${hold.length}; rules kept ${list.rules.length} of ${card.rules.length} tried`,
  );
  for (const r of card.rules)
    console.log(
      `  ${r.kept ? 'keep' : 'drop'} [${r.stratum}] ${r.text} | train ${r.train.n} ${(100 * r.train.precision).toFixed(0)}% | later ${r.validation.n} | ${r.reason}`,
    );
  console.log(
    `hold-out: base rate ${iv(bt.baseRate)}; flagged ${bt.nFlagged}; precision ${iv(bt.precision)}; recall ${iv(bt.recall)}; lift ${bt.lift?.toFixed(2) ?? 'n/a'}`,
  );
  if (perCode) {
    const em = learnElementRules({
      train,
      validation: val,
      provenance: 'seeded',
    });
    console.log(
      `element codes: ${em.coverage.withRule} of ${em.coverage.codes} have a rule that held on later cases`,
    );
    for (const r of em.results)
      console.log(
        `  ${r.code} ${r.name.slice(0, 40).padEnd(40)} ${String(r.nTrain).padStart(4)}/${String(r.nLater).padStart(4)} ${r.status === 'rule' ? 'RULE   ' : 'no rule'} ${r.reason}`,
      );
  }
  if (publishDir && list.rules.length)
    console.log(
      'published',
      JSON.stringify(
        publishLearned(publishDir, 'learned_seeded_demo.csv', {list, card}),
      ),
    );
  for (const w of card.warnings) console.log('  note: ' + w);
}

export async function seedDemo(
  db: Db,
  cfg: AgencyConfig,
  auth: AuthService,
  svc: CaseService,
  count = 24,
  /** The seed date (YYYY-MM-DD) for a training copy: sample months are set so deadlines spread around it. Left out, the cases use the fixed fixture months. */
  today?: string,
) {
  if (cfg.environment === 'production')
    throw new Error('Demo seed is only for test and training deployments');
  const ids: Record<string, string> = {};
  for (const u of DEMO_USERS)
    ids[u.email] = await auth.createUser({
      email: u.email,
      name: u.name,
      password: DEMO_PASSWORD,
      provisionedBy: 'seed',
      roles: u.roles,
      office: u.office,
      // The Federal upload file names the reviewer and supervisor by staff reference number.
      ...('staffRef' in u ? {staffRef: u.staffRef} : {}),
      supervisorId: u.roles.includes('qc_reviewer')
        ? ids['supervisor@demo.example']
        : undefined,
    }); // DEMO_USERS lists the supervisor before the reviewers
  for (const u of DEMO_IEE_STAFF) {
    ids[u.email] = await auth.createUser({
      email: u.email,
      name: u.name,
      password: DEMO_PASSWORD,
      roles: [u.role],
      staffRef: u.staffRef,
      viaIdp: true,
      provisionedBy: 'seed',
    });
    if (u.managerRef)
      await db.query('UPDATE users SET staff_manager_ref=$2 WHERE id=$1', [
        ids[u.email],
        u.managerRef,
      ]);
  }
  // Letter languages: English and Spanish are named, and their legal wording is left blank for the State to enter.
  for (const [code, label] of [
    ['en', 'English'],
    ['es', 'Spanish'],
  ])
    await db.query(
      'INSERT INTO letter_languages (agency_id,language,label) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [cfg.agencyId, code, label],
    );
  // Demonstration word list, stored in the database like any State's: the State edits it on the Language access page.
  for (const [t, pl] of [
    ['adverse action', 'change to your benefits'],
    ['recertification', 'renewal'],
    ['verification', 'proof'],
    ['ineligible', 'not eligible'],
    ['utilize', 'use'],
    ['terminate', 'end'],
    ['prior to', 'before'],
  ])
    await db.query(
      'INSERT INTO plain_language_terms (agency_id,term,plain) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [cfg.agencyId, t, pl],
    );
  const adapterId = await auth.createUser({
    email: 'ies-extract@demo.example',
    name: 'IES extract adapter',
    roles: ['service_adapter'],
    kind: 'service',
  });
  const adapter = await auth.principalOf(adapterId);
  const caseIds: string[] = [];
  // Synthetic data: the State is taken to have authorized what its own figures produce, so these demo cases have no State arithmetic error.
  const qc = await QcRules.fromDb(db, cfg.brand.jurisdictionId);
  const months = today
    ? trainingSampleMonths(count, today, m => qc.dispositionDays(m))
    : [];
  for (let i = 0; i < count; i++) {
    const c = synthCase(i, 7, months[i]);
    caseIds.push(
      await svc.intake(adapter, {
        ...c,
        authorized: {cents: calc(c.ew, qc.context(c.sampleMonth)).allot},
      }),
    );
  }
  const sup = await auth.principalOf(
    ids['supervisor@demo.example'],
    2,
    new Date(),
  );
  const r1 = ids['reviewer1@demo.example'],
    r2 = ids['reviewer2@demo.example'];
  for (let i = 0; i < caseIds.length; i++)
    await svc.assign(sup, caseIds[i], i % 2 ? r2 : r1);
  return {ids, adapterId, caseIds};
}

if (
  process.argv[1] &&
  process.argv[1].endsWith('seed.ts') &&
  process.argv[2] === 'evidence'
) {
  runEvidence(process.argv.slice(3));
} else if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  // Usage: seed.ts [folder]. The folder is the argument, else QCP_DB_DIR, else data/pgdata. It only seeds an empty database, so running it twice cannot damage one.
  const dir = process.argv[2] ?? process.env.QCP_DB_DIR ?? 'data/pgdata';
  const cfg = loadStateConfig();
  if (cfg.environment === 'production') {
    console.error(
      'Refusing to seed: the demo seed is only for test and training deployments.',
    );
    process.exit(1);
  }
  const db = await openLocalDb(dir);
  const existing = (
    await db.query<{n: number}>('SELECT COUNT(*)::int AS n FROM users')
  ).rows[0].n;
  if (existing > 0) {
    console.error(
      `Refusing to seed ${dir}: it already has ${existing} users. Seeding only fills an empty database; give a new folder to start fresh.`,
    );
    await db.close();
    process.exit(1);
  }
  await bindAgency(db, cfg.agencyId, {allowMigrationLogin: true});
  await seedRules(db);
  await syncWorkflowMarks(db, cfg);
  const audit = new Audit(db, cfg.agencyId);
  const auth = new AuthService(db, cfg, audit, loadDataKey(cfg.environment));
  const svc = new CaseService(
    db,
    cfg,
    audit,
    await QcRules.fromDb(db, cfg.brand.jurisdictionId),
  );
  const r = await seedDemo(
    db,
    cfg,
    auth,
    svc,
    undefined,
    todayYmd(cfg.accountManagement.workHours.timeZone),
  );
  console.log(
    `Seeded ${DEMO_USERS.length + DEMO_IEE_STAFF.length} users and ${r.caseIds.length} synthetic cases into ${dir}. Demo accounts use the shared synthetic-only training credential.`,
  );
  await db.close();
}
