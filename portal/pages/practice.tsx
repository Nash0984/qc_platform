// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Guides verified visitors through their private evidence, calculation and handoff workspace.
 * @module pages/practice
 * @remarks Data handled: invented cases and the visitor's saved review notes.
 * Access: server restricts every operation to the authenticated case owner.
 */

import {useEffect, useMemo, useRef, useState} from 'react';
import {api, errText, fmtM, money, signOut} from '@/lib/api';
import type {PracticeCase, PracticeWorkspace} from '../../shared/practice.js';
import {Button} from '@/components/ui/button';
import {CheckRow} from '@/components/app/form';

type TourStatus = 'active' | 'skipped' | 'complete';

export default function Practice() {
  const [workspace, setWorkspace] = useState<PracticeWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, PracticeCase['review']>>(
    {},
  );
  const [notice, setNotice] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tourHeadingRef = useRef<HTMLHeadingElement>(null);
  const selectedCase = useMemo(
    () =>
      workspace?.cases.find(item => item.id === selectedId) ??
      workspace?.cases[0] ??
      null,
    [workspace, selectedId],
  );
  const activeStep =
    workspace?.steps[workspace.tour.step] ?? workspace?.steps[0];

  useEffect(() => {
    let alive = true;
    void api<PracticeWorkspace>('GET', '/api/practice')
      .then(data => {
        if (!alive) return;
        setWorkspace(data);
        setSelectedId(data.cases[0]?.id ?? '');
      })
      .catch(reason => alive && setError(errText(reason)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const draftKey = selectedCase
    ? `${selectedCase.id}:${selectedCase.version}`
    : '';
  const {note, nextAction, evidenceReviewed} = drafts[draftKey] ??
    selectedCase?.review ?? {note: '', nextAction: '', evidenceReviewed: false};
  const editReview = (patch: Partial<PracticeCase['review']>) => {
    setDrafts(current => ({
      ...current,
      [draftKey]: {
        ...(current[draftKey] ?? {note, nextAction, evidenceReviewed}),
        ...patch,
      },
    }));
  };

  useEffect(() => {
    tourHeadingRef.current?.focus();
  }, [workspace?.tour.step, workspace?.tour.status]);

  function replaceCase(updated: PracticeCase) {
    setWorkspace(current =>
      current
        ? {
            ...current,
            cases: current.cases.map(item =>
              item.id === updated.id ? updated : item,
            ),
          }
        : current,
    );
  }

  async function runAction<T>(
    action: () => Promise<T>,
    onSuccess: (result: T) => void,
  ) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await action();
      onSuccess(result);
    } catch (reason) {
      setError(errText(reason));
      if (
        reason &&
        typeof reason === 'object' &&
        'status' in reason &&
        reason.status === 409
      ) {
        setNotice(
          'This example changed before your update was saved. Reload the current example before continuing.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function reload() {
    await runAction(
      () => api<PracticeWorkspace>('GET', '/api/practice'),
      data => {
        setWorkspace(data);
        if (!data.cases.some(item => item.id === selectedId))
          setSelectedId(data.cases[0]?.id ?? '');
        setNotice('Practice workspace reloaded.');
      },
    );
  }

  async function startPractice() {
    await runAction(
      () => api<PracticeWorkspace>('POST', '/api/practice/start', {}),
      data => {
        setWorkspace(data);
        setSelectedId(data.cases[0]?.id ?? '');
        setNotice('Assigned practice examples are ready.');
      },
    );
  }

  async function saveTour(step: number, status: TourStatus) {
    await runAction(
      () => api<PracticeWorkspace>('PUT', '/api/practice/tour', {step, status}),
      data => setWorkspace(data),
    );
  }

  async function saveReview() {
    if (!selectedCase) return;
    await runAction(
      () =>
        api<PracticeCase>(
          'PATCH',
          `/api/practice/cases/${encodeURIComponent(selectedCase.id)}`,
          {
            version: selectedCase.version,
            note,
            nextAction,
            evidenceReviewed,
          },
        ),
      updated => {
        replaceCase(updated);
        setNotice('Review saved.');
      },
    );
  }

  async function calculate() {
    if (!selectedCase) return;
    await runAction(
      async () => {
        const saved = await api<PracticeCase>(
          'PATCH',
          `/api/practice/cases/${encodeURIComponent(selectedCase.id)}`,
          {
            version: selectedCase.version,
            note,
            nextAction,
            evidenceReviewed,
          },
        );
        replaceCase(saved);
        return api<PracticeCase>(
          'POST',
          `/api/practice/cases/${encodeURIComponent(saved.id)}/calculate`,
          {version: saved.version},
        );
      },
      updated => {
        replaceCase(updated);
        setNotice('Cited calculation updated.');
      },
    );
  }

  async function markReady() {
    if (!selectedCase) return;
    await runAction(
      async () => {
        const saved = await api<PracticeCase>(
          'PATCH',
          `/api/practice/cases/${encodeURIComponent(selectedCase.id)}`,
          {
            version: selectedCase.version,
            note,
            nextAction,
            evidenceReviewed,
          },
        );
        replaceCase(saved);
        return api<PracticeCase>(
          'POST',
          `/api/practice/cases/${encodeURIComponent(saved.id)}/ready`,
          {
            version: saved.version,
          },
        );
      },
      updated => {
        replaceCase(updated);
        setNotice(
          'Practice review marked ready. It was not filed or sent to an agency.',
        );
      },
    );
  }

  const tourStatus = workspace?.tour.status;
  const tourIsActive = tourStatus === 'active';

  if (loading) {
    return (
      <main className="mx-auto min-h-[100dvh] max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="sr-only">Private practice workspace</h1>
        <div
          aria-busy="true"
          aria-label="Loading practice workspace"
          className="grid gap-4"
        >
          <div className="h-10 w-1/2 animate-pulse rounded bg-muted" />
          <div className="h-28 rounded bg-muted" />
          <div className="h-64 rounded bg-muted" />
        </div>
      </main>
    );
  }

  if (!workspace) {
    return (
      <main className="mx-auto min-h-[100dvh] max-w-3xl px-4 py-10 sm:px-6">
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-semibold">
          Private practice workspace
        </h1>
        <p role="alert" className="mt-4 text-destructive">
          {error || 'The practice workspace could not be loaded.'}
        </p>
        <Button
          className="mt-5"
          onClick={() => void reload()}
          aria-disabled={busy}
        >
          Try again
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-[100dvh] max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Visitor workspace
          </p>
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-3xl font-semibold"
          >
            Private practice
          </h1>
          <p className="mt-2 max-w-3xl text-muted-foreground">
            Inspect assigned examples, review cited rules, and prepare a
            human-reviewed finding. This workspace never accesses agency
            records.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() =>
            void signOut().catch(reason => setError(errText(reason)))
          }
        >
          Sign out
        </Button>
      </header>

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-destructive/40 p-3 text-destructive"
        >
          {error}
        </div>
      )}
      {notice && (
        <p role="status" className="mt-3">
          {notice}
        </p>
      )}
      {notice.includes('Reload the current') && (
        <Button
          className="mt-2"
          variant="outline"
          onClick={() => void reload()}
          aria-disabled={busy}
        >
          Reload workspace
        </Button>
      )}

      <section
        aria-labelledby="tour-title"
        className="mt-6 rounded-lg border bg-muted/30 p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Guided walkthrough
            </p>
            <h2
              ref={tourHeadingRef}
              id="tour-title"
              tabIndex={-1}
              className="mt-1 text-xl font-semibold"
            >
              {tourIsActive && activeStep
                ? activeStep.title
                : tourStatus === 'complete'
                  ? 'Walkthrough complete'
                  : 'Explore the review workflow'}
            </h2>
            <p className="mt-2 max-w-3xl text-muted-foreground">
              {tourIsActive && activeStep
                ? activeStep.description
                : tourStatus === 'complete'
                  ? 'You can restart the walkthrough at any time.'
                  : tourStatus === 'skipped'
                    ? 'The walkthrough is paused. Resume whenever you want.'
                    : 'A short, optional tour explains each part of the practice workflow. You can move through it without changing a case.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {tourIsActive ? (
              <>
                <Button
                  variant="outline"
                  onClick={() =>
                    void saveTour(
                      Math.max(0, workspace.tour.step - 1),
                      'active',
                    )
                  }
                  aria-disabled={busy}
                >
                  Previous
                </Button>
                <Button
                  onClick={() =>
                    void saveTour(
                      Math.min(
                        workspace.steps.length - 1,
                        workspace.tour.step + 1,
                      ),
                      workspace.tour.step >= workspace.steps.length - 1
                        ? 'complete'
                        : 'active',
                    )
                  }
                  aria-disabled={busy}
                >
                  {workspace.tour.step >= workspace.steps.length - 1
                    ? 'Finish walkthrough'
                    : 'Continue'}
                </Button>
                <Button
                  variant="link"
                  onClick={() => void saveTour(workspace.tour.step, 'skipped')}
                  aria-disabled={busy}
                >
                  Skip tour
                </Button>
              </>
            ) : tourStatus === 'skipped' ? (
              <Button
                onClick={() => void saveTour(workspace.tour.step, 'active')}
                aria-disabled={busy}
              >
                Resume walkthrough
              </Button>
            ) : (
              <Button
                onClick={() => void saveTour(0, 'active')}
                aria-disabled={busy}
              >
                {tourStatus === 'complete'
                  ? 'Restart walkthrough'
                  : 'Start walkthrough'}
              </Button>
            )}
          </div>
        </div>
        <ol
          className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-5"
          aria-label="Walkthrough steps"
        >
          {workspace.steps.map((step, index) => (
            <li
              key={step.id}
              className={`rounded-md border p-3 ${tourIsActive && index === workspace.tour.step ? 'border-primary bg-background' : 'bg-background/60'}`}
            >
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Step {index + 1}
              </span>
              <p className="mt-1 text-sm font-medium">{step.title}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="cases-title" className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="cases-title" className="text-2xl font-semibold">
              Assigned examples
            </h2>
            <p className="mt-1 text-muted-foreground">
              Only your private, invented practice cases appear here. Do not
              enter real household information.
            </p>
          </div>
          <Button onClick={() => void startPractice()} aria-disabled={busy}>
            Start practice
          </Button>
        </div>

        {workspace.cases.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed p-6 sm:p-10">
            <h3 className="text-lg font-semibold">No examples started yet</h3>
            <p className="mt-2 max-w-2xl text-muted-foreground">
              Start practice to create your assigned examples. Nothing is
              created until you choose this action.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid min-w-0 gap-6 lg:grid-cols-[minmax(14rem,0.72fr)_minmax(0,2fr)]">
            <nav aria-label="Practice cases" className="min-w-0">
              <ul className="grid gap-2">
                {workspace.cases.map(item => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`min-h-14 w-full rounded-md border p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${selectedCase?.id === item.id ? 'border-primary bg-muted/50' : 'bg-background'}`}
                      aria-current={
                        selectedCase?.id === item.id ? 'true' : undefined
                      }
                      disabled={busy}
                      onClick={() => {
                        const dirty =
                          selectedCase &&
                          (note !== selectedCase.review.note ||
                            nextAction !== selectedCase.review.nextAction ||
                            evidenceReviewed !==
                              selectedCase.review.evidenceReviewed);
                        if (
                          !dirty ||
                          window.confirm(
                            'Leave this example without saving your changes?',
                          )
                        )
                          setSelectedId(item.id);
                      }}
                    >
                      <span className="block font-semibold">{item.title}</span>
                      <span className="mt-1 block text-sm text-muted-foreground">
                        {fmtM(item.sampleMonth)} ·{' '}
                        {item.ready ? 'Ready for review' : 'In progress'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </nav>
            {selectedCase && (
              <article className="min-w-0 space-y-6">
                <section className="rounded-lg border p-4 sm:p-6">
                  <p className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                    Example {selectedCase.templateId}
                  </p>
                  <h3 className="mt-1 break-words text-2xl font-semibold">
                    {selectedCase.title}
                  </h3>
                  <p className="mt-2 text-muted-foreground">
                    {selectedCase.summary}
                  </p>
                  <div className="mt-5 rounded-md bg-muted/40 p-4">
                    <h4 className="font-semibold">Review objective</h4>
                    <p className="mt-1">{selectedCase.objective}</p>
                  </div>
                  <div className="mt-5">
                    <h4 className="text-lg font-semibold">Evidence provided</h4>
                    <ul className="mt-3 grid gap-3">
                      {selectedCase.evidence.map((item, index) => (
                        <li
                          key={`${item.title}-${index}`}
                          className="min-w-0 rounded-md border p-4"
                        >
                          <h5 className="font-semibold">{item.title}</h5>
                          <p className="mt-1 break-words text-muted-foreground">
                            {item.text}
                          </p>
                        </li>
                      ))}
                    </ul>
                  </div>
                </section>

                <section
                  className="rounded-lg border p-4 sm:p-6"
                  aria-labelledby="calc-heading"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h4 id="calc-heading" className="text-xl font-semibold">
                        Policy calculation
                      </h4>
                      <p className="mt-1 text-sm text-muted-foreground">
                        Inspect the cited output; it supports, but does not
                        replace, review.
                      </p>
                    </div>
                    <Button
                      variant="outline"
                      onClick={() => void calculate()}
                      aria-disabled={busy}
                    >
                      Run calculation
                    </Button>
                  </div>
                  <p className="mt-4 rounded-md border-l-4 border-primary bg-muted/40 p-3 font-medium">
                    Budget-only calculation. This is not a complete eligibility
                    decision and does not trigger an automatic adverse action.
                  </p>
                  {selectedCase.calculation ? (
                    <div className="mt-4 min-w-0">
                      <p className="text-2xl font-semibold">
                        {money(selectedCase.calculation.allotmentCents)}
                      </p>
                      <p className="mt-1">{selectedCase.calculation.reason}</p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {selectedCase.calculation.scope}
                      </p>
                      <p className="mt-2 text-sm text-muted-foreground">
                        {selectedCase.calculation.proofCount} supporting items
                        considered
                      </p>
                      <h5 className="mt-5 font-semibold">Cited rules</h5>
                      {selectedCase.calculation.rules.length ? (
                        <ul className="mt-2 grid gap-2">
                          {selectedCase.calculation.rules.map(rule => (
                            <li
                              key={rule.id}
                              className="min-w-0 rounded-md border p-3"
                            >
                              <span className="block font-medium">
                                {rule.title}
                              </span>
                              <span className="mt-1 block break-words text-sm text-muted-foreground">
                                {rule.citation}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-muted-foreground">
                          No rule citations were returned for this calculation.
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="mt-4 text-muted-foreground">
                      Run the calculation to see its result and citations.
                    </p>
                  )}
                </section>

                <section className="rounded-lg border p-4 sm:p-6">
                  <h4 className="text-xl font-semibold">Your human review</h4>
                  <p className="mt-1 text-muted-foreground">
                    Record what the evidence supports and what should happen
                    next.
                  </p>
                  <div className="mt-4 grid gap-4">
                    <label
                      className="grid gap-2 font-medium"
                      htmlFor="practice-note"
                    >
                      Review note
                      <textarea
                        id="practice-note"
                        className="usa-textarea min-h-28 w-full"
                        value={note}
                        onChange={event =>
                          editReview({note: event.target.value})
                        }
                        maxLength={4000}
                      />
                    </label>
                    <label
                      className="grid gap-2 font-medium"
                      htmlFor="practice-next-action"
                    >
                      Next action
                      <textarea
                        id="practice-next-action"
                        className="usa-textarea min-h-24 w-full"
                        value={nextAction}
                        onChange={event =>
                          editReview({nextAction: event.target.value})
                        }
                        maxLength={2000}
                      />
                    </label>
                    <CheckRow
                      label="I reviewed the evidence provided"
                      checked={evidenceReviewed}
                      onChange={checked =>
                        editReview({evidenceReviewed: checked})
                      }
                    />
                    <div className="flex flex-wrap gap-3">
                      <Button
                        variant="outline"
                        onClick={() => void saveReview()}
                        aria-disabled={busy}
                      >
                        Save review
                      </Button>
                      <Button
                        onClick={() => void markReady()}
                        aria-disabled={busy || selectedCase.ready}
                      >
                        {selectedCase.ready
                          ? 'Marked ready'
                          : 'Mark practice review ready'}
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Ready means prepared for a human handoff in this practice
                      space only. It does not submit, file, approve, or send
                      anything to an agency.
                    </p>
                  </div>
                </section>
              </article>
            )}
          </div>
        )}
      </section>

      <section aria-labelledby="map-title" className="mt-10 border-t pt-6">
        <h2 id="map-title" className="text-2xl font-semibold">
          A broader view of QC Platform
        </h2>
        <p className="mt-2 max-w-3xl text-muted-foreground">
          These areas describe the wider product. Practice access is limited to
          the enabled actions above; this is not a menu into agency tools.
        </p>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workspace.components.map(component => (
            <li
              key={`${component.name}-${component.purpose}`}
              className="min-w-0 rounded-md border p-4"
            >
              <h3 className="font-semibold">{component.name}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {component.purpose}
              </p>
              <p className="mt-3 text-sm">
                <span className="font-semibold">Access:</span>{' '}
                {component.access}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
