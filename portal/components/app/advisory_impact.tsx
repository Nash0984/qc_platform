// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Preregister and review agency-local advisory impact studies.
 * @module components/app/advisory_impact
 * @remarks
 * Data handled: opaque study and assignment keys, QC labels, and aggregate outcome summaries. Upload files are read for one request and are not retained by the component.
 * Access: second_look:configure or second_look:read; the server enforces permissions.
 */
import {useRef, useState} from 'react';
import {api, errText} from '@/lib/api';
import {useApi, useStepUp} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {Banner, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {CheckRow, PickField} from '@/components/app/form';

type AssignmentUnit = 'case' | 'worker_team' | 'office';
interface SubgroupPlan {
  dimension: 'household_size' | 'geography';
  allowedValues: string[];
  minimumCases: number;
  lawfulBasisReference: string;
}
interface StudyProtocol {
  title: string;
  workflow: string;
  eligiblePopulation: string;
  originalInputSnapshotReference: string;
  comparison: 'advisory_available_vs_usual_practice';
  analysisMethod:
    | 'fisher_exact_complete_case_randomization'
    | 'cluster_permutation_complete_randomization';
  assignmentUnit: AssignmentUnit;
  randomizationMethod: 'randomized';
  spilloverPlan: string;
  primaryOutcome: 'independent_counted_qc_error';
  outcomeDefinition: string;
  blindedQcAssessment: true;
  baseline: {start: string; end: string};
  followup: {start: string; end: string};
  power: {
    baselineErrorRate: number;
    minimumDetectableReduction: number;
    alpha: number;
    targetPower: number;
    plannedOutcomeCountPerArm: number;
    minimumClustersPerArm: number;
    method: string;
  };
  reviewCapacity: {
    plannedCasesPerWeek: number;
    plannedReviewerHoursPerWeek: number;
  };
  measures: {
    burdenDefinition: string;
    burdenUnit: string;
    processingDelayDefinition: string;
    reviewTimeDefinition: string;
    missingOutcomePlan: string;
  };
  subgroupPlans: SubgroupPlan[];
  preserveFederalQcSample: true;
  preserveRequiredAssistance: true;
}

interface ImpactOutcomeRow {
  caseKey: string;
  assignmentUnitKey: string;
  arm: 'baseline' | 'advisory_available' | 'usual_practice';
  period: 'baseline' | 'followup';
  caseMonth: string;
  qcError: boolean | null;
  advisoryFlag: 'flagged' | 'not_flagged' | 'unavailable';
  reviewMinutes: number | null;
  processingDelayDays: number | null;
  burdenValue: number | null;
  requiredAssistanceAvailable: boolean;
  subgroupValues: Record<string, string>;
}
interface ImpactQcLabel {
  caseKey: string;
  caseMonth: string;
  qcError: boolean;
}
interface ImpactAllocationRow {
  caseKey: string;
  assignmentUnitKey: string;
  arm: 'advisory_available' | 'usual_practice';
}

interface ImpactArmResult {
  qcOutcomes: number;
  clusters: number;
}
interface AdvisoryImpactResult {
  [key: string]: unknown;
  status:
    | 'not_measured'
    | 'inconclusive'
    | 'reduction_supported'
    | 'increase_supported';
  interpretation: string;
  comparison: {
    advisoryAvailable: ImpactArmResult;
    usualPractice: ImpactArmResult;
    riskDifference: number | null;
    exactRandomizationPValue: number | null;
    outcomeCountTargetMet: boolean;
    minimumClusterCountMet: boolean;
  };
  randomizationInference?: {
    method:
      | 'unavailable'
      | 'fisher_exact'
      | 'cluster_permutation_exact'
      | 'cluster_permutation_monte_carlo';
    permutations: number | null;
  };
  caveats?: string[];
}
interface Study {
  id: string;
  status: 'draft' | 'submitted' | 'authorized' | 'rejected';
  protocol: StudyProtocol;
  protocolSha256: string;
  createdAt: string;
  submittedAt: string | null;
  authorization: {
    reference: string;
    decidedAt: string;
    decisionNote: string;
  } | null;
  latestRun: {
    id: string;
    sourceSha256: string;
    attestationId: string;
    allocationAttestationId: string;
    analyzedAt: string;
    result: AdvisoryImpactResult;
  } | null;
  attestations: {
    id: string;
    sourceSha256: string;
    sourceReference: string;
    recordCount: number;
    attestedAt: string;
  }[];
  allocationAttestations: {
    id: string;
    sourceSha256: string;
    sourceReference: string;
    recordCount: number;
    attestedAt: string;
  }[];
}

interface ProtocolDraft {
  title: string;
  workflow: string;
  eligiblePopulation: string;
  originalInputSnapshotReference: string;
  assignmentUnit: '' | AssignmentUnit;
  spilloverPlan: string;
  outcomeDefinition: string;
  baseline: {start: string; end: string};
  followup: {start: string; end: string};
  baselineErrorRate: string;
  minimumDetectableReduction: string;
  alpha: string;
  targetPower: string;
  plannedOutcomeCountPerArm: string;
  minimumClustersPerArm: string;
  method: string;
  plannedCasesPerWeek: string;
  plannedReviewerHoursPerWeek: string;
  burdenDefinition: string;
  burdenUnit: string;
  processingDelayDefinition: string;
  reviewTimeDefinition: string;
  missingOutcomePlan: string;
  subgroupPlans: SubgroupPlan[];
}

const emptyDraft = (): ProtocolDraft => ({
  title: '',
  workflow: '',
  eligiblePopulation: '',
  originalInputSnapshotReference: '',
  assignmentUnit: '',
  spilloverPlan: '',
  outcomeDefinition: '',
  baseline: {start: '', end: ''},
  followup: {start: '', end: ''},
  baselineErrorRate: '',
  minimumDetectableReduction: '',
  alpha: '',
  targetPower: '',
  plannedOutcomeCountPerArm: '',
  minimumClustersPerArm: '',
  method: '',
  plannedCasesPerWeek: '',
  plannedReviewerHoursPerWeek: '',
  burdenDefinition: '',
  burdenUnit: '',
  processingDelayDefinition: '',
  reviewTimeDefinition: '',
  missingOutcomePlan: '',
  subgroupPlans: [],
});

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const HEX_KEY = /^[a-f0-9]{64}$/;
const REFERENCE_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,159}$/;

function fieldLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

function impactStatusLabel(status: AdvisoryImpactResult['status']): string {
  switch (status) {
    case 'not_measured':
      return 'Not measured';
    case 'inconclusive':
      return 'Inconclusive';
    case 'reduction_supported':
      return 'Reduction supported';
    case 'increase_supported':
      return 'Increase supported';
  }
}

function impactStatusExplanation(
  status: AdvisoryImpactResult['status'],
): string {
  switch (status) {
    case 'not_measured':
      return 'The study did not meet the pre-registered requirements for a directional analysis. This is not evidence that there was no effect.';
    case 'inconclusive':
      return 'The analysis did not establish whether advisory access changed counted error risk. This does not mean there was no effect.';
    case 'reduction_supported':
      return 'The pre-registered analysis supports lower counted error risk with advisory access. This is evidence about direction, not proof or an estimate of effect size.';
    case 'increase_supported':
      return 'The pre-registered analysis supports higher counted error risk with advisory access. This is evidence about direction, not proof or an estimate of effect size.';
  }
}

