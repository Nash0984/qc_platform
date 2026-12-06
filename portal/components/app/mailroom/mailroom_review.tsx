// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Human urgency screening, filing confirmation and displayed SNAP timeline.
 * @module components/app/mailroom/mailroom_review
 * @remarks Data handled: staff-entered review events and legal rule citations.
 * Access: server authorizes and validates every screening action.
 */
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {TextField, AreaField} from '@/components/app/form';
import {Panel} from '@/components/app/bits';
import {
  dateTime,
  formText,
  toIso,
  type Screening,
  type Work,
} from './mailroom_types';

export function SnapTimeline({screening}: {screening: Screening | null}) {
  const t = screening?.timing;
  if (!screening) return null;
  return (
    <div className="space-y-2">
      {screening.firstScreen && (
        <p>
          First recorded completed prescreen:{' '}
          {dateTime(screening.firstScreen.at)}.
        </p>
      )}
      <p>
        Last review: {dateTime(screening.review.screenedAt)}.{' '}
        {screening.review.reason}
      </p>
      {t && (
        <>
          <p>
            Confirmed filing date: <strong>{t.filingDate}</strong>
          </p>
          {t.screeningDelayCalendarDays !== null && (
            <p>
              Original screening delay: {t.screeningDelayCalendarDays} calendar
              day(s) after filing.
            </p>
          )}
          {t.originalDeliveryDue && (
            <p>
              Original expedited delivery date from filing:{' '}
              <strong>{t.originalDeliveryDue}</strong>
            </p>
          )}
          {t.lateDiscoveryDate && (
            <p>Documented late discovery: {t.lateDiscoveryDate}</p>
          )}
          {t.deliveryDue && (
            <p>
              Expedited delivery deadline: <strong>{t.deliveryDue}</strong>
            </p>
          )}
          <ul className="list-disc pl-5">
            {t.sources.map(s => (
              <li key={s.id}>
                <a
                  className="underline"
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {s.citation}
                </a>{' '}
                (in force from {s.effectiveFrom})
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

type Run = (action: string, draft: () => unknown) => Promise<void>;
const inputTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const local = new Date(+d - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 19);
};

export function MailroomReview({
  item,
  busy,
  run,
}: {
  item: Work;
  busy: boolean;
  run: Run;
}) {
  const old = item.screening?.review;
  const [program, setProgram] = useState(old?.program ?? item.initialProgram);
  const [kind, setKind] = useState(old?.kind ?? item.initialKind);
  const [outcome, setOutcome] = useState(old?.outcome ?? 'needs_screening');
  const [confirm, setConfirm] = useState(!!item.screening?.timing);
  const [late, setLate] = useState(!!old?.lateDiscovery);
  const snap = program === 'SNAP' && kind === 'application';
  return (
    <Panel title="Human urgency screening">
      <p className="mb-2">
        Screen independently of the case match. Missing or unreadable evidence
        is not a negative result. Keep screening open and route for prompt human
        action. Times entered use this device’s time zone.
      </p>
      {item.screeningSource && (
        <p className="mb-2">
          Screening at filing:{' '}
          <a
            className="underline"
            href={item.screeningSource.url}
            target="_blank"
            rel="noreferrer"
          >
            {item.screeningSource.citation}
          </a>
          .
        </p>
      )}
      <SnapTimeline screening={item.screening} />
      {!item.resolvedAt && !item.correctionPending && (
        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const get = (name: string) => formText(f, name);
            void run('screen', () => ({
              program,
              kind,
              outcome,
              screenedAt: toIso(get('screenedAt')),
              reason: get('reason'),
              ...(snap && confirm
                ? {
                    filing: {
                      date: get('filingDate'),
                      mode: get('mode'),
                      controllingEventAt: toIso(get('controllingAt')),
                      minimumFilingRequirementsVerified: f.has('minimum'),
                      basis: get('basis'),
                    },
                  }
                : {}),
              ...(snap && confirm && late && outcome === 'urgent'
                ? {
                    lateDiscovery: {
                      discoveredAt: toIso(get('lateAt')),
                      evidence: get('lateEvidence'),
                    },
                  }
                : {}),
            }));
          }}
        >
          <label className="block">
            Confirmed program{' '}
            <select
              value={program}
              onChange={e => {
                setProgram(e.target.value);
                setOutcome('needs_screening');
              }}
            >
              <option value="unknown">Unknown</option>
              <option>SNAP</option>
              <option>Medicaid</option>
              <option value="other">Other program</option>
            </select>
          </label>
          <label className="block">
            Confirmed document nature{' '}
            <select
              value={kind}
              onChange={e => {
                setKind(e.target.value);
                setOutcome('needs_screening');
              }}
            >
              <option value="unknown">Unknown</option>
              <option value="application">Application</option>
              <option value="other">Not an application</option>
            </select>
          </label>
          <label className="block">
            Screening outcome{' '}
            <select value={outcome} onChange={e => setOutcome(e.target.value)}>
              <option value="needs_screening">Still needs screening</option>
              <option value="urgent">
                {snap
                  ? 'Agency identified expedited service'
                  : 'Time-sensitive, route to program staff'}
              </option>
              {snap ? (
                <option value="not_identified">
                  Completed prescreen did not identify expedited service
                </option>
              ) : (
                <option
                  value="no_urgency_identified"
                  disabled={program === 'unknown' || kind === 'unknown'}
                >
                  Reviewed usable evidence; no urgency identified
                </option>
              )}
            </select>
          </label>
          <TextField
            label="Screening event time"
            name="screenedAt"
            type="datetime-local"
            step="1"
            defaultValue={inputTime(old?.screenedAt)}
            required
          />
          {snap && (
            <>
              <label className="block">
                <input
                  type="checkbox"
                  checked={confirm}
                  onChange={e => setConfirm(e.target.checked)}
                />{' '}
                Confirm controlling SNAP filing date
              </label>
              {confirm && (
                <fieldset className="space-y-3 rounded border p-3">
                  <legend>Filing basis</legend>
                  <p>
                    Verify the designated office, the date that applies and, for
                    after-hours receipt, the agency’s next business day. For
                    institutional release, verify the qualifying joint SSI/SNAP
                    application and actual release. Do not use a carrier or scan
                    event as receipt.
                  </p>
                  <label className="block">
                    Controlling event{' '}
                    <select
                      name="mode"
                      defaultValue={old?.filing?.mode ?? 'designated_receipt'}
                    >
                      <option value="designated_receipt">
                        Receipt at the designated SNAP office
                      </option>
                      <option value="after_hours">
                        Designated office received it after hours
                      </option>
                      <option value="institutional_release">
                        Qualifying institutional release
                      </option>
                    </select>
                  </label>
                  <TextField
                    label="Observed controlling event time"
                    name="controllingAt"
                    type="datetime-local"
                    step="1"
                    defaultValue={inputTime(
                      old?.filing?.controllingEventAt ??
                        (item.receipt.kind === 'agency'
                          ? item.receipt.receivedAt
                          : undefined),
                    )}
                    required
                  />
                  <TextField
                    label="Controlling filing date"
                    name="filingDate"
                    type="date"
                    defaultValue={item.screening?.timing?.filingDate}
                    required
                  />
                  <label className="block">
                    <input name="minimum" type="checkbox" required /> Verified
                    name, address and required signature
                  </label>
                  <TextField
                    label="Evidence and agency procedure supporting this filing date"
                    name="basis"
                    defaultValue={old?.filing?.basis}
                    required
                    minLength={5}
                  />
                  {outcome === 'urgent' && (
                    <>
                      <label className="block">
                        <input
                          type="checkbox"
                          checked={late}
                          onChange={e => setLate(e.target.checked)}
                        />{' '}
                        Record qualified late discovery after an unsuccessful
                        prescreen
                      </label>
                      {late && (
                        <>
                          <TextField
                            label="Agency discovery time"
                            name="lateAt"
                            type="datetime-local"
                            step="1"
                            defaultValue={inputTime(
                              old?.lateDiscovery?.discoveredAt,
                            )}
                            required
                          />
                          <TextField
                            label="Evidence of the later expedited determination"
                            name="lateEvidence"
                            defaultValue={old?.lateDiscovery?.evidence}
                            minLength={5}
                            required
                          />
                        </>
                      )}
                    </>
                  )}
                </fieldset>
              )}
            </>
          )}
          <AreaField
            label="Screening or override reason"
            name="reason"
            minLength={5}
            maxLength={500}
            required
          />
          <Button type="submit" disabled={busy}>
            Record screening
          </Button>
        </form>
      )}
    </Panel>
  );
}
