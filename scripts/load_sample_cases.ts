// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fills the public sandbox with invented sample cases on each start: the SNAP rule records from settings/rules, four public demo sign-ins (QC supervisor, QC director, QC reviewer and policy staff) and three more reviewers nobody can sign in as, nine months of finished reviews, open work in the QC supervisor's unit, two open corrective action plans, and a check of the Extra check list run, then records the rows it made as the state a scheduled reset restores. A later start writes nothing, except that it records the rows already there when the agency turned the reset on and nothing is recorded yet. The public sign-ins and their password come from domain/sample_sign_ins. It refuses to run for any agency but the training one, and in production.
 * @module scripts/load_sample_cases
 * @see docs/TRAINING_ENVIRONMENT.md; 7 CFR 275.12; 7 CFR 275.23
 * @remarks
 * Data handled: invented households (a head-of-household label, a street address, income and shelter amounts) in the training database only. It sends no mail or text, drafts no upload file and loads no real data. It also copies the sample users (with their password hashes), cases and related rows into sample_reset_rows. The demo password is public by design.
 * Access: sets up the database as the migration login (DATABASE_URL_DIRECT, when set) and loads under the database login in DATABASE_URL, the agency's app login on hosted Postgres; it acts through the case, sample, corrective action and sign-in services as the demo QC supervisor, the demo QC director, the demo QC reviewer and a loader service account (permissions used: intake:write, case:assign, case:clear, case:return, sample:manage, ca:write). With --record-current it only records the sample rows now in the database, and refuses when any other user exists.
 */
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildApp} from '../server/app.js';
import {loadDataKey} from '../server/auth/crypto.js';
import type {AuthService} from '../server/auth/service.js';
import type {Audit} from '../server/audit/chain.js';
import {loadStateConfig, type AgencyConfig} from '../server/config.js';
import {configureAgencyDatabase} from '../server/configure_agency.js';
import {one, openDbFromEnv, openPgDb, type Db} from '../server/db/client.js';
import {
  calc,
  variance,
  type Inputs,
  type Variance,
} from '../server/domain/calc.js';
import type {CaseData, CaseService} from '../server/domain/cases.js';
import {DISP_COMPLETE, ELEMS} from '../server/domain/codes.js';
import {addDays, todayYmd} from '../server/domain/deadlines.js';
import {DomainError} from '../server/domain/errors.js';
import {findingProblems, type Finding} from '../server/domain/findings.js';
import {OfficialRates} from '../server/domain/official_rates.js';
import {scanForProductionIdentifiers} from '../server/domain/ops.js';
import {CorrectiveActionService} from '../server/domain/corrective_actions.js';
import type {Principal} from '../server/policy/permissions.js';
import type {QcRules} from '../server/domain/qc_rules.js';
import {
  SampleResetRefused,
  recordSampleRows,
  type SampleIdentity,
} from '../server/domain/sample_reset.js';
import {
  DEMO_PASSWORD,
  DEMO_SIGN_INS,
} from '../server/domain/sample_sign_ins.js';
import {SampleService} from '../server/domain/sample_service.js';
import {agencySecondLookDir} from '../server/domain/second_look_rules.js';
import {
  SecondLookService,
  seededShuffle,
} from '../server/domain/second_look_service.js';
import {stageMarks} from '../server/domain/stages.js';
import {webRootFromEnv} from '../server/routes/web.js';
import {readRuleFiles} from '../server/rules/store.js';
import {randomPassword} from '../test/actor_fixture.js';
import {workCase} from '../test/case_work_fixture.js';
import {installRuleFixture} from '../test/rule_fixture.js';