function randomizationMethodLabel(
  result: AdvisoryImpactResult,
  assignmentUnit: AssignmentUnit,
): string {
  const method = result.randomizationInference?.method;
  if (method === 'fisher_exact') return 'Fisher exact randomization test';
  if (method === 'cluster_permutation_exact')
    return 'Exact cluster permutation';
  if (method === 'cluster_permutation_monte_carlo')
    return 'Monte Carlo cluster permutation';
  if (
    method === 'unavailable' ||
    result.comparison.exactRandomizationPValue === null
  )
    return 'Not available';

  // Older saved runs predate structured method metadata. Their analysis
  // narrative still records whether the cluster calculation used Monte Carlo.
  if (assignmentUnit === 'case') return 'Fisher exact randomization test';
  if (
    result.caveats?.some(caveat =>
      caveat.includes('deterministic Monte Carlo cluster re-assignments'),
    )
  )
    return 'Monte Carlo cluster permutation';
  return 'Exact cluster permutation';
}

function randomizationPermutationCount(
  result: AdvisoryImpactResult,
): number | null {
  const count = result.randomizationInference?.permutations;
  return typeof count === 'number' && Number.isSafeInteger(count)
    ? count
    : null;
}

function formatRiskDifference(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Not available';
  const points = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 1,
    signDisplay: 'always',
  }).format(value * 100);
  return `${points} percentage points`;
}

function formatPValue(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'Not available';
  return value < 0.001 ? '<0.001' : value.toFixed(3);
}

