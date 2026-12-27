// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Visitor-only onboarding, walkthrough and case practice using the isolated practice APIs.
 * @module components/app/practice_workspace
 * @remarks Data handled: example case evidence, visitor review notes and cited budget results.
 * Access: rendered only for server-verified practice sessions; every read and write is owned by the visitor on the server.
 */
import { useState } from "react";
import type {
  PracticeCase,
  PracticeWorkspace as Workspace,
} from "../../../shared/practice.js";
import { PageHead, Loading, ErrorBox } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";

type ReviewDraft = PracticeCase["review"];

const money = (cents: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);

export function PracticeWorkspace() {
  const { data, error, loading, setData } = useApi<Workspace>("/api/practice");
  const [selectedId, setSelectedId] = useState("");
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [status, setStatus] = useState("");

  const selected =
    data?.cases.find((item) => item.id === selectedId) ??
    data?.cases[0] ??
    null;
  const review = selected ? (drafts[selected.id] ?? selected.review) : null;
  const reviewChanged = Boolean(
    selected &&
    review &&
    (review.note !== selected.review.note ||
      review.nextAction !== selected.review.nextAction ||
      review.evidenceReviewed !== selected.review.evidenceReviewed),
  );
  const step = data?.steps[data.tour.step];

  const performWorkspace = async (
    action: () => Promise<Workspace>,
    success?: string,
  ) => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setStatus("");
    try {
      const next = await action();
      setData(next);
      if (!selectedId || !next.cases.some((item) => item.id === selectedId))
        setSelectedId(next.cases[0]?.id ?? "");
      if (success) setStatus(success);
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "The practice workspace could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  };

  const performCase = async (
    action: () => Promise<PracticeCase>,
    success: string,
    clearDraft = false,
  ) => {
    if (busy) return;
    setBusy(true);
    setActionError("");
    setStatus("");
    try {
      const updated = await action();
      setData((current) =>
        current
          ? {
              ...current,
              cases: current.cases.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : current,
      );
      if (clearDraft)
        setDrafts((current) => {
          const next = { ...current };
          delete next[updated.id];
          return next;
        });
      setStatus(success);
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "The practice case could not be updated.",
      );
    } finally {
      setBusy(false);
    }
  };

  const updateTour = (
    tourStep: number,
    tourStatus: "active" | "skipped" | "complete",
  ) =>
    performWorkspace(
      () =>
        api<Workspace>("PUT", "/api/practice/tour", {
          step: tourStep,
          status: tourStatus,
        }),
      tourStatus === "complete" ? "Walkthrough complete." : undefined,
    );

  const updateReview = (patch: Partial<ReviewDraft>) => {
    if (!selected || !review) return;
    setDrafts((current) => ({
      ...current,
      [selected.id]: { ...review, ...patch },
    }));
  };

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return <Loading />;

  return (
    <>
      <PageHead
        title="Practice workspace"
        sub="Explore the QC Platform with isolated example cases. Do not enter real household information."
      />

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-md border border-destructive p-3 text-sm"
        >
          {actionError}
        </p>
      )}
      {status && (
        <p
          role="status"
          aria-live="polite"
          className="mb-4 rounded-md border border-border p-3 text-sm"
        >
          {status}
        </p>
      )}

      <section
        aria-labelledby="practice-walkthrough-title"
        className="mb-6 rounded-xl border border-border bg-card p-4 sm:p-6"
      >
        {data.tour.status === "complete" ? (
          <>
            <h2
              id="practice-walkthrough-title"
              className="text-xl font-semibold"
            >
              Walkthrough complete
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Your practice cases and saved notes remain available.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-4 min-h-11"
              disabled={busy}
              onClick={() => void updateTour(0, "active")}
            >
              Start walkthrough again
            </Button>
          </>
        ) : data.tour.status === "skipped" ? (
          <>
            <h2
              id="practice-walkthrough-title"
              className="text-xl font-semibold"
            >
              Walkthrough paused
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Resume at {step?.title ?? "your last saved step"}.
            </p>
            <Button
              type="button"
              className="mt-4 min-h-11"
              disabled={busy}
              onClick={() => void updateTour(data.tour.step, "active")}
            >
              Resume walkthrough
            </Button>
          </>
        ) : data.tour.status === "active" && step ? (
          <>
            <p className="text-sm font-medium text-muted-foreground">
              Walkthrough step {data.tour.step + 1} of {data.steps.length}
            </p>
            <h2
              id="practice-walkthrough-title"
              className="mt-1 text-xl font-semibold"
            >
              {step.title}
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6">
              {step.description}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {data.tour.step < data.steps.length - 1 ? (
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void updateTour(data.tour.step + 1, "active")}
                >
                  Continue
                </Button>
              ) : (
                <Button
                  type="button"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void updateTour(data.tour.step, "complete")}
                >
                  Finish walkthrough
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => void updateTour(data.tour.step, "skipped")}
              >
                Skip tour
              </Button>
            </div>
          </>
        ) : (
          <>
            <h2
              id="practice-walkthrough-title"
              className="text-xl font-semibold"
            >
              Start a guided walkthrough
            </h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
              Review evidence, inspect policy calculations, record your own
              findings, and prepare a practice handoff. Progress saves as you
              go.
            </p>
            <Button
              type="button"
              className="mt-4 min-h-11"
              disabled={busy}
              onClick={() => void updateTour(0, "active")}
            >
              Start walkthrough
            </Button>
          </>
        )}
      </section>

      {data.cases.length === 0 ? (
        <section className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <h2 className="text-xl font-semibold">No examples started yet</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
            Start practice to copy the reviewed examples into your private
            workspace. Starting the examples does not submit, approve, or send
            anything to an agency.
          </p>
          <Button
            type="button"
            className="mt-4 min-h-11"
            disabled={busy}
            onClick={() =>
              void performWorkspace(
                () => api<Workspace>("POST", "/api/practice/start", {}),
                "Practice cases are ready.",
              )
            }
          >
            Start practice
          </Button>
        </section>
      ) : (
        <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(15rem,0.8fr)_minmax(0,1.8fr)]">
          <nav
            aria-label="Practice cases"
            className="min-w-0 rounded-xl border border-border bg-card p-4"
          >
            <h2 className="mb-3 text-lg font-semibold">Practice cases</h2>
            <ul className="grid gap-2">
              {data.cases.map((item) => (
                <li key={item.id}>
                  <Button
                    type="button"
                    variant={selected?.id === item.id ? "default" : "outline"}
                    aria-pressed={selected?.id === item.id}
                    className="min-h-11 w-full justify-start whitespace-normal text-left"
                    onClick={() => {
                      setSelectedId(item.id);
                      setActionError("");
                      setStatus("");
                    }}
                  >
                    {item.title}
                  </Button>
                </li>
              ))}
            </ul>
          </nav>

          {selected && review ? (
            <article
              aria-labelledby="practice-case-title"
              className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-6"
            >
              <p className="text-sm text-muted-foreground">
                Sample month: {selected.sampleMonth}
              </p>
              <h2
                id="practice-case-title"
                className="mt-1 text-2xl font-semibold"
              >
                {selected.title}
              </h2>
              <p className="mt-3 leading-6">{selected.summary}</p>
              <p className="mt-3 rounded-md bg-muted/50 p-3 text-sm leading-6">
                {selected.objective}
              </p>

              <section
                aria-labelledby="practice-evidence-title"
                className="mt-6"
              >
                <h3
                  id="practice-evidence-title"
                  className="text-lg font-semibold"
                >
                  Evidence provided
                </h3>
                <ul className="mt-2 grid gap-3">
                  {selected.evidence.map((item) => (
                    <li
                      key={item.title}
                      className="rounded-md border border-border p-3"
                    >
                      <h4 className="font-medium">{item.title}</h4>
                      <p className="mt-1 text-sm leading-6">{item.text}</p>
                    </li>
                  ))}
                </ul>
              </section>

              <section
                aria-labelledby="practice-calculation-title"
                className="mt-6"
              >
                <h3
                  id="practice-calculation-title"
                  className="text-lg font-semibold"
                >
                  Reported-budget calculation
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  A budget calculation is not a complete eligibility decision.
                  Review the evidence and cited rules yourself.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 min-h-11"
                  disabled={busy}
                  onClick={() =>
                    void performCase(
                      () =>
                        api<PracticeCase>(
                          "POST",
                          `/api/practice/cases/${selected.id}/calculate`,
                          { version: selected.version },
                        ),
                      "Calculation saved.",
                    )
                  }
                >
                  Run calculation
                </Button>
                {selected.calculation && (
                  <div className="mt-4 rounded-md border border-border p-4">
                    <p className="font-semibold">
                      Reported budget:{" "}
                      {money(selected.calculation.allotmentCents)}
                    </p>
                    <p className="mt-2 text-sm leading-6">
                      {selected.calculation.reason}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {selected.calculation.scope}
                    </p>
                    <h4 className="mt-4 font-semibold">Cited rules</h4>
                    {selected.calculation.rules.length > 0 ? (
                      <ul className="mt-2 grid gap-2">
                        {selected.calculation.rules.map((rule) => (
                          <li key={rule.id} className="text-sm leading-6">
                            <span className="font-medium">{rule.title}</span>
                            {" — "}
                            {rule.citation}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-2 text-sm">
                        This result did not rely on a cited policy rule.
                      </p>
                    )}
                  </div>
                )}
              </section>

              <section aria-labelledby="practice-review-title" className="mt-6">
                <h3
                  id="practice-review-title"
                  className="text-lg font-semibold"
                >
                  Record your review
                </h3>
                <div className="mt-3 grid gap-4">
                  <div className="grid gap-1.5">
                    <label
                      htmlFor="practice-review-note"
                      className="font-medium"
                    >
                      Review note
                    </label>
                    <textarea
                      id="practice-review-note"
                      className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      maxLength={5000}
                      value={review.note}
                      onChange={(event) =>
                        updateReview({ note: event.target.value })
                      }
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <label
                      htmlFor="practice-next-action"
                      className="font-medium"
                    >
                      Next action
                    </label>
                    <textarea
                      id="practice-next-action"
                      className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      maxLength={2000}
                      value={review.nextAction}
                      onChange={(event) =>
                        updateReview({ nextAction: event.target.value })
                      }
                    />
                  </div>
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={review.evidenceReviewed}
                      onChange={(event) =>
                        updateReview({ evidenceReviewed: event.target.checked })
                      }
                    />
                    I reviewed the evidence provided
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() =>
                        void performCase(
                          () =>
                            api<PracticeCase>(
                              "PATCH",
                              `/api/practice/cases/${selected.id}`,
                              {
                                version: selected.version,
                                ...review,
                              },
                            ),
                          "Review saved.",
                          true,
                        )
                      }
                    >
                      Save review
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy || selected.ready || reviewChanged}
                      onClick={() =>
                        void performCase(
                          () =>
                            api<PracticeCase>(
                              "POST",
                              `/api/practice/cases/${selected.id}/ready`,
                              { version: selected.version },
                            ),
                          "Practice review marked ready.",
                        )
                      }
                    >
                      {selected.ready
                        ? "Marked ready"
                        : "Mark practice review ready"}
                    </Button>
                  </div>
                </div>
              </section>
            </article>
          ) : (
            <p className="rounded-xl border border-border bg-card p-4">
              Choose a practice case to review.
            </p>
          )}
        </div>
      )}
    </>
  );
}
