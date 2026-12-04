// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Agency AI use-case inventory, assessment, evidence, and human review workspace.
 * @module pages/ai_governance
 * @remarks
 * Data handled: displays agency governance metadata and linked aggregate evidence; no case-level details.
 * Access: signed-in users with the matching agency governance permission.
 */
import {useMemo, useState, type FormEvent, type ReactNode} from 'react';
import {toast} from 'sonner';
import {api, errText, has, type ApiError} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {PageHead} from '@/components/app/bits';
import {AreaField, CheckRow, PickField, TextField} from '@/components/app/form';
import {Button} from '@/components/ui/button';
import './ai_governance.css';

type Applicability = 'undetermined' | 'relevant' | 'not_relevant';
interface SourceReference {
  title: string;
  citation?: string;
  url?: string;
}
interface EvidenceLink {
  kind: string;
  recordId?: string;
}
type EvidenceRow = Record<string, unknown> & {
  id: string;
  name?: string;
  list_file?: string;
  candidate_file?: string | null;
  status?: string;
};
interface EvidenceData {
  links?: EvidenceLink[];
  available?: {
    modelSources?: EvidenceRow[];
    secondLookEvidence?: EvidenceRow[];
    secondLookTraining?: EvidenceRow[];
    secondLookSettings?: EvidenceRow[];
  };
  linked?: {
    modelSources?: EvidenceRow[];
    secondLookEvidence?: EvidenceRow[];
    secondLookTraining?: EvidenceRow[];
    secondLookSettings?: EvidenceRow[];
  };
  modelMonitoring?: {
    linked?: boolean;
    report?: {
      models?: unknown[];
      months?: unknown[];
      latest?: unknown;
      note?: string;
    };
  };
  policyChat?: {
    linked?: Record<string, boolean>;
    configuration?: {
      enabled?: boolean;
      provider?: string | null;
      model?: string | null;
      llmAssistanceEnabled?: boolean;
    };
    outputChecks?: {
      auditedExchanges?: number;
      rejectedModelOutputs?: number;
      note?: string;
    };
    feedback?: {decision: string; count: number}[];
  };
}
interface QueueItem {
  id: string;
  useCaseId: string;
  useCaseName: string;
  eventType: string;
  category: string;
  urgency: string;
  summary: string;
  dueOn: string | null;
  observedOn: string | null;
  createdAt: string;
  status: string;
  assignedTo: string | null;
}
interface UseCase {
  id: string;
  version: number;
  name: string;
  purpose: string;
  owner: string;
  systemName: string;
  modelName: string;
  provider: string;
  providerVersion: string;
  dataUseSummary: string;
  affectedGroups: string[];
  intendedUsers: string[];
  lifecycleStatus: 'planned' | 'active' | 'paused' | 'retired';
  sourceReferences: SourceReference[];
  evidenceLinks: EvidenceLink[];
  nextReviewOn: string | null;
  reviewDue?: boolean;
  determination?: {
    status?: string;
    nistApplicability?: Applicability;
    ombM2521Applicability?: Applicability;
    rationale?: string;
  };
  readiness?: {status?: string; missing?: string[]; reviewed?: boolean};
  nextMonitoringOn?: string | null;
  monitoringDue?: boolean;
}
type VersionedItem = Record<string, unknown> & {
  id?: string;
  version?: number;
  assessmentId?: string;
  createdAt?: string;
  status?: string;
};
interface Detail {
  useCase: UseCase;
  useCaseVersions?: VersionedItem[];
  assessment?: {
    id?: string;
    version?: number;
    content?: Record<string, unknown>;
  } | null;
  assessmentVersions?: VersionedItem[];
  readiness?: UseCase['readiness'];
  reviews?: VersionedItem[];
  determinations?: VersionedItem[];
  riskAcceptances?: VersionedItem[];
  schedules?: VersionedItem[];
  events?: VersionedItem[];
  evidence?: EvidenceData;
  status?: string;
}

const blankUseCase = (): Omit<
  UseCase,
  'id' | 'version' | 'determination' | 'readiness'
> => ({
  name: '',
  purpose: '',
  owner: '',
  systemName: '',
  modelName: '',
  provider: '',
  providerVersion: '',
  dataUseSummary: '',
  affectedGroups: [],
  intendedUsers: [],
  lifecycleStatus: 'planned',
  sourceReferences: [],
  evidenceLinks: [],
  nextReviewOn: null,
});
const labels: Record<string, string> = {
  planned: 'Planned',
  paused: 'Paused',
  retired: 'Retired',
  unresolved: 'Unresolved',
  reviewed: 'Reviewed',
  accepted: 'Accepted',
  restricted: 'Restricted',
  suspended: 'Suspended',
  undetermined: 'Undetermined',
  relevant: 'Relevant',
  not_relevant: 'Not relevant',
  active: 'Active',
  ended: 'Ended',
  concerns: 'Concerns recorded',
  no_concerns: 'No concerns recorded',
  incomplete: 'Review incomplete',
  open: 'Open',
  triaged: 'Triaged',
  actioned: 'Actioned',
  resolved: 'Resolved',
  escalated: 'Escalated',
  ready_for_human_decision: 'Evidence ready for human decision',
  system_performance: 'System performance',
  fairness: 'Fairness',
  privacy: 'Privacy',
  security: 'Security',
  unexpected_use: 'Unexpected use',
  monitoring: 'Monitoring',
  usability: 'Usability',
  other: 'Other',
  review_due: 'Review due',
  monitoring_due: 'Monitoring due',
  staff_feedback: 'Staff feedback',
  adverse_impact: 'Adverse impact',
  incident: 'Incident',
};
const word = (v: unknown) =>
  typeof v === 'string'
    ? (labels[v] ?? v.replaceAll('_', ' '))
    : 'Not recorded';