/** The other reviewers in the supervisor's unit. They get a random password that nobody keeps, so nobody can sign in as them. The fourth reviewer is the public QC reviewer sign-in in DEMO_SIGN_INS. */
const REVIEWERS = [
  {email: 'reviewer_two@example.invalid', name: 'Sample reviewer two'},
  {email: 'reviewer_three@example.invalid', name: 'Sample reviewer three'},
  {email: 'reviewer_four@example.invalid', name: 'Sample reviewer four'},
] as const;
const UNIT_OFFICE = 'Demo QC unit';
const COUNTY_OFFICES = [
  'Riverbend County',
  'Lakeside County',
  'Hillcrest County',
];
const LOADER_ACCOUNT = 'sandbox_loader@example.invalid';
const LOADER_JOB = 'job:sandbox_load';

/** Every account the loader makes, and the only roles they hold. The scheduled reset records these and nothing else. */
export const SAMPLE_IDENTITY: SampleIdentity = {
  emails: [
    ...DEMO_SIGN_INS.map(s => s.email),
    ...REVIEWERS.map(r => r.email),
    LOADER_ACCOUNT,
  ],
  roles: [
    ...new Set([
      ...DEMO_SIGN_INS.flatMap(s => s.roles),
      'qc_reviewer',
      'service_adapter',
    ]),
  ],
};

/** Finished sample months, oldest first: how many cases each had and how many of them had an error above the tolerance or a smaller variance below it. The rates differ from month to month so the forecast has something to learn from. */
const MONTH_PLAN = [
  {cases: 31, errors: 5, below: 3},
  {cases: 28, errors: 4, below: 2},
  {cases: 36, errors: 7, below: 3},
  {cases: 30, errors: 3, below: 2},
  {cases: 27, errors: 6, below: 4},
  {cases: 38, errors: 4, below: 2},
  {cases: 34, errors: 8, below: 3},
  {cases: 29, errors: 5, below: 2},
  {cases: 33, errors: 6, below: 3},
] as const;
/** Open cases in the QC supervisor's unit. */
const OPEN_PLAN = {unassigned: 4, assigned: 5, returned: 3} as const;
/** Which element each error case is about, in turn: earned income most often, then shelter costs, then household composition. */
const ERROR_KINDS = [
  'earned',
  'shelter',
  'earned',
  'household',
  'earned',
  'shelter',
  'household',
  'earned',
] as const;
type ErrorKind = (typeof ERROR_KINDS)[number];

/** Household shapes, in cents a month. Every one has earned income, rent and utilities so each error kind can apply. */
const HOUSEHOLDS: Inputs[] = [
  {hh: 1, earned: 118000, unearned: 0, rent: 64000, util: 13000},
  {hh: 2, earned: 142000, unearned: 21000, rent: 78000, util: 15000},
  {hh: 3, earned: 160000, unearned: 0, rent: 86000, util: 16000},
  {hh: 4, earned: 190000, unearned: 0, rent: 98000, util: 18000},
  {hh: 2, earned: 96000, unearned: 45000, rent: 70000, util: 14000},
  {hh: 5, earned: 210000, unearned: 0, rent: 112000, util: 20000},
  {hh: 3, earned: 128000, unearned: 30000, rent: 82000, util: 15500},
].map(h => ({
  ed: false,
  cat: true,
  medical: 0,
  depcare: 0,
  child: 0,
  homeless: false,
  ...h,
}));

/** Facts for one finding, by kind: its element, the nature code for each direction (FNS-380-1 item 13), the usual discovery source and the causes it rotates through (item 14). */
const FINDING_FACTS: Record<
  ErrorKind,
  {
    elem: number;
    nature: {over: number; under: number};
    source: number;
    causes: number[];
  }
> = {
  earned: {
    elem: 311,
    nature: {over: 38, under: 44},
    source: 4,
    causes: [1, 2, 12, 14, 1, 18],
  },
  shelter: {
    elem: 363,
    nature: {over: 53, under: 52},
    source: 6,
    causes: [2, 16, 10, 1, 18],
  },
  household: {
    elem: 150,
    nature: {over: 7, under: 12},
    source: 3,
    causes: [2, 14, 10, 1, 16],
  },
};
const NARRATIVE =
  'The reviewer checked the household record against the interview and the collateral sources, then recorded each variance with its cause.';

