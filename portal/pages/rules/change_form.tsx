// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Dialog for proposing a change to a rule, or a new version of one, with evidence tier, citation and reason. It carries the version's governing sources into the proposal and shows them read-only. Nothing takes effect until a director approves it.
 * @module pages/rules/change_form
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Rule text and citations; pre-fills the proposer's email as the person who checked the rule.
 * Access: param:propose (the buttons that open it are shown only with it). The server enforces it and the director approval.
 */
import {useState} from 'react';
import {toast} from 'sonner';
import {api, ApiError, S} from '@/lib/api';
import {fmtLong} from '@/lib/terms';
import {Banner} from '@/components/app/bits';
import {Button} from '@/components/ui/button';
import {
  Form,
  Actions,
  Group,
  TextField,
  AreaField,
  PickField,
  useCheck,
} from '@/components/app/form';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {TIER, type RuleVersion} from './rule_display';
import type {
  GoverningRole,
  GoverningSource,
} from '../../../server/rules/governing';

const SERVER_OWNED = [
  'inForce',
  'hash',
  'problems',
  'changedBy',
  'changedAt',
  'reason',
];
const pretty = (v: unknown) =>
  v === undefined ? '' : JSON.stringify(v, null, 2);

/** What the server sends back for a rejected proposal: a message plus, for lint failures, the list of problems. */
type Failure = {message: string; problems?: string[]};

/** Plain words for what each governing document does for the rule. */
const ROLE_WORDS: Record<GoverningRole, string> = {
  establishes_requirement: 'Sets the requirement',
  implements_requirement: 'Puts the requirement into effect',
  adds_or_changes_requirement: 'Adds to or changes the requirement',
  defines_procedure: 'Sets the steps to follow',
  interprets_requirement: 'Explains the requirement',
  authorizes_exception: 'Allows an exception',
};

/**
 * Proposes a new version of a rule, or a revision of an existing version. Nothing changes until a director approves it.
 * Identity fields (id, jurisdiction, start date) are fixed when revising, because they are what names the version.
 * The governing sources come from the version the form opened on and are sent unchanged. This form cannot add or edit them.
 */