const dateWord = (v: unknown) => {
  if (typeof v !== 'string' || !v) return 'Not set';
  const d = new Date(`${v.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime())
    ? v
    : d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
};
const listVal = (v: string[] | string | null | undefined) =>
  Array.isArray(v) ? v.join('\n') : (v ?? '');
const sourceReferenceText = (refs: SourceReference[] | undefined) =>
  (refs ?? [])
    .map(ref => [ref.title, ref.citation, ref.url].filter(Boolean).join(' | '))
    .join('\n');
const splitLines = (s: string) =>
  s
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);
const safeText = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';
const formText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  )
    return value.join('\n');
  return '';
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const stringList = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null;
  const values: unknown[] = value;
  return values.every((item): item is string => typeof item === 'string')
    ? values
    : null;
};
const formText = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (
    Array.isArray(value) &&
    value.every((item: unknown) => typeof item === 'string')
  )
    return value.join('\n');
  return '';
};
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const stringList = (value: unknown): string[] | null => {
  if (!Array.isArray(value)) return null;
  const values: unknown[] = value;
  return values.every((item): item is string => typeof item === 'string')
    ? values
    : null;
};

function Control({
  label,
  value,
  onChange,
  textarea = false,
  type = 'text',
  hint,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  textarea?: boolean;
  type?: string;
  hint?: string;
  required?: boolean;
}) {
  const props = {
    label: `${label}${required ? ' *' : ''}`,
    value,
    required,
    hint,
    className: 'aig-control',
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      onChange(e.target.value),
  };
  return textarea ? (
    <AreaField {...props} />
  ) : (
    <TextField {...props} type={type} />
  );
}
function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <PickField
      className="aig-control"
      label={label}
      value={value}
      onChange={onChange}
      placeholder={null}
      options={options.map(([value, label]) => ({value, label}))}
    />
  );
}
function Action({
  children,
  secondary,
  disabled,
  onClick,
  type = 'button',
}: {
  children: ReactNode;
  secondary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit';
}) {
  return (
    <Button
      type={type}
      disabled={disabled}
      onClick={onClick}
      variant={secondary ? 'outline' : 'default'}
      className={`aig-button${secondary ? ' secondary' : ''}`}
    >
      {children}
    </Button>
  );
}
function Tag({children, tone = ''}: {children: ReactNode; tone?: string}) {
  return <span className={`aig-tag ${tone}`}>{children}</span>;
}
function ErrorMessage({
  error,
  retry,
}: {
  error: ApiError | null;
  retry: () => void;
}) {
  if (!error) return null;
  return (
    <div className="aig-error" role="alert">
      <strong>
        {error.status === 403
          ? 'Access unavailable'
          : 'Could not load this record'}
      </strong>
      <p>{error.message}</p>
      {error.status !== 403 && (
        <Action secondary onClick={retry}>
          Try again
        </Action>
      )}
    </div>
  );
}

const assessmentShape = {
  frameworks: {
    nistAiRmf10: {applicability: 'undetermined', rationale: ''},
    ombM2521: {applicability: 'undetermined', rationale: ''},
  },
  intendedBenefits: {description: '', baseline: '', measures: ''},
  dataAndModelFitness: {dataSummary: '', modelSummary: '', limitations: ''},
  privacyAndCivilRights: {
    privacyImpacts: '',
    civilRightsImpacts: '',
    civilLibertiesImpacts: '',
  },
  mitigations: {planned: '', residualRisks: ''},
  testing: {plan: '', results: '', evidenceReferences: [] as string[]},
  humanOversight: {reviewPoints: '', overrideRoute: '', escalation: ''},
  operatorTraining: {plan: '', completionEvidence: ''},
  monitoring: {measures: '', cadence: '', owner: ''},
  feedbackAndRemedies: {
    applicable: true,
    feedbackPath: '',
    remedyPath: '',
    notApplicableRationale: '',
  },
  independentReviewPlan: {scope: '', plannedDate: ''},
  riskAcceptance: {residualRisk: '', rationale: ''},
  reassessmentTriggers: [] as string[],
};
type AssessmentData = typeof assessmentShape;
type AssessmentKey = keyof AssessmentData;
const assessmentGroups: {
  title: string;
  key: AssessmentKey;
  fields: [string, string, boolean?][];
}[] = [
  {
    title: 'Framework applicability — human-set, not a legal conclusion',
    key: 'frameworks',
    fields: [
      ['nistAiRmf10.applicability', 'NIST AI RMF 1.0 applicability'],
      ['nistAiRmf10.rationale', 'NIST applicability rationale', true],
      ['ombM2521.applicability', 'OMB M-25-21 applicability'],
      ['ombM2521.rationale', 'OMB applicability rationale', true],
    ],
  },
  {
    title: 'Intended benefits',
    key: 'intendedBenefits',
    fields: [
      ['description', 'Expected benefit', true],
      ['baseline', 'Baseline', true],
      ['measures', 'Measures of benefit', true],
    ],
  },
  {
    title: 'Data and model fitness',
    key: 'dataAndModelFitness',
    fields: [
      ['dataSummary', 'Data summary', true],
      ['modelSummary', 'Model summary', true],
      ['limitations', 'Known limitations', true],
    ],
  },
  {
    title: 'Privacy and civil rights',
    key: 'privacyAndCivilRights',
    fields: [
      ['privacyImpacts', 'Privacy impacts', true],
      ['civilRightsImpacts', 'Civil rights impacts', true],
      ['civilLibertiesImpacts', 'Civil liberties impacts', true],
    ],
  },
  {
    title: 'Mitigations and residual risks',
    key: 'mitigations',
    fields: [
      ['planned', 'Planned mitigations', true],
      ['residualRisks', 'Residual risks', true],
    ],
  },
  {
    title: 'Testing',
    key: 'testing',
    fields: [
      ['plan', 'Testing plan', true],
      ['results', 'Testing results', true],
      ['evidenceReferences', 'Evidence references (one per line)', true],
    ],
  },
  {
    title: 'Human oversight',
    key: 'humanOversight',
    fields: [
      ['reviewPoints', 'Human review points', true],
      ['overrideRoute', 'Override route', true],
      ['escalation', 'Escalation path', true],
    ],
  },
  {
    title: 'Operator training',
    key: 'operatorTraining',
    fields: [
      ['plan', 'Training plan', true],
      ['completionEvidence', 'Completion evidence reference', true],
    ],
  },
  {
    title: 'Monitoring',
    key: 'monitoring',
    fields: [
      ['measures', 'Monitoring measures', true],
      ['cadence', 'Monitoring cadence', true],
      ['owner', 'Monitoring owner', true],
    ],
  },
  {
    title: 'Feedback and remedies',
    key: 'feedbackAndRemedies',
    fields: [
      ['applicable', 'Feedback and remedies applicability'],
      ['feedbackPath', 'Feedback path', true],
      ['remedyPath', 'Remedy path', true],
      ['notApplicableRationale', 'If not applicable, rationale', true],
    ],
  },
  {
    title: 'Independent review plan',
    key: 'independentReviewPlan',
    fields: [
      ['scope', 'Planned review scope', true],
      ['plannedDate', 'Planned date'],
    ],
  },
  {
    title: 'Risk acceptance record',
    key: 'riskAcceptance',
    fields: [
      ['residualRisk', 'Residual risk for acceptance', true],
      ['rationale', 'Acceptance rationale', true],
    ],
  },
  {
    title: 'Reassessment triggers',
    key: 'reassessmentTriggers',
    fields: [['reassessmentTriggers', 'Triggers (one per line)', true]],
  },
];
const assessmentPath = (
  group: (typeof assessmentGroups)[number],
  path: string,
) =>
  group.key === 'reassessmentTriggers'
    ? path
    : path.startsWith(`${String(group.key)}.`)
      ? path
      : `${String(group.key)}.${path}`;

function evidenceLabel(row: EvidenceRow) {
  return String(row.name ?? row.list_file ?? row.candidate_file ?? row.id);
}
function EvidencePicker({
  evidence,
  value,
  onChange,
}: {
  evidence?: EvidenceData;
  value: EvidenceLink[];
  onChange: (next: EvidenceLink[]) => void;
}) {
  const available = evidence?.available;
  const records: {kind: string; row: EvidenceRow}[] = [
    ...(available?.modelSources ?? []).map(row => ({
      kind: 'model_source',
      row,
    })),
    ...(available?.secondLookEvidence ?? []).map(row => ({
      kind: 'second_look_evidence',
      row,
    })),
    ...(available?.secondLookTraining ?? []).map(row => ({
      kind: 'second_look_training',
      row,
    })),
    ...(available?.secondLookSettings ?? []).map(row => ({
      kind: 'second_look_setting',
      row,
    })),
  ];
  const aggregates: [string, string][] = [
    ['second_look_monitoring', 'Second-look monitoring'],
    ['policy_chat_settings', 'Policy-chat settings'],
    ['policy_chat_output_checks', 'Policy-chat output checks'],
    ['policy_chat_audit', 'Policy-chat audit counts'],
    ['policy_chat_feedback', 'Policy-chat feedback counts'],
  ];
  const checked = (kind: string, recordId?: string) =>
    value.some(link => link.kind === kind && link.recordId === recordId);
  const toggle = (kind: string, recordId?: string) => {
    const next = checked(kind, recordId)
      ? value.filter(
          link => !(link.kind === kind && link.recordId === recordId),
        )
      : [...value, {...(recordId ? {recordId} : {}), kind}];
    onChange(next);
  };
  if (!evidence)
    return (
      <p className="aig-note">
        Save the use case first to choose from this agency’s existing evidence.
      </p>
    );
  return (
    <fieldset className="aig-evidence-picker">
      <legend className="aig-label">Link existing agency evidence</legend>
      <p className="aig-note">
        Only evidence identifiers and aggregate summaries are linked; case
        details and chat text are not copied.
      </p>
      {records.length === 0 && (
        <p className="aig-note">
          No selectable model-source, second-look evidence, training, or
          settings records are available.
        </p>
      )}
      {records.map(({kind, row}) => (
        <CheckRow
          className="aig-check"
          key={`${kind}:${row.id}`}
          checked={checked(kind, row.id)}
          onChange={() => toggle(kind, row.id)}
          label={
            <span>
              {evidenceLabel(row)}{' '}
              <small>· {word(row.status ?? kind.replaceAll('_', ' '))}</small>
            </span>
          }
        />
      ))}
      {aggregates.map(([kind, label]) => (
        <CheckRow
          className="aig-check"
          key={kind}
          checked={checked(kind)}
          onChange={() => toggle(kind)}
          label={
            <span>
              {label} <small>· agency-level summary</small>
            </span>
          }
        />
      ))}
    </fieldset>
  );
}

function InventoryForm({
  initial,
  edit,
  evidence,
  onCancel,
  onSaved,
}: {
  initial: Partial<UseCase>;
  edit: boolean;
  evidence?: EvidenceData;
  onCancel: () => void;
  onSaved: (createdId?: string) => void;
}) {
  const [form, setForm] = useState(() => ({
    ...blankUseCase(),
    ...initial,
    affectedGroups: listVal(initial.affectedGroups),
    intendedUsers: listVal(initial.intendedUsers),
    sourceReferences: sourceReferenceText(initial.sourceReferences),
    evidenceLinks: initial.evidenceLinks ?? [],
    nextReviewOn: initial.nextReviewOn ?? '',
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (key: string, value: string) =>
    setForm(old => ({...old, [key]: value}));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const sourceReferences: SourceReference[] = [];
    for (const line of splitLines(String(form.sourceReferences))) {
      const parts = line.split('|').map(part => part.trim());
      if (parts.length > 3 || !parts[0]) {
        setError(
          'Each source reference must contain a title and may include a citation and HTTPS link separated by vertical bars.',
        );
        setBusy(false);
        return;
      }
      sourceReferences.push({
        title: parts[0],
        ...(parts[1] ? {citation: parts[1]} : {}),
        ...(parts[2] ? {url: parts[2]} : {}),
      });
    }
    const payload = {
      name: form.name,
      purpose: form.purpose,
      owner: form.owner,
      systemName: form.systemName,
      modelName: form.modelName,
      provider: form.provider,
      providerVersion: form.providerVersion,
      dataUseSummary: form.dataUseSummary,
      lifecycleStatus: form.lifecycleStatus,
      evidenceLinks: form.evidenceLinks,
      affectedGroups: splitLines(String(form.affectedGroups)),
      intendedUsers: splitLines(String(form.intendedUsers)),
      sourceReferences,
      nextReviewOn: form.nextReviewOn || null,
    };
    try {
      if (edit && initial.id) {
        await api(
          'PUT',
          `/api/ai-governance/${encodeURIComponent(initial.id)}`,
          {expectedVersion: initial.version, ...payload},
        );
        onSaved();
      } else {
        const created = await api<{id: string}>(
          'POST',
          '/api/ai-governance',
          payload,
        );
        onSaved(created.id);
      }
      toast.success(
        edit ? 'New use-case version saved' : 'Use case registered',
      );
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const textFields: [keyof typeof form, string, boolean?][] = [
    ['name', 'Use-case name', false],
    ['purpose', 'Intended purpose', true],
    ['owner', 'Accountable owner', false],
    ['systemName', 'System name', false],
    ['modelName', 'Model name', false],
    ['provider', 'Provider', false],
    ['providerVersion', 'Provider / model version', false],
    ['dataUseSummary', 'Data use summary', true],
    ['affectedGroups', 'Affected groups (one per line)', true],
    ['intendedUsers', 'Intended users (one per line)', true],
  ];
  return (
    <form className="aig-form" onSubmit={event => void submit(event)}>
      <p className="aig-note">
        Fields are saved as a new record version. Use only agency-approved
        information; do not enter case details, credentials, or chat text.
      </p>
      {error && (
        <div role="alert" className="aig-error">
          {error}
        </div>
      )}
      <div className="aig-grid">
        {textFields.map(([key, label, area]) => (
          <Control
            key={key}
            label={label}
            required={!area}
            textarea={!!area}
            value={formText(form[key])}
            onChange={v => set(key, v)}
          />
        ))}
      </div>
      <div className="aig-grid">
        <Select
          label="Lifecycle status"
          value={String(form.lifecycleStatus)}
          onChange={v => set('lifecycleStatus', v)}
          options={['planned', 'active', 'paused', 'retired'].map(v => [
            v,
            word(v),
          ])}
        />
        <Control
          label="Next review date"
          type="date"
          value={String(form.nextReviewOn)}
          onChange={v => set('nextReviewOn', v)}
        />
        <Control
          label="Source references"
          textarea
          value={formText(form.sourceReferences)}
          onChange={v => set('sourceReferences', v)}
          hint="One per line: title | citation | HTTPS link. Citation and link are optional."
        />
      </div>
      <EvidencePicker
        evidence={evidence}
        value={form.evidenceLinks}
        onChange={value => setForm(old => ({...old, evidenceLinks: value}))}
      />
      <div className="aig-actions">
        <Action type="submit" disabled={busy}>
          {busy ? 'Saving…' : edit ? 'Save new version' : 'Register use case'}
        </Action>
        <Action secondary onClick={onCancel}>
          Cancel
        </Action>
      </div>
    </form>
  );
}

function AssessmentForm({
  detail,
  onCancel,
  onSaved,
}: {
  detail: Detail;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [data, setData] = useState<AssessmentData>(() => {
    const current = detail.assessment?.content ?? {};
    const merge = (key: keyof AssessmentData) => {
      const defaults = assessmentShape[key];
      const saved = current[key];
      if (Array.isArray(defaults))
        return stringList(saved) ?? defaults.filter(
          (item): item is string => typeof item === 'string',
        );
      return {
        ...(isRecord(defaults) ? defaults : {}),
        ...(isRecord(saved) ? saved : {}),
      };
    };
    return Object.fromEntries(
      Object.keys(assessmentShape).map(key => [
        key,
        merge(key as keyof AssessmentData),
      ]),
    ) as AssessmentData;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const getVal = (path: string): string => {
    const parts = path.split('.');
    let x: unknown = data;
    for (const part of parts) x = (x as Record<string, unknown>)?.[part];
    if (path === 'feedbackAndRemedies.applicable')
      return x === false ? 'no' : 'yes';
    return Array.isArray(x) ? x.join('\n') : safeText(x);
  };
  const setVal = (path: string, val: string) => {
    const [top, sub] = path.split('.');
    setData(old => {
      const next = {...old} as Record<string, unknown>;
      if (sub)
        next[top] = {
          ...((old as Record<string, unknown>)[top] as object),
          [sub]:
            top === 'feedbackAndRemedies' && sub === 'applicable'
              ? val === 'yes'
              : top === 'independentReviewPlan' && sub === 'plannedDate'
                ? val || null
                : top === 'testing' && sub === 'evidenceReferences'
                  ? val
                      .split('\n')
                      .map(s => s.trim())
                      .filter(Boolean)
                  : val,
        };
      else
        next[top] =
          top === 'testing' && path === 'evidenceReferences'
            ? val
                .split('\n')
                .map(s => s.trim())
                .filter(Boolean)
            : top === 'reassessmentTriggers'
              ? val
                  .split('\n')
                  .map(s => s.trim())
                  .filter(Boolean)
              : val;
      return next as AssessmentData;
    });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        ...data,
        independentReviewPlan: {
          ...data.independentReviewPlan,
          plannedDate: data.independentReviewPlan.plannedDate || null,
        },
      };
      await api(
        'POST',
        `/api/ai-governance/${encodeURIComponent(detail.useCase.id)}/assessments`,
        payload,
      );
      toast.success('Assessment version recorded');
      onSaved();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="aig-form" onSubmit={event => void submit(event)}>
      <p className="aig-note">
        This is a human assessment record. Undetermined applicability is the
        initial state. Blank fields remain incomplete; no field creates a pass
        or compliance status.
      </p>
      {error && (
        <div role="alert" className="aig-error">
          {error}
        </div>
      )}
      {assessmentGroups.map(group => (
        <fieldset key={group.title} className="aig-section">
          <legend className="aig-label">{group.title}</legend>
          <div className="aig-grid">
            {group.fields.map(([path, label, area]) => {
              const fullPath = assessmentPath(group, path);
              const applicability = fullPath.endsWith('.applicability');
              const feedbackApplies =
                fullPath === 'feedbackAndRemedies.applicable';
              const isPick = applicability || feedbackApplies;
              return isPick ? (
                <Select
                  key={fullPath}
                  label={label}
                  value={getVal(fullPath) || 'undetermined'}
                  onChange={v => setVal(fullPath, v)}
                  options={
                    applicability
                      ? [
                          ['undetermined', 'Undetermined'],
                          ['relevant', 'Relevant'],
                          ['not_relevant', 'Not relevant'],
                        ]
                      : [
                          ['yes', 'Applicable'],
                          ['no', 'Not applicable'],
                        ]
                  }
                />
              ) : (
                <Control
                  key={fullPath}
                  label={label}
                  textarea={
                    !!area ||
                    path === 'evidenceReferences' ||
                    path === 'reassessmentTriggers'
                  }
                  value={getVal(fullPath)}
                  onChange={v => setVal(fullPath, v)}
                  hint={
                    path.includes('References')
                      ? 'Use agency evidence identifiers only; do not paste sensitive content.'
                      : undefined
                  }
                />
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="aig-actions">
        <Action type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Record assessment version'}
        </Action>
        <Action secondary onClick={onCancel}>
          Cancel
        </Action>
      </div>
    </form>
  );
}

function RecordForm({
  kind,
  detail,
  canManage,
  canFeedback,
  onCancel,
  onSaved,
}: {
  kind: 'review' | 'determination' | 'schedule' | 'event';
  detail: Detail;
  canManage: boolean;
  canFeedback: boolean;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<Record<string, string>>({
    outcome: 'incomplete',
    scope: '',
    findings: '',
    status: 'unresolved',
    nistApplicability: 'undetermined',
    ombM2521Applicability: 'undetermined',
    rationale: '',
    residualRisk: '',
    acceptanceRationale: '',
    cadenceDays: '30',
    nextReviewOn: '',
    owner: '',
    eventType: canManage ? 'incident' : 'staff_feedback',
    category: 'other',
    urgency: 'routine',
    summary: '',
    observedOn: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: string, v: string) => setForm(old => ({...old, [k]: v}));
  const currentAssessmentId =
    (detail.assessment as {id?: string} | null)?.id ??
    detail.assessmentVersions?.[0]?.id ??
    '';
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const base = `/api/ai-governance/${encodeURIComponent(detail.useCase.id)}`;
    try {
      if (kind === 'review') {
        await api('POST', `${base}/independent-reviews`, {
          assessmentId: currentAssessmentId,
          outcome: form.outcome,
          scope: form.scope,
          findings: form.findings,
        });
      } else if (kind === 'determination') {
        const payload: Record<string, unknown> = {
          status: form.status,
          nistApplicability: form.nistApplicability,
          ombM2521Applicability: form.ombM2521Applicability,
          assessmentId: currentAssessmentId || null,
          rationale: form.rationale,
        };
        if (form.status === 'accepted') {
          payload.residualRisk = form.residualRisk;
          payload.acceptanceRationale = form.acceptanceRationale;
        }
        await api('POST', `${base}/determinations`, payload);
      } else if (kind === 'schedule') {
        await api('POST', `${base}/monitoring-schedules`, {
          status: form.status === 'unresolved' ? 'active' : form.status,
          cadenceDays: Number(form.cadenceDays),
          nextReviewOn: form.nextReviewOn,
          owner: form.owner,
        });
      } else {
        await api('POST', `${base}/events`, {
          eventType: form.eventType,
          category: form.category,
          urgency: form.urgency,
          summary: form.summary,
          observedOn: form.observedOn || null,
        });
      }
      toast.success(
        kind === 'review'
          ? 'Independent review recorded'
          : kind === 'determination'
            ? 'Human determination recorded'
            : kind === 'schedule'
              ? 'Monitoring schedule recorded'
              : 'Event recorded',
      );
      onSaved();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const applicabilityOptions: [string, string][] = [
    ['undetermined', 'Undetermined'],
    ['relevant', 'Relevant'],
    ['not_relevant', 'Not relevant'],
  ];
  return (
    <form onSubmit={event => void submit(event)} className="aig-form">
      {error && (
        <div role="alert" className="aig-error">
          {error}
        </div>
      )}
      {kind === 'review' && (
        <>
          {!currentAssessmentId && (
            <p className="aig-note">
              No assessment identifier is available yet. Record an assessment
              first; this review requires its assessmentId.
            </p>
          )}
          <Select
            label="Review outcome"
            value={form.outcome}
            onChange={v => set('outcome', v)}
            options={[
              ['concerns', 'Concerns'],
              ['no_concerns', 'No concerns identified'],
              ['incomplete', 'Incomplete'],
            ]}
          />
          <Control
            label="Scope"
            textarea
            value={form.scope}
            onChange={v => set('scope', v)}
          />
          <Control
            label="Findings"
            textarea
            value={form.findings}
            onChange={v => set('findings', v)}
          />
        </>
      )}
      {kind === 'determination' && (
        <>
          <p className="aig-note">
            A human decision, not a legal compliance finding. The applicability
            choices below are explicitly human-set.
          </p>
          <div className="aig-grid">
            <Select
              label="Determination status"
              value={form.status}
              onChange={v => set('status', v)}
              options={[
                'unresolved',
                'reviewed',
                'accepted',
                'restricted',
                'suspended',
                'retired',
              ].map(v => [v, word(v)])}
            />
            <Select
              label="NIST AI RMF 1.0 applicability"
              value={form.nistApplicability}
              onChange={v => set('nistApplicability', v)}
              options={applicabilityOptions}
            />
            <Select
              label="OMB M-25-21 applicability"
              value={form.ombM2521Applicability}
              onChange={v => set('ombM2521Applicability', v)}
              options={applicabilityOptions}
            />
            <Control
              label="Decision rationale"
              textarea
              value={form.rationale}
              onChange={v => set('rationale', v)}
            />
            {form.status === 'accepted' && (
              <>
                <Control
                  label="Residual risk"
                  textarea
                  value={form.residualRisk}
                  onChange={v => set('residualRisk', v)}
                  required
                />
                <Control
                  label="Acceptance rationale"
                  textarea
                  value={form.acceptanceRationale}
                  onChange={v => set('acceptanceRationale', v)}
                  required
                />
              </>
            )}
          </div>
        </>
      )}
      {kind === 'schedule' && (
        <div className="aig-grid">
          <Select
            label="Schedule status"
            value={form.status === 'unresolved' ? 'active' : form.status}
            onChange={v => set('status', v)}
            options={[
              ['active', 'Active'],
              ['paused', 'Paused'],
              ['ended', 'Ended'],
            ]}
          />
          <Control
            label="Cadence (days)"
            type="number"
            value={form.cadenceDays}
            onChange={v => set('cadenceDays', v)}
          />
          <Control
            label="Next review date"
            type="date"
            value={form.nextReviewOn}
            onChange={v => set('nextReviewOn', v)}
            required
          />
          <Control
            label="Monitoring owner"
            value={form.owner}
            onChange={v => set('owner', v)}
            required
          />
        </div>
      )}
      {kind === 'event' && (
        <div className="aig-grid">
          <Select
            label="Record type"
            value={form.eventType}
            onChange={v => set('eventType', v)}
            options={[
              ...(canManage
                ? [
                    ['incident', 'Incident'] as [string, string],
                    ['adverse_impact', 'Adverse impact'] as [string, string],
                  ]
                : []),
              ...(canFeedback
                ? [['staff_feedback', 'Staff feedback'] as [string, string]]
                : []),
            ]}
          />
          <Select
            label="Category"
            value={form.category}
            onChange={v => set('category', v)}
            options={[
              ['system_performance', 'System performance'],
              ['fairness', 'Fairness'],
              ['privacy', 'Privacy'],
              ['security', 'Security'],
              ['unexpected_use', 'Unexpected use'],
              ['monitoring', 'Monitoring'],
              ['usability', 'Usability'],
              ['other', 'Other'],
            ]}
          />
          <Select
            label="Urgency"
            value={form.urgency}
            onChange={v => set('urgency', v)}
            options={[
              ['routine', 'Routine'],
              ['prompt', 'Prompt'],
              ['immediate', 'Immediate'],
            ]}
          />
          <Control
            label="Observed date"
            type="date"
            value={form.observedOn}
            onChange={v => set('observedOn', v)}
          />
          <Control
            label="Summary"
            textarea
            value={form.summary}
            onChange={v => set('summary', v)}
            required
          />
        </div>
      )}
      <div className="aig-actions">
        <Action
          type="submit"
          disabled={busy || (kind === 'review' && !currentAssessmentId)}
        >
          {busy ? 'Saving…' : 'Save record'}
        </Action>
        <Action secondary onClick={onCancel}>
          Cancel
        </Action>
      </div>
    </form>
  );
}

function EventUpdate({
  detail,
  event,
  onSaved,
}: {
  detail: Detail;
  event: VersionedItem;
  onSaved: () => void;
}) {
  const [status, setStatus] = useState(String(event.status ?? 'open'));
  const [note, setNote] = useState('');
  const [assignedTo, setAssigned] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!event.id) {
      setError('This event has no identifier for an update.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await api(
        'POST',
        `/api/ai-governance/${encodeURIComponent(detail.useCase.id)}/events/${encodeURIComponent(event.id)}/updates`,
        {status, note, assignedTo: assignedTo || null},
      );
      toast.success('Event update recorded');
      onSaved();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={event => void save(event)} className="aig-form">
      {error && (
        <div role="alert" className="aig-error">
          {error}
        </div>
      )}
      <div className="aig-grid">
        <Select
          label="Update status"
          value={status}
          onChange={setStatus}
          options={['open', 'triaged', 'actioned', 'resolved', 'escalated'].map(
            v => [v, word(v)],
          )}
        />
        <Control
          label="Assigned to (staff identifier)"
          value={assignedTo}
          onChange={setAssigned}
        />
        <Control label="Update note" textarea value={note} onChange={setNote} />
      </div>
      <Action type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Record update'}
      </Action>
    </form>
  );
}

function EvidenceSection({evidence}: {evidence?: EvidenceData}) {
  if (!evidence)
    return (
      <p className="aig-note">
        Evidence availability is not reported for this record.
      </p>
    );
  const linkedIds = new Set(
    (evidence.links ?? []).map(link => `${link.kind}:${link.recordId ?? ''}`),
  );
  const available = evidence.available ?? {};
  const sourceGroups: [string, string, EvidenceRow[]][] = [
    ['model_source', 'Model source register', available.modelSources ?? []],
    [
      'second_look_evidence',
      'Second-look evaluation and fairness evidence',
      available.secondLookEvidence ?? [],
    ],
    [
      'second_look_training',
      'Second-look training runs',
      available.secondLookTraining ?? [],
    ],
    [
      'second_look_setting',
      'Second-look settings and approvals',
      available.secondLookSettings ?? [],
    ],
  ];
  const modelMonitoring = evidence.modelMonitoring;
  const policyChat = evidence.policyChat;
  return (
    <div className="aig-form">
      <p className="aig-note">
        Linked source records stay in their existing services. This view shows
        metadata and aggregate results only; it does not copy case details, chat
        text, credentials, or provider secrets.
      </p>
      {sourceGroups.map(([kind, title, rows]) => {
        const selected = rows.filter(row => linkedIds.has(`${kind}:${row.id}`));
        return (
          <section className="aig-evidence-group" key={kind}>
            <h4>{title}</h4>
            <p className="aig-record-meta">
              {selected.length} linked · {rows.length} available in this agency
            </p>
            {!selected.length ? (
              <p className="aig-note">
                No records of this type are linked to this use case.
              </p>
            ) : (
              selected.map(row => (
                <div className="aig-evidence-row" key={row.id}>
                  <strong>{evidenceLabel(row)}</strong>
                  <span>
                    {word(row.status ?? 'recorded')} · reference {row.id}
                  </span>
                </div>
              ))
            )}
          </section>
        );
      })}
      <section className="aig-evidence-group">
        <h4>Second-look monitoring</h4>
        <p className="aig-record-meta">
          {modelMonitoring?.linked ? 'Linked' : 'Not linked'} ·{' '}
          {modelMonitoring?.report?.models?.length ?? 0} model versions ·{' '}
          {modelMonitoring?.report?.months?.length ?? 0} aggregate months
        </p>
        {Boolean(modelMonitoring?.report?.latest) && (
          <p className="aig-note">
            Latest monitored outcome:{' '}
            {safeText(
              (modelMonitoring?.report?.latest as Record<string, unknown>)
                .level,
            ) || 'recorded'}
            .
          </p>
        )}
        {modelMonitoring?.report?.note && (
          <p className="aig-note">{modelMonitoring.report.note}</p>
        )}
      </section>
      <section className="aig-evidence-group">
        <h4>Policy-chat provider settings and output checks</h4>
        <p className="aig-record-meta">
          Settings {policyChat?.linked?.settings ? 'linked' : 'not linked'} ·
          provider {policyChat?.configuration?.provider ?? 'not configured'} ·
          model {policyChat?.configuration?.model ?? 'not configured'}
        </p>
        <p className="aig-note">
          Provider enabled: {policyChat?.configuration?.enabled ? 'yes' : 'no'}{' '}
          · LLM assistance switch:{' '}
          {policyChat?.configuration?.llmAssistanceEnabled ? 'on' : 'off'} ·
          Output-check record{' '}
          {policyChat?.linked?.outputChecks ? 'linked' : 'not linked'} · audited
          exchanges: {policyChat?.outputChecks?.auditedExchanges ?? 0} ·
          rejected model outputs:{' '}
          {policyChat?.outputChecks?.rejectedModelOutputs ?? 0}
        </p>
        <p className="aig-record-meta">
          Audit summary {policyChat?.linked?.audit ? 'linked' : 'not linked'} ·
          feedback summary{' '}
          {policyChat?.linked?.feedback ? 'linked' : 'not linked'}
        </p>
        {!!policyChat?.feedback?.length && (
          <ul className="aig-list">
            {policyChat.feedback.map(item => (
              <li key={item.decision}>
                {word(item.decision)}: {item.count}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="aig-evidence-group">
        <h4>Framework source references</h4>
        <ul className="aig-list">
          <li>
            NIST AI RMF 1.0, Section 5: GOVERN, MAP, MEASURE, and MANAGE. This
            is a reference map, not a checklist or certification.
          </li>
          <li>
            OMB M-25-21, Section 4(b): review only when an authorized agency
            human records it as relevant. The workspace does not infer
            applicability.
          </li>
        </ul>
      </section>
    </div>
  );
}
function History({title, items}: {title: string; items?: VersionedItem[]}) {
  return (
    <section className="aig-section">
      <h3>{title}</h3>
      {!items?.length ? (
        <p className="aig-note">No records yet.</p>
      ) : (
        <div className="aig-timeline">
          {items.map((item, i) => (
            <div key={String(item.id ?? i)} className="aig-timeline-item">
              <Tag>
                {word(
                  item.status ?? item.outcome ?? item.version ?? 'Recorded',
                )}
              </Tag>
              <p>
                {safeText(
                  item.rationale ?? item.findings ?? item.summary ?? item.note,
                ) ||
                  'Record saved; details are available in the version history.'}
              </p>
              <small className="aig-note">
                {item.createdAt ||
                item.decidedAt ||
                item.reviewedAt ||
                item.acceptedAt
                  ? dateWord(
                      String(
                        item.createdAt ??
                          item.decidedAt ??
                          item.reviewedAt ??
                          item.acceptedAt,
                      ),
                    )
                  : item.version
                    ? `Version ${item.version}`
                    : ''}
              </small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function DetailPane({
  detail,
  onReload,
}: {
  detail: Detail;
  onReload: () => void;
}) {
  const [form, setForm] = useState<
    | 'edit'
    | 'assessment'
    | 'review'
    | 'determination'
    | 'schedule'
    | 'event'
    | null
  >(null);
  const [showHistory, setShowHistory] = useState(false);
  const useCase = detail.useCase;
  const canManage = has('ai_governance:manage');
  const canReview = has('ai_governance:review');
  const canDecide = has('ai_governance:decide');
  const canFeedback = has('ai_governance:feedback');
  const readiness = detail.readiness ?? useCase.readiness;
  const actions: [string, boolean][] = [
    ['Edit use case', canManage],
    ['Record assessment', canManage],
    ['Independent review', canReview],
    ['Record determination', canDecide],
    ['Monitoring schedule', canManage],
    ['Incident / impact / feedback', canFeedback || canManage],
  ];
  return (
    <div className="aig-panel">
      <div className="aig-panel-body">
        {form === 'edit' && (
          <section className="aig-section">
            <h3>Edit use-case record</h3>
            <InventoryForm
              initial={useCase}
              evidence={detail.evidence}
              edit
              onCancel={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                onReload();
              }}
            />
          </section>
        )}
        {form === 'assessment' && (
          <section className="aig-section">
            <h3>Human assessment</h3>
            <AssessmentForm
              detail={detail}
              onCancel={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                onReload();
              }}
            />
          </section>
        )}
        {(form === 'review' ||
          form === 'determination' ||
          form === 'schedule' ||
          form === 'event') && (
          <section className="aig-section">
            <h3>
              {form === 'review'
                ? 'Independent review'
                : form === 'determination'
                  ? 'Human determination'
                  : form === 'schedule'
                    ? 'Monitoring schedule'
                    : 'Record an event'}
            </h3>
            <RecordForm
              kind={form}
              detail={detail}
              canManage={canManage}
              canFeedback={canFeedback}
              onCancel={() => setForm(null)}
              onSaved={() => {
                setForm(null);
                onReload();
              }}
            />
          </section>
        )}
        <div className="aig-record-head">
          <div>
            <span className="aig-eyebrow">
              Use case · version {useCase.version}
            </span>
            <h2 className="aig-title">{useCase.name}</h2>
            <p className="aig-sub">
              {useCase.systemName || 'System not specified'}
              {useCase.modelName ? ` · ${useCase.modelName}` : ''}
            </p>
          </div>
          <div className="aig-actions" aria-label="Record actions">
            {actions.map(
              ([title, allowed]) =>
                allowed && (
                  <Action
                    key={title}
                    secondary
                    onClick={() =>
                      setForm(
                        title === 'Edit use case'
                          ? 'edit'
                          : title === 'Record assessment'
                            ? 'assessment'
                            : title === 'Independent review'
                              ? 'review'
                              : title === 'Record determination'
                                ? 'determination'
                                : title === 'Monitoring schedule'
                                  ? 'schedule'
                                  : 'event',
                      )
                    }
                  >
                    {title}
                  </Action>
                ),
            )}
          </div>
        </div>
        <div className="aig-metrics">
          <div className="aig-metric">
            <span>Human determination</span>
            <strong>
              {word(
                useCase.determination?.status ?? detail.status ?? 'unresolved',
              )}
            </strong>
          </div>
          <div className="aig-metric">
            <span>Assessment readiness</span>
            <strong>{word(readiness?.status ?? 'Not assessed')}</strong>
          </div>
          <div className="aig-metric">
            <span>Next review</span>
            <strong>{dateWord(useCase.nextReviewOn)}</strong>
          </div>
        </div>
        {(useCase.reviewDue === true || useCase.monitoringDue === true) && (
          <div className="aig-rule">
            <strong>Human review is due.</strong>
            {useCase.reviewDue && (
              <span>
                {' '}
                Use-case review date: {dateWord(useCase.nextReviewOn)}.
              </span>
            )}
            {useCase.monitoringDue && (
              <span>
                {' '}
                Monitoring date: {dateWord(useCase.nextMonitoringOn)}.
              </span>
            )}
          </div>
        )}
        {!!readiness?.missing?.length && (
          <div className="aig-rule">
            <strong>Still unresolved in the record</strong>
            <ul className="aig-list">
              {readiness.missing.map(x => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        )}
        {readiness?.status === 'incomplete' && (
          <div className="aig-rule">
            Assessment fields remain incomplete. This is not a pass/fail result.
          </div>
        )}
        <section className="aig-section">
          <h3>Use-case record</h3>
          <dl className="aig-data">
            <dt>Purpose</dt>
            <dd>{useCase.purpose || 'Not recorded'}</dd>
            <dt>Accountable owner</dt>
            <dd>{useCase.owner || 'Not recorded'}</dd>
            <dt>Provider / version</dt>
            <dd>
              {[useCase.provider, useCase.providerVersion]
                .filter(Boolean)
                .join(' · ') || 'Not recorded'}
            </dd>
            <dt>Data use</dt>
            <dd>{useCase.dataUseSummary || 'Not recorded'}</dd>
            <dt>Affected groups</dt>
            <dd>{useCase.affectedGroups.join(', ') || 'Not recorded'}</dd>
            <dt>Intended users</dt>
            <dd>{useCase.intendedUsers.join(', ') || 'Not recorded'}</dd>
            <dt>Lifecycle</dt>
            <dd>{word(useCase.lifecycleStatus)}</dd>
            <dt>Next monitoring</dt>
            <dd>
              {dateWord(useCase.nextMonitoringOn)}{' '}
              {useCase.monitoringDue && <Tag tone="alert">Due</Tag>}
            </dd>
            <dt>Source references</dt>
            <dd>
              {useCase.sourceReferences.length ? (
                <ul className="aig-list">
                  {useCase.sourceReferences.map((ref, index) => (
                    <li key={`${ref.title}-${index}`}>
                      <strong>{ref.title}</strong>
                      {ref.citation ? ` · ${ref.citation}` : ''}
                      {ref.url && (
                        <>
                          {' '}
                          ·{' '}
                          <a href={ref.url} target="_blank" rel="noreferrer">
                            Open source
                          </a>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                'None recorded'
              )}
            </dd>
          </dl>
        </section>
        <section className="aig-section">
          <h3>Framework applicability</h3>
          <p className="aig-note">
            Human-set applicability only. These values are not legal compliance
            determinations.
          </p>
          <dl className="aig-data">
            <dt>NIST AI RMF 1.0</dt>
            <dd>
              <Tag
                tone={
                  useCase.determination?.nistApplicability === 'undetermined'
                    ? 'warn'
                    : ''
                }
              >
                {word(
                  useCase.determination?.nistApplicability ?? 'undetermined',
                )}
              </Tag>
            </dd>
            <dt>OMB M-25-21</dt>
            <dd>
              <Tag
                tone={
                  useCase.determination?.ombM2521Applicability ===
                  'undetermined'
                    ? 'warn'
                    : ''
                }
              >
                {word(
                  useCase.determination?.ombM2521Applicability ??
                    'undetermined',
                )}
              </Tag>
            </dd>
            <dt>Decision rationale</dt>
            <dd>
              {useCase.determination?.rationale?.trim()
                ? useCase.determination.rationale
                : 'No human determination rationale recorded.'}
            </dd>
          </dl>
        </section>
        <section className="aig-section">
          <h3>Assessment record</h3>
          {!detail.assessment ? (
            <p className="aig-note">
              No assessment has been recorded. Fields are not presumed complete.
            </p>
          ) : (
            <div className="aig-grid">
              {assessmentGroups.map(group => {
                const content = detail.assessment?.content;
                const values = group.fields
                  .map(([path, label]) => {
                    const fullPath = assessmentPath(group, path);
                    let value: unknown = content;
                    for (const part of fullPath.split('.'))
                      value =
                        value && typeof value === 'object'
                          ? (value as Record<string, unknown>)[part]
                          : undefined;
                    const shown = Array.isArray(value)
                      ? value.join(', ')
                      : typeof value === 'boolean'
                        ? value
                          ? 'Applicable'
                          : 'Not applicable'
                        : safeText(value);
                    return shown ? `${label}: ${shown}` : '';
                  })
                  .filter(Boolean)
                  .join('\n');
                return (
                  <div key={group.title}>
                    <strong>{group.title}</strong>
                    <p className="aig-note" style={{whiteSpace: 'pre-wrap'}}>
                      {values || 'Incomplete — no values recorded.'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <details className="aig-section" open>
          <summary>Agency evidence availability</summary>
          <EvidenceSection evidence={detail.evidence} />
        </details>
        <section className="aig-section">
          <h3>Independent reviews</h3>
          <History title="Review history" items={detail.reviews} />
        </section>
        <section className="aig-section">
          <h3>Determinations and risk acceptance</h3>
          <History title="Decision history" items={detail.determinations} />
          <History
            title="Risk acceptance history"
            items={detail.riskAcceptances}
          />
        </section>
        <section className="aig-section">
          <h3>Monitoring schedules</h3>
          <History title="Schedule history" items={detail.schedules} />
        </section>
        <section className="aig-section">
          <div className="aig-record-head">
            <h3>Incidents, adverse impacts, and staff feedback</h3>
            {(canFeedback || canManage) && !form && (
              <Action secondary onClick={() => setForm('event')}>
                Record event
              </Action>
            )}
          </div>
          {!detail.events?.length ? (
            <p className="aig-note">No event records yet.</p>
          ) : (
            <div className="aig-form">
              {detail.events.map((event, i) => (
                <div className="aig-record" key={String(event.id ?? i)}>
                  <div className="aig-record-head">
                    <div>
                      <strong>
                        {word(event.eventType ?? event.category ?? 'Event')}
                      </strong>{' '}
                      <Tag>{word(event.status ?? 'open')}</Tag>
                    </div>
                    <span className="aig-record-meta">
                      {dateWord(event.observedOn ?? event.createdAt)}
                    </span>
                  </div>
                  <p>{safeText(event.summary) || 'No summary recorded.'}</p>
                  {canReview && (
                    <EventUpdate
                      detail={detail}
                      event={event}
                      onSaved={onReload}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
        <section className="aig-section">
          <Button
            variant="outline"
            className="aig-button secondary"
            type="button"
            aria-expanded={showHistory}
            onClick={() => setShowHistory(!showHistory)}
          >
            Use-case and assessment version history
          </Button>
          {showHistory && (
            <div className="aig-grid" style={{marginTop: '.8rem'}}>
              <History
                title="Use-case versions"
                items={detail.useCaseVersions}
              />
              <History
                title="Assessment versions"
                items={detail.assessmentVersions}
              />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const EMPTY_USE_CASES: UseCase[] = [];

export default function AiGovernancePage() {
  const inventory = useApi<UseCase[]>('/api/ai-governance');
  const queue = useApi<QueueItem[]>('/api/ai-governance/action-queue');
  const [selectedId, setSelectedId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [query, setQuery] = useState('');
  const items = inventory.data ?? EMPTY_USE_CASES;
  const chosenId = items.some(item => item.id === selectedId)
    ? selectedId
    : (items[0]?.id ?? '');
  const detail = useApi<Detail>(
    chosenId ? `/api/ai-governance/${encodeURIComponent(chosenId)}` : null,
    [chosenId],
  );
  const filtered = useMemo(
    () =>
      items.filter(item =>
        `${item.name} ${item.owner} ${item.systemName} ${item.provider}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [items, query],
  );
  const canCreate = has('ai_governance:manage');
  const unresolved = items.filter(
    x => !x.determination?.status || x.determination.status === 'unresolved',
  ).length;
  const reloadAll = () => {
    void detail.reload();
    void inventory.reload();
    void queue.reload();
  };
  return (
    <div className="aig">
      <PageHead
        title="AI governance"
        sub="A working record of intended use, supporting evidence, unresolved questions, and human decisions."
      />
      <header className="aig-hero">
        <div className="aig-kicker">QC Platform · Agency workspace</div>
        <h2>
          Understand the use.
          <br />
          Keep the decision human.
        </h2>
        <p>
          Register AI use cases, keep assessments and evidence together, and
          make visible what still needs review. Applicability is set by agency
          staff—not inferred by this system.
        </p>
      </header>
      <div className="aig-rule" role="note">
        <strong>Important boundary.</strong> NIST AI RMF 1.0 and OMB M-25-21
        applicability starts as <em>Undetermined</em> and must be set by a
        person. This workspace does not determine legal applicability or display
        legal compliance certification. Empty assessment fields remain
        incomplete.
      </div>
      <section className="aig-queue" aria-labelledby="aig-queue-title">
        <div className="aig-record-head">
          <div>
            <h2 id="aig-queue-title">Human action queue</h2>
            <p>
              Due reviews, incidents, and staff feedback awaiting authorized
              human follow-up.
            </p>
          </div>
        </div>
        {queue.loading && !queue.data ? (
          <p className="aig-note">Loading agency action queue…</p>
        ) : queue.error ? (
          <ErrorMessage error={queue.error} retry={() => void queue.reload()} />
        ) : !queue.data?.length ? (
          <p className="aig-empty">No open governance follow-ups.</p>
        ) : (
          <div className="aig-form">
            {queue.data.map(item => (
              <article className="aig-queue-item" key={item.id}>
                <div className="aig-queue-main">
                  <strong>{item.useCaseName}</strong>
                  <span>
                    <Tag
                      tone={
                        item.urgency === 'immediate'
                          ? 'alert'
                          : item.urgency === 'prompt'
                            ? 'warn'
                            : ''
                      }
                    >
                      {word(item.urgency)}
                    </Tag>{' '}
                    <Tag>{word(item.eventType)}</Tag>{' '}
                    <Tag>{word(item.status)}</Tag>
                  </span>
                  <p>{item.summary}</p>
                  <small>
                    {item.dueOn
                      ? `Due ${dateWord(item.dueOn)}`
                      : `Reported ${dateWord(item.observedOn ?? item.createdAt)}`}
                    {item.assignedTo
                      ? ' · Assigned to agency staff'
                      : ' · Unassigned'}
                  </small>
                </div>
                <Action secondary onClick={() => setSelectedId(item.useCaseId)}>
                  Open use case
                </Action>
              </article>
            ))}
          </div>
        )}
      </section>
      <div className="aig-layout">
        <aside className="aig-panel" aria-label="AI use case inventory">
          <div className="aig-panel-head">
            <div className="aig-record-head">
              <div>
                <h2>Use-case inventory</h2>
                <p>Agency records · {items.length} total</p>
              </div>
              {canCreate && (
                <Action onClick={() => setCreateOpen(!createOpen)}>
                  {createOpen ? 'Close form' : 'Register use case'}
                </Action>
              )}
            </div>
          </div>
          <div className="aig-panel-body">
            {createOpen && canCreate && (
              <section className="aig-section">
                <h3>Register a use case</h3>
                <InventoryForm
                  initial={{}}
                  edit={false}
                  onCancel={() => setCreateOpen(false)}
                  onSaved={createdId => {
                    setCreateOpen(false);
                    if (createdId) setSelectedId(createdId);
                    void inventory.reload();
                  }}
                />
              </section>
            )}
            <div style={{marginBottom: '.8rem'}}>
              <TextField
                className="aig-control"
                id="aig-search"
                label="Find a use case"
                type="search"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Name, owner, system, or provider"
              />
            </div>
            <div className="aig-metrics">
              <div className="aig-metric">
                <span>Registered</span>
                <strong>{inventory.loading ? '—' : items.length}</strong>
              </div>
              <div className="aig-metric">
                <span>Unresolved decisions</span>
                <strong>{inventory.loading ? '—' : unresolved}</strong>
              </div>
              <div className="aig-metric">
                <span>Filtered view</span>
                <strong>{inventory.loading ? '—' : filtered.length}</strong>
              </div>
            </div>
            {inventory.loading && !inventory.data ? (
              <div className="aig-form" aria-label="Loading inventory">
                <div className="aig-skeleton" />
                <div className="aig-skeleton" />
                <div className="aig-skeleton" />
              </div>
            ) : inventory.error ? (
              <ErrorMessage
                error={inventory.error}
                retry={() => void inventory.reload()}
              />
            ) : !filtered.length ? (
              <div className="aig-empty">
                {items.length
                  ? 'No records match this search.'
                  : 'No AI use cases have been registered.'}
              </div>
            ) : (
              <div className="aig-inventory" role="list">
                {filtered.map(item => (
                  <div role="listitem" key={item.id}>
                    <Button
                      variant="ghost"
                      type="button"
                      className="aig-record"
                      aria-current={chosenId === item.id ? 'true' : undefined}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <span className="aig-record-name">{item.name}</span>
                      <span className="aig-record-meta">
                        {item.owner || 'Owner not recorded'}
                        {item.systemName ? ` · ${item.systemName}` : ''}
                      </span>
                      <span className="aig-actions">
                        <Tag
                          tone={
                            !item.determination ||
                            item.determination.status === 'unresolved'
                              ? 'warn'
                              : ''
                          }
                        >
                          {word(item.determination?.status ?? 'unresolved')}
                        </Tag>
                        <Tag>
                          {word(item.readiness?.status ?? 'Not assessed')}
                        </Tag>
                      </span>
                      <span className="aig-actions">
                        {item.reviewDue && <Tag tone="alert">Review due</Tag>}
                        {item.monitoringDue && (
                          <Tag tone="alert">Monitoring due</Tag>
                        )}
                      </span>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
        <section aria-label="Selected AI use case">
          {detail.loading && !detail.data ? (
            <div className="aig-panel aig-panel-body">
              <div className="aig-skeleton" />
              <div className="aig-skeleton" style={{marginTop: '.8rem'}} />
              <div className="aig-skeleton" style={{marginTop: '.8rem'}} />
            </div>
          ) : detail.error ? (
            <div className="aig-panel aig-panel-body">
              <ErrorMessage
                error={detail.error}
                retry={() => void detail.reload()}
              />
            </div>
          ) : detail.data ? (
            <DetailPane detail={detail.data} onReload={reloadAll} />
          ) : (
            <div className="aig-panel aig-empty">
              <h2>No use case selected</h2>
              <p>
                Select a registered record, or register a new one if you have
                permission.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