/** Element code to its name, from the FNS-380-1 code tables. */
const ELEMENT_NAMES = new Map(
  ELEMS.flatMap(([, list]) => list.map(([code, name]) => [String(code), name])),
);

const shiftMonth = (ym: string, by: number): string => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + by;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const monthEnd = (ym: string): string => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};

export class SandboxRefused extends Error {}

/** The sandbox loader runs only for the training agency, outside production. The training agency is the one in settings/agencies/training. */
export function assertSandboxAllowed(
  cfg: Pick<AgencyConfig, 'agencyId' | 'environment'>,
  env: NodeJS.ProcessEnv = process.env,
): void {
  const training = loadStateConfig('training');
  if (cfg.environment === 'production' || env.NODE_ENV === 'production')
    throw new SandboxRefused(
      'The sample case loader does not run in production. It adds public demo sign-ins.',
    );
  if (cfg.environment !== 'training' || cfg.agencyId !== training.agencyId)
    throw new SandboxRefused(
      `The sample case loader runs only for the training agency (${training.agencyId}). This run is for "${cfg.agencyId}" (${cfg.environment}).`,
    );
}

/** What the loader needs from the running application. */
export interface SampleWorld {
  db: Db;
  cfg: AgencyConfig;
  auth: AuthService;
  svc: CaseService;
  qc: QcRules;
  audit: Audit;
}
export interface LoadSummary {
  /** True when the sample cases were already there, so nothing was written. */
  alreadyLoaded: boolean;
  months: {month: string; cases: number; errorCases: number}[];
  open: {unassigned: number; assigned: number; returned: number};
  /** What came of the Extra check list monthly run. */
  secondLook: string;
  identifierScanClean: boolean;
}

/** Rule records the sandbox needs: the federal SNAP rules in settings/rules. State files are left out; the training agency runs on federal rules alone. */
function federalSnapRules() {
  return readRuleFiles()
    .filter(
      ({file, rule}) =>
        file.startsWith('snap') &&
        !file.startsWith('snap-state') &&
        rule.jurisdiction === 'US',
    )
    .map(({rule}) => rule);
}

interface PlannedCase {
  month: string;
  index: number;
  caseNumber: string;
  reviewNo: string;
  office: string;
  ew: Inputs;
  /** The household facts the reviewer found. */
  sq: Inputs;
  kind: ErrorKind | null;
  under: boolean;
  /** An error above the tolerance, a variance below it, or neither. */
  size: 'error' | 'below' | 'none';
  /** The authorized allotment and the comparison, worked out once by `solve`. */
  solved?: {authorized: number; V: Variance};
}

/** The planned months and cases, the same on every run. Counts come from MONTH_PLAN; which case gets which result is a seeded shuffle. */
function plan(today: string): {
  finished: PlannedCase[][];
  open: PlannedCase[][];
  months: string[];
} {
  const last = shiftMonth(today.slice(0, 7), -2);
  const months = MONTH_PLAN.map((_, i) =>
    shiftMonth(last, i - MONTH_PLAN.length + 1),
  );
  let reviewNo = 200000;
  let errorTurn = 0;
  const finished = MONTH_PLAN.map((p, mi) => {
    const sizes = seededShuffle(
      [
        ...Array<'error'>(p.errors).fill('error'),
        ...Array<'below'>(p.below).fill('below'),
        ...Array<'none'>(p.cases - p.errors - p.below).fill('none'),
      ],
      `sandbox-${months[mi]}`,
    );
    return sizes.map((size, i): PlannedCase => {
      const kind =
        size === 'error'
          ? ERROR_KINDS[errorTurn++ % ERROR_KINDS.length]
          : size === 'below'
            ? i % 2
              ? 'shelter'
              : 'earned'
            : null;
      return plannedCase(months[mi], i, ++reviewNo, kind, size, mi);
    });
  });
  const thisMonth = today.slice(0, 7);
  const openMonths = [shiftMonth(thisMonth, -1), thisMonth];
  const openTotal = Object.values(OPEN_PLAN).reduce((a, b) => a + b, 0);
  const open = openMonths.map((month, mi) => {
    const share =
      mi === 0 ? Math.ceil(openTotal / 2) : Math.floor(openTotal / 2);
    return Array.from({length: share}, (_, i) =>
      plannedCase(month, i, ++reviewNo, null, 'none', mi + 20),
    );
  });
  return {finished, open, months};
}

