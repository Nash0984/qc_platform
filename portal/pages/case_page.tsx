// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The case screen: stage tracker, field-work tasks and contact log, the QC income and deduction computation with a waterfall chart, utility-standard check and the disposition of the review (Form FNS-380-1 item 7 for an active case, Form FNS-245 item N for a negative case), the FNS-245 findings of a completed negative review (items H to M) with the SAVE facts of 7 CFR 275.13(c)(2), the reason a negative review is not complete (7 CFR 275.13(e)(1)), error findings with the 7 CFR 275.12(d)(2) variance exclusion each may record, the FNS-380-1 household schedule (item 11 and sections 3 to 5) with its entry panel on the Findings tab, the household's language and interpreter need, narratives, supervisory review (clear or return), reopening a cleared case that is not yet released, and a record preview that shows the schedule items and what is still missing.
 * @module pages/case_page
 * @see 7 CFR 273.9(d)(6)(iii)
 * @see P.L. 119-21
 * @see FNS-380-1 items 11, 12-19 and 20-61
 * @see FNS-245 item N; 7 CFR 275.13(e)
 * @see Handbook steps 211-214
 * @see QC PM 09-02
 * @remarks
 * Data handled: Household head name, address, household size, income and expense amounts, contact outcomes and narratives; the household schedule (age, employment, income, resources and citizenship status by person number, with no name, SSN, date of birth or address). Nothing is stored in the browser except the chosen tab (session storage); date of birth and SSN digits are never shown here.
 * Access: Viewing needs a case read permission. Editing needs case:work:assigned and being the assigned reviewer before supervisory review; clearing or returning needs case:clear with step-up; reopening a cleared, unreleased case needs case:reopen with step-up and a reason; the regional panel needs regional:record; recording a second-party review needs case:second_party_review. The server enforces these.
 */
import {safely} from '@/lib/safely';
import {
  allowedNatures,
  chosenNature,
  itemsInWords,
  itemsToChoose,
} from './finding_form';
import CaseChatFacts from '@/components/app/case_chat_facts';
import {CaseEligibilityReplay} from '@/components/app/case_eligibility_replay';
import {Fns245ReportingForm} from '@/components/app/fns245_reporting_form';
import type {Fns245Report} from '../../shared/fns245_fields.js';
import {
  CaseSuggestions,
  type CaseSuggestion,
} from '@/components/app/case_suggestions';
import {
  TextField,
  AreaField,
  ErrorSummary,
  Form,
  useCheck,
} from '@/components/app/form';
import {useEffect, useRef, useState} from 'react';
import {Textarea} from '@/components/ui/textarea';
import {
  S,
  api,
  canOpen,
  has,
  hasAny,
  money,
  fmtD,
  fmtM,
  marks,
  saveFile,
  cite,
  type ApiError,
  type Case,
  type Reference,
} from '@/lib/api';
import {useApi, useStepUp, useUrlTab} from '@/lib/hooks';
import {
  Banner,
  DueChip,
  ErrorBox,
  Loading,
  Panel,
  PageHead,
} from '@/components/app/bits';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Checkbox} from '@/components/ui/checkbox';
import {Tabs, TabsContent, TabsList, TabsTrigger} from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DialogDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {cn} from '@/lib/utils';
import {merge3} from '@/lib/save_merge';
import {gateItemLabel, isOpenTask, type GateItem} from '@/lib/gate_items';
import {CaseHistory, RegionalPanel} from '@/pages/case_extras';
import RegionalRecordRequests from '@/components/app/case/regional_record_requests';
import SecondPartyReview from '@/components/app/case/second_party_review';
import HouseholdSchedule from '@/components/app/case/household_schedule';
import {
  HOUSEHOLD_FIELDS,
  INCOME_AMOUNT_LABEL,
  INCOME_PERSON_FIELD,
  INCOME_SOURCE_FIELDS,
  INCOME_TYPE_LABEL,
  MEMBER_FIELDS,
  NOT_COLLECTED,
  plain,
  recordText,
  type ScheduleField,
} from '../../shared/fns380_schedule_fields.js';
import {LanguagePanel} from '@/pages/case_language';
import {PeoplePanel} from '@/pages/people';
import {SecondLookCasePanel} from '@/pages/second_look_case_panel';
import {CaseDocuments} from '@/components/app/case_documents';
import {toast} from 'sonner';
import {
  TERMS,
  supervisoryReviewStage,
  fmtDateTime,
  fmtLong,
  inSentence,
  plural,
} from '@/lib/terms';

/** The case inputs one side of the comparison starts from. */
interface Inputs {
  hh: number;
  ed: boolean;
  cat: boolean;
  earned: number;
  unearned: number;
  medical: number;
  depcare: number;
  child: number;
  rent: number;
  util: number;
  homeless: boolean;
  homelessActual?: boolean;
  initial?: boolean;
  elig?: {members: {id: string}[]};
  uf?: {
    heatCool: boolean;
    energyAssistance: boolean;
    otherUtility: boolean;
    phone: boolean;
    region?: string;
  };
}
/** One computed side of the comparison; L holds the result lines by number. */
interface Calc {
  L: Record<number, number>;
  elig: boolean;
  reason: string;
  allot: number;
}
interface Variance {
  a: Calc;
  b: Calc;
  amt: number;
  code: 1 | 2 | 3 | 4;
  over: boolean | null;
  item8: 1 | 2 | 3 | 4;
  item71: 1 | 2 | 3 | 4 | 5 | null;
  comparisonII:
    | 'not_applicable'
    | 'not_needed'
    | 'done'
    | 'required'
    | 'ineligible_unresolved'
    | 'threshold_unpublished';
  authorizedCents: number | null;
}
interface Finding {
  elem: number;
  nature: number;
  cause: number;
  finding: number;
  amount: number;
  discovery: number;
  verified: number;
  occurrence: number;
  note?: string;
  /** The 7 CFR 275.12(d)(2) exclusion that leaves this variance out of the error, and its facts. */
  exclusion?: {rule: string; facts: Record<string, boolean | string>};
}
/** The FNS-245 findings of a negative review: the item codes, the 7 CFR 275.13(c)(2) SAVE facts and the 7 CFR 275.13(e)(1) reason a review is not complete. */
type NegReview = Record<string, unknown> & {
  saveExclusion?: Record<string, boolean>;
  notCompleteReason?: string;
};
interface CaseData {
  face: {
    head: string;
    hh: number;
    program: string;
    participation: string;
    address?: string;
  };
  ew: Inputs;
  sq: Inputs;
  wageEvidenceReviewId?: string;
  /** QC figures that still hold the copied agency figure; the reviewer enters or confirms each one. */
  sqCopied?: string[];
  authorized?: {
    cents: number;
    restoredCents: number;
    source: string;
    note?: string;
  };
  cmp2?: Inputs;
  tasks: {k: string; label: string; st: string; due?: string; req: boolean}[];
  docs: {elem: number; label: string; st: string}[];
  findings: Finding[];
  narrE: string;
  narrF: string;
  compReviewed: boolean;
  negDone: boolean;
  negativeReview?: NegReview;
  fns245?: Fns245Report;
  /** The FNS-380-1 household schedule an active case holds once the reviewer enters it. */
  schedule?: Record<string, unknown>;
  history: {at: string; by: string; byName?: string | null; text: string}[];
  returnComment?: string;
}
/** One case in full, as /api/cases/:id sends it. */
interface CaseRecord {
  summary: Case & {
    caseNumber: string;
    type: string;
    hh: number;
    item8: number | null;
    errorAmount: number | null;
    clearedBy: string | null;
    /** FNS-380-1 item 7 code; null until recorded. */
    disposition: string | null;
    version: number;
  };
  flags: {code: string; text: string}[];
  data: CaseData;
  variance: Variance | null;
  calculationBlocked?: string | null;
  gate: {
    ok: boolean;
    /** A note says what happens next. It is not a task, so it has no Done or To do label. */
    items: GateItem[];
  };
  clearances: {
    id: number;
    decision: string;
    comment: string | null;
    amendments: {field: string; reason: string}[];
    at: string;
  }[];
  contacts: {
    id: string;
    kind: string;
    outcome: string;
    source: string | null;
    infoDate: string | null;
    at: string;
    by: string;
  }[];
  toleranceCents: number | null;
  lines: [number, string][];
  provisional: unknown;
  hitl: CaseSuggestion[];
}
/** One input by name. Money and counts are numbers and the yes/no inputs are booleans; the table rows treat both by their `n` or `b` kind. */
const field = (o: Inputs, k: string): number =>
  (o as unknown as Record<string, number>)[k];