function AssignmentCount({
  count,
  assignmentUnit,
}: {
  count: number;
  assignmentUnit: AssignmentUnit;
}) {
  const unit =
    assignmentUnit === 'worker_team'
      ? 'worker teams'
      : assignmentUnit === 'office'
        ? 'offices'
        : 'cases';
  return (
    <span>
      {count} {unit}
    </span>
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function validateRows(value: unknown): ImpactOutcomeRow[] {
  if (!Array.isArray(value))
    throw new Error('The outcome file must contain a JSON array of records.');
  const keys = [
    'caseKey',
    'assignmentUnitKey',
    'arm',
    'period',
    'caseMonth',
    'qcError',
    'advisoryFlag',
    'reviewMinutes',
    'processingDelayDays',
    'burdenValue',
    'requiredAssistanceAvailable',
    'subgroupValues',
  ];
  return value.map((row, index) => {
    if (
      !isRecord(row) ||
      Object.keys(row).length !== keys.length ||
      keys.some(key => !Object.prototype.hasOwnProperty.call(row, key))
    )
      throw new Error(
        `Record ${index + 1} must contain exactly the listed outcome fields.`,
      );
    if (
      typeof row.caseKey !== 'string' ||
      !HEX_KEY.test(row.caseKey) ||
      typeof row.assignmentUnitKey !== 'string' ||
      !HEX_KEY.test(row.assignmentUnitKey)
    )
      throw new Error(
        `Record ${index + 1} needs lowercase 64-character opaque case and assignment-unit keys.`,
      );
    if (
      row.arm !== 'baseline' &&
      row.arm !== 'advisory_available' &&
      row.arm !== 'usual_practice'
    )
      throw new Error(`Record ${index + 1} has an invalid study arm.`);
    if (row.period !== 'baseline' && row.period !== 'followup')
      throw new Error(`Record ${index + 1} has an invalid period.`);
    if (
      (row.period === 'baseline' && row.arm !== 'baseline') ||
      (row.period === 'followup' && row.arm === 'baseline')
    )
      throw new Error(
        `Record ${index + 1} has an arm that does not match its period.`,
      );
    if (typeof row.caseMonth !== 'string' || !MONTH.test(row.caseMonth))
      throw new Error(
        `Record ${index + 1} needs a case month in YYYY-MM format.`,
      );
    if (row.qcError !== null && typeof row.qcError !== 'boolean')
      throw new Error(`Record ${index + 1} has an invalid QC outcome.`);
    if (
      !['flagged', 'not_flagged', 'unavailable'].includes(
        String(row.advisoryFlag),
      )
    )
      throw new Error(
        `Record ${index + 1} has an invalid advisory flag value.`,
      );
    for (const key of ['reviewMinutes', 'processingDelayDays', 'burdenValue']) {
      const item = row[key];
      if (
        item !== null &&
        (typeof item !== 'number' || !Number.isFinite(item) || item < 0)
      )
        throw new Error(
          `Record ${index + 1} has an invalid ${fieldLabel(key).toLowerCase()} value.`,
        );
    }
    if (
      typeof row.requiredAssistanceAvailable !== 'boolean' ||
      !isRecord(row.subgroupValues)
    )
      throw new Error(
        `Record ${index + 1} has invalid assistance or subgroup values.`,
      );
    if (
      Object.entries(row.subgroupValues).some(([, v]) => typeof v !== 'string')
    )
      throw new Error(`Record ${index + 1} has an invalid subgroup value.`);
    return row as unknown as ImpactOutcomeRow;
  });
}

function validateQcLabels(value: unknown): ImpactQcLabel[] {
  if (!Array.isArray(value))
    throw new Error('The blinded QC file must contain a JSON array of labels.');
  return value.map((row, index) => {
    if (
      !isRecord(row) ||
      Object.keys(row).length !== 3 ||
      !['caseKey', 'caseMonth', 'qcError'].every(key =>
        Object.prototype.hasOwnProperty.call(row, key),
      )
    )
      throw new Error(
        `QC record ${index + 1} must contain only caseKey, caseMonth, and qcError.`,
      );
    if (typeof row.caseKey !== 'string' || !HEX_KEY.test(row.caseKey))
      throw new Error(
        `QC record ${index + 1} needs a lowercase 64-character case key.`,
      );
    if (typeof row.caseMonth !== 'string' || !MONTH.test(row.caseMonth))
      throw new Error(
        `QC record ${index + 1} needs a case month in YYYY-MM format.`,
      );
    if (typeof row.qcError !== 'boolean')
      throw new Error(
        `QC record ${index + 1} must have a closed QC error label.`,
      );
    return row as unknown as ImpactQcLabel;
  });
}

function validateAllocations(value: unknown): ImpactAllocationRow[] {
  if (!Array.isArray(value))
    throw new Error('The assignment file must contain a JSON array.');
  return value.map((row, index) => {
    if (
      !isRecord(row) ||
      Object.keys(row).length !== 3 ||
      !['caseKey', 'assignmentUnitKey', 'arm'].every(key =>
        Object.prototype.hasOwnProperty.call(row, key),
      )
    )
      throw new Error(
        `Assignment record ${index + 1} must contain only caseKey, assignmentUnitKey, and arm.`,
      );
    if (typeof row.caseKey !== 'string' || !HEX_KEY.test(row.caseKey))
      throw new Error(
        `Assignment record ${index + 1} needs an opaque case key.`,
      );
    if (
      typeof row.assignmentUnitKey !== 'string' ||
      !HEX_KEY.test(row.assignmentUnitKey)
    )
      throw new Error(
        `Assignment record ${index + 1} needs an opaque unit key.`,
      );
    if (row.arm !== 'advisory_available' && row.arm !== 'usual_practice')
      throw new Error(
        `Assignment record ${index + 1} has an invalid study arm.`,
      );
    return row as unknown as ImpactAllocationRow;
  });
}

function ProtocolField({
  id,
  label,
  value,
  onChange,
  required = true,
  hint,
  multiline = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  multiline?: boolean;
}) {
  return (
    <div className="min-w-0 space-y-1">
      <Label htmlFor={id}>
        {label}
        {required ? ' (required)' : ''}
      </Label>
      {multiline ? (
        <Textarea
          id={id}
          value={value}
          required={required}
          onChange={e => onChange(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={value}
          required={required}
          onChange={e => onChange(e.target.value)}
        />
      )}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

function AggregateValue({value, depth = 0}: {value: unknown; depth?: number}) {
  if (value === null || value === undefined)
    return <span className="text-muted-foreground">Not reported</span>;
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  )
    return <span className="break-words">{String(value)}</span>;
  if (Array.isArray(value)) {
    const items = value as unknown[];
    if (items.every(item => typeof item === 'string'))
      return (
        <ul className="list-disc space-y-1 pl-5">
          {items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      );
    return (
      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="rounded-md border border-border p-3">
            <AggregateValue value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }
  if (!isRecord(value)) return <span>Not reported</span>;
  if (depth > 5)
    return (
      <span className="text-muted-foreground">Additional detail omitted.</span>
    );
  const entries = Object.entries(value);
  const caveats = entries.filter(([key]) =>
    /caveat|limitation|warning/i.test(key),
  );
  const regular = entries.filter(
    ([key]) => !/caveat|limitation|warning/i.test(key),
  );
  return (
    <div className="space-y-3">
      {regular.length > 0 && (
        <dl className="grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-2">
          {regular.map(([key, item]) => (
            <div key={key} className="min-w-0 border-l-2 border-border pl-3">
              <dt className="text-sm font-semibold">{fieldLabel(key)}</dt>
              <dd className="mt-0.5 text-sm">
                {isRecord(item) || Array.isArray(item) ? (
                  <AggregateValue value={item} depth={depth + 1} />
                ) : (
                  <AggregateValue value={item} depth={depth + 1} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {caveats.map(([key, item]) => (
        <Banner key={key} tone="warn">
          <h3 className="font-semibold">{fieldLabel(key)}</h3>
          <AggregateValue value={item} depth={depth + 1} />
        </Banner>
      ))}
    </div>
  );
}

export function AdvisoryImpact({canConfigure}: {canConfigure: boolean}) {
  const stepUp = useStepUp();
  const studies = useApi<Study[]>('/api/second-look/impact/studies');
  const [draft, setDraft] = useState<ProtocolDraft>(emptyDraft);
  const [busy, setBusy] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [createdId, setCreatedId] = useState('');
  const [decisionFields, setDecisionFields] = useState<
    Record<string, {reference: string; note: string}>
  >({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [sources, setSources] = useState<Record<string, string>>({});
  const [allocationSources, setAllocationSources] = useState<
    Record<string, string>
  >({});
  const [attestationChoices, setAttestationChoices] = useState<
    Record<string, string>
  >({});
  const [allocationAttestationChoices, setAllocationAttestationChoices] =
    useState<Record<string, string>>({});
  const [subgroup, setSubgroup] = useState<{
    dimension: '' | 'household_size' | 'geography';
    allowedValues: string;
    minimumCases: string;
    lawfulBasisReference: string;
  }>({
    dimension: '',
    allowedValues: '',
    minimumCases: '',
    lawfulBasisReference: '',
  });
  const attestFileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const allocationFileRefs = useRef<Record<string, HTMLInputElement | null>>(
    {},
  );
  const analyzeFileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const setDraftValue = <K extends keyof ProtocolDraft>(
    key: K,
    value: ProtocolDraft[K],
  ) => setDraft(current => ({...current, [key]: value}));
  const updateNested = (
    group: 'baseline' | 'followup',
    key: 'start' | 'end',
    value: string,
  ) =>
    setDraft(current => ({
      ...current,
      [group]: {...current[group], [key]: value},
    }));

  const protocolErrors = () => {
    const requiredText: (keyof ProtocolDraft)[] = [
      'title',
      'workflow',
      'eligiblePopulation',
      'originalInputSnapshotReference',
      'spilloverPlan',
      'outcomeDefinition',
      'method',
      'burdenDefinition',
      'burdenUnit',
      'processingDelayDefinition',
      'reviewTimeDefinition',
      'missingOutcomePlan',
    ];
    if (
      requiredText.some(
        key => typeof draft[key] !== 'string' || !draft[key].trim(),
      )
    )
      return 'Complete each required protocol description before saving.';
    if (!REFERENCE_CODE.test(draft.originalInputSnapshotReference.trim()))
      return 'Use a short reference code for the original input snapshot.';
    if (!['case', 'worker_team', 'office'].includes(draft.assignmentUnit))
      return 'Choose the assignment unit.';
    for (const period of ['baseline', 'followup'] as const) {
      const {start, end} = draft[period];
      if (!MONTH.test(start) || !MONTH.test(end) || start > end)
        return `Enter a valid ${period} start and end month, with the start no later than the end.`;
    }
    if (draft.baseline.end >= draft.followup.start)
      return 'Follow-up must start after the baseline period.';
    const nums = [
      [draft.baselineErrorRate, 0.0001, 0.9999, 'Baseline error rate'],
      [
        draft.minimumDetectableReduction,
        0.0001,
        0.9999,
        'Minimum detectable reduction',
      ],
      [draft.alpha, 0.001, 0.2, 'Alpha'],
      [draft.targetPower, 0.5, 0.999, 'Target power'],
      [draft.plannedOutcomeCountPerArm, 1, 1000000, 'Planned outcomes per arm'],
      [draft.minimumClustersPerArm, 2, 100000, 'Minimum clusters per arm'],
      [draft.plannedCasesPerWeek, 1, 1000000, 'Planned cases per week'],
      [
        draft.plannedReviewerHoursPerWeek,
        0.1,
        100000,
        'Planned reviewer hours per week',
      ],
    ] as const;
    for (const [raw, min, max, name] of nums) {
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || n < min || n > max)
        return `${name} must be a valid value from ${min} to ${max}.`;
    }
    if (
      Number(draft.minimumDetectableReduction) >=
      Number(draft.baselineErrorRate)
    )
      return 'Minimum detectable reduction must be below the baseline error rate.';
    if (
      [
        'plannedOutcomeCountPerArm',
        'minimumClustersPerArm',
        'plannedCasesPerWeek',
      ].some(
        key => !Number.isInteger(Number(draft[key as keyof ProtocolDraft])),
      )
    )
      return 'Planned counts must be whole numbers.';
    if (
      new Set(draft.subgroupPlans.map(s => s.dimension)).size !==
      draft.subgroupPlans.length
    )
      return 'A subgroup dimension can be planned only once.';
    if (draft.subgroupPlans.length > 4)
      return 'At most four subgroup plans are allowed.';
    if (
      draft.subgroupPlans.some(
        s =>
          !s.allowedValues.length ||
          new Set(s.allowedValues).size !== s.allowedValues.length ||
          s.allowedValues.some(value => !value.trim() || value.length > 80) ||
          !REFERENCE_CODE.test(s.lawfulBasisReference.trim()) ||
          !Number.isInteger(s.minimumCases) ||
          s.minimumCases < 1,
      )
    )
      return 'Each subgroup plan needs allowed values, a lawful-basis reference, and a positive minimum case count.';
    return '';
  };
  const buildProtocol = (): StudyProtocol => ({
    title: draft.title.trim(),
    workflow: draft.workflow.trim(),
    eligiblePopulation: draft.eligiblePopulation.trim(),
    originalInputSnapshotReference: draft.originalInputSnapshotReference.trim(),
    comparison: 'advisory_available_vs_usual_practice',
    analysisMethod:
      draft.assignmentUnit === 'case'
        ? 'fisher_exact_complete_case_randomization'
        : 'cluster_permutation_complete_randomization',
    assignmentUnit: draft.assignmentUnit as AssignmentUnit,
    randomizationMethod: 'randomized',
    spilloverPlan: draft.spilloverPlan.trim(),
    primaryOutcome: 'independent_counted_qc_error',
    outcomeDefinition: draft.outcomeDefinition.trim(),
    blindedQcAssessment: true,
    baseline: {start: draft.baseline.start, end: draft.baseline.end},
    followup: {start: draft.followup.start, end: draft.followup.end},
    power: {
      baselineErrorRate: Number(draft.baselineErrorRate),
      minimumDetectableReduction: Number(draft.minimumDetectableReduction),
      alpha: Number(draft.alpha),
      targetPower: Number(draft.targetPower),
      plannedOutcomeCountPerArm: Number(draft.plannedOutcomeCountPerArm),
      minimumClustersPerArm: Number(draft.minimumClustersPerArm),
      method: draft.method.trim(),
    },
    reviewCapacity: {
      plannedCasesPerWeek: Number(draft.plannedCasesPerWeek),
      plannedReviewerHoursPerWeek: Number(draft.plannedReviewerHoursPerWeek),
    },
    measures: {
      burdenDefinition: draft.burdenDefinition.trim(),
      burdenUnit: draft.burdenUnit.trim(),
      processingDelayDefinition: draft.processingDelayDefinition.trim(),
      reviewTimeDefinition: draft.reviewTimeDefinition.trim(),
      missingOutcomePlan: draft.missingOutcomePlan.trim(),
    },
    subgroupPlans: draft.subgroupPlans,
    preserveFederalQcSample: true,
    preserveRequiredAssistance: true,
  });

  const runAction = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setActionError('');
    setActionMessage('');
    try {
      await action();
    } catch (e) {
      setActionError(errText(e));
    } finally {
      setBusy('');
    }
  };
  const createStudy = async () => {
    const invalid = protocolErrors();
    if (invalid) {
      setActionError(invalid);
      return;
    }
    await runAction('create', async () => {
      const result = await api<{id: string; protocolSha256: string}>(
        'POST',
        '/api/second-look/impact/studies',
        buildProtocol(),
      );
      setCreatedId(result.id);
      setActionMessage(
        `Protocol saved. Integrity digest: ${result.protocolSha256}`,
      );
      setDraft(emptyDraft());
      await studies.reload();
    });
  };
  const submitStudy = (study: Study) =>
    runAction(`submit-${study.id}`, async () => {
      await api(
        'POST',
        `/api/second-look/impact/studies/${encodeURIComponent(study.id)}/submit`,
        {},
      );
      setActionMessage('Protocol submitted for separate approval.');
      await studies.reload();
    });
  const decide = (study: Study, approve: boolean) =>
    runAction(`decision-${study.id}`, async () => {
      const values = decisionFields[study.id] ?? {reference: '', note: ''};
      if (!values.note.trim()) throw new Error('Enter a decision note.');
      if (approve && !values.reference.trim())
        throw new Error('Enter the authorization reference.');
      await stepUp(() =>
        api(
          'POST',
          `/api/second-look/impact/studies/${encodeURIComponent(study.id)}/decision`,
          {
            approve,
            ...(approve
              ? {authorizationReference: values.reference.trim()}
              : {}),
            note: values.note.trim(),
          },
        ),
      );
      setActionMessage(approve ? 'Study authorized.' : 'Study rejected.');
      await studies.reload();
    });
  const readJsonAndSend = async (
    file: File | undefined,
    send: (parsed: unknown) => Promise<void>,
  ) => {
    if (!file) throw new Error('Choose an outcome data file.');
    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('The selected file is not valid JSON.');
    }
    await send(parsed);
  };
  const attest = (study: Study) =>
    runAction(`attest-${study.id}`, async () => {
      try {
        if (!checks[`attest-${study.id}`])
          throw new Error(
            'Confirm that these are blinded, closed random-QC outcomes.',
          );
        const file = attestFileRefs.current[study.id]?.files?.[0];
        await readJsonAndSend(file, async value => {
          const records = validateQcLabels(value);
          const result = await api<{
            id: string;
            sourceSha256: string;
            recordCount: number;
          }>(
            'POST',
            `/api/second-look/impact/studies/${encodeURIComponent(study.id)}/attest`,
            {
              sourceReference: (sources[study.id] ?? '').trim(),
              blindedClosedQc: true,
              records,
            },
          );
          setActionMessage(
            `Outcomes attested: ${result.recordCount} records. Source digest: ${result.sourceSha256}`,
          );
        });
        await studies.reload();
      } finally {
        if (attestFileRefs.current[study.id])
          attestFileRefs.current[study.id]!.value = '';
      }
    });
  const attestAllocation = (study: Study) =>
    runAction(`allocation-${study.id}`, async () => {
      try {
        if (!checks[`allocation-${study.id}`])
          throw new Error(
            'Confirm that the assignment file was independently checked against the randomized allocation record.',
          );
        const file = allocationFileRefs.current[study.id]?.files?.[0];
        await readJsonAndSend(file, async value => {
          const records = validateAllocations(value);
          const result = await api<{
            id: string;
            sourceSha256: string;
            recordCount: number;
          }>(
            'POST',
            `/api/second-look/impact/studies/${encodeURIComponent(study.id)}/attest-allocation`,
            {
              sourceReference: (allocationSources[study.id] ?? '').trim(),
              randomizationVerified: true,
              records,
            },
          );
          setActionMessage(
            `Assignments verified: ${result.recordCount} follow-up records. Source digest: ${result.sourceSha256}`,
          );
        });
        await studies.reload();
      } finally {
        if (allocationFileRefs.current[study.id])
          allocationFileRefs.current[study.id]!.value = '';
      }
    });
  const analyze = (study: Study) =>
    runAction(`analyze-${study.id}`, async () => {
      try {
        const attestationId = attestationChoices[study.id] ?? '';
        const allocationAttestationId =
          allocationAttestationChoices[study.id] ?? '';
        if (!attestationId || !allocationAttestationId)
          throw new Error(
            'Choose both the QC outcome and assignment attestations.',
          );
        if (!checks[`analyst-${study.id}`])
          throw new Error(
            'Confirm that you are not the QC attester or allocation verifier for this study.',
          );
        const file = analyzeFileRefs.current[study.id]?.files?.[0];
        await readJsonAndSend(file, async value => {
          const records = validateRows(value);
          await api<{id: string; result: AdvisoryImpactResult}>(
            'POST',
            `/api/second-look/impact/studies/${encodeURIComponent(study.id)}/analyze`,
            {attestationId, allocationAttestationId, records},
          );
          setActionMessage(
            'Analysis completed. Review the aggregate outcome summary and server caveats below.',
          );
        });
        await studies.reload();
      } finally {
        if (analyzeFileRefs.current[study.id])
          analyzeFileRefs.current[study.id]!.value = '';
      }
    });

  if (studies.loading) return <Loading />;
  if (studies.error)
    return <ErrorBox e={studies.error} retry={() => void studies.reload()} />;
  const protocolError = protocolErrors();

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          Agency-local SNAP QC · evaluation protocol
        </p>
        <h1 className="text-3xl font-bold tracking-tight">Advisory impact</h1>
        <p className="max-w-3xl text-base text-muted-foreground">
          Preregister a randomized comparison, then measure counted QC errors
          using independent blinded closed-QC outcomes. An agency effectiveness
          result does not exist until the authorized study’s outcomes are
          attested and analyzed.
        </p>
      </header>

      <aside
        className="rounded-lg border-l-4 border-primary bg-secondary/60 p-4"
        aria-label="Safeguards and outcome definitions"
      >
        <h2 className="font-bold">What this can—and cannot—show</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li>
            Advisory availability does not change assistance, eligibility, or
            the federal QC sample.
          </li>
          <li>
            Model flags, staff corrections, and case dispositions are not QC
            labels. Only blinded, independent counted QC errors are outcomes.
          </li>
          <li>
            The preparer, approver, randomization verifier, blinded QC attester,
            and analyst are separate people. The server enforces the required
            separations.
          </li>
          <li>
            The assignment file must match a separate verifier’s review of the
            randomization record. The software does not recreate the random draw
            or prove the source records.
          </li>
          <li>
            Upload files may contain only the opaque keys and outcome fields
            shown in the data specification. They are sent once and not retained
            in this page.
          </li>
        </ul>
      </aside>

      {actionError && (
        <div role="alert">
          <ErrorBox e={{message: actionError}} />
        </div>
      )}
      {actionMessage && (
        <p
          role="status"
          className="rounded-md border border-border bg-secondary p-3 text-sm"
        >
          {actionMessage}
        </p>
      )}

      {canConfigure && (
        <Panel
          title="Preregister a study"
          hint="All study details must be supplied before a protocol can be saved. The fixed safeguards below cannot be changed."
        >
          <div className="space-y-6">
            <div className="grid min-w-0 gap-4 md:grid-cols-2">
              <ProtocolField
                id="impact-title"
                label="Study title"
                value={draft.title}
                onChange={v => setDraftValue('title', v)}
              />
              <ProtocolField
                id="impact-workflow"
                label="Advisory workflow being evaluated"
                value={draft.workflow}
                onChange={v => setDraftValue('workflow', v)}
              />
              <ProtocolField
                id="impact-population"
                label="Eligible population"
                value={draft.eligiblePopulation}
                onChange={v => setDraftValue('eligiblePopulation', v)}
                multiline
              />
              <ProtocolField
                id="impact-snapshot"
                label="Reference for original input snapshot"
                value={draft.originalInputSnapshotReference}
                onChange={v =>
                  setDraftValue('originalInputSnapshotReference', v)
                }
              />
              <PickField
                id="impact-unit"
                label="Random assignment unit (required)"
                value={draft.assignmentUnit}
                placeholder="Choose assignment unit"
                options={[
                  {value: 'case', label: 'Case'},
                  {value: 'worker_team', label: 'Worker team'},
                  {value: 'office', label: 'Office'},
                ]}
                onChange={v =>
                  setDraftValue('assignmentUnit', v as AssignmentUnit | '')
                }
              />
              <ProtocolField
                id="impact-spillover"
                label="Plan for spillover between groups"
                value={draft.spilloverPlan}
                onChange={v => setDraftValue('spilloverPlan', v)}
                multiline
              />
              <ProtocolField
                id="impact-outcome"
                label="Definition of an independent counted QC error"
                value={draft.outcomeDefinition}
                onChange={v => setDraftValue('outcomeDefinition', v)}
                multiline
              />
            </div>

            <section aria-labelledby="impact-periods" className="space-y-3">
              <h3 id="impact-periods" className="text-base font-bold">
                Comparison periods
              </h3>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {(['baseline', 'followup'] as const).map(period => (
                  <fieldset
                    key={period}
                    className="grid min-w-0 gap-3 rounded-md border border-border p-3 sm:grid-cols-2"
                  >
                    <legend className="px-1 font-semibold capitalize">
                      {period} period
                    </legend>
                    {(['start', 'end'] as const).map(edge => {
                      const id = `impact-${period}-${edge}`;
                      return (
                        <div key={edge} className="space-y-1">
                          <Label htmlFor={id}>
                            {edge === 'start' ? 'Start month' : 'End month'}{' '}
                            (YYYY-MM)
                          </Label>
                          <Input
                            id={id}
                            type="month"
                            required
                            value={draft[period][edge]}
                            onChange={e =>
                              updateNested(period, edge, e.target.value)
                            }
                          />
                        </div>
                      );
                    })}
                  </fieldset>
                ))}
              </div>
            </section>

            <section aria-labelledby="impact-design" className="space-y-3">
              <h3 id="impact-design" className="text-base font-bold">
                Power and review capacity
              </h3>
              <p className="text-sm text-muted-foreground">
                Enter the planned values and method from the study design; this
                form supplies no statistical defaults.
              </p>
              <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ['baselineErrorRate', 'Baseline error rate (0–1)'],
                    [
                      'minimumDetectableReduction',
                      'Minimum detectable reduction (0–1)',
                    ],
                    ['alpha', 'Alpha (0–1)'],
                    ['targetPower', 'Target power (0–1)'],
                    ['plannedOutcomeCountPerArm', 'Planned outcomes per arm'],
                    ['minimumClustersPerArm', 'Minimum clusters per arm'],
                    ['plannedCasesPerWeek', 'Planned cases per week'],
                    [
                      'plannedReviewerHoursPerWeek',
                      'Planned reviewer hours per week',
                    ],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1">
                    <Label htmlFor={`impact-${key}`}>{label} (required)</Label>
                    <Input
                      id={`impact-${key}`}
                      type="number"
                      min="0"
                      step="any"
                      required
                      value={draft[key]}
                      onChange={e => setDraftValue(key, e.target.value)}
                    />
                  </div>
                ))}
                <ProtocolField
                  id="impact-method"
                  label="Power calculation method"
                  value={draft.method}
                  onChange={v => setDraftValue('method', v)}
                />
              </div>
            </section>

            <section aria-labelledby="impact-measures" className="space-y-3">
              <h3 id="impact-measures" className="text-base font-bold">
                Other measures
              </h3>
              <div className="grid min-w-0 gap-4 md:grid-cols-2">
                <ProtocolField
                  id="impact-burden"
                  label="Burden measure definition"
                  value={draft.burdenDefinition}
                  onChange={v => setDraftValue('burdenDefinition', v)}
                  multiline
                />
                <ProtocolField
                  id="impact-burden-unit"
                  label="Burden unit"
                  value={draft.burdenUnit}
                  onChange={v => setDraftValue('burdenUnit', v)}
                />
                <ProtocolField
                  id="impact-delay"
                  label="Processing-delay definition"
                  value={draft.processingDelayDefinition}
                  onChange={v => setDraftValue('processingDelayDefinition', v)}
                  multiline
                />
                <ProtocolField
                  id="impact-review-time"
                  label="Review-time definition"
                  value={draft.reviewTimeDefinition}
                  onChange={v => setDraftValue('reviewTimeDefinition', v)}
                  multiline
                />
                <ProtocolField
                  id="impact-missing"
                  label="Plan for missing outcomes"
                  value={draft.missingOutcomePlan}
                  onChange={v => setDraftValue('missingOutcomePlan', v)}
                  multiline
                />
              </div>
            </section>

            <section aria-labelledby="impact-subgroups" className="space-y-3">
              <h3 id="impact-subgroups" className="text-base font-bold">
                Optional subgroup plans
              </h3>
              <p className="text-sm text-muted-foreground">
                Small groups will be suppressed in reported results. Add only
                lawful, prespecified dimensions.
              </p>
              {draft.subgroupPlans.map((plan, index) => (
                <div
                  key={`${plan.dimension}-${index}`}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border p-3 text-sm"
                >
                  <p>
                    <b>{fieldLabel(plan.dimension)}</b> ·{' '}
                    {plan.allowedValues.join(', ')} · minimum{' '}
                    {plan.minimumCases} cases · {plan.lawfulBasisReference}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setDraft(current => ({
                        ...current,
                        subgroupPlans: current.subgroupPlans.filter(
                          (_, i) => i !== index,
                        ),
                      }))
                    }
                  >
                    Remove subgroup
                  </Button>
                </div>
              ))}
              <div className="grid min-w-0 gap-3 rounded-md bg-secondary/50 p-3 sm:grid-cols-2">
                <PickField
                  id="impact-subgroup-dimension"
                  label="Dimension"
                  value={subgroup.dimension}
                  placeholder="Choose a dimension"
                  options={[
                    {value: 'household_size', label: 'Household size'},
                    {value: 'geography', label: 'Geography'},
                  ]}
                  onChange={v =>
                    setSubgroup(current => ({
                      ...current,
                      dimension: v as '' | SubgroupPlan['dimension'],
                    }))
                  }
                />
                <div className="space-y-1">
                  <Label htmlFor="impact-subgroup-values">
                    Allowed values (comma separated)
                  </Label>
                  <Input
                    id="impact-subgroup-values"
                    value={subgroup.allowedValues}
                    onChange={e =>
                      setSubgroup(current => ({
                        ...current,
                        allowedValues: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="impact-subgroup-min">
                    Minimum cases to report
                  </Label>
                  <Input
                    id="impact-subgroup-min"
                    type="number"
                    min="1"
                    step="1"
                    value={subgroup.minimumCases}
                    onChange={e =>
                      setSubgroup(current => ({
                        ...current,
                        minimumCases: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="impact-subgroup-lawful">
                    Lawful-basis reference
                  </Label>
                  <Input
                    id="impact-subgroup-lawful"
                    value={subgroup.lawfulBasisReference}
                    onChange={e =>
                      setSubgroup(current => ({
                        ...current,
                        lawfulBasisReference: e.target.value,
                      }))
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const allowedValues = subgroup.allowedValues
                        .split(',')
                        .map(v => v.trim())
                        .filter(Boolean);
                      const minimumCases = Number(subgroup.minimumCases);
                      const dimension = subgroup.dimension;
                      if (
                        (dimension !== 'household_size' &&
                          dimension !== 'geography') ||
                        !allowedValues.length ||
                        !Number.isInteger(minimumCases) ||
                        minimumCases < 1 ||
                        !REFERENCE_CODE.test(
                          subgroup.lawfulBasisReference.trim(),
                        )
                      ) {
                        setActionError(
                          'Provide allowed subgroup values, a positive minimum, and a lawful-basis reference.',
                        );
                        return;
                      }
                      setActionError('');
                      setDraft(current => ({
                        ...current,
                        subgroupPlans: [
                          ...current.subgroupPlans,
                          {
                            dimension,
                            allowedValues,
                            minimumCases,
                            lawfulBasisReference:
                              subgroup.lawfulBasisReference.trim(),
                          },
                        ],
                      }));
                    }}
                  >
                    Add subgroup plan
                  </Button>
                </div>
              </div>
            </section>

            <div className="rounded-md border border-border bg-secondary/40 p-3 text-sm">
              <h3 className="font-bold">Fixed safeguards</h3>
              <ul className="mt-1 list-disc pl-5">
                <li>
                  Randomized comparison: advisory available versus usual
                  practice.
                </li>
                <li>
                  Directional analysis: two-sided Fisher exact test for complete
                  case-randomized outcomes, or two-sided assignment-unit
                  permutation test for complete worker-team or office
                  cluster-randomized outcomes with fixed arm unit counts.
                  Incomplete outcomes or studies below planned targets are
                  summarized without directional claims; no effect-size
                  confidence interval is estimated.
                </li>
                <li>
                  Primary outcome: independent counted QC error; assessment is
                  blinded.
                </li>
                <li>
                  Preserve the federal QC sample and all required assistance.
                </li>
              </ul>
            </div>
            {protocolError && (
              <p className="text-sm text-muted-foreground">
                Protocol incomplete: {protocolError}
              </p>
            )}
            <Button
              type="button"
              disabled={!!protocolError || !!busy}
              onClick={() => void createStudy()}
            >
              {busy === 'create'
                ? 'Saving protocol…'
                : 'Save preregistered protocol'}
            </Button>
          </div>
        </Panel>
      )}

      {createdId && (
        <p className="text-sm">
          New study reference:{' '}
          <span className="font-mono break-all">{createdId}</span>
        </p>
      )}

      <section aria-labelledby="impact-studies-heading" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="impact-studies-heading" className="text-xl font-bold">
              Study register
            </h2>
            <p className="text-sm text-muted-foreground">
              Protocols, authorization, attestations, and aggregate analysis.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void studies.reload()}
          >
            Refresh studies
          </Button>
        </div>
        {!studies.data?.length ? (
          <Panel>
            <p className="py-3 text-center text-muted-foreground">
              No impact studies are registered.
            </p>
          </Panel>
        ) : (
          studies.data.map(study => (
            <StudyCard
              key={study.id}
              study={study}
              canConfigure={canConfigure}
              busy={busy}
              decision={decisionFields[study.id] ?? {reference: '', note: ''}}
              onDecisionChange={next =>
                setDecisionFields(current => ({...current, [study.id]: next}))
              }
              checks={checks}
              onCheck={(key, checked) =>
                setChecks(current => ({...current, [key]: checked}))
              }
              source={sources[study.id] ?? ''}
              onSource={value =>
                setSources(current => ({...current, [study.id]: value}))
              }
              allocationSource={allocationSources[study.id] ?? ''}
              onAllocationSource={value =>
                setAllocationSources(current => ({
                  ...current,
                  [study.id]: value,
                }))
              }
              selectedAttestation={attestationChoices[study.id] ?? ''}
              onAttestation={value =>
                setAttestationChoices(current => ({
                  ...current,
                  [study.id]: value,
                }))
              }
              selectedAllocationAttestation={
                allocationAttestationChoices[study.id] ?? ''
              }
              onAllocationAttestation={value =>
                setAllocationAttestationChoices(current => ({
                  ...current,
                  [study.id]: value,
                }))
              }
              attestInput={node => {
                attestFileRefs.current[study.id] = node;
              }}
              allocationInput={node => {
                allocationFileRefs.current[study.id] = node;
              }}
              analyzeInput={node => {
                analyzeFileRefs.current[study.id] = node;
              }}
              onSubmit={() => void submitStudy(study)}
              onDecision={approve => void decide(study, approve)}
              onAttest={() => void attest(study)}
              onAttestAllocation={() => void attestAllocation(study)}
              onAnalyze={() => void analyze(study)}
            />
          ))
        )}
      </section>
    </div>
  );
}

function StudyCard({
  study,
  canConfigure,
  busy,
  decision,
  onDecisionChange,
  checks,
  onCheck,
  source,
  onSource,
  allocationSource,
  onAllocationSource,
  selectedAttestation,
  onAttestation,
  selectedAllocationAttestation,
  onAllocationAttestation,
  attestInput,
  allocationInput,
  analyzeInput,
  onSubmit,
  onDecision,
  onAttest,
  onAttestAllocation,
  onAnalyze,
}: {
  study: Study;
  canConfigure: boolean;
  busy: string;
  decision: {reference: string; note: string};
  onDecisionChange: (value: {reference: string; note: string}) => void;
  checks: Record<string, boolean>;
  onCheck: (key: string, value: boolean) => void;
  source: string;
  onSource: (value: string) => void;
  allocationSource: string;
  onAllocationSource: (value: string) => void;
  selectedAttestation: string;
  onAttestation: (value: string) => void;
  selectedAllocationAttestation: string;
  onAllocationAttestation: (value: string) => void;
  attestInput: (node: HTMLInputElement | null) => void;
  allocationInput: (node: HTMLInputElement | null) => void;
  analyzeInput: (node: HTMLInputElement | null) => void;
  onSubmit: () => void;
  onDecision: (approve: boolean) => void;
  onAttest: () => void;
  onAttestAllocation: () => void;
  onAnalyze: () => void;
}) {
  const key = study.id;
  return (
    <Panel
      title={`${study.protocol.title} · ${study.status}`}
      hint={`Created ${new Date(study.createdAt).toLocaleDateString()}`}
    >
      <div className="space-y-5">
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Preregistered design and planned sample
          </summary>
          <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <p>
              <b>Workflow:</b> {study.protocol.workflow}
            </p>
            <p>
              <b>Eligible population:</b> {study.protocol.eligiblePopulation}
            </p>
            <p>
              <b>Assignment:</b> {fieldLabel(study.protocol.assignmentUnit)};
              randomized
            </p>
            <p>
              <b>Outcome:</b> {study.protocol.outcomeDefinition}
            </p>
            <p>
              <b>Baseline window:</b> {study.protocol.baseline.start} to{' '}
              {study.protocol.baseline.end}
            </p>
            <p>
              <b>Follow-up window:</b> {study.protocol.followup.start} to{' '}
              {study.protocol.followup.end}
            </p>
            <p>
              <b>Planned outcomes per arm:</b>{' '}
              {study.protocol.power.plannedOutcomeCountPerArm}
            </p>
            <p>
              <b>Minimum clusters per arm:</b>{' '}
              {study.protocol.power.minimumClustersPerArm}
            </p>
            <p>
              <b>Planned weekly case capacity:</b>{' '}
              {study.protocol.reviewCapacity.plannedCasesPerWeek}
            </p>
            <p>
              <b>Planned reviewer hours per week:</b>{' '}
              {study.protocol.reviewCapacity.plannedReviewerHoursPerWeek}
            </p>
          </div>
          <p className="mt-2 break-all text-xs text-muted-foreground">
            Protocol digest: {study.protocolSha256}
          </p>
        </details>

        {study.status === 'draft' && canConfigure && (
          <div className="border-t border-border pt-4">
            <Button type="button" disabled={!!busy} onClick={onSubmit}>
              {busy === `submit-${key}`
                ? 'Submitting…'
                : 'Submit for separate approval'}
            </Button>
          </div>
        )}

        {study.status === 'submitted' && canConfigure && (
          <section
            aria-label="Separate study decision"
            className="space-y-3 border-t border-border pt-4"
          >
            <h3 className="font-bold">Independent approver decision</h3>
            <p className="text-sm text-muted-foreground">
              The approver must be different from the protocol preparer. The
              allocation verifier, QC attester, and analyst are also separate
              from one another and from the preparer and approver.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor={`decision-ref-${key}`}>
                  Authorization reference (required to approve)
                </Label>
                <Input
                  id={`decision-ref-${key}`}
                  value={decision.reference}
                  onChange={e =>
                    onDecisionChange({...decision, reference: e.target.value})
                  }
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`decision-note-${key}`}>
                  Decision note (required)
                </Label>
                <Textarea
                  id={`decision-note-${key}`}
                  value={decision.note}
                  onChange={e =>
                    onDecisionChange({...decision, note: e.target.value})
                  }
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!!busy}
                onClick={() => onDecision(true)}
              >
                Authorize study
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!!busy}
                onClick={() => onDecision(false)}
              >
                Reject study
              </Button>
            </div>
          </section>
        )}

        {study.authorization && (
          <p className="rounded-md bg-secondary/60 p-3 text-sm">
            <b>Authorized:</b> {study.authorization.reference} ·{' '}
            {study.authorization.decisionNote}
          </p>
        )}
        {study.status === 'authorized' && (
          <section
            aria-label="Outcome attestation and analysis"
            className="space-y-5 border-t border-border pt-4"
          >
            <p className="rounded-md border border-border p-3 text-sm">
              No directional result is possible until a separate reviewer
              verifies the follow-up assignment file, an independent reviewer
              attests blinded closed-random-QC labels, and a different analyst
              matches both files. The software checks the file digests and
              separation of duties.
            </p>
            {canConfigure && (
              <>
                <fieldset className="space-y-3 rounded-md border border-border p-3">
                  <legend className="px-1 font-bold">
                    Verify randomized assignments
                  </legend>
                  <div className="space-y-1">
                    <Label htmlFor={`allocation-source-${key}`}>
                      Randomization source reference
                    </Label>
                    <Input
                      id={`allocation-source-${key}`}
                      value={allocationSource}
                      onChange={e => onAllocationSource(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`allocation-file-${key}`}>
                      Follow-up assignment JSON file
                    </Label>
                    <Input
                      id={`allocation-file-${key}`}
                      type="file"
                      accept="application/json,.json"
                      ref={allocationInput}
                    />
                    <p className="text-sm text-muted-foreground">
                      Include only caseKey, assignmentUnitKey, and arm for each
                      follow-up case. Do not include names, case numbers, QC
                      results, or operational values. The assignment reviewer
                      must compare this file with the agency’s randomization
                      record.
                    </p>
                  </div>
                  <CheckRow
                    checked={!!checks[`allocation-${key}`]}
                    onChange={v => onCheck(`allocation-${key}`, v)}
                    label={
                      <span className="text-sm">
                        I independently checked that these assignments match the
                        approved randomization record.
                      </span>
                    }
                  />
                  <Button
                    type="button"
                    disabled={
                      !!busy ||
                      !allocationSource.trim() ||
                      !checks[`allocation-${key}`]
                    }
                    onClick={onAttestAllocation}
                  >
                    {busy === `allocation-${key}`
                      ? 'Verifying…'
                      : 'Attest assignment file'}
                  </Button>
                </fieldset>
                <fieldset className="space-y-3 rounded-md border border-border p-3">
                  <legend className="px-1 font-bold">
                    Attest blinded QC outcomes
                  </legend>
                  <div className="space-y-1">
                    <Label htmlFor={`source-${key}`}>Source reference</Label>
                    <Input
                      id={`source-${key}`}
                      value={source}
                      onChange={e => onSource(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`attest-file-${key}`}>
                      Outcome data JSON file
                    </Label>
                    <Input
                      id={`attest-file-${key}`}
                      type="file"
                      accept="application/json,.json"
                      ref={attestInput}
                    />
                    <p className="text-sm text-muted-foreground">
                      Blinded QC file format: a JSON array with only caseKey,
                      caseMonth, and qcError. It must not include study arms,
                      assignment-unit keys, model flags, names, case numbers, or
                      other identifiers.
                    </p>
                  </div>
                  <CheckRow
                    checked={!!checks[`attest-${key}`]}
                    onChange={v => onCheck(`attest-${key}`, v)}
                    label={
                      <span className="text-sm">
                        I confirm these labels are from closed random QC and
                        were assessed without access to study-arm assignments.
                      </span>
                    }
                  />
                  <Button
                    type="button"
                    disabled={
                      !!busy || !source.trim() || !checks[`attest-${key}`]
                    }
                    onClick={onAttest}
                  >
                    {busy === `attest-${key}`
                      ? 'Attesting…'
                      : 'Attest outcomes'}
                  </Button>
                </fieldset>
              </>
            )}

            {canConfigure &&
              !!study.attestations.length &&
              !!study.allocationAttestations.length && (
                <fieldset className="space-y-3 rounded-md border border-border p-3">
                  <legend className="px-1 font-bold">
                    Analyze independently attested data
                  </legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <PickField
                      id={`attestation-${key}`}
                      label="Blinded QC outcome source"
                      value={selectedAttestation}
                      placeholder="Choose an attested QC source"
                      options={study.attestations.map(a => ({
                        value: a.id,
                        label: `${a.sourceReference} · ${a.recordCount} outcomes · ${new Date(a.attestedAt).toLocaleDateString()}`,
                      }))}
                      onChange={onAttestation}
                    />
                    <PickField
                      id={`allocation-attestation-${key}`}
                      label="Verified assignment source"
                      value={selectedAllocationAttestation}
                      placeholder="Choose a verified assignment source"
                      options={study.allocationAttestations.map(a => ({
                        value: a.id,
                        label: `${a.sourceReference} · ${a.recordCount} assignments · ${new Date(a.attestedAt).toLocaleDateString()}`,
                      }))}
                      onChange={onAllocationAttestation}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`analyze-file-${key}`}>
                      Full analysis data JSON file
                    </Label>
                    <Input
                      id={`analyze-file-${key}`}
                      type="file"
                      accept="application/json,.json"
                      ref={analyzeInput}
                    />
                    <p className="text-sm text-muted-foreground">
                      Follow-up rows must match the verified assignments; all QC
                      labels must match the blinded QC file. Baseline rows use
                      arm “baseline”. The file is read and sent once, then
                      discarded by this page.
                    </p>
                  </div>
                  <CheckRow
                    checked={!!checks[`analyst-${key}`]}
                    onChange={v => onCheck(`analyst-${key}`, v)}
                    label={
                      <span className="text-sm">
                        I am not the QC attester, allocation verifier, preparer,
                        or approver.
                      </span>
                    }
                  />
                  <Button
                    type="button"
                    disabled={
                      !!busy ||
                      !selectedAttestation ||
                      !selectedAllocationAttestation ||
                      !checks[`analyst-${key}`]
                    }
                    onClick={onAnalyze}
                  >
                    {busy === `analyze-${key}`
                      ? 'Analyzing…'
                      : 'Analyze outcomes'}
                  </Button>
                </fieldset>
              )}

            <ul className="space-y-2 text-sm">
              {study.allocationAttestations.map(a => (
                <li key={a.id} className="rounded-md bg-secondary/40 p-3">
                  <b>Verified assignment source:</b> {a.sourceReference} ·{' '}
                  {a.recordCount} records ·{' '}
                  {new Date(a.attestedAt).toLocaleDateString()}
                  <div className="break-all text-xs text-muted-foreground">
                    Assignment digest: {a.sourceSha256}
                  </div>
                </li>
              ))}
              {study.attestations.map(a => (
                <li key={a.id} className="rounded-md bg-secondary/40 p-3">
                  <b>Attested source:</b> {a.sourceReference} · {a.recordCount}{' '}
                  records · {new Date(a.attestedAt).toLocaleDateString()}
                  <div className="break-all text-xs text-muted-foreground">
                    Source digest: {a.sourceSha256}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {study.latestRun && (
          <section
            aria-label="Agency impact results"
            className="space-y-3 border-t border-border pt-4"
          >
            <div>
              <h3 className="text-lg font-bold">Aggregate outcome summary</h3>
              <p className="text-sm text-muted-foreground">
                Analysis completed{' '}
                {new Date(study.latestRun.analyzedAt).toLocaleDateString()}.
                Negative risk difference means fewer counted errors with
                advisory access. The randomization p-value describes how unusual
                a result this extreme would be if advisory access had no effect
                under the study&apos;s assignment method; it is not the
                probability that an effect is real.
              </p>
              <p className="text-sm text-muted-foreground">
                QC source:{' '}
                {study.attestations.find(
                  a => a.id === study.latestRun!.attestationId,
                )?.sourceReference ?? 'reference unavailable'}{' '}
                · Assignment source:{' '}
                {study.allocationAttestations.find(
                  a => a.id === study.latestRun!.allocationAttestationId,
                )?.sourceReference ?? 'reference unavailable'}
              </p>
            </div>
            <dl
              aria-label="Impact result summary"
              className="grid min-w-0 gap-3 rounded-md border border-border bg-card p-4 sm:grid-cols-2 xl:grid-cols-3"
            >
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Analysis status</dt>
                <dd className="mt-1 font-medium">
                  {impactStatusLabel(study.latestRun.result.status)}
                </dd>
                <p className="mt-1 text-sm text-muted-foreground">
                  {impactStatusExplanation(study.latestRun.result.status)}
                </p>
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Risk difference</dt>
                <dd className="mt-1 font-medium">
                  {formatRiskDifference(
                    study.latestRun.result.comparison.riskDifference,
                  )}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Randomization p-value</dt>
                <dd className="mt-1 font-medium">
                  {formatPValue(
                    study.latestRun.result.comparison.exactRandomizationPValue,
                  )}
                </dd>
                <p className="mt-1 break-words text-sm text-muted-foreground">
                  {randomizationMethodLabel(
                    study.latestRun.result,
                    study.protocol.assignmentUnit,
                  )}
                  {randomizationPermutationCount(study.latestRun.result) !==
                    null &&
                    ` · ${randomizationPermutationCount(study.latestRun.result)!.toLocaleString('en-US')} assignments`}
                </p>
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Assignment unit</dt>
                <dd className="mt-1">
                  {fieldLabel(study.protocol.assignmentUnit)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Advisory access arm</dt>
                <dd className="mt-1">
                  <AssignmentCount
                    count={
                      study.latestRun.result.comparison.advisoryAvailable
                        .clusters
                    }
                    assignmentUnit={study.protocol.assignmentUnit}
                  />
                  <p className="mt-1 text-sm text-muted-foreground">
                    Closed QC outcomes:{' '}
                    {study.latestRun.result.comparison.advisoryAvailable.qcOutcomes.toLocaleString(
                      'en-US',
                    )}{' '}
                    of{' '}
                    {study.protocol.power.plannedOutcomeCountPerArm.toLocaleString(
                      'en-US',
                    )}{' '}
                    planned
                  </p>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-sm font-semibold">Usual practice arm</dt>
                <dd className="mt-1">
                  <AssignmentCount
                    count={
                      study.latestRun.result.comparison.usualPractice.clusters
                    }
                    assignmentUnit={study.protocol.assignmentUnit}
                  />
                  <p className="mt-1 text-sm text-muted-foreground">
                    Closed QC outcomes:{' '}
                    {study.latestRun.result.comparison.usualPractice.qcOutcomes.toLocaleString(
                      'en-US',
                    )}{' '}
                    of{' '}
                    {study.protocol.power.plannedOutcomeCountPerArm.toLocaleString(
                      'en-US',
                    )}{' '}
                    planned
                  </p>
                </dd>
              </div>
              <div className="min-w-0 sm:col-span-2 xl:col-span-3">
                <dt className="text-sm font-semibold">Planned targets</dt>
                <dd className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm">
                  <span>
                    Outcome count:{' '}
                    {study.latestRun.result.comparison.outcomeCountTargetMet
                      ? 'passed'
                      : 'not met'}
                  </span>
                  <span>
                    Minimum units per arm:{' '}
                    {study.latestRun.result.comparison.minimumClusterCountMet
                      ? 'passed'
                      : 'not met'}
                  </span>
                </dd>
              </div>
            </dl>
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                Full aggregate analysis details
              </summary>
              <div className="pt-2">
                <AggregateValue value={study.latestRun.result} />
              </div>
            </details>
            <p className="break-all text-xs text-muted-foreground">
              Analyzed source digest: {study.latestRun.sourceSha256}
            </p>
          </section>
        )}
      </div>
    </Panel>
  );
}