function plannedCase(
  month: string,
  i: number,
  reviewNo: number,
  kind: ErrorKind | null,
  size: PlannedCase['size'],
  salt: number,
): PlannedCase {
  const ew = {...HOUSEHOLDS[(i + salt) % HOUSEHOLDS.length]};
  return {
    month,
    index: i,
    caseNumber: `SYN-${month}-${String(i + 1).padStart(3, '0')}`,
    reviewNo: String(reviewNo),
    office: COUNTY_OFFICES[(i + salt) % COUNTY_OFFICES.length],
    ew,
    sq: {...ew},
    kind,
    under: size !== 'none' && i % 5 === 4,
    size,
  };
}

/** Finds household facts for a case whose result is a large error, or a variance under the tolerance, by trying growing differences in the real computation. */
function solve(
  c: PlannedCase,
  w: Pick<SampleWorld, 'qc'>,
): {authorized: number; V: Variance} {
  if (c.solved) return c.solved;
  const ctx = w.qc.context(c.month);
  const tol = w.qc.toleranceCents(c.month);
  const authorized = calc(c.ew, ctx).allot;
  if (c.size === 'none' || !c.kind)
    return (c.solved = {
      authorized,
      V: variance(c.ew, c.sq, ctx, undefined, authorized),
    });
  // A one-person household has no member to remove, so its household error is a member left out.
  if (c.kind === 'household' && c.ew.hh === 1) c.under = true;
  const sign = c.under ? -1 : 1;
  const attempts =
    c.kind === 'household'
      ? [1]
      : Array.from({length: 150}, (_, k) => 500 * (k + 1));
  for (const d of attempts) {
    const sq: Inputs = {...c.ew};
    if (c.kind === 'earned') sq.earned = Math.max(0, c.ew.earned + sign * d);
    else if (c.kind === 'shelter') sq.rent = Math.max(0, c.ew.rent - sign * d);
    else sq.hh = Math.max(1, c.ew.hh - sign * d);
    const V = variance(c.ew, sq, ctx, undefined, authorized);
    const fits =
      c.size === 'error'
        ? V.over === true && V.amt > tol
        : V.over === false && V.amt >= tol * 0.3;
    if (fits) {
      c.sq = sq;
      return (c.solved = {authorized, V});
    }
  }
  throw new Error(
    `No ${c.size} example found for ${c.caseNumber} (${c.kind}). Check the tolerance for ${c.month}.`,
  );
}

