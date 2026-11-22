// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Inspect, correct, route and resolve a queued mail item.
 * @module components/app/mailroom/mailroom_work_item
 * @remarks Data handled: agency mail records and human review reasons.
 * Access: mailroom staff; the server also checks any matched case and every write.
 */
import {useState, type FormEvent, type ReactNode} from 'react';
import {api, errText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {Banner, Chip, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {TextField, AreaField} from '@/components/app/form';
import {IntakeAcknowledgment} from './mailroom_intake';
import {MailroomReview, SnapTimeline} from './mailroom_review';
import {
  dateTime,
  formText,
  downloadScan,
  pageRefs,
  pageText,
  readBase64,
  scanPath,
  toIso,
  type Work,
  type WorkSummary,
} from './mailroom_types';

export function MailFlags({item}: {item: WorkSummary}) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      {item.urgent && <Chip tone="bad">Possible urgency</Chip>}
      {item.uncertain && <Chip tone="warn">Uncertain match</Chip>}
      {item.overdue && <Chip tone="warn">Escalation due</Chip>}
      {item.correctionPending && (
        <Chip tone="bad">Wrong-case correction pending</Chip>
      )}
      {item.resolvedAt && <Chip tone="ok">Resolved</Chip>}
    </span>
  );
}
const labels: Record<string, string> = {
  'mailroom.pages.correct': 'Page grouping corrected',
  'mailroom.read_scan': 'Selected pages read with local OCR',
  'mailroom.screen': 'Urgency screened',
  'mailroom.match': 'Case match reviewed',
  'mailroom.route': 'Assignment or destination changed',
  'mailroom.handoff': 'Handed off to case Evidence Review',
  'mailroom.filing.withdraw': 'Withdrawn from the wrong case',
  'mailroom.filing.reassign': 'Refiled to the verified case',
  'mailroom.filing.scan.read': 'Withdrawn scan inspected',
  'mailroom.filing.close': 'Closed without refiling disposed evidence',
  'mailroom.resolve': 'Resolution recorded',
  'mailroom.settings.change': 'Queue settings changed',
};
export function WorkHistory({events}: {events: Work['history']}) {
  return (
    <ul className="list-disc pl-5">
      {events.map((h, i) => (
        <li key={`${h.time}-${i}`}>
          {dateTime(h.time)} · {labels[h.action]} · {h.actor}
          {h.reason && ` · ${h.reason}`}
          {h.priorCaseId && ` · Withdrawn from ${h.priorCaseId}`}
          {h.newCaseId && ` · Refiled to ${h.newCaseId}`}
          {h.supersededScreening && (
            <details className="mt-1">
              <summary>Screening before the page change</summary>
              <p>
                This review applies to the previous pages. It does not clear
                screening for the replacement pages.
              </p>
              <SnapTimeline screening={h.supersededScreening} />
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}
function WorkForm({
  action,
  button,
  reasonLabel,
  busy,
  submit,
  children,
}: {
  action: string;
  button: string;
  reasonLabel: string;
  busy: boolean;
  children?: ReactNode;
  submit: (action: string, f: FormData) => void;
}) {
  return (
    <form
      className="space-y-3"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        submit(action, new FormData(e.currentTarget));
      }}
    >
      {children}
      <TextField
        label={reasonLabel}
        name="reason"
        required
        minLength={5}
        maxLength={500}
      />
      <Button type="submit" disabled={busy}>
        {button}
      </Button>
    </form>
  );
}
function Item({
  item,
  reload,
  go,
  open,
}: {
  item: Work;
  reload: () => void;
  go: (s: string) => void;
  open: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const types = useApi<{value: string; label: string}[]>('/api/document-types');
  const request = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await fn();
      setMessage(ok);
      reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const run = (action: string, draft: () => unknown) =>
    request(
      () =>
        api('POST', `/api/mailroom/work/${item.id}/${action}`, {
          ...(draft() as object),
          revision: item.revision,
        }),
      'Work item updated.',
    );
  const submit = (action: string, f: FormData) => {
    const get = (k: string) => formText(f, k);
    const reason = get('reason');
    if (action === 'scan') {
      void request(async () => {
        const file = f.get('scan');
        if (!(file instanceof File)) throw new Error('Choose a scan PDF.');
        await api('PUT', scanPath(item.batchId, get('file')), {
          contentBase64: await readBase64(file),
          scannedAt: toIso(get('scannedAt')),
          reason,
        });
      }, 'Scan stored separately; original receipt evidence is unchanged.');
    } else {
      void run(action, () => {
        if (action === 'pages')
          return {
            reason,
            grouping: {
              expectedPages: Number(get('expectedPages')),
              pages: pageRefs(get('pages')),
              envelopePages: pageRefs(get('envelope')),
            },
          };
        if (action === 'match')
          return {reason, caseReference: get('case') || null};
        if (action === 'route')
          return {reason, queue: get('queue'), assignTo: get('assignee')};
        if (action === 'handoff')
          return {
            reason,
            docType: get('docType'),
            verifiedGroupingAndQuality: f.has('quality'),
          };
        if (action === 'filing-reassignment')
          return {
            reason,
            caseReference: get('case'),
            verifiedCaseAndPages: f.has('quality'),
          };
        if (action === 'close-disposed-filing') return {reason};
        return {reason, disposition: get('disposition')};
      });
    }
  };
  return (
    <div className="space-y-4">
      <Panel title={item.title}>
        <MailFlags item={item} />
        <dl className="mt-3 grid grid-cols-1 gap-x-4 md:grid-cols-[max-content_1fr]">
          <dt className="font-semibold">Site and source</dt>
          <dd>
            {item.site} · {item.source}
          </dd>
          <dt className="font-semibold">Receipt event</dt>
          <dd>
            {item.receipt.kind === 'agency'
              ? 'Agency receipt'
              : item.receipt.kind === 'carrier'
                ? 'Carrier event only (not agency receipt)'
                : 'Not established'}{' '}
            {item.receipt.receivedAt &&
              `· ${dateTime(item.receipt.receivedAt)}`}
          </dd>
          <dt className="font-semibold">Receipt evidence</dt>
          <dd>{item.receipt.evidence}</dd>
          <dt className="font-semibold">Postmark</dt>
          <dd>{item.receipt.postmark ?? 'Not provided'}</dd>
          <dt className="font-semibold">Envelope policy</dt>
          <dd>
            {item.receipt.envelopePolicy ?? 'No policy cited on the manifest'}
          </dd>
          <dt className="font-semibold">Software intake</dt>
          <dd>{dateTime(item.intakeAt)}</dd>
          <dt className="font-semibold">Urgency signal on the manifest</dt>
          <dd>
            {item.initialSignal === 'unreadable'
              ? 'Missing or unreadable evidence'
              : item.initialSignal === 'possible'
                ? 'Possibly time-sensitive'
                : 'None reported; not a finding'}
          </dd>
          <dt className="font-semibold">Case signal on the manifest</dt>
          <dd>
            {item.caseReference ?? 'No suggested case'}. This is not a match
            decision.
          </dd>
          <dt className="font-semibold">
            {item.correctionPending
              ? 'Case the scan was withdrawn from'
              : 'Staff-confirmed case'}
          </dt>
          <dd>{item.caseId ?? 'Not confirmed'}</dd>
          <dt className="font-semibold">Operational queue and due time</dt>
          <dd>
            {item.destination} · {dateTime(item.dueAt)}. This is not a filing or
            delivery deadline.
          </dd>
          <dt className="font-semibold">Assignment</dt>
          <dd>{item.assignedTo ?? 'Unassigned'}</dd>
          {item.triagedAt && (
            <>
              <dt className="font-semibold">Triage recorded</dt>
              <dd>{dateTime(item.triagedAt)}</dd>
            </>
          )}
          {item.resolvedAt && (
            <>
              <dt className="font-semibold">Closed</dt>
              <dd>{dateTime(item.resolvedAt)}</dd>
            </>
          )}
        </dl>
        {item.documentId && (
          <Button
            className="mt-3"
            onClick={() =>
              go(`/case/${item.caseId}?tab=docs&document=${item.documentId}`)
            }
          >
            Open this scan in Evidence Review
          </Button>
        )}
      </Panel>
      {item.correctionPending && (
        <Panel title="Correct a wrong-case filing">
          <p className="mb-2">
            The scan is no longer visible on the prior case. The original
            receipt, scan, and staff history remain on file.
          </p>
          {!item.canReassign ? (
            <p>
              A mailroom supervisor with access to both cases must refile it.
            </p>
          ) : item.disposedFiling ? (
            <WorkForm
              action="close-disposed-filing"
              button="Close without refiling"
              reasonLabel="Reason for closing the disposed filing"
              busy={busy}
              submit={submit}
            >
              <p>
                The case copy was already disposed of. Do not restore it from
                the batch.
              </p>
            </WorkForm>
          ) : (
            <WorkForm
              action="filing-reassignment"
              button="Refile to verified case"
              reasonLabel="Reassignment reason"
              busy={busy}
              submit={submit}
            >
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void request(
                    () =>
                      downloadScan(
                        `/api/mailroom/work/${item.id}/withdrawn-scan`,
                      ),
                    'Withdrawn page selection downloaded.',
                  )
                }
              >
                Download withdrawn page selection
              </Button>
              <TextField
                label="Correct case or review number"
                name="case"
                required
              />
              <label className="block">
                <input type="checkbox" name="quality" required /> I compared the
                original and exact handed-off pages with the destination case.
              </label>
            </WorkForm>
          )}
        </Panel>
      )}
      {error && (
        <div role="alert">
          <Banner tone="bad">{error}</Banner>
        </div>
      )}
      {message && (
        <div role="status">
          <Banner>{message}</Banner>
        </div>
      )}
      <Panel title="Original scans and page grouping">
        <p>
          Original scans are never overwritten. Inspect the pages visually for
          completeness, orientation and legibility before handoff.
        </p>
        <ul className="list-disc pl-5">
          {item.acknowledgment.files
            .filter(f => f.original)
            .map(f => (
              <li key={f.name}>
                <Button
                  variant="link"
                  type="button"
                  onClick={() =>
                    void downloadScan(scanPath(item.batchId, f.name)).catch(e =>
                      setError(errText(e)),
                    )
                  }
                >
                  Download original {f.name}
                </Button>{' '}
                · scanned {dateTime(f.original!.scanned_at)} · uploaded{' '}
                {dateTime(f.original!.received_at)}
              </li>
            ))}
        </ul>
        <IntakeAcknowledgment data={item.acknowledgment} open={open} />
        {!item.resolvedAt && !item.documentId && !item.correctionPending && (
          <>
            <h3 className="mt-3 font-semibold">
              Save the ordered document pages
            </h3>
            <p>
              Use one file.pdf:page reference per line. Put envelope images in
              their own field. When the page selection changes, the item needs
              fresh screening; past screening stays in its history.
            </p>
            <WorkForm
              action="pages"
              button="Save corrected grouping"
              reasonLabel="Page correction reason"
              busy={busy}
              submit={submit}
            >
              <TextField
                label="Expected pages for this item"
                name="expectedPages"
                type="number"
                min={1}
                max={500}
                required
                defaultValue={item.grouping.expectedPages}
              />
              <AreaField
                label="Ordered document page references"
                name="pages"
                defaultValue={item.grouping.pages.map(pageText).join('\n')}
              />
              <AreaField
                label="Envelope or postmark page references"
                name="envelope"
                defaultValue={item.grouping.envelopePages
                  .map(pageText)
                  .join('\n')}
              />
            </WorkForm>
            <details className="mt-4">
              <summary>Retry a missing file or add a rescan</summary>
              <p>
                For an exact retry, use the file name and scan time from the
                manifest. A replacement scan needs a new file name and its own
                time.
              </p>
              <WorkForm
                action="scan"
                button="Receive scan file"
                reasonLabel="Retry or rescan reason"
                busy={busy}
                submit={submit}
              >
                <TextField
                  label="Scan file name in this delivery"
                  name="file"
                  required
                  placeholder="rescan.pdf"
                />
                <TextField
                  label="Scan event time"
                  name="scannedAt"
                  type="datetime-local"
                  step="1"
                  required
                />
                <label className="block">
                  Replacement or missing scan PDF{' '}
                  <input
                    type="file"
                    name="scan"
                    accept=".pdf,application/pdf"
                    required
                  />
                </label>
              </WorkForm>
            </details>
          </>
        )}
      </Panel>
      <Panel title="Read the scan for possible urgency">
        <p>
          The local reader checks up to the first two selected document pages
          for a SNAP application heading. It does not send scans out, identify
          the household, or confirm a filing date.
        </p>
        {item.reading && (
          <div className="mt-2" role="status">
            <p>
              {item.reading.heading
                ? `Possible SNAP application heading on ${pageText(item.reading.heading.page)}. Verify against the original.`
                : item.reading.status === 'unavailable'
                  ? 'The local reader could not finish. Inspect the original and screen it manually.'
                  : 'No supported heading found on the pages read. This is not a finding that the mail is routine. Inspect the original and screen it manually.'}
            </p>
            {item.reading.source && (
              <p>
                Expedited screening at filing:{' '}
                {item.reading.source.url ? (
                  <a
                    className="underline"
                    target="_blank"
                    rel="noreferrer"
                    href={item.reading.source.url}
                  >
                    {item.reading.source.citation}
                  </a>
                ) : (
                  item.reading.source.citation
                )}
                .
              </p>
            )}
            {item.reading.heading && !item.reading.source && (
              <p>
                Filing-rule evidence is missing. Confirm the program and
                receiving event during manual screening.
              </p>
            )}
            {item.reading.raisedUrgency && (
              <p>Added to possible urgency. Case matching remains separate.</p>
            )}
            {item.reading.scannedPages.length > 0 && (
              <p>
                Pages read: {item.reading.scannedPages.map(pageText).join(', ')}
                .
              </p>
            )}
          </div>
        )}
        {!item.resolvedAt && !item.correctionPending && (
          <Button
            type="button"
            variant="outline"
            className="mt-2"
            disabled={busy || item.problems.length > 0}
            onClick={() => {
              void run('read-scan', () => ({}));
            }}
          >
            Read selected scan pages
          </Button>
        )}
      </Panel>
      <MailroomReview
        key={`screen-${item.revision}`}
        item={item}
        busy={busy}
        run={run}
      />
      {!item.resolvedAt && !item.correctionPending && (
        <>
          {!item.documentId && (
            <Panel title="Confirm or correct the case match">
              <p className="mb-2">
                Compare the original with the case record, not just the reported
                number. Leave blank to clear the match. Confirming a match does
                not file the document.
              </p>
              <WorkForm
                action="match"
                button="Record match review"
                reasonLabel="Match review reason"
                busy={busy}
                submit={submit}
              >
                <TextField
                  label="Confirmed case or review number"
                  name="case"
                  defaultValue={item.caseId ?? ''}
                  optional
                />
              </WorkForm>
            </Panel>
          )}
          <Panel title="Assign or reroute">
            <WorkForm
              action="route"
              button="Save routing"
              reasonLabel="Routing reason"
              busy={busy}
              submit={submit}
            >
              <div>
                <label className="block" htmlFor="mailroom-destination">
                  Destination
                </label>
                <select
                  id="mailroom-destination"
                  className="usa-select"
                  name="queue"
                  defaultValue={item.queue}
                >
                  {(
                    ['priority', 'matching', 'general', 'escalation'] as const
                  ).map(q => (
                    <option key={q} value={q}>
                      {item.settings[q]}
                    </option>
                  ))}
                </select>
              </div>
              <label className="block">
                Assignment{' '}
                <select name="assignee">
                  <option value="self">Assign to me</option>
                  <option value="unassigned">
                    Leave unassigned in destination queue
                  </option>
                </select>
              </label>
            </WorkForm>
          </Panel>
          {item.caseId && !item.documentId && (
            <Panel title="Hand off the verified scan">
              <WorkForm
                action="handoff"
                button="Send to case Evidence Review"
                reasonLabel="Evidence handoff reason"
                busy={busy || !!item.problems.length}
                submit={submit}
              >
                <label className="block">
                  Case document type{' '}
                  <select name="docType" required defaultValue="">
                    <option value="">Choose a type</option>
                    {types.data?.map(t => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <input type="checkbox" name="quality" required /> I checked
                  correct grouping, order, legibility, and any required envelope
                  evidence.
                </label>
              </WorkForm>
            </Panel>
          )}
          <Panel title="Record resolution">
            <WorkForm
              action="resolve"
              button="Resolve mail item"
              reasonLabel="Resolution reason or internal handoff reference"
              busy={busy}
              submit={submit}
            >
              <label className="block">
                Disposition{' '}
                <select name="disposition">
                  {item.documentId ? (
                    <option value="handed_off">
                      Handed off to case Evidence Review
                    </option>
                  ) : (
                    <>
                      <option value="no_case_link_needed">
                        No case link needed after review
                      </option>
                      <option value="program_team_received">
                        Authorized program team confirmed receipt
                      </option>
                    </>
                  )}
                </select>
              </label>
            </WorkForm>
          </Panel>
        </>
      )}
      {!!item.history.length && (
        <Panel title="Staff action history">
          <WorkHistory events={item.history} />
        </Panel>
      )}
    </div>
  );
}

export function MailroomWorkItem({
  id,
  go,
  open,
  updated,
}: {
  id: string;
  go: (s: string) => void;
  open: (id: string) => void;
  updated: () => void;
}) {
  const a = useApi<Work>(`/api/mailroom/work/${id}`);
  if (a.error) return <ErrorBox e={a.error} />;
  if (a.loading || !a.data) return <Loading />;
  return (
    <Item
      key={`${id}-${a.data.revision}`}
      item={a.data}
      go={go}
      open={open}
      reload={() => {
        void a.reload();
        updated();
      }}
    />
  );
}