const utilityFacts = (): [string, string, string][] => [
  [
    'heatCool',
    'Pays its own heating or cooling cost, separate from rent',
    `Gives the heating and cooling standard (${cite('heating_cooling_standard')}).`,
  ],
  [
    'energyAssistance',
    'Energy-assistance payment of more than $20 in this or the last 12 months',
    'LIHEAP or a similar program, paid to or for the household. Qualifies for the heating and cooling standard only with an elderly or disabled member (P.L. 119-21).',
  ],
  [
    'otherUtility',
    'Pays another utility (electric, gas, water, sewer, trash)',
    'Gives the limited standard where the jurisdiction has one.',
  ],
  ['phone', 'Pays for a telephone', 'Gives the telephone standard.'],
];
/** Supervisory review decisions as the history shows them. */
const DECISION: Record<string, string> = {
  cleared: 'Cleared',
  returned: 'Returned to the reviewer',
};
/** The parts of the record a supervisor can change during supervisory review. */
const AMEND: Record<string, string> = {
  narrE: 'Case narrative',
  narrF: 'Worksheet narrative',
};
const BASIS: Record<string, string> = {
  heating_cooling: 'Jurisdiction heating and cooling standard',
  non_heating: 'Jurisdiction limited utility standard',
  phone_only: 'Jurisdiction telephone standard',
};
interface UtilityResult {
  status: string;
  reason?: string;
  basis?: string;
  amount?: number;
  relation?: string;
  entered?: number;
  ruleId?: string;
}
/** What the utility standard panel says for each answer of the server's utility check. */
function utilityMessage(r: UtilityResult | null): string {
  if (!r) return 'Checking';
  if (r.status === 'facts_missing')
    return 'Record the utility facts to see the jurisdiction standard.';
  if (r.status === 'no_state')
    return 'This agency runs on Federal rules only, so there is no jurisdiction utility standard to compare.';
  if (r.status === 'resolved') {
    if (r.basis === 'none')
      return 'No qualifying utility cost, so no standard applies.';
    return `${BASIS[r.basis!] ?? 'Jurisdiction utility standard'}: ${money(r.amount!)}.`;
  }
  if (r.status === 'needs_rule')
    return 'The energy-assistance rule is not in force for this date, so the standard cannot be decided yet. See Rules and sources.';
  if (r.status === 'no_rule')
    return `No ${(BASIS[r.basis!] ?? 'Jurisdiction utility standard').replace(/^Jurisdiction /, '')} is in force for this date. See Rules and sources.`;
  return 'The check could not be run. Reload the page to try again.';
}
/** The jurisdiction's utility standard for the QC finding, from the rules, beside the amount the reviewer entered. */
function UtilityCheck({
  id,
  sq,
  editable,
  version,
  patch,
}: {
  id: string;
  sq: Inputs;
  editable: boolean;
  version: number;
  patch: (p: object) => Promise<void>;
}) {
  const [r, setR] = useState<UtilityResult | null>(null);
  const key = JSON.stringify([sq.uf, sq.util, sq.hh, sq.ed, version]);
  useEffect(() => {
    let on = true;
    api<UtilityResult>('GET', `/api/cases/${id}/utility-check`)
      .then(x => on && setR(x))
      .catch(
        () =>
          on && setR({status: 'error', reason: 'The check could not be run'}),
      );
    return () => {
      on = false;
    };
  }, [id, key]);
  const uf = sq.uf ?? {
    heatCool: false,
    energyAssistance: false,
    otherUtility: false,
    phone: false,
  };
  const msg = utilityMessage(r);
  return (
    <Panel title="Utility standard">
      <div className="space-y-2">
        {utilityFacts().map(([k, l, h]) => (
          <label key={k} className="flex items-start gap-2 text-sm">
            <Checkbox
              disabled={!editable}
              checked={!!uf[k as keyof typeof uf]}
              onCheckedChange={safely(c =>
                patch({sq: {...sq, uf: {...uf, [k]: !!c}}}),
              )}
              aria-label={l}
              className="mt-0.5"
            />
            <span>
              {l}
              <span className="block text-xs text-muted-foreground">{h}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-3 text-sm" role="status">
        <b>{msg}</b>
      </p>
      {r?.status === 'resolved' && r.basis !== 'none' && (
        <p
          className={cn(
            'text-xs',
            r.relation === 'differs' ? 'text-bad' : 'text-muted-foreground',
          )}
        >
          {r.relation === 'equals'
            ? 'The utilities entered above match it.'
            : `The utilities entered above are ${money(r.entered!)}. A different amount is allowed only if the household uses its actual costs.`}{' '}
          Rule: {r.ruleId}.
        </p>
      )}
    </Panel>
  );
}

const FIND = ['', '', 'Overissuance', 'Underissuance', 'Ineligible'];
const INPUTS: [string, string, 'n' | 'b'][] = [
  ['hh', 'Household size', 'n'],
  ['earned', 'Gross earned income', 'n'],
  ['unearned', 'Gross unearned income', 'n'],
  ['medical', 'Medical expenses', 'n'],
  ['depcare', 'Dependent care', 'n'],
  ['child', 'Child support paid', 'n'],
  ['rent', 'Rent / mortgage', 'n'],
  ['util', 'Utilities', 'n'],
  ['ed', 'Elderly or disabled member', 'b'],
  ['cat', 'Categorically eligible', 'b'],
  ['homeless', 'Homeless', 'b'],
  ['homelessActual', 'Homeless household chose actual shelter costs', 'b'],
];

/** A round step, in cents, for 4 axis lines that reach at least `top` cents: 1, 2, 2.5 or 5 times a power of ten, so no two lines show the same amount. */
function axisStep(top: number): number {
  const raw = Math.max(top, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return ([1, 2, 2.5, 5, 10].find(m => m * p >= raw) ?? 10) * p;
}

function Waterfall({V}: {V: Variance}) {
  const A = V.a.L,
    B = V.b.L;
  // With no gross income on either side there is nothing to deduct, so a sentence says so in place of an empty chart.
  if (Math.max(A[9], B[9]) <= 0)
    return (
      <p className="text-sm text-muted-foreground">
        Neither figure has any gross income for the sample month, so there is no
        income to deduct from. Net income is $0.
      </p>
    );
  const steps = (
    [
      ['Gross income', A[9], B[9], 't'],
      ['Earned deduction', A[11], B[11], 'd'],
      ['Standard deduction', A[13], B[13], 'd'],
      ['Medical', A[15], B[15], 'd'],
      ['Dependent care', A[17], B[17], 'd'],
      ['Child support', A[19], B[19], 'd'],
      ['Homeless shelter', A[21], B[21], 'd'],
      ['Shelter', A[29], B[29], 'd'],
      ['Net income', A[30], B[30], 't'],
    ] as [string, number, number, string][]
  ).filter(s => s[3] === 't' || s[1] || s[2]);
  const pos: [number, number][][] = [[], []];
  [A, B].forEach((L, si) => {
    let r = L[9];
    steps.forEach(s => {
      const v = s[1 + si] as number;
      if (s[3] === 't') pos[si].push([0, v]);
      else {
        const to = Math.max(0, r - v);
        pos[si].push([to, r]);
        r = to;
      }
    });
  });
  const W = 720,
    H = 300,
    mL = 52,
    mR = 10,
    mT = 30,
    mB = 52,
    gw = (W - mL - mR) / steps.length,
    bw = Math.min(30, gw * 0.34);
  const step = axisStep(Math.max(A[9], B[9]) * 1.04);
  const mx = step * 4;
  const y = (v: number) => mT + (1 - v / mx) * (H - mT - mB);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      width="100%"
      role="img"
      aria-label="Income waterfall from gross income to net income, agency figure and QC figure"
    >
      {[0, 1, 2, 3, 4].map(g => {
        const v = step * g;
        return (
          <g key={g}>
            <line
              x1={mL}
              x2={W - mR}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeDasharray={g ? '2 3' : '0'}
            />
            <text
              x={mL - 6}
              y={y(v) + 4}
              textAnchor="end"
              fontSize={12}
              fill="var(--muted-foreground)"
            >
              {money(v)}
            </text>
          </g>
        );
      })}
      {steps.map((st, i) => {
        const gx = mL + gw * i,
          x1 = gx + gw / 2 - bw - 1.5,
          x2 = gx + gw / 2 + 1.5,
          d = st[2] - st[1];
        const w = st[0].split(' '),
          l1 =
            w.length > 1
              ? w.slice(0, Math.ceil(w.length / 2)).join(' ')
              : st[0],
          l2 = w.length > 1 ? w.slice(Math.ceil(w.length / 2)).join(' ') : '';
        return (
          <g key={st[0]}>
            {[0, 1].map(si => {
              const [lo, hi] = pos[si][i];
              const top = y(hi),
                h = Math.max(1.5, y(lo) - top);
              const x = si ? x2 : x1;
              return (
                <g key={si}>
                  <rect
                    x={x}
                    y={top}
                    width={bw}
                    height={h}
                    rx={2}
                    fill={
                      si === 0
                        ? 'var(--secondary)'
                        : st[3] === 't'
                          ? 'var(--primary)'
                          : 'var(--info)'
                    }
                    stroke={si === 0 ? 'var(--muted-foreground)' : 'none'}
                    strokeDasharray="3 2"
                  />
                  {si === 1 && (
                    <text
                      x={x + bw / 2}
                      y={top - 5}
                      textAnchor="middle"
                      fontSize={12}
                      fill="var(--foreground)"
                    >
                      {st[3] === 'd' ? '−' : ''}
                      {money(st[2])}
                    </text>
                  )}
                </g>
              );
            })}
            {Math.abs(d) >= 100 && (
              <text
                x={gx + gw / 2}
                y={13}
                textAnchor="middle"
                fontSize={12.5}
                fontWeight={600}
                fill="var(--bad)"
              >
                {d > 0 ? '+' : '−'}
                {money(Math.abs(d))}
              </text>
            )}
            <text
              x={gx + gw / 2}
              y={H - mB + 18}
              textAnchor="middle"
              fontSize={12.5}
              fill="var(--muted-foreground)"
            >
              {l1}
            </text>
            {l2 && (
              <text
                x={gx + gw / 2}
                y={H - mB + 31}
                textAnchor="middle"
                fontSize={12.5}
                fill="var(--muted-foreground)"
              >
                {l2}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** The case record preview as /api/cases/:id/record sends it. Money is whole dollars, as the record holds it. */
interface RecordData {
  /** The household schedule items by their `item{n}_{name}` key; a blank is null. */
  [item: string]: unknown;
  item7_disposition: number | null;
  members: Record<string, unknown>[];
  income: Record<string, unknown>[];
  /** What the household schedule still needs, or has that does not fit the case. */
  schedule_problems: string[];
  review_no: string;
  case_number: string;
  sample_month: string;
  review_type: string;
  item8_finding: number | null;
  item10_error_amount: number;
  qc_allotment: number | null;
  item9_allotment_under_review: number | null;
  ew_recomputed_allotment: number | null;
  item71_allotment_test: number | null;
  findings: Record<string, number>[];
  due_by: string;
  cleared_by: string | null;
  cleared_by_name: string | null;
  transmitted_at: string | null;
}
/** Whole dollars as the record holds them. */
const dollars = (n: number | null) =>
  n === null ? 'Not recorded' : money(n * 100);
/** The record's finding items, by FNS-380-1 item number. */
const RECORD_FINDING_ITEMS: [string, string][] = [
  ['item12_element', 'Item 12, element'],
  ['item13_nature', 'Item 13, nature'],
  ['item14_cause', 'Item 14, cause'],
  ['item15_finding', 'Item 15, finding'],
  ['item16_amount', 'Item 16, amount'],
  ['item17_discovery', 'Item 17, discovery'],
  ['item18_verified', 'Item 18, verified'],
  ['item19_occurrence', 'Item 19, occurrence'],
];

/** One schedule item as the record preview shows it: a code with its words, a date, whole dollars or a number. A blank is "Not recorded". */
const itemText = (f: ScheduleField, v: unknown): string => {
  if (v === null || v === undefined) return recordText(null);
  if (f.kind === 'code')
    return `${plain(v)} ${S.ref!.SCHEDULE.lists[f.list!]?.[plain(v)] ?? ''}`.trim();
  if (f.kind === 'date') return fmtD(plain(v));
  if (f.kind === 'dollars' && typeof v === 'number') return money(v * 100);
  return plain(v);
};
const incomeTypeText = (v: unknown) =>
  v === null || v === undefined
    ? recordText(null)
    : `${plain(v)} ${S.ref!.SCHEDULE.lists.incomeType[plain(v)] ?? ''}`.trim();
const incomeAmountText = (v: unknown) =>
  typeof v === 'number' ? money(v * 100) : recordText(v);

function RecordPreview({id}: {id: string}) {
  const {data, error, loading} = useApi<{record: RecordData}>(
    `/api/cases/${id}/record`,
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const r = data?.record;
  if (!r) return <Loading />;
  const rows: [string, string][] = [
    ['Review number', r.review_no],
    ['Case number', r.case_number],
    ['Sample month', fmtM(r.sample_month)],
    ['Case type', r.review_type],
    [
      'Item 7, disposition',
      r.item7_disposition === null
        ? 'Not recorded'
        : `${r.item7_disposition} ${S.ref!.DISP[r.item7_disposition] ?? ''}`.trim(),
    ],
    [
      'Item 8, finding',
      r.item8_finding === null
        ? 'Not recorded'
        : `${r.item8_finding} ${r.item8_finding === 1 ? 'Correct' : (FIND[r.item8_finding] ?? '')}`.trim(),
    ],
    ['Item 9, allotment under review', dollars(r.item9_allotment_under_review)],
    ['Item 10, error amount', dollars(r.item10_error_amount)],
    [
      'Item 11, case classification',
      itemText(
        HOUSEHOLD_FIELDS.caseClassification,
        r.item11_case_classification,
      ),
    ],
    [`${TERMS.qcFigure} allotment`, dollars(r.qc_allotment)],
    [
      `${TERMS.stateFigure} allotment, worked again by QC`,
      dollars(r.ew_recomputed_allotment),
    ],
    [
      'Allotment test (item 71)',
      r.item71_allotment_test === null
        ? 'Not needed'
        : String(r.item71_allotment_test),
    ],
    ['Due', fmtLong(r.due_by)],
    [
      'Cleared by',
      r.cleared_by ? (r.cleared_by_name ?? 'A supervisor') : 'Not cleared yet',
    ],
    [
      'Sent to the Federal office',
      r.transmitted_at ? fmtLong(r.transmitted_at) : 'Not sent yet',
    ],
  ];
  return (
    <Panel
      title="Case record preview"
      hint="Preview only. Nothing is sent from this page."
    >
      <dl className="grid grid-cols-[minmax(12rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {r.findings.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <Table aria-label="Findings in the case record">
            <TableHeader>
              <TableRow>
                {RECORD_FINDING_ITEMS.map(([k, l]) => (
                  <TableHead key={k}>{l}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.findings.map((f, i) => (
                <TableRow key={i}>
                  {RECORD_FINDING_ITEMS.map(([k]) => (
                    <TableCell key={k} className="mono">
                      {k === 'item16_amount' ? dollars(f[k]) : f[k]}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          No findings are in the record.
        </p>
      )}
      <h3 className="mt-4 text-base font-bold">
        Household schedule (items 20 to 45)
      </h3>
      <dl className="mt-2 grid grid-cols-[minmax(12rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
        {(Object.values(HOUSEHOLD_FIELDS) as ScheduleField[])
          .filter(f => f.item !== '11')
          .map(f => (
            <div key={f.preview} className="contents">
              <dt className="text-muted-foreground">
                Item {f.item}, {f.label}
              </dt>
              <dd>{itemText(f, r[f.preview])}</dd>
            </div>
          ))}
      </dl>
      <h3 className="mt-4 text-base font-bold">
        Household members (items 46 to 58)
      </h3>
      {r.members.length > 0 ? (
        <div className="mt-2 overflow-x-auto">
          <Table aria-label="Household members in the case record">
            <TableHeader>
              <TableRow>
                {(
                  [
                    MEMBER_FIELDS.personNumber,
                    ...Object.values(MEMBER_FIELDS).filter(
                      f => f.item !== '46',
                    ),
                  ] as ScheduleField[]
                ).map(f => (
                  <TableHead key={f.preview}>
                    Item {f.item}, {f.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.members.map((m, i) => (
                <TableRow key={i}>
                  {(
                    [
                      MEMBER_FIELDS.personNumber,
                      ...Object.values(MEMBER_FIELDS).filter(
                        f => f.item !== '46',
                      ),
                    ] as ScheduleField[]
                  ).map(f => (
                    <TableCell key={f.preview} className="mono">
                      {itemText(f, m[f.preview])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {recordText(null)}. No household members are in the record.
        </p>
      )}
      <h3 className="mt-4 text-base font-bold">
        Income by member (items 59 to 67)
      </h3>
      {r.income.length > 0 ? (
        <div className="mt-2 overflow-x-auto">
          <Table aria-label="Income by member in the case record">
            <TableHeader>
              <TableRow>
                <TableHead>
                  Item {INCOME_PERSON_FIELD.item}, {INCOME_PERSON_FIELD.label}
                </TableHead>
                {INCOME_SOURCE_FIELDS.flatMap((f, n) => [
                  <TableHead key={f.type.preview}>
                    Item {f.type.item}, {INCOME_TYPE_LABEL}, source {n + 1}
                  </TableHead>,
                  <TableHead key={f.amount.preview}>
                    Item {f.amount.item}, {INCOME_AMOUNT_LABEL}, source {n + 1}
                  </TableHead>,
                ])}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.income.map((row, i) => (
                <TableRow key={i}>
                  <TableCell className="mono">
                    {String(row[INCOME_PERSON_FIELD.preview])}
                  </TableCell>
                  {INCOME_SOURCE_FIELDS.flatMap(f => [
                    <TableCell key={f.type.preview} className="mono">
                      {incomeTypeText(row[f.type.preview])}
                    </TableCell>,
                    <TableCell key={f.amount.preview} className="mono">
                      {incomeAmountText(row[f.amount.preview])}
                    </TableCell>,
                  ])}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {recordText(null)}. No income lines are in the record.
        </p>
      )}
      {r.schedule_problems.length > 0 && (
        <>
          <h3 className="mt-4 text-base font-bold">
            Still missing, or does not fit the case
          </h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {r.schedule_problems.map(p => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        The FNS-380-1 record layout is not verified, and the Federal upload file
        does not carry the household schedule yet. Item 8, item 10 and items 12
        to 19 follow the Handbook code tables. Not collected:{' '}
        {NOT_COLLECTED.map(([n, why]) => `item ${n} (${why})`).join(' ')}
      </p>
    </Panel>
  );
}

/** The three-digit local agency code the State gives this office. The Federal upload file needs it for every case (FNS-380 item 380.A.LAC). Saved by a person who may work the case; the server checks that. */
function LocalAgencyCodeField({id}: {id: string}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    [
      'code',
      /^\d{3}$/.test(code),
      'Enter the three-digit local agency code the State gives this office.',
    ],
  ]);
  const save = async () => {
    setBusy(true);
    try {
      await api('PATCH', `/api/cases/${id}`, {
        version: 0,
        localAgencyCode: code,
      });
      toast.success('Local agency code saved');
      setCode('');
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Form check={chk} onSubmit={chk.submit(save)} className="mt-3">
      <TextField
        id={chk.id('code')}
        error={chk.err('code')}
        label="Local agency code"
        hint="Three digits, as the State gives this office. The Federal upload file needs it."
        className="max-w-xs"
        inputMode="numeric"
        maxLength={3}
        value={code}
        onChange={e => setCode(e.target.value)}
      />
      <Button type="submit" disabled={busy} variant="outline">
        Save local agency code
      </Button>
    </Form>
  );
}

export default function CasePage({
  id,
  go,
}: {
  id: string;
  go: (t: string) => void;
}) {
  const from = new URLSearchParams(location.hash.split('?')[1] ?? '').get(
    'from',
  );
  const back =
    from === 'review' && canOpen('review')
      ? {to: '/review', label: 'Back to supervisory review'}
      : from === 'my-tasks' && canOpen('my-tasks')
        ? {to: '/my-tasks', label: 'Back to My tasks'}
        : from === 'workspace'
          ? {to: '/', label: 'Back to Home'}
          : {to: '/cases', label: 'Back to all cases'};
  const {
    data: C,
    error,
    loading,
    reload,
  } = useApi<CaseRecord>(`/api/cases/${id}`);
  const stepUp = useStepUp();
  // Saves run one at a time, each on the version the previous save returned. Two saves close together (leaving one narrative box, then switching tabs) would otherwise both send the version on screen, and the server would refuse the second as someone else's change.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const savedVersion = useRef<{id: string; version: number} | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useUrlTab('overview', [
    'overview',
    'field',
    'comp',
    'findings',
    'narr',
    'docs',
    'record',
  ]);
  const [addF, setAddF] = useState(false);
  const [savedAt, setSavedAt] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [eligibilityLink, setEligibilityLink] = useState<{
    id: string;
    version: number;
  }>();
  /** The server's refusal of a return with no comment, shown at the comment box. */
  const [commentErr, setCommentErr] = useState<string | undefined>();
  const [am, setAm] = useState({field: '', text: '', reason: ''});
  const [reopenWhy, setReopenWhy] = useState('');
  const [letter, setLetter] = useState<string | null>(null);
  const [ct, setCt] = useState({
    kind: 'Phone call',
    outcome: '',
    source: '',
    infoDate: '',
  });
  const ctChk = useCheck([
    [
      'outcome',
      ct.outcome.trim().length >= 3,
      'Write who was contacted and what came of it',
    ],
  ]);
  const amChk = useCheck([
    ['text', !am.field || am.text.trim().length >= 5, 'Write the new text'],
    [
      'reason',
      !am.field || am.reason.trim().length >= 5,
      'Write the reason for the change',
    ],
  ]);
  const reopenChk = useCheck([
    [
      'reason',
      reopenWhy.trim().length >= 5,
      'Write at least 5 characters on why you are reopening this case',
    ],
  ]);
  // Each case gets its own browser tab title, so two open cases can be told apart.
  useEffect(() => {
    if (!C?.summary) return;
    const brand =
      document.title.split(' · ').slice(1).join(' · ') || 'QC Platform';
    document.title = `${C.summary.head}, review ${C.summary.reviewNo} · ${brand}`;
  }, [C]);
  if (loading && !C) return <Loading />;
  if (error && !C) return <ErrorBox e={error} />;
  if (!C) return <Loading />;
  const s = C.summary,
    stages: string[] = S.ref!.stages,
    R = S.ref!,
    V = C.variance,
    copied = C.data.sqCopied ?? [];
  /** Saves a QC figure; entering it, or leaving it as it is, takes it off the copied list. */
  const saveFigure = (k: string, sq: Inputs) =>
    patch({sq, sqCopied: copied.filter(x => x !== k)});
  const editable =
    has('case:work:assigned') &&
    s.reviewerId === S.me!.user!.id &&
    s.stage < marks().supervisory_review;
  const canClear = has('case:clear') && s.stage === marks().supervisory_review;
  // A released case is reopened only by a Regional Office return, so the button shows on a cleared case only.
  const canReopen = has('case:reopen') && s.stage === marks().cleared;
  const clearedOn: string | undefined = [...(C.clearances ?? [])]
    .reverse()
    .find(c => c.decision === 'cleared')?.at;
  /** The newest version this page knows: the last save's answer, or the one on screen. */
  const latestVersion = () => {
    const last = savedVersion.current;
    return last?.id === id && last.version > s.version
      ? last.version
      : s.version;
  };
  /** Runs a write after the writes already waiting, so each sends the newest version. */
  const queued = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = saving.current.then(fn);
    saving.current = run.catch(() => undefined);
    return run;
  };
  /** Saves a change; true when it was saved. */
  const patchOk = (p: object): Promise<boolean> => {
    // The record the change was made on. A change waiting in the queue is applied to the newest record, not to this one, so an earlier save is never undone.
    const base = C.data as unknown as Record<string, unknown>;
    return queued(async () => {
      try {
        const fresh = await api<CaseRecord>('GET', `/api/cases/${id}`);
        const now = fresh.data as unknown as Record<string, unknown>;
        const send: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(p)) {
          const m = merge3(base[k], v, now[k]);
          if (!m) {
            toast.error(
              'Someone changed this part of the case while you worked. The page now shows the newest version. Make your change again.',
            );
            void reload();
            return false;
          }
          send[k] = m.value;
        }
        const r = await api<{version: number}>('PATCH', `/api/cases/${id}`, {
          version: fresh.summary.version,
          patch: send,
        });
        savedVersion.current = {id, version: r.version};
        await reload();
        return true;
      } catch (e) {
        savedVersion.current = null;
        toast.error((e as ApiError).message);
        if ((e as ApiError).status === 409) void reload();
        return false;
      }
    });
  };
  const patch = async (p: object) => {
    await patchOk(p);
  };
  const advance = () =>
    queued(async () => {
      try {
        await api('POST', `/api/cases/${id}/advance`, {
          version: latestVersion(),
        });
        savedVersion.current = null;
        await reload();
        toast.success(`Moved to ${stages[s.stage + 1] ?? 'the next stage'}`);
      } catch (e) {
        toast.error(
          (e as ApiError).code === 'gate_open'
            ? 'Finish the items marked To do, then move the case on.'
            : (e as ApiError).message,
        );
        void reload();
      }
    });
  const decide = async (decision: 'cleared' | 'returned') => {
    if (busy) return;
    setBusy(true);
    // A spread object has an index signature, so a field named at run time can be read from it.
    const fieldValues: Record<string, unknown> = {...C.data};
    const amendments = am.field
      ? [
          {
            field: am.field,
            from: fieldValues[am.field],
            to: am.text,
            reason: am.reason,
          },
        ]
      : [];
    try {
      await stepUp(() =>
        api('POST', `/api/cases/${id}/clearance`, {
          decision,
          comment,
          amendments,
          ...(eligibilityLink
            ? {
                eligibilityExchangeId: eligibilityLink.id,
                eligibilityReviewedVersion: eligibilityLink.version,
              }
            : {}),
        }),
      );
      toast.success(
        decision === 'cleared'
          ? `Case cleared. It is ready for the ${TERMS.uploadFile}.`
          : 'Case returned to the reviewer',
      );
      go('/review');
    } catch (e) {
      if ((e as ApiError).code === 'comment_required')
        setCommentErr((e as ApiError).message);
      else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reopen = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await stepUp(() =>
        api<{withdrawn: string[]}>('POST', `/api/cases/${id}/reopen`, {
          reason: reopenWhy,
        }),
      );
      toast.success(
        r.withdrawn.length
          ? `Case reopened. The draft ${TERMS.uploadFile} that held it was withdrawn. Clear the case again, then make a new one.`
          : `Case reopened. It is back in ${inSentence(supervisoryReviewStage())}.`,
      );
      setReopenWhy('');
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const lbl = [
    'Begin review',
    'Complete field investigation',
    'Complete determination',
    `Send to ${inSentence(supervisoryReviewStage())}`,
  ][s.stage];
  const wc = (t: string) =>
    (t || '').trim().split(/\s+/).filter(Boolean).length;

  return (
    <>
      <Button
        variant="link"
        className="mb-2 min-h-11 px-1"
        onClick={() => go(back.to)}
      >
        {back.label}
      </Button>
      <PageHead
        title={s.head}
        sub={
          <>
            <span className="mono">Review {s.reviewNo}</span> · case{' '}
            <span className="mono">{s.caseNumber}</span> · {s.office} · sample
            month {fmtM(s.sampleMonth!)}
          </>
        }
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={safely(() =>
                saveFile(`/api/cases/${id}/file.pdf`, 'case-file.pdf').catch(
                  e => toast.error(e.message),
                ),
              )}
            >
              Print case file (PDF)
            </Button>
            <span className="text-base">
              Due {fmtLong(s.due)}, {S.ref!.dispositionDays}-day limit
            </span>
            <DueChip due={s.due} stage={s.stage} />
          </>
        }
      />
      <div
        className="usa-step-indicator usa-step-indicator--counters-sm workspace-panel mb-4 rounded-xl border border-border bg-card p-4 sm:p-5"
        aria-label="Review stages"
      >
        <div
          role="region"
          aria-label="All review stages"
          tabIndex={0}
          className="overflow-x-auto pb-1"
        >
          <ol className="usa-step-indicator__segments">
            {stages.map((n, i) => (
              <li
                key={n}
                className={cn(
                  'usa-step-indicator__segment',
                  i < s.stage && 'usa-step-indicator__segment--complete',
                  i === s.stage && 'usa-step-indicator__segment--current',
                )}
                aria-current={i === s.stage ? 'step' : undefined}
              >
                <span className="usa-step-indicator__segment-label">
                  {n}{' '}
                  <span className="usa-sr-only">
                    {i < s.stage
                      ? 'completed'
                      : i === s.stage
                        ? 'current step'
                        : 'not completed'}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="usa-step-indicator__header">
          <h2 className="usa-step-indicator__heading">
            <span className="usa-step-indicator__heading-counter">
              <span className="usa-sr-only">Step</span>
              <span className="usa-step-indicator__current-step">
                {s.stage + 1}
              </span>{' '}
              <span className="usa-step-indicator__total-steps">
                of {stages.length}
              </span>
            </span>
            <span className="usa-step-indicator__heading-text">
              {stages[s.stage]}
            </span>
          </h2>
        </div>
      </div>
      {!editable && s.stage < marks().supervisory_review && (
        <Banner>
          {s.reviewerId
            ? 'Only the assigned reviewer can change this case. You can read it.'
            : 'No reviewer is assigned yet, so no one can change this case. A supervisor assigns one on the Cases page.'}
        </Banner>
      )}
      {s.stage === marks().supervisory_review && has('case:work:assigned') && (
        <Banner>
          Sent to {inSentence(supervisoryReviewStage())}. The case is locked
          until a supervisor clears it or returns it.
        </Banner>
      )}
      {s.stage > marks().supervisory_review && (
        <Banner>
          {clearedOn
            ? `Cleared on ${fmtLong(clearedOn)}. The case is closed for changes.`
            : 'Cleared. The case is closed for changes.'}
        </Banner>
      )}
      {(C.flags ?? []).map(f => (
        <Banner key={f.code} tone="warn">
          <b>
            {f.code === 'dormant_ebt'
              ? 'Dormant EBT account:'
              : 'Frozen decision:'}
          </b>{' '}
          {f.text}
        </Banner>
      ))}
      {C.data.returnComment && s.stage < marks().supervisory_review && (
        <Banner tone="warn">
          <b>Returned by supervisor:</b> {C.data.returnComment}
        </Banner>
      )}

      {(editable ||
        s.stage >= marks().supervisory_review ||
        C.gate.items.some(isOpenTask)) && (
        <Panel
          className="mb-4"
          title={
            s.stage < marks().supervisory_review
              ? 'To finish this step'
              : s.stage === marks().supervisory_review
                ? supervisoryReviewStage()
                : 'Status'
          }
          actions={
            editable && lbl ? (
              <Button
                onClick={() =>
                  C.gate.ok
                    ? advance()
                    : toast.error(
                        'Finish the items marked To do, then move the case on.',
                      )
                }
              >
                {lbl}
              </Button>
            ) : undefined
          }
        >
          <ul className="space-y-1 text-sm">
            {C.gate.items.map(i => (
              <li
                key={i.text}
                className={
                  i.ok && !i.note ? 'text-ok' : 'text-muted-foreground'
                }
              >
                {gateItemLabel(i)}
                {i.text}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <CaseEligibilityReplay
        caseId={id}
        caseVersion={s.version}
        editable={editable}
        canLink={canClear}
        linkedId={eligibilityLink?.id}
        onLink={id =>
          setEligibilityLink(id ? {id, version: s.version} : undefined)
        }
      />
      {(canClear || canReopen || C.clearances.length > 0) && (
        <Panel
          className="mb-4"
          title={supervisoryReviewStage()}
          hint="A supervisor clears or returns the review. FNS-380 Section A records the supervisor and the date cleared."
        >
          {C.clearances.map((c, i) => (
            <div key={i} className="text-xs text-muted-foreground">
              {fmtD(c.at)} · <b>{DECISION[c.decision] ?? c.decision}</b>
              {c.comment ? `: ${c.comment}` : ''}
              {c.amendments.length
                ? ` · ${plural(c.amendments.length, 'amendment')}: ${c.amendments.map(a => `${AMEND[a.field] ?? 'Record text'} (${a.reason})`).join(', ')}`
                : ''}
            </div>
          ))}
          {canClear && (
            <div className="mt-3 space-y-3">
              <Banner tone="warn">
                Review every case, whether or not it has an error. When you
                decide, the app asks for your {TERMS.secondStep} again, the same
                one you use to sign in. You cannot clear a case you reviewed
                yourself.
              </Banner>
              <ErrorSummary
                errors={[
                  ...(commentErr
                    ? [{id: `clear-comment-${id}`, message: commentErr}]
                    : []),
                  ...amChk.errors,
                ]}
              />
              <AreaField
                id={`clear-comment-${id}`}
                label="Comment (required if returning)"
                error={commentErr}
                value={comment}
                onChange={e => {
                  setComment(e.target.value);
                  setCommentErr(undefined);
                }}
              />
              <details>
                <summary className="cursor-pointer text-sm">
                  Record an amendment (changes you make must be written into the
                  review record)
                </summary>
                <div className="mt-2 space-y-2">
                  <Label htmlFor={`am-field-${id}`}>
                    Part of the record you changed
                  </Label>
                  <Select
                    value={am.field || 'none'}
                    onValueChange={v =>
                      setAm({...am, field: v === 'none' ? '' : v})
                    }
                  >
                    <SelectTrigger id={`am-field-${id}`} className="w-60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="narrE">{AMEND.narrE}</SelectItem>
                      <SelectItem value="narrF">{AMEND.narrF}</SelectItem>
                    </SelectContent>
                  </Select>
                  <AreaField
                    id={amChk.id('text')}
                    label="New text"
                    error={amChk.err('text')}
                    value={am.text}
                    onChange={e => setAm({...am, text: e.target.value})}
                  />
                  <TextField
                    id={amChk.id('reason')}
                    label="Reason for the change"
                    error={amChk.err('reason')}
                    value={am.reason}
                    onChange={e => setAm({...am, reason: e.target.value})}
                  />
                </div>
              </details>
              <div className="flex gap-2">
                <Button
                  disabled={busy}
                  onClick={amChk.submit(() => decide('cleared'))}
                >
                  Clear the case
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={amChk.submit(() => decide('returned'))}
                >
                  Return to reviewer
                </Button>
              </div>
            </div>
          )}
          {canReopen && (
            <Form
              className="mt-3"
              check={reopenChk}
              onSubmit={reopenChk.submit(() => void reopen())}
            >
              <Banner tone="warn">
                Reopen this case if its cleared findings need another look
                before it goes to the {TERMS.federal}, the Food and Nutrition
                Administration (FNA, formerly FNS). It goes back to{' '}
                {inSentence(supervisoryReviewStage())}, and it must be cleared
                again. The app asks for your {TERMS.secondStep} again. You
                cannot reopen a case you reviewed yourself.
              </Banner>
              <AreaField
                id={reopenChk.id('reason')}
                label="Why are you reopening this case?"
                hint="Write at least 5 characters. The reason is saved in the case history."
                error={reopenChk.err('reason')}
                value={reopenWhy}
                onChange={e => setReopenWhy(e.target.value)}
              />
              <div>
                <Button type="submit" variant="outline" disabled={busy}>
                  Reopen the case
                </Button>
              </div>
            </Form>
          )}
        </Panel>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList
          aria-label="Case sections"
          className="workspace-panel mb-3 flex h-auto w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5"
        >
          {[
            ['overview', 'Overview'],
            ['field', 'Field investigation'],
            ['comp', 'Computation'],
            ['findings', 'Findings'],
            ['narr', 'Narrative'],
            ['docs', 'Documents and income'],
            ['record', 'Case record'],
          ].map(([k, l]) => (
            <TabsTrigger
              key={k}
              value={k}
              className="m-0 shrink-0 rounded-md border-b-0 px-3 text-sm data-[state=active]:bg-accent data-[state=active]:text-accent-foreground"
            >
              {l}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {editable && (
            <CaseSuggestions
              tasks={C.hitl ?? []}
              onDecided={() => void reload()}
            />
          )}
          <div className="grid gap-4 md:grid-cols-2">
            <Panel title="Result so far">
              {s.stage === 0 ? (
                <>
                  <div className="serif text-3xl">Not started</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    The result appears after you begin the review and enter the
                    QC figures.
                  </div>
                </>
              ) : V && copied.length ? (
                <>
                  <div className="serif text-3xl">No result yet</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {plural(copied.length, 'QC figure')} still{' '}
                    {copied.length === 1 ? 'shows' : 'show'} the agency figure.
                    Enter or confirm each one on the Computation tab to see the
                    result.
                  </div>
                </>
              ) : V ? (
                <>
                  <div className="serif text-3xl">
                    {V.over
                      ? `${FIND[V.item8]} ${money(V.amt)}`
                      : 'No error above the threshold'}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {TERMS.stateFigure}{' '}
                    {V.authorizedCents === null ||
                    V.authorizedCents === undefined
                      ? 'not recorded yet'
                      : money(V.authorizedCents)}
                    . {TERMS.qcFigure} {money(V.b.allot)}. Error threshold:{' '}
                    {C.toleranceCents === null || C.toleranceCents === undefined
                      ? 'not yet published by the Food and Nutrition Administration (FNA, formerly FNS)'
                      : money(C.toleranceCents)}
                    . See Rules and sources for its status.
                  </div>
                </>
              ) : (
                '—'
              )}
            </Panel>
            <Panel title="Case details">
              <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
                <dt className="text-muted-foreground">Case type</dt>
                <dd>{s.type}</dd>
                <dt className="text-muted-foreground">Program</dt>
                <dd>{C.data.face.program}</dd>
                <dt className="text-muted-foreground">Household</dt>
                <dd>
                  {C.data.face.hh} {C.data.face.hh === 1 ? 'person' : 'people'}{' '}
                  · {C.data.face.participation}
                </dd>
                <dt className="text-muted-foreground">Address</dt>
                <dd>{C.data.face.address ?? 'Not on file'}</dd>
              </dl>
              <LocalAgencyCodeField id={id} />
            </Panel>
          </div>
          <PeoplePanel id={id} />
          {hasAny(
            'language:manage',
            'letter:send',
            'letter:edit',
            'letter:approve',
            'call:handle',
          ) && <LanguagePanel id={id} />}
          <SecondLookCasePanel id={id} />
          <CaseHistory
            key={`${s.stage}:${s.version}`}
            id={id}
            log={C.data.history}
          />
          {(has('regional:record') ||
            has('case:read:all') ||
            has('case:read:state')) && (
            <RegionalPanel id={id} released={s.stage >= marks().released} />
          )}
          <RegionalRecordRequests id={id} />
          <SecondPartyReview id={id} />
        </TabsContent>

        <TabsContent value="field" className="space-y-4">
          <Panel
            title="Review tasks"
            hint={
              <>
                {cite('review_steps')} ·{' '}
                <a className="underline" href={`#/manual/${id}`}>
                  Open the policy manual for this case
                </a>
              </>
            }
            className="overflow-x-auto"
          >
            <Table aria-label="Review tasks on this case">
              <TableHeader>
                <TableRow>
                  <TableHead>Task</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {C.data.tasks.map((t, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      {t.label}
                      {!t.req && (
                        <span className="text-xs text-muted-foreground">
                          {' '}
                          (optional)
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {!editable ? (
                        t.st
                      ) : (
                        <Select
                          value={t.st}
                          onValueChange={v =>
                            patch({
                              tasks: C.data.tasks.map((x, j) =>
                                j === i ? {...x, st: v} : x,
                              ),
                            })
                          }
                        >
                          <SelectTrigger className="w-36" aria-label={t.label}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {['Open', 'Scheduled', 'Done', 'N/A'].map(o => (
                              <SelectItem key={o} value={o}>
                                {o === 'N/A' ? 'Not needed' : o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </TableCell>
                    <TableCell>
                      {editable &&
                        /interview|contact|rent|utilit|verify/i.test(
                          t.label,
                        ) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={async () => {
                              try {
                                const r = await api<{body: string}>(
                                  'GET',
                                  `/api/cases/${id}/letters/${t.k}`,
                                );
                                setLetter(r.body);
                              } catch (e) {
                                toast.error((e as ApiError).message);
                              }
                            }}
                          >
                            Draft letter
                          </Button>
                        )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
          <Panel
            title="Contact log"
            hint="Calls, letters, interviews, collateral contacts, data matches"
          >
            {editable && (
              <Form
                className="mb-3"
                check={ctChk}
                onSubmit={ctChk.submit(async () => {
                  try {
                    await api('POST', `/api/cases/${id}/contacts`, ct);
                    setCt({...ct, outcome: '', source: '', infoDate: ''});
                    await reload();
                  } catch (e) {
                    toast.error((e as ApiError).message);
                  }
                })}
              >
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-2">
                    <Label htmlFor="ct-kind">Type</Label>
                    <Select
                      value={ct.kind}
                      onValueChange={v => setCt({...ct, kind: v})}
                    >
                      <SelectTrigger id="ct-kind" className="w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          'Phone call',
                          'Letter drafted',
                          'Email',
                          'Interview',
                          'Collateral contact',
                          'Data match',
                          'Household document',
                          'Agency system record',
                        ].map(o => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <TextField
                    id={ctChk.id('outcome')}
                    className="min-w-60 flex-1"
                    label="Who was contacted and what came of it"
                    hint="For example: Employer payroll confirmed 38 hours a week"
                    error={ctChk.err('outcome')}
                    value={ct.outcome}
                    onChange={e => setCt({...ct, outcome: e.target.value})}
                  />
                  <TextField
                    className="min-w-48"
                    label="Source"
                    hint="For example: the agency's eligibility system, pay stub, the client"
                    optional
                    value={ct.source}
                    onChange={e => setCt({...ct, source: e.target.value})}
                  />
                  <TextField
                    className="max-w-48"
                    label="Information is from"
                    type="date"
                    optional
                    value={ct.infoDate}
                    onChange={e => setCt({...ct, infoDate: e.target.value})}
                  />
                  <Button type="submit">Record contact</Button>
                </div>
              </Form>
            )}
            {C.contacts?.length ? (
              <Table aria-label="Contacts recorded on this case">
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead>Outcome</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Information from</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {C.contacts.map(c => (
                    <TableRow key={c.id}>
                      <TableCell className="text-xs">
                        {fmtDateTime(c.at)}
                      </TableCell>
                      <TableCell>{c.kind}</TableCell>
                      <TableCell>{c.by}</TableCell>
                      <TableCell>{c.outcome}</TableCell>
                      <TableCell>{c.source ?? ''}</TableCell>
                      <TableCell>
                        {c.infoDate ? fmtD(c.infoDate) : ''}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">
                No contacts recorded yet. Use Record contact to add a call,
                letter or visit.
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Letters drafted here are not sent. To print and mail letters, use
              the Letters page.
            </p>
          </Panel>
          <CaseChatFacts
            caseId={id}
            canWork={editable}
            members={(C.data.sq.elig?.members ?? []).map(m => m.id)}
            onApplied={safely(reload)}
          />
          <Dialog
            open={letter !== null}
            onOpenChange={o => !o && setLetter(null)}
          >
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Draft letter</DialogTitle>
                <DialogDescription>
                  This is sample wording. Notice language, response deadlines
                  and rights text must come from your agency's approved QC
                  letters. Nothing has been sent.
                </DialogDescription>
              </DialogHeader>
              <pre
                tabIndex={0}
                role="region"
                aria-label="Scrollable text"
                className="mono max-h-96 overflow-auto whitespace-pre-wrap rounded bg-secondary p-3 text-xs"
              >
                {letter}
              </pre>
              <Button
                onClick={safely(async () => {
                  try {
                    await api('POST', `/api/cases/${id}/contacts`, {
                      kind: 'Letter drafted',
                      outcome: 'Draft letter prepared; not sent',
                    });
                    setLetter(null);
                    await reload();
                  } catch (e) {
                    toast.error((e as ApiError).message);
                  }
                })}
              >
                Record in contact log
              </Button>
            </DialogContent>
          </Dialog>
          <Panel
            title="Verification documents by element number"
            hint="QC PM 09-02 file order"
            className="overflow-x-auto"
          >
            <Table aria-label="Verification documents by element number">
              <TableHeader>
                <TableRow>
                  <TableHead>Element</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {C.data.docs.map((d, i) => (
                  <TableRow key={i}>
                    <TableCell className="mono">{d.elem}</TableCell>
                    <TableCell>{d.label}</TableCell>
                    <TableCell>
                      {!editable ? (
                        d.st
                      ) : (
                        <Select
                          value={d.st}
                          onValueChange={v =>
                            patch({
                              docs: C.data.docs.map((x, j) =>
                                j === i ? {...x, st: v} : x,
                              ),
                            })
                          }
                        >
                          <SelectTrigger className="w-36" aria-label={d.label}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {['Filed', 'Requested', 'Missing'].map(o => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>

        <TabsContent value="comp" className="space-y-4">
          {C.calculationBlocked ? (
            <Panel title="Computation needs re-verification">
              <p role="alert" className="text-sm">
                {C.calculationBlocked}
              </p>
              <Button
                variant="link"
                className="px-0"
                onClick={() => setTab('docs')}
              >
                Go to Documents and income
              </Button>
            </Panel>
          ) : !V ? (
            <Panel>
              <DispositionPicker
                type={s.type}
                value={s.disposition}
                editable={editable}
                R={R}
                onPick={x => void patch({disposition: x})}
              />
              {s.disposition && (editable || C.data.fns245) ? (
                <Fns245ReportingForm
                  key={id}
                  disposition={s.disposition}
                  value={C.data.fns245}
                  editable={editable}
                  onSave={v => patchOk({fns245: v})}
                />
              ) : null}
              {s.disposition === '1' ? (
                <>
                  {!editable && !C.data.fns245 && C.data.negativeReview && (
                    <NegativeReviewForm
                      value={C.data.negativeReview}
                      editable={false}
                      R={R}
                      onChange={() => {}}
                    />
                  )}
                  <SaveExclusionForm
                    value={C.data.negativeReview ?? {}}
                    editable={editable}
                    R={R}
                    onChange={v => void patch({negativeReview: v})}
                  />
                </>
              ) : null}
              {s.disposition === '3' ? (
                <NotCompleteReasonPicker
                  value={C.data.negativeReview ?? {}}
                  editable={editable}
                  R={R}
                  onChange={v => void patch({negativeReview: v})}
                />
              ) : null}
            </Panel>
          ) : (
            <>
              <AuthorizedPanel
                data={C.data}
                V={V}
                editable={editable}
                patch={patch}
              />
              <Panel
                title="QC findings for the sample month"
                className="overflow-x-auto"
              >
                <Table aria-label="QC findings for the sample month">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead
                        className="text-right"
                        title="What the eligibility worker authorized"
                      >
                        {TERMS.stateFigure}
                      </TableHead>
                      <TableHead className="text-right">
                        {TERMS.qcFigure}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {INPUTS.map(([k, l, t]) => {
                      const ev = field(C.data.ew, k),
                        sv = field(C.data.sq, k),
                        isCopy = copied.includes(k);
                      return (
                        <TableRow
                          key={k}
                          className={ev !== sv ? 'bg-warn-soft' : ''}
                        >
                          <TableCell>
                            {l}
                            {isCopy && (
                              <div className="text-xs text-muted-foreground">
                                Copied from the agency figure. Enter the QC
                                figure, or confirm it.{' '}
                                {editable && (
                                  <Button
                                    size="sm"
                                    variant="link"
                                    className="h-auto p-0 text-xs"
                                    onClick={() =>
                                      void patch({
                                        sqCopied: copied.filter(x => x !== k),
                                      })
                                    }
                                  >
                                    Confirm {l.toLowerCase()}
                                  </Button>
                                )}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="mono text-right">
                            {t === 'n'
                              ? k === 'hh'
                                ? ev
                                : money(ev)
                              : ev
                                ? 'Yes'
                                : 'No'}
                          </TableCell>
                          <TableCell className="text-right">
                            {t === 'n' ? (
                              editable &&
                              !(
                                k === 'earned' && C.data.wageEvidenceReviewId
                              ) ? (
                                <Input
                                  key={`${k}:${sv}`}
                                  type="number"
                                  min={0}
                                  step={1}
                                  defaultValue={k === 'hh' ? sv : sv / 100}
                                  aria-label={l}
                                  className="ml-auto w-28 text-right"
                                  onBlur={e => {
                                    const n =
                                      k === 'hh'
                                        ? +e.target.value
                                        : Math.round(+e.target.value * 100);
                                    if (n !== sv)
                                      void saveFigure(k, {
                                        ...C.data.sq,
                                        [k]: n,
                                      });
                                  }}
                                />
                              ) : (
                                <span className="mono">
                                  {k === 'hh' ? sv : money(sv)}
                                </span>
                              )
                            ) : editable ? (
                              <Checkbox
                                aria-label={l}
                                checked={!!sv}
                                onCheckedChange={c =>
                                  saveFigure(k, {...C.data.sq, [k]: !!c})
                                }
                              />
                            ) : sv ? (
                              'Yes'
                            ) : (
                              'No'
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                {editable ? (
                  <>
                    <label className="mt-3 flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={!!C.data.compReviewed}
                        disabled={copied.length > 0}
                        onCheckedChange={c => patch({compReviewed: !!c})}
                      />{' '}
                      I have reviewed this computation and accept it
                    </label>
                    {copied.length > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Enter or confirm each QC figure first.{' '}
                        {plural(copied.length, 'figure')} still{' '}
                        {copied.length === 1 ? 'shows' : 'show'} the agency
                        figure.
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Computation{' '}
                    {C.data.compReviewed ? 'accepted' : 'not yet accepted'} by
                    the reviewer.
                  </p>
                )}
                <DispositionPicker
                  type={s.type}
                  value={s.disposition}
                  editable={editable}
                  R={R}
                  onPick={x => void patch({disposition: x})}
                />
              </Panel>
              <ComparisonTwoPanel
                data={C.data}
                V={V}
                editable={editable}
                patch={patch}
              />
              <UtilityCheck
                id={id}
                sq={C.data.sq}
                editable={editable}
                version={s.version}
                patch={patch}
              />
              {copied.length > 0 ? (
                <Panel title="What that does to the allotment">
                  <p className="text-sm">
                    The comparison shows once every QC figure is entered or
                    confirmed. {plural(copied.length, 'figure')} still{' '}
                    {copied.length === 1 ? 'shows' : 'show'} the agency figure.
                  </p>
                </Panel>
              ) : (
                <>
                  <Panel
                    title="From gross income to net income"
                    actions={
                      <div className="flex gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 border-2 border-foreground"
                          />
                          {TERMS.stateFigure}
                        </span>
                        <span className="inline-flex items-center gap-1 text-primary">
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 bg-primary"
                          />
                          QC total
                        </span>
                        <span className="inline-flex items-center gap-1 text-info">
                          <span
                            aria-hidden="true"
                            className="inline-block h-3 w-3 bg-info"
                          />
                          QC deduction
                        </span>
                      </div>
                    }
                  >
                    <Waterfall V={V} />
                  </Panel>
                  <Panel title="What that does to the allotment">
                    {(
                      [
                        [TERMS.stateFigure, V.a],
                        [TERMS.qcFigure, V.b],
                      ] as [string, Calc][]
                    ).map(([n, r]) => {
                      const mx = Math.max(V.a.L[32], V.b.L[32], 1);
                      return (
                        <div
                          key={n}
                          className="mb-2 grid grid-cols-[96px_1fr_70px] items-center gap-3 text-sm"
                        >
                          <span>{n}</span>
                          <div className="h-2 rounded-sm bg-secondary">
                            <div
                              className={cn(
                                'h-full rounded-sm',
                                n === TERMS.qcFigure
                                  ? 'bg-primary'
                                  : 'bg-muted-foreground/50',
                              )}
                              style={{
                                width: `${Math.round((100 * r.allot) / mx)}%`,
                              }}
                            />
                          </div>
                          <b className="mono text-right">
                            {r.elig ? money(r.allot) : '$0'}
                          </b>
                        </div>
                      );
                    })}
                    {!V.b.elig && (
                      <p className="text-sm text-bad">
                        QC finds the household ineligible: {V.b.reason}.
                      </p>
                    )}
                    {V.over && V.code !== 4 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        The difference is over the threshold. Complete the{' '}
                        <b>Comparison II</b> panel on this tab.
                      </p>
                    )}
                  </Panel>
                  <details className="rounded-md border bg-card">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
                      Computation sheet lines 1-34
                    </summary>
                    <div className="overflow-x-auto px-4 pb-4">
                      <Table aria-label="Computation sheet lines 1 to 34">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Line</TableHead>
                            <TableHead>Description</TableHead>
                            <TableHead
                              className="text-right"
                              title="What the eligibility worker authorized"
                            >
                              {TERMS.stateFigure}
                            </TableHead>
                            <TableHead className="text-right">
                              {TERMS.qcFigure}
                            </TableHead>
                            <TableHead className="text-right">
                              Difference
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {C.lines.map(([n, l]) => {
                            const x = V.a.L[n],
                              y = V.b.L[n],
                              d = y - x;
                            return (
                              <TableRow key={n}>
                                <TableCell className="mono">{n}</TableCell>
                                <TableCell>{l}</TableCell>
                                <TableCell className="mono text-right">
                                  {money(x)}
                                </TableCell>
                                <TableCell className="mono text-right">
                                  {money(y)}
                                </TableCell>
                                <TableCell className="mono text-right text-xs">
                                  {d ? (d > 0 ? '+' : '') + money(d) : ''}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </details>
                </>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="findings" className="space-y-3">
          <Panel
            title="Error findings (FNS-380-1 items 12-19)"
            hint={
              C.calculationBlocked
                ? 'No current computation is available until the wage evidence is re-verified.'
                : V?.over
                  ? `Computed: ${R.FIND[V.item8]} · ${money(V.amt)}. A single finding carries the full error amount.`
                  : 'The computation shows no error above the threshold.'
            }
            actions={
              editable ? (
                <Button size="sm" onClick={() => setAddF(true)}>
                  Add a finding
                </Button>
              ) : undefined
            }
          >
            <span />
          </Panel>
          {C.data.findings.map((f, i) => (
            <Panel
              key={i}
              title={`Finding ${i + 1}: element ${f.elem} ${R.ELNAME[f.elem] || ''}`}
              actions={
                editable ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (
                        window.confirm(
                          `Remove finding ${i + 1}, element ${f.elem}? This cannot be undone.`,
                        )
                      )
                        void patch({
                          findings: C.data.findings.filter((_, j) => j !== i),
                        });
                    }}
                  >
                    Remove finding {i + 1}
                  </Button>
                ) : undefined
              }
            >
              <div className="text-sm text-muted-foreground">
                Nature {f.nature}: {R.NAT[f.nature]}
                <br />
                Cause {f.cause}: {R.CAUSE[f.cause]}
                <br />
                {R.FIND[f.finding]} · {money(f.amount)}
                <br />
                Discovery (item 17) {f.discovery}: {R.DISC[f.discovery]}
                <br />
                Verified (item 18) {f.verified}: {R.DISC[f.verified]}
                <br />
                Occurrence (item 19) {f.occurrence}: {R.OCC[f.occurrence]}
                {f.exclusion && (
                  <>
                    <br />
                    Left out of the error:{' '}
                    {((x?: {label: string; citation: string}) =>
                      x
                        ? `${x.label} (${x.citation})`
                        : 'a variance exclusion')(
                      R.EXCLUSIONS.find(x => x.rule === f.exclusion!.rule),
                    )}
                  </>
                )}
                {f.note && (
                  <>
                    <br />
                    {f.note}
                  </>
                )}
              </div>
            </Panel>
          ))}
          {!C.data.findings.length && (
            <Panel>
              <span className="text-sm text-muted-foreground">
                No findings yet. Add one if the review found an error.
              </span>
            </Panel>
          )}
          {addF && (
            <FindingDialog
              C={C}
              onClose={() => setAddF(false)}
              onSave={f => {
                setAddF(false);
                void patch({findings: [...C.data.findings, f]});
              }}
            />
          )}
          {s.type === 'Active' && (
            <HouseholdSchedule
              key={JSON.stringify(C.data.schedule ?? null)}
              schedule={C.data.schedule}
              figures={{sq: C.data.sq, copied}}
              item7={s.disposition}
              item8={V?.item8 ?? null}
              editable={editable}
              save={patchOk}
            />
          )}
        </TabsContent>

        <TabsContent value="docs" className="space-y-4">
          {tab === 'docs' && (
            <CaseDocuments
              id={id}
              version={s.version}
              reloadCase={() => void reload()}
              calculationBlocked={C.calculationBlocked}
            />
          )}
        </TabsContent>
        <TabsContent value="record" className="space-y-4">
          {tab === 'record' && <RecordPreview id={id} />}
        </TabsContent>

        <TabsContent value="narr" className="space-y-4">
          {(
            [
              ['narrE', 'Case narrative'],
              ['narrF', 'Worksheet narrative'],
            ] as const
          ).map(([k, t]) => (
            <Panel key={k} title={t}>
              <Textarea
                aria-label={t}
                key={C.data[k]}
                defaultValue={C.data[k]}
                readOnly={!editable}
                className="min-h-40"
                onBlur={async e => {
                  if (editable && e.target.value !== C.data[k]) {
                    if (await patchOk({[k]: e.target.value}))
                      setSavedAt(x => ({
                        ...x,
                        [k]: new Date().toISOString(),
                      }));
                  }
                }}
              />
              <p
                className="mt-1 text-xs text-muted-foreground"
                aria-live="polite"
              >
                {plural(wc(C.data[k]), 'word')}
                {editable && ' · Saves when you leave the box.'}
                {savedAt[k] && ` Saved ${fmtDateTime(savedAt[k])}.`}
              </p>
            </Panel>
          ))}
        </TabsContent>
      </Tabs>
    </>
  );
}

/** The item M(b) codes item M allows: with code 2 a reason code, with codes 1 and 3 only the entry the reference names "Not applicable" (FNS-245 instructions, item M). */
function otherReasonCodes(R: Reference, expanded: unknown) {
  const all = R.FNS245.otherReason ?? R.FNS245.reason;
  const notApplicable = Object.keys(all).filter(k => !(k in R.FNS245.reason));
  return Object.fromEntries(
    Object.entries(all).filter(
      ([k]) => notApplicable.includes(k) === (expanded !== '2'),
    ),
  );
}

/** Sets one FNS-245 item and clears the items the new answer makes empty: item M when the reason is valid, and item M(b) when it no longer fits item M. With item M code 1 or 3 the one allowed M(b) entry is set. */
function pick(R: Reference, value: NegReview, key: string, code: string) {
  const next: NegReview = {...value, [key]: code};
  if (next.reasonValid !== '2') delete next.expanded;
  const allowed = otherReasonCodes(R, next.expanded);
  if (!next.expanded) delete next.otherReason;
  else if (
    typeof next.otherReason !== 'string' ||
    !(next.otherReason in allowed)
  ) {
    const only = Object.keys(allowed);
    if (only.length === 1) next.otherReason = only[0];
    else delete next.otherReason;
  }
  return next;
}

/** The FNS-245 findings of a completed negative review (items H, J, K, L, M and M(b)), Handbook 310 s.1350.4. Item M is asked only when the reason is invalid, and M(b) once item M is answered. */
function NegativeReviewForm({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const T = R.FNS245;
  const code = (k: string) =>
    typeof value[k] === 'string' ? value[k] : undefined;
  const fields: [string, string, Record<string, string>, boolean][] = [
    ['actionType', 'Action type (Form FNS-245 item H)', T.actionType, true],
    ['notice', 'Notice (Form FNS-245 item J)', T.notice, true],
    ['reason', 'Reason the agency gave (Form FNS-245 item K)', T.reason, true],
    [
      'reasonValid',
      'Is that reason valid? (Form FNS-245 item L)',
      T.reasonValidity,
      true,
    ],
    [
      'expanded',
      'Review beyond the case record (Form FNS-245 item M)',
      T.expandedReview,
      value.reasonValid === '2',
    ],
    [
      'otherReason',
      value.expanded === '2'
        ? 'The other reason it was valid for (Form FNS-245 item M(b))'
        : 'Other reason (Form FNS-245 item M(b))',
      otherReasonCodes(R, value.expanded),
      !!value.expanded,
    ],
  ];
  return (
    <div className="mt-3 max-w-xl space-y-3">
      {fields
        .filter(f => f[3])
        .map(([key, label, codes]) => (
          <div key={key} className="space-y-1">
            <Label htmlFor={`neg-${key}`}>{label}</Label>
            {editable ? (
              <Select
                value={code(key) ?? ''}
                onValueChange={x => onChange(pick(R, value, key, x))}
              >
                <SelectTrigger id={`neg-${key}`} aria-label={label}>
                  <SelectValue placeholder="Choose one" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(codes).map(([k, t]) => (
                    <SelectItem key={k} value={k}>
                      {k} {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-${key}`} className="text-sm">
                {code(key)
                  ? `${code(key)} ${codes[code(key)!]}`
                  : 'Not recorded yet'}
              </p>
            )}
          </div>
        ))}
      <VarianceFields
        R={R}
        value={value}
        editable={editable}
        onChange={onChange}
      />
    </div>
  );
}

/** FNS-245 items O and P: up to three variances, each an FNS-380 element (O) and a nature of that element (P). Required when item L is code 2 and item M is not completed, or when item M is code 3 (Form FNS-245 Section IV). */
function VarianceFields({
  R,
  value,
  editable,
  onChange,
}: {
  R: Reference;
  value: NegReview;
  editable: boolean;
  onChange: (v: NegReview) => void;
}) {
  const rows = (Array.isArray(value.variances) ? value.variances : []) as {
    element: string;
    nature: string;
  }[];
  const required =
    (value.reasonValid === '2' && !value.expanded) || value.expanded === '3';
  const V = R.FNS245.variance;
  const elementCodes = Object.keys(V.element);
  // Every element also takes the natures that apply to any element (98 and 99).
  const naturesOf = (element: string) => [
    ...new Set([
      ...Object.keys(V.element[element]?.natures ?? {}),
      ...Object.keys(V.anyElement),
    ]),
  ];
  const natureLabel = (element: string, nature: string) =>
    V.element[element]?.natures[nature] ?? V.anyElement[nature] ?? '';
  const set = (next: {element: string; nature: string}[]) =>
    onChange({...value, variances: next});
  const change = (i: number, patch: {element?: string; nature?: string}) => {
    const row = {...rows[i], ...patch};
    if (!naturesOf(row.element).includes(row.nature))
      row.nature = naturesOf(row.element)[0];
    set(rows.map((r, k) => (k === i ? row : r)));
  };
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium">
        Variances (Form FNS-245 items O and P){required ? ' (required)' : ''}
      </legend>
      {required && rows.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Record each variance: its element (item O) and its nature (item P).
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label htmlFor={`neg-var-el-${i}`}>Element (item O)</Label>
            {editable ? (
              <Select
                value={row.element}
                onValueChange={x => change(i, {element: x})}
              >
                <SelectTrigger
                  id={`neg-var-el-${i}`}
                  aria-label={`Variance ${i + 1} element (item O)`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {elementCodes.map(k => (
                    <SelectItem key={k} value={k}>
                      {k} {V.element[k]?.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-var-el-${i}`} className="text-sm">
                {row.element} {V.element[row.element]?.name}
              </p>
            )}
          </div>
          <div className="space-y-1">
            <Label htmlFor={`neg-var-nat-${i}`}>Nature (item P)</Label>
            {editable ? (
              <Select
                value={row.nature}
                onValueChange={x => change(i, {nature: x})}
              >
                <SelectTrigger
                  id={`neg-var-nat-${i}`}
                  aria-label={`Variance ${i + 1} nature (item P)`}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {naturesOf(row.element).map(k => (
                    <SelectItem key={k} value={k}>
                      {k} {natureLabel(row.element, k)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p id={`neg-var-nat-${i}`} className="text-sm">
                {row.nature} {natureLabel(row.element, row.nature)}
              </p>
            )}
          </div>
          {editable && (
            <Button
              type="button"
              variant="outline"
              onClick={() => set(rows.filter((_, k) => k !== i))}
            >
              Remove variance {i + 1}
            </Button>
          )}
        </div>
      ))}
      {editable && rows.length < 3 && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            const element = elementCodes[0];
            set([...rows, {element, nature: naturesOf(element)[0]}]);
          }}
        >
          Add a variance
        </Button>
      )}
    </fieldset>
  );
}

/** 7 CFR 275.12(d)(2): whether this variance is left out of the error, which exclusion applies, and the facts its rule record needs. The server checks the facts against the record. */
function ExclusionFields({
  R,
  value,
  onChange,
}: {
  R: Reference;
  value?: {rule: string; facts: Record<string, boolean | string>};
  onChange: (v?: {
    rule: string;
    facts: Record<string, boolean | string>;
  }) => void;
}) {
  const label = 'Leave this variance out of the error? (7 CFR 275.12(d)(2))';
  const chosen = R.EXCLUSIONS.find(x => x.rule === value?.rule);
  const facts = value?.facts ?? {};
  const set = (fact: string, x: boolean | string) =>
    value && onChange({...value, facts: {...facts, [fact]: x}});
  return (
    <div className="space-y-2">
      <Label htmlFor="finding-exclusion">{label}</Label>
      <Select
        value={value?.rule ?? 'none'}
        onValueChange={x =>
          onChange(x === 'none' ? undefined : {rule: x, facts: {}})
        }
      >
        <SelectTrigger id="finding-exclusion" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          <SelectItem value="none">
            No: the variance counts in the error
          </SelectItem>
          {R.EXCLUSIONS.map(x => (
            <SelectItem key={x.rule} value={x.rule}>
              {x.label} ({x.citation})
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {chosen && (
        <fieldset className="space-y-2">
          <legend className="text-sm text-muted-foreground">
            Answer from the case record. The variance is left out only when the
            answers meet {chosen.citation}.
          </legend>
          {chosen.questions.map(q =>
            q.kind === 'yes_no' ? (
              <div key={q.fact} className="flex items-start gap-2">
                <Checkbox
                  id={`ex-${q.fact}`}
                  checked={facts[q.fact] === true}
                  onCheckedChange={x => set(q.fact, x === true)}
                />
                <Label htmlFor={`ex-${q.fact}`} className="font-normal">
                  {q.label}
                </Label>
              </div>
            ) : q.options ? (
              <ProvisionPicker
                key={q.fact}
                id={`ex-${q.fact}`}
                label={q.label}
                options={q.options}
                value={
                  typeof facts[q.fact] === 'string'
                    ? (facts[q.fact] as string)
                    : ''
                }
                onChange={x => set(q.fact, x)}
              />
            ) : (
              <TextField
                key={q.fact}
                label={q.label}
                type={q.kind === 'date' ? 'date' : 'text'}
                value={
                  typeof facts[q.fact] === 'string'
                    ? (facts[q.fact] as string)
                    : ''
                }
                onChange={e => set(q.fact, e.target.value)}
              />
            ),
          )}
        </fieldset>
      )}
    </div>
  );
}

/** 7 CFR 275.12(d)(2)(vii)(A): the rule change, chosen from the ones the agency setting lists for an early start, or none. The server matches the name to the setting. */
function ProvisionPicker({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  const none = 'none';
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={
          options.find(
            o => o.trim().toLowerCase() === value.trim().toLowerCase(),
          ) ?? none
        }
        onValueChange={x => onChange(x === none ? '' : x)}
      >
        <SelectTrigger id={id} aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={none}>
            None of these: the change starts on the required date
          </SelectItem>
          {options.map(o => (
            <SelectItem key={o} value={o}>
              {o}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** 7 CFR 275.13(c)(2): the SAVE facts when the agency's action rested on a wrong SAVE result. With every answer yes the action counts as valid; the reviewer can remove them. */
function SaveExclusionForm({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const facts = value.saveExclusion ?? {};
  const recorded = value.saveExclusion !== undefined;
  if (!editable && !recorded) return null;
  return (
    <fieldset className="mt-4 max-w-xl space-y-2">
      <legend className="text-sm font-semibold">
        Wrong result from the Systematic Alien Verification for Entitlements
        (SAVE) program (7 CFR 275.13(c)(2))
      </legend>
      <p className="text-sm text-muted-foreground">
        Use this only when the agency denied, suspended or ended benefits
        because of a wrong SAVE result. The action counts as valid only when all
        of them are yes.
      </p>
      {Object.entries(R.SAVE_EXCLUSION).map(([fact, label]) => (
        <div key={fact} className="flex items-start gap-2">
          <Checkbox
            id={`save-${fact}`}
            checked={facts[fact] === true}
            disabled={!editable}
            onCheckedChange={v =>
              onChange({
                ...value,
                saveExclusion: {...facts, [fact]: v === true},
              })
            }
          />
          <Label htmlFor={`save-${fact}`} className="font-normal">
            {label}
          </Label>
        </div>
      ))}
      {editable && recorded && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            const next = {...value};
            delete next.saveExclusion;
            onChange(next);
          }}
        >
          Remove the SAVE facts
        </Button>
      )}
    </fieldset>
  );
}

/** 7 CFR 275.13(e)(1): the reason a negative review coded FNS-245 item N code 3 is not complete. Only two reasons are allowed. */
function NotCompleteReasonPicker({
  value,
  editable,
  R,
  onChange,
}: {
  value: NegReview;
  editable: boolean;
  R: Reference;
  onChange: (v: NegReview) => void;
}) {
  const label = 'Why the review is not complete (7 CFR 275.13(e)(1))';
  const chosen = value.notCompleteReason;
  return (
    <div className="mt-3 max-w-xl space-y-1">
      <Label htmlFor="not-complete-reason">{label}</Label>
      {editable ? (
        <Select
          value={chosen ?? ''}
          onValueChange={x => onChange({...value, notCompleteReason: x})}
        >
          <SelectTrigger id="not-complete-reason" aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(R.NOT_COMPLETE_REASONS).map(([k, t]) => (
              <SelectItem key={k} value={k}>
                {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p id="not-complete-reason" className="text-sm">
          {chosen ? R.NOT_COMPLETE_REASONS[chosen] : 'Not recorded yet'}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        If the agency could not process the review, finish the review and code
        it complete.
      </p>
    </div>
  );
}

/** The disposition of the review: Form FNS-380-1 item 7 for an active case, Form FNS-245 item N for a negative case (7 CFR 275.12(g), 275.13(e)). */
function DispositionPicker({
  type,
  value,
  editable,
  R,
  onPick,
}: {
  type: string;
  value: string | null;
  editable: boolean;
  R: Reference;
  onPick: (code: string) => void;
}) {
  const [codes, label] =
    type === 'Negative'
      ? [R.NEGATIVE_DISP, 'Disposition (Form FNS-245 item 10(a))']
      : [R.DISP, 'Disposition (Form FNS-380-1 item 7)'];
  return (
    <div className="mt-3 max-w-sm space-y-2">
      <Label htmlFor="disposition">{label}</Label>
      {editable ? (
        <Select value={value ?? ''} onValueChange={onPick}>
          <SelectTrigger id="disposition" aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(codes).map(([k, t]) => (
              <SelectItem key={k} value={k}>
                {k} {t}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : (
        <p id="disposition" className="text-sm">
          {value ? `${value} ${codes[value]}` : 'Not recorded yet'}
        </p>
      )}
    </div>
  );
}

function FindingDialog({
  C,
  onClose,
  onSave,
}: {
  C: CaseRecord;
  onClose: () => void;
  onSave: (f: Finding) => void;
}) {
  const R = S.ref!,
    V = C.variance;
  // The reviewer chooses element, nature, cause, discovery, verified and occurrence. None starts chosen, so a wrong code is never saved by leaving a list alone.
  const [v, setV] = useState<{
    elem?: number;
    nature?: number;
    cause?: number;
    finding: number;
    amount: number;
    discovery?: number;
    verified?: number;
    occurrence?: number;
    note: string;
    exclusion?: {rule: string; facts: Record<string, boolean | string>};
  }>({
    finding: V?.item8 ?? 2,
    amount: V?.over ? V.amt : 0,
    note: '',
  });
  const allowed = allowedNatures(R.ELNAT, R.NAT, v.elem);
  const nat = chosenNature(allowed, v.nature);
  const toChoose = itemsToChoose(v, nat);
  const complete = toChoose.length === 0;
  const pick = (
    k: Exclude<keyof typeof v, 'exclusion' | 'note'>,
    label: string,
    opts: [string, string][],
  ) => {
    const chosen = k === 'nature' ? nat : v[k];
    return (
      <div className="space-y-2">
        <Label>{label}</Label>
        <Select
          value={chosen === undefined ? '' : String(chosen)}
          onValueChange={x => setV({...v, [k]: +x})}
        >
          <SelectTrigger aria-label={label}>
            <SelectValue placeholder="Choose one" />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {opts.map(([a, b]) => (
              <SelectItem key={a} value={a}>
                {a} {String(b).slice(0, 60)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  };
  const obj = (o: Record<string, string>): [string, string][] =>
    Object.entries(o);
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="serif">Add a finding</DialogTitle>
          <DialogDescription>
            Record the element, nature, cause and dollar effect.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {pick(
            'elem',
            'Element (item 12)',
            R.ELEMS.flatMap(g =>
              g[1].map(e => [String(e[0]), e[1]] as [string, string]),
            ),
          )}
          {pick(
            'nature',
            'Nature (item 13)',
            allowed.map(k => [k, R.NAT[k]] as [string, string]),
          )}
          {pick('cause', 'Cause (item 14)', obj(R.CAUSE))}
          {pick(
            'finding',
            'Finding (item 15)',
            [2, 3, 4].map(k => [String(k), R.FIND[k]] as [string, string]),
          )}
          <TextField
            label="Amount (item 16)"
            type="number"
            min={0}
            step={0.01}
            value={v.amount / 100}
            onChange={e =>
              setV({...v, amount: Math.round(+e.target.value * 100)})
            }
          />
          {pick('discovery', 'Discovery (item 17)', obj(R.DISC))}
          {pick('verified', 'Verified (item 18)', obj(R.DISC))}
          {pick('occurrence', 'Occurrence (item 19)', obj(R.OCC))}
        </div>
        <TextField
          label="Note"
          value={v.note}
          onChange={e => setV({...v, note: e.target.value})}
        />
        <ExclusionFields
          R={R}
          value={v.exclusion}
          onChange={exclusion => setV({...v, exclusion})}
        />
        {!complete && (
          <p className="text-sm text-muted-foreground">
            Choose an answer for {itemsInWords(toChoose)} before you save.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            disabled={!complete}
            onClick={() => {
              const {elem, cause, discovery, verified, occurrence} = v;
              if (
                elem === undefined ||
                nat === undefined ||
                cause === undefined ||
                discovery === undefined ||
                verified === undefined ||
                occurrence === undefined
              )
                return;
              onSave({
                ...v,
                elem,
                nature: nat,
                cause,
                discovery,
                verified,
                occurrence,
              });
            }}
          >
            Save finding
          </Button>
          <Button variant="outline" onClick={onClose}>
            Close without saving
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The allotment the agency authorized for the sample month: what both comparisons are measured against (7 CFR 275.10(a); Handbook 310 s.231). */
function AuthorizedPanel({
  data,
  V,
  editable,
  patch,
}: {
  data: CaseData;
  V: Variance | null;
  editable: boolean;
  patch: (p: object) => void;
}) {
  const a = data.authorized;
  const save = (cents: number, restoredCents: number) => {
    if (
      !Number.isFinite(cents) ||
      cents < 0 ||
      !Number.isFinite(restoredCents) ||
      restoredCents < 0
    )
      return;
    patch({authorized: {cents, restoredCents, source: 'reviewer'}});
  };
  return (
    <Panel title={`${TERMS.stateFigure}: the allotment the agency authorized`}>
      <p className="text-sm text-muted-foreground">
        Enter the full amount the agency authorized for the sample month, from
        the issuance record. Use the amount before any recoupment or claim
        payment. If part of it is restored or back benefits, enter that part
        too. QC leaves it out.
      </p>
      {editable ? (
        <div className="mt-3 flex flex-wrap gap-4">
          <label className="grid gap-1 text-sm">
            Amount authorized ($)
            <Input
              key={`a:${a?.cents ?? ''}`}
              type="number"
              min={0}
              step={1}
              className="w-36 text-right"
              defaultValue={a ? a.cents / 100 : ''}
              onBlur={e => {
                if (e.target.value === '') return;
                const c = Math.round(+e.target.value * 100);
                if (c !== a?.cents) save(c, a?.restoredCents ?? 0);
              }}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Restored or back benefits in it ($)
            <Input
              key={`r:${a?.restoredCents ?? ''}`}
              type="number"
              min={0}
              step={1}
              className="w-36 text-right"
              defaultValue={a ? a.restoredCents / 100 : 0}
              disabled={!a}
              onBlur={e => {
                if (!a) return;
                const r = Math.round(+e.target.value * 100);
                if (r !== a.restoredCents) save(a.cents, r);
              }}
            />
          </label>
        </div>
      ) : null}
      <p className="mt-2 text-sm">
        {a
          ? `Amount QC reviews: ${money(a.cents - a.restoredCents)}${a.restoredCents ? ` (${money(a.cents)} less ${money(a.restoredCents)} restored)` : ''}. Recorded at ${a.source === 'intake' ? 'case intake' : 'review'}.`
          : 'Not recorded yet. The review cannot go past the determination step without it.'}
      </p>
      {V?.authorizedCents !== null &&
      V?.authorizedCents !== undefined &&
      V.a.allot !== V.authorizedCents ? (
        <p className="mt-1 text-sm">
          The worker's own figures give {money(V.a.allot)}, but the agency
          authorized {money(V.authorizedCents)}. Check for a computation error.
        </p>
      ) : null}
    </Panel>
  );
}

/** Comparison II: the reviewer's verified budget-month figures, needed only when Comparison I is over the threshold (Handbook 310 s.621.4, s.622). */
function ComparisonTwoPanel({
  data,
  V,
  editable,
  patch,
}: {
  data: CaseData;
  V: Variance | null;
  editable: boolean;
  patch: (p: object) => void;
}) {
  if (
    !V ||
    (V.comparisonII !== 'required' &&
      V.comparisonII !== 'done' &&
      V.comparisonII !== 'ineligible_unresolved' &&
      !data.cmp2)
  )
    return null;
  const c2 = data.cmp2 ?? null;
  return (
    <Panel
      title="Comparison II: budget month figures"
      className="overflow-x-auto"
    >
      <p className="text-sm text-muted-foreground">
        The QC figure is more than the threshold away from the agency figure.
        Enter the verified budget month figures, leaving out the differences
        policy tells you to exclude. The smaller of the two errors is used.
      </p>
      {!c2 ? (
        editable ? (
          <Button className="mt-3" onClick={() => patch({cmp2: {...data.sq}})}>
            Start Comparison II from the QC figures
          </Button>
        ) : (
          <p className="mt-2 text-sm">Not entered yet.</p>
        )
      ) : (
        <Table aria-label="Comparison II budget month figures">
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead className="text-right">QC sample month</TableHead>
              <TableHead className="text-right">Budget month</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {INPUTS.map(([k, l, t]) => (
              <TableRow key={k}>
                <TableCell>{l}</TableCell>
                <TableCell className="mono text-right">
                  {t === 'n'
                    ? k === 'hh'
                      ? field(data.sq, k)
                      : money(field(data.sq, k))
                    : field(data.sq, k)
                      ? 'Yes'
                      : 'No'}
                </TableCell>
                <TableCell className="text-right">
                  {t === 'n' ? (
                    editable ? (
                      <Input
                        key={`c2:${k}:${field(c2, k)}`}
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`${l}, budget month`}
                        className="ml-auto w-28 text-right"
                        defaultValue={
                          k === 'hh' ? field(c2, k) : field(c2, k) / 100
                        }
                        onBlur={e => {
                          const n =
                            k === 'hh'
                              ? +e.target.value
                              : Math.round(+e.target.value * 100);
                          if (n !== field(c2, k))
                            patch({cmp2: {...c2, [k]: n}});
                        }}
                      />
                    ) : (
                      <span className="mono">
                        {k === 'hh' ? field(c2, k) : money(field(c2, k))}
                      </span>
                    )
                  ) : editable ? (
                    <Checkbox
                      aria-label={`${l}, budget month`}
                      checked={!!field(c2, k)}
                      onCheckedChange={v => patch({cmp2: {...c2, [k]: !!v}})}
                    />
                  ) : field(c2, k) ? (
                    'Yes'
                  ) : (
                    'No'
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {V.comparisonII === 'done' ? (
        <p className="mt-2 text-sm">
          Allotment test code {V.item71}:{' '}
          {V.item71 === 3
            ? 'Comparison II used'
            : V.item71 === 4
              ? 'both comparisons gave the same result'
              : 'Comparison I used'}
          .
        </p>
      ) : null}
    </Panel>
  );
}