/** The case, written as it stands after supervisory review, clearance and release. Reviews this old are written finished: running each one through every stage would take minutes at start-up (about a second a case). */
async function writeFinished(
  w: SampleWorld,
  c: PlannedCase,
  caseId: string,
  reviewerId: string,
  supervisorId: string,
  today: string,
): Promise<void> {
  const marks = stageMarks(w.cfg);
  const {authorized, V} = solve(c, w);
  const row = await one<{data: string}>(
    w.db,
    'SELECT data FROM cases WHERE id=$1',
    [caseId],
  );
  const data = JSON.parse(row!.data) as CaseData;
  const findings: Finding[] =
    c.size === 'error' && c.kind
      ? [
          {
            elem: FINDING_FACTS[c.kind].elem,
            nature: FINDING_FACTS[c.kind].nature[c.under ? 'under' : 'over'],
            cause:
              FINDING_FACTS[c.kind].causes[
                c.index % FINDING_FACTS[c.kind].causes.length
              ],
            finding: V.item8 as Finding['finding'],
            amount: V.amt,
            discovery: FINDING_FACTS[c.kind].source,
            verified: FINDING_FACTS[c.kind].source,
            occurrence: 2,
          },
        ]
      : [];
  const problems = findingProblems(
    findings,
    V,
    w.qc.anyElementNatures(c.month),
  );
  if (problems.length) throw new Error(`${c.caseNumber}: ${problems[0]}`);
  const clearedOn = addDays(monthEnd(c.month), 20 + (c.index % 35));
  const clearedAt = `${clearedOn > today ? today : clearedOn}T15:00:00Z`;
  const finished: CaseData = {
    ...data,
    sq: c.sq,
    sqCopied: [],
    compReviewed: true,
    ...(V.comparisonII === 'required' ? {cmp2: c.sq} : {}),
    authorized: {cents: authorized, restoredCents: 0, source: 'intake'},
    tasks: data.tasks.map(t => ({...t, st: 'Done' as const})),
    docs: data.docs.map(d => ({...d, st: 'Requested' as const})),
    findings,
    narrE: NARRATIVE,
    narrF: NARRATIVE,
    history: [
      ...data.history,
      {at: clearedAt, by: reviewerId, text: 'Review completed and submitted'},
      {at: clearedAt, by: supervisorId, text: 'A supervisor cleared the case'},
    ],
  };
  await w.db.query(
    'UPDATE cases SET data=$2, stage=$3, disposition=$4, item8=$5, error_amount=$6, cleared_by=$7, cleared_at=$8, version=version+1 WHERE id=$1',
    [
      caseId,
      JSON.stringify(finished),
      marks.released,
      DISP_COMPLETE,
      V.item8,
      V.amt,
      supervisorId,
      clearedAt,
    ],
  );
}

const faceOf = (c: PlannedCase): CaseData['face'] => ({
  head: `Sample household ${c.caseNumber.slice(4)}`,
  program: 'SNAP',
  hh: c.ew.hh,
  participation: 'Participating',
  address: `${100 + c.index} Sample Street, Example City`,
});

/** How many cases the plan holds, so a second run can tell a finished load from a broken one. */
export const plannedCaseCount = (): number =>
  MONTH_PLAN.reduce((n, p) => n + p.cases, 0) +
  Object.values(OPEN_PLAN).reduce((a, b) => a + b, 0);

async function summarize(
  w: SampleWorld,
  alreadyLoaded: boolean,
  secondLook: string,
): Promise<LoadSummary> {
  const marks = stageMarks(w.cfg);
  const supervisor = await one<{id: string}>(
    w.db,
    'SELECT id FROM users WHERE agency_id=$1 AND email=$2',
    [w.cfg.agencyId, DEMO_SIGN_INS[0].email],
  );
  const a = await w.svc.analytics(
    await w.auth.principalOf(supervisor!.id, 2, new Date()),
    {releasedOnly: true},
  );
  const open = await one<{u: number; a: number; r: number}>(
    w.db,
    `SELECT count(*) FILTER (WHERE reviewer_id IS NULL)::int AS u,
            count(*) FILTER (WHERE reviewer_id IS NOT NULL AND NOT returned)::int AS a,
            count(*) FILTER (WHERE reviewer_id IS NOT NULL AND returned)::int AS r
     FROM (SELECT c.reviewer_id,
                  EXISTS (SELECT 1 FROM clearances cl WHERE cl.case_id=c.id AND cl.decision='returned') AS returned
           FROM cases c WHERE c.agency_id=$1 AND c.stage < $2) x`,
    [w.cfg.agencyId, marks.cleared],
  );
  const scan = await scanForProductionIdentifiers(w.db, w.cfg);
  return {
    alreadyLoaded,
    months: Object.entries(a.byMonth)
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([month, m]) => ({month, cases: m.n, errorCases: m.err})),
    open: {unassigned: open!.u, assigned: open!.a, returned: open!.r},
    secondLook,
    identifierScanClean: scan.clean,
  };
}

