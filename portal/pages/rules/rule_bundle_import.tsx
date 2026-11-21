// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Previews a JSON rule bundle and proposes each record through the governed rule-change API.
 * @module pages/rules/rule_bundle_import
 * @remarks
 * Data handled: uploaded rule definitions, source citations, and a staff explanation for the proposal.
 * Access: the caller opens the Rules workspace; the proposal API enforces `param:propose`.
 * Rule bodies stay as JSON data and are validated by the server. Upload creates proposals only; approval installs them in the database-backed rule store.
 */
import {useRef, useState, type FormEvent} from 'react';
import {api} from '@/lib/api';
import {Banner} from '@/components/app/bits';
import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_RULES = 100;

type RuleRecordInput = Record<string, unknown>;
interface ImportEntry {
  record: RuleRecordInput;
  status: 'ready' | 'proposed' | 'failed';
  error?: string;
}

function isRecord(value: unknown): value is RuleRecordInput {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = '—'): string {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function effectiveStart(record: RuleRecordInput): string {
  const effective = record.effective;
  return isRecord(effective) ? text(effective.from) : '—';
}

function identity(record: RuleRecordInput): string | null {
  const effective = record.effective;
  if (
    typeof record.id !== 'string' ||
    typeof record.jurisdiction !== 'string' ||
    !isRecord(effective) ||
    typeof effective.from !== 'string'
  )
    return null;
  return `${record.id}|${record.jurisdiction}|${effective.from}`;
}

/** Uploads JSON data to the existing rule proposal workflow without activating it. */
export function RuleBundleImport({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<ImportEntry[]>([]);
  const [fileName, setFileName] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setEntries([]);
    setFileName('');
    setReason('');
    setError('');
    setProgress('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const loadFile = async (file: File | undefined) => {
    setError('');
    setEntries([]);
    setFileName('');
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setError('Choose a JSON rule file.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(
        'The file is larger than 2 MB. Split it into smaller rule bundles.',
      );
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isRecord(parsed) || !Array.isArray(parsed.rules)) {
        setError('The file must contain a top-level "rules" array.');
        return;
      }
      if (parsed.rules.length === 0) {
        setError('The file does not contain any rules.');
        return;
      }
      if (parsed.rules.length > MAX_RULES) {
        setError(`Upload no more than ${MAX_RULES} rules at a time.`);
        return;
      }
      if (!parsed.rules.every(isRecord)) {
        setError('Every item in "rules" must be a JSON object.');
        return;
      }
      const rules = parsed.rules.filter(isRecord);
      const seen = new Set<string>();
      for (const record of rules) {
        const key = identity(record);
        if (key && seen.has(key)) {
          setError(
            `The file contains the same rule version more than once: ${key}. Nothing was sent.`,
          );
          return;
        }
        if (key) seen.add(key);
      }
      setEntries(
        rules.map(record => ({
          record,
          status: 'ready' as const,
        })),
      );
      setFileName(file.name);
      setProgress('');
    } catch {
      setError('The file is not valid JSON. Nothing was sent.');
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pending = entries
      .map((entry, index) => ({entry, index}))
      .filter(({entry}) => entry.status !== 'proposed');
    if (!pending.length || reason.trim().length < 5) return;
    setBusy(true);
    setError('');
    let proposedCount = 0;
    for (let i = 0; i < pending.length; i++) {
      const {entry, index} = pending[i];
      setProgress(`Submitting rule ${i + 1} of ${pending.length}`);
      try {
        await api('POST', '/api/rule-changes', {
          record: entry.record,
          reason: reason.trim(),
        });
        proposedCount++;
        setEntries(current =>
          current.map((item, row) =>
            row === index
              ? {...item, status: 'proposed', error: undefined}
              : item,
          ),
        );
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'The server did not accept this rule.';
        setEntries(current =>
          current.map((item, row) =>
            row === index ? {...item, status: 'failed', error: message} : item,
          ),
        );
      }
    }
    setBusy(false);
    setProgress('');
    if (proposedCount) onImported();
  };

  const remaining = entries.filter(entry => entry.status !== 'proposed').length;
  const proposed = entries.length - remaining;

  return (
    <Dialog open={open} onOpenChange={value => !value && close()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload rule data</DialogTitle>
          <DialogDescription>
            Select a JSON file with a top-level <code>rules</code> array. Its
            rule bodies are sent as data to the existing rules workflow, not
            added to server code.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={event => void submit(event)}>
          <label
            className="block text-sm font-medium"
            htmlFor="rule-bundle-file"
          >
            Rule bundle (.json)
          </label>
          <input
            ref={fileInput}
            id="rule-bundle-file"
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={event => void loadFile(event.currentTarget.files?.[0])}
            className="block min-h-11 w-full max-w-full rounded-sm border p-2 text-sm file:mr-3 file:min-h-9 file:rounded-sm file:border-0 file:bg-secondary file:px-3 file:font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <p className="text-sm text-muted-foreground">
            Files are limited to 2 MB and {MAX_RULES} rules. The app checks each
            record with its existing rule validation before it can be approved.
          </p>

          {entries.length > 0 && (
            <>
              <div className="rounded-md border p-3">
                <p className="font-medium">
                  {fileName}: {entries.length} rule
                  {entries.length === 1 ? '' : 's'}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Review the program, jurisdiction, effective date, and rule ID
                  before submitting.
                </p>
                <ol className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                  {entries.map((entry, index) => {
                    const record = entry.record;
                    return (
                      <li
                        key={`${text(record.id, 'row')}-${index}`}
                        className="break-words rounded-sm bg-secondary/50 p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {text(
                                record.title,
                                text(record.id, 'Untitled rule'),
                              )}
                            </p>
                            <p className="mono text-xs text-muted-foreground">
                              {text(record.id)} · {text(record.program)} ·{' '}
                              {text(record.jurisdiction)} · from{' '}
                              {effectiveStart(record)}
                            </p>
                          </div>
                          <span
                            className={
                              entry.status === 'failed'
                                ? 'text-bad'
                                : entry.status === 'proposed'
                                  ? 'text-foreground'
                                  : 'text-muted-foreground'
                            }
                            aria-label={
                              entry.status === 'failed'
                                ? 'Import failed'
                                : entry.status === 'proposed'
                                  ? 'Proposal created'
                                  : 'Ready to submit'
                            }
                          >
                            {entry.status === 'failed'
                              ? 'Failed'
                              : entry.status === 'proposed'
                                ? 'Proposed'
                                : 'Ready'}
                          </span>
                        </div>
                        {entry.error && (
                          <p role="alert" className="mt-1 text-bad">
                            {entry.error}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <label
                className="block text-sm font-medium"
                htmlFor="rule-bundle-reason"
              >
                Why are these rules being proposed?
              </label>
              <textarea
                id="rule-bundle-reason"
                required
                minLength={5}
                maxLength={2000}
                value={reason}
                onChange={event => setReason(event.currentTarget.value)}
                disabled={busy}
                placeholder="Example: Add the approved Medicaid rules from the current source register"
                className="min-h-24 w-full rounded-sm border bg-background p-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
            </>
          )}

          {error && (
            <div role="alert">
              <Banner tone="bad">{error}</Banner>
            </div>
          )}
          {progress && <p role="status">{progress}</p>}
          {proposed > 0 && (
            <p role="status" className="text-sm">
              {proposed} proposal{proposed === 1 ? '' : 's'} created. They are
              not active; review them in Changes, test them, and approve them
              there to install them in the database-backed rule set.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {entries.length > 0 && remaining > 0 && (
              <Button type="submit" disabled={busy || reason.trim().length < 5}>
                {busy
                  ? 'Submitting…'
                  : proposed
                    ? `Retry ${remaining} rule${remaining === 1 ? '' : 's'}`
                    : `Create ${entries.length} proposals`}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              {proposed > 0 ? 'Close' : 'Cancel'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