export function ChangeForm({
  base,
  mode,
  onClose,
  onDone,
}: {
  base: RuleVersion;
  mode: 'revise' | 'new';
  onClose: () => void;
  onDone: () => void;
}) {
  const clean = Object.fromEntries(
    Object.entries(base).filter(([k]) => !SERVER_OWNED.includes(k)),
  );
  const governing: GoverningSource[] = base.source.governing ?? [];
  const [f, setF] = useState(() => ({
    title: base.title as string,
    program: base.program as string,
    unit: base.unit as string,
    status: base.status as string,
    from: mode === 'revise' ? base.effective.from : '',
    to: (base.effective.to ?? '') as string,
    value: pretty(base.value),
    expr: pretty(base.expr),
    inputs: (base.inputs ?? []).join(', '),
    tier: String(base.source.tier),
    citation: base.source.citation as string,
    url: (base.source.url ?? '') as string,
    snippet: (base.source.snippet ?? '') as string,
    verifiedBy:
      (mode === 'revise' && base.source.verifiedBy) || S.me?.user?.email || '',
    verifiedAt: new Date().toISOString().slice(0, 10),
    notes: (base.notes ?? '') as string,
    why: '',
  }));
  const [fail, setFail] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const isParam = base.kind === 'parameter';

  const submit = async () => {
    setFail(null);
    let value: unknown, expr: unknown;
    try {
      value = isParam ? JSON.parse(f.value) : undefined;
    } catch {
      setFail({
        message:
          'The value is not valid JSON. Numbers and true/false are fine as they are; text needs quotes.',
      });
      return;
    }
    try {
      expr = isParam ? undefined : JSON.parse(f.expr);
    } catch {
      setFail({message: 'The expression is not valid JSON.'});
      return;
    }
    const record = {
      ...clean,
      title: f.title,
      program: f.program,
      unit: f.unit,
      status: f.status,
      notes: f.notes || undefined,
      effective: {from: f.from, ...(f.to ? {to: f.to} : {})},
      ...(isParam
        ? {value}
        : {
            expr,
            inputs: f.inputs
              .split(',')
              .map((s: string) => s.trim())
              .filter(Boolean),
          }),
      source: {
        citation: f.citation,
        tier,
        ...(f.url ? {url: f.url} : {}),
        ...(f.snippet ? {snippet: f.snippet} : {}),
        ...(tier <= 1
          ? {verifiedBy: f.verifiedBy, verifiedAt: f.verifiedAt}
          : f.verifiedBy && base.source.verifiedBy
            ? {
                verifiedBy: base.source.verifiedBy,
                verifiedAt: base.source.verifiedAt,
              }
            : {}),
        ...(governing.length ? {governing} : {}),
      },
    };
    setBusy(true);
    try {
      await api('POST', '/api/rule-changes', {record, reason: f.why});
      toast.success('Change proposed. A director will review it.');
      onDone();
    } catch (e) {
      setFail({
        message: e instanceof Error ? e.message : String(e),
        problems:
          e instanceof ApiError
            ? (e.detail as {problems?: string[]} | undefined)?.problems
            : undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  const tier = Number(f.tier);
  const chk = useCheck([
    ['title', f.title.trim().length > 0, 'Enter a title'],
    [
      'from',
      /^\d{4}-\d{2}-\d{2}$/.test(f.from),
      'Enter the date this version starts',
    ],
    [
      'unit',
      f.unit.trim().length > 0,
      'Enter the unit, for example dollars or days',
    ],
    [
      isParam ? 'value' : 'expr',
      (isParam ? f.value : f.expr).trim().length > 0,
      isParam ? 'Enter the value' : 'Enter the expression',
    ],
    [
      'citation',
      f.citation.trim().length > 0,
      'Enter the citation, for example 7 CFR 273.9',
    ],
    [
      'snip',
      tier > 1 || f.snippet.trim().length > 0,
      'Paste the quoted passage. A rule checked against a primary or secondary source needs one',
    ],
    ['by', tier > 1 || f.verifiedBy.trim().length > 0, 'Enter who checked it'],
    [
      'at',
      tier > 1 || /^\d{4}-\d{2}-\d{2}$/.test(f.verifiedAt),
      'Enter the date it was checked',
    ],
    [
      'gov',
      tier > 1 || governing.length > 0,
      'This rule lists no governing sources, so it cannot be tier 0 or 1. Choose a lower tier, such as "Not checked"',
    ],
    ['why', f.why.trim().length >= 5, 'Write at least 5 characters'],
  ]);
  const text = (k: keyof typeof f) => (e: {target: {value: string}}) =>
    setF({...f, [k]: e.target.value});
  return (
    <Dialog open onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === 'revise'
              ? 'Propose a change to this version'
              : 'Propose a new version'}
          </DialogTitle>
          <DialogDescription>
            <span className="mono">{base.id}</span> · {base.jurisdiction}.
            Nothing changes until a director other than you approves it.
          </DialogDescription>
        </DialogHeader>
        <Form check={chk} onSubmit={chk.submit(submit)}>
          {mode === 'new' && (
            <Banner tone="info">
              A new version must start after the current one ends. If the
              current version has no end date, first propose ending it the day
              before.
            </Banner>
          )}
          <TextField
            label="Title"
            id={chk.id('title')}
            error={chk.err('title')}
            value={f.title}
            onChange={text('title')}
          />
          <div className="grid gap-6 sm:grid-cols-2">
            <TextField
              label="Effective from"
              id={chk.id('from')}
              error={chk.err('from')}
              type="date"
              value={f.from}
              onChange={text('from')}
              disabled={mode === 'revise'}
            />
            <TextField
              optional
              label="Effective to"
              type="date"
              value={f.to}
              onChange={text('to')}
            />
            <PickField
              label="Status"
              value={f.status}
              onChange={v => setF({...f, status: v})}
              options={['active', 'draft', 'retired'].map(x => ({
                value: x,
                label: x,
              }))}
            />
            <TextField
              label="Unit"
              id={chk.id('unit')}
              error={chk.err('unit')}
              value={f.unit}
              onChange={text('unit')}
            />
          </div>
          {isParam ? (
            <div className="field-mono">
              <AreaField
                label="Value"
                id={chk.id('value')}
                error={chk.err('value')}
                hint="JSON. Money is in whole cents."
                rows={3}
                spellCheck={false}
                value={f.value}
                onChange={text('value')}
              />
            </div>
          ) : (
            <>
              <div className="field-mono">
                <AreaField
                  label="Expression"
                  id={chk.id('expr')}
                  error={chk.err('expr')}
                  hint="JSON."
                  rows={8}
                  spellCheck={false}
                  value={f.expr}
                  onChange={text('expr')}
                />
              </div>
              <div className="field-mono">
                <TextField
                  optional
                  label="Reads"
                  hint="Rule ids and fact:name, separated by commas."
                  value={f.inputs}
                  onChange={text('inputs')}
                />
              </div>
            </>
          )}
          <Group legend="Evidence">
            <div className="grid gap-6">
              <PickField
                label="How far has it been checked?"
                value={f.tier}
                onChange={v => setF({...f, tier: v})}
                options={[0, 1, 2, 3].map(t => ({
                  value: String(t),
                  label: TIER[t].long,
                }))}
              />
              <TextField
                label="Citation"
                id={chk.id('citation')}
                error={chk.err('citation')}
                value={f.citation}
                onChange={text('citation')}
              />
              <TextField
                optional
                label="Link to the source"
                type="url"
                value={f.url}
                onChange={text('url')}
              />
              <AreaField
                optional={tier > 1}
                label="Quoted passage"
                id={chk.id('snip')}
                error={chk.err('snip')}
                hint={tier <= 1 ? 'Required for tier 0 and 1.' : undefined}
                rows={3}
                value={f.snippet}
                onChange={text('snippet')}
              />
              {tier <= 1 && (
                <div className="grid gap-6 sm:grid-cols-2">
                  <TextField
                    label="Checked by"
                    id={chk.id('by')}
                    error={chk.err('by')}
                    value={f.verifiedBy}
                    onChange={text('verifiedBy')}
                  />
                  <TextField
                    label="Checked on"
                    id={chk.id('at')}
                    error={chk.err('at')}
                    type="date"
                    value={f.verifiedAt}
                    onChange={text('verifiedAt')}
                  />
                </div>
              )}
            </div>
          </Group>
          {(tier <= 1 || governing.length > 0) && (
            <Group
              legend="Governing sources"
              id={chk.id('gov')}
              error={chk.err('gov')}
            >
              <p className="usa-hint">
                The documents that set or explain this rule. They come from the
                version you started from and are sent with it. You cannot change
                them here.
              </p>
              {governing.length ? (
                <ul className="usa-list">
                  {governing.map(g => (
                    <li key={g.identity} className="mb-3">
                      <a
                        className="usa-link"
                        href={g.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {g.citation}
                      </a>
                      <div>
                        {ROLE_WORDS[g.role]}. {g.roleExplanation}
                      </div>
                      <div className="usa-hint">
                        Read on {fmtLong(g.retrievedAt)} by {g.reviewedBy}
                        {g.readOnline
                          ? ', online, with no copy stored here'
                          : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>None listed.</p>
              )}
            </Group>
          )}
          <AreaField
            optional
            label="Notes for readers"
            rows={2}
            value={f.notes}
            onChange={text('notes')}
          />
          <AreaField
            label="Why is this changing?"
            id={chk.id('why')}
            error={chk.err('why')}
            hint="What changed, and what supports it."
            rows={2}
            value={f.why}
            onChange={text('why')}
          />
          {fail && (
            <div role="alert" className="usa-alert usa-alert--error">
              <div className="usa-alert__body">
                <h2 className="usa-alert__heading">The change was not sent</h2>
                <p className="usa-alert__text">{fail.message}</p>
                {fail.problems && (
                  <ul className="usa-list">
                    {fail.problems.map(p => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
          <Actions>
            <Button type="submit" disabled={busy}>
              {busy ? 'Sending' : 'Propose change'}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
          </Actions>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