/** Two open corrective action plans on the element with the most errors, made and moved through the real service: one waits for approval, one is still a draft. The director wrote them, so the director cannot approve them (the rule that nobody approves a plan they wrote). */
async function openCorrectiveActions(
  w: SampleWorld,
  directorId: string,
  supervisor: Principal,
  today: string,
): Promise<void> {
  const a = await w.svc.analytics(supervisor, {releasedOnly: true});
  const [element] = Object.entries(a.byElem).sort((x, y) => y[1].n - x[1].n)[0];
  const name = ELEMENT_NAMES.get(element) ?? `Element ${element}`;
  const plans = new CorrectiveActionService(w.db, w.cfg, w.audit, w.qc);
  const director = await w.auth.principalOf(directorId, 2, new Date());
  const first = await plans.create(director, {
    title: `Reduce errors in ${name.toLowerCase()}`,
    description: `Element ${element} had the most errors in the finished months. Review the verification steps and coach the reviewers.`,
    element,
    owner: DEMO_SIGN_INS[0].name,
    due: addDays(today, 45),
  });
  await plans.move(director, first.id, 'submitted', 'Ready for approval');
  await plans.create(director, {
    title: `Refresh the training on ${name.toLowerCase()}`,
    description: `Plan a refresher for element ${element} from the supervisory review findings.`,
    element,
    due: addDays(today, 90),
  });
}

/** The Extra check list monthly run, through the real service. It runs only when the list is approved and on, which needs back-test evidence from labelled cases. Invented cases cannot supply it, so the run is refused and nothing is written. */
async function tryExtraCheckRun(w: SampleWorld, month: string) {
  const svc = new SecondLookService(
    w.db,
    w.cfg,
    w.audit,
    w.qc,
    agencySecondLookDir(w.cfg.agencyId),
  );
  try {
    const run = await svc.runJob(month, LOADER_JOB);
    return `Extra check list run for ${month}: ${JSON.stringify(run)}`;
  } catch (e) {
    if (e instanceof DomainError && e.code === 'second_look_off')
      return `Extra check list left empty: no approved list is turned on, and evidence needs labelled real cases (${e.message}).`;
    throw e;
  }
}

/**
 * A database loaded before the scheduled reset existed has no recording, so the reset has nothing to restore.
 * With the reset turned on, record the sample rows now. A refusal, such as an owner account that already exists, is reported in the summary and changes nothing, so the server still starts.
 */
async function recordWhenMissing(w: SampleWorld): Promise<string> {
  if (!w.cfg.sampleReset.enabled) return '';
  const recorded = await one<{n: number}>(
    w.db,
    'SELECT 1 AS n FROM sample_reset_state WHERE agency_id=$1',
    [w.cfg.agencyId],
  );
  if (recorded) return '';
  try {
    const r = await recordSampleRows(w.db, w.cfg.agencyId, SAMPLE_IDENTITY);
    return ` Recorded ${r.rows} sample rows as the state a scheduled reset restores.`;
  } catch (e) {
    if (e instanceof SampleResetRefused)
      return ` The scheduled reset has nothing to restore: ${e.message}`;
    throw e;
  }
}

/**
 * Loads the sandbox. A second run finds the planned cases and writes nothing.
 * An earlier run that stopped part way makes this one refuse, because the half-filled database cannot be told apart from real work.
 */
export async function loadSampleCases(
  w: SampleWorld,
  opts: {today?: string} = {},
): Promise<LoadSummary> {
  assertSandboxAllowed(w.cfg);
  const today =
    opts.today ?? todayYmd(w.cfg.accountManagement.workHours.timeZone);
  const have = (await one<{n: number}>(
    w.db,
    "SELECT count(*)::int AS n FROM cases WHERE agency_id=$1 AND case_number LIKE 'SYN-%'",
    [w.cfg.agencyId],
  ))!.n;
  if (have === plannedCaseCount())
    return summarize(
      w,
      true,
      `Not run again: the sample cases were already loaded.${await recordWhenMissing(w)}`,
    );
  const users = (await one<{n: number}>(
    w.db,
    'SELECT count(*)::int AS n FROM users',
  ))!.n;
  if (have > 0 || users > 0)
    throw new SandboxRefused(
      'This database already holds users or cases from an earlier run that did not finish. Remove the database folder and start again.',
    );

  await installRuleFixture(w, federalSnapRules());

  const supervisor = DEMO_SIGN_INS[0];
  const supervisorId = await w.auth.createUser({
    ...supervisor,
    roles: [...supervisor.roles],
    password: DEMO_PASSWORD,
    office: UNIT_OFFICE,
  });
  // The public QC reviewer comes first, so it owns the assigned and returned open cases and a share of the finished reviews.
  const reviewerIds: string[] = [];
  const reviewerPublic = DEMO_SIGN_INS[2];
  reviewerIds.push(
    await w.auth.createUser({
      ...reviewerPublic,
      roles: [...reviewerPublic.roles],
      password: DEMO_PASSWORD,
      office: UNIT_OFFICE,
      supervisorId,
    }),
  );
  for (const r of REVIEWERS) {
    reviewerIds.push(
      await w.auth.createUser({
        email: r.email,
        name: r.name,
        roles: ['qc_reviewer'],
        password: randomPassword(r.email),
        office: UNIT_OFFICE,
        supervisorId,
      }),
    );
  }
  const directorId = await w.auth.createUser({
    ...DEMO_SIGN_INS[1],
    roles: [...DEMO_SIGN_INS[1].roles],
    password: DEMO_PASSWORD,
    office: UNIT_OFFICE,
  });
  const policyPublic = DEMO_SIGN_INS[3];
  await w.auth.createUser({
    ...policyPublic,
    roles: [...policyPublic.roles],
    password: DEMO_PASSWORD,
    office: UNIT_OFFICE,
  });
  const loaderId = await w.auth.createUser({
    email: LOADER_ACCOUNT,
    name: 'Sample case extract',
    kind: 'service',
    roles: ['service_adapter'],
  });
  const adapter = await w.auth.principalOf(loaderId);
  const supervisorP = await w.auth.principalOf(supervisorId, 2, new Date());
  const reviewerPrincipals = await Promise.all(
    reviewerIds.map(id => w.auth.principalOf(id, 2, new Date())),
  );

  const {finished, open, months} = plan(today);
  const samples = new SampleService(
    w.db,
    w.cfg,
    w.audit,
    w.svc,
    w.qc,
    new OfficialRates(),
  );
  for (const list of [...finished, ...open])
    await samples.loadList(supervisorP, {
      sampleMonth: list[0].month,
      caseType: 'Active',
      records: list.map(c => ({
        reviewNo: c.reviewNo,
        caseNumber: c.caseNumber,
        householdId: `SYN-HH-${c.reviewNo}`,
        clientId: `SYN-CL-${c.reviewNo}`,
      })),
    });

  const intake = async (c: PlannedCase) => {
    const {authorized} = solve(c, w);
    return w.svc.intake(adapter, {
      reviewNo: c.reviewNo,
      caseNumber: c.caseNumber,
      type: 'Active',
      sampleMonth: c.month,
      office: c.office,
      face: faceOf(c),
      ew: c.ew,
      authorized: {cents: authorized},
    });
  };
  for (const month of finished)
    for (const c of month) {
      const id = await intake(c);
      const turn = (c.index + months.indexOf(c.month)) % reviewerIds.length;
      await w.svc.assign(supervisorP, id, reviewerIds[turn]);
      await writeFinished(w, c, id, reviewerIds[turn], supervisorId, today);
    }

  // Open work: unassigned, assigned (two already in field work) and returned for another look.
  const openCases = open.flat();
  const demoReviewer = reviewerIds[0];
  let k = 0;
  for (const c of openCases) {
    const id = await intake(c);
    const slot = k++;
    if (slot < OPEN_PLAN.unassigned) continue;
    if (slot < OPEN_PLAN.unassigned + OPEN_PLAN.assigned) {
      const who = slot % 2 ? reviewerIds[1 + (slot % 3)] : demoReviewer;
      await w.svc.assign(supervisorP, id, who);
      if (slot < OPEN_PLAN.unassigned + 2) {
        const p = reviewerPrincipals[reviewerIds.indexOf(who)];
        await w.svc.advance(p, id, (await w.svc.get(p, id)).summary.version);
      }
      continue;
    }
    await w.svc.assign(supervisorP, id, demoReviewer);
    await workCase(w.svc, reviewerPrincipals[0], id);
    await w.svc.clearance(supervisorP, id, {
      decision: 'returned',
      comment:
        'The wage verification does not match the interview. Check the pay stubs and record which one you used.',
    });
  }
  await openCorrectiveActions(w, directorId, supervisorP, today);
  const secondLook = await tryExtraCheckRun(w, months.at(-1)!);
  // The rows now in place are the state a scheduled reset restores (docs/TRAINING_ENVIRONMENT.md, "Scheduled reset").
  await recordSampleRows(w.db, w.cfg.agencyId, SAMPLE_IDENTITY);
  return summarize(w, false, secondLook);
}

/**
 * Opens the database the loader writes to, after setting it up.
 * On hosted Postgres the two logins do different work. The migration login (DATABASE_URL_DIRECT) owns no table, so it makes the schema and writes the agency settings and nothing else. The app login (DATABASE_URL) holds the table rights, so it loads the cases, as the running server would.
 * With no DATABASE_URL_DIRECT (the embedded database, or one login that does both) a single connection does both, as before.
 */
async function openSandboxDb(
  env: NodeJS.ProcessEnv,
  cfg: AgencyConfig,
): Promise<Db> {
  if (env.DATABASE_URL && env.DATABASE_URL_DIRECT) {
    const setup = await openPgDb({
      url: env.DATABASE_URL_DIRECT,
      max: 1,
      production: false,
    });
    try {
      await configureAgencyDatabase(setup, cfg);
    } finally {
      await setup.close();
    }
    return openDbFromEnv(env, {production: false});
  }
  const db = await openDbFromEnv(env, {production: false});
  try {
    await configureAgencyDatabase(db, cfg);
  } catch (e) {
    await db.close();
    throw e;
  }
  return db;
}

/** Starts the application's services on the configured database, loads the sample cases and closes. */
async function main() {
  const cfg = loadStateConfig();
  assertSandboxAllowed(cfg);
  const db = await openSandboxDb(process.env, cfg);
  try {
    const key = loadDataKey(cfg.environment);
    const {app, auth, svc, qc, audit} = await buildApp({
      db,
      cfg,
      key,
      baseUrl:
        process.env.BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`,
      webRoot: webRootFromEnv(),
      logger: false,
    });
    try {
      if (process.argv.includes('--record-current')) {
        const r = await recordSampleRows(db, cfg.agencyId, SAMPLE_IDENTITY);
        console.log(
          `Recorded ${r.rows} sample rows as the state a scheduled reset restores.`,
        );
        return;
      }
      const s = await loadSampleCases({db, cfg, auth, svc, qc, audit});
      console.log(
        s.alreadyLoaded
          ? 'Sample cases are already loaded. Nothing was changed.'
          : `Loaded ${s.months.length} finished months and ${s.open.unassigned + s.open.assigned + s.open.returned} open cases.`,
      );
      console.log(s.secondLook);
      console.log(`Identifier scan clean: ${s.identifierScanClean}`);
    } finally {
      await app.close();
    }
  } finally {
    await db.close();
  }
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = e instanceof SandboxRefused ? 2 : 1;
  });
}
