// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Policy chat screen: a threaded conversation with follow-up questions, sources first and checked answer text progressively after filing, numbered citations that open the quoted source beside the chat, an optional case in view, uncovered question parts, refusal on answer-service failure, dropped-stream handling, shared sign-in handling, and recorded feedback.
 * @module pages/policy_chat
 * @remarks
 * Data handled: Free-text questions and the answers to them; the page warns not to enter a Social Security number and says it is removed before the question is stored. When a case is chosen, only dollar amounts and codes for that case are shown.
 * Access: Any signed-in user; case questions need access to the case; the administrator can turn the feature off.
 */
import { safely } from "@/lib/safely";
import { useEffect, useRef, useState } from "react";
import { api, errText, fmtD, type Case } from "@/lib/api";
import { askPolicyStream as askStream } from "@/lib/policy_stream";
import type { PolicyPassage as Passage } from "@/lib/policy_events";
import { useApi } from "@/lib/hooks";
import { PageHead, Banner, Chip, Loading } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import "./policy_chat.css";

interface Computed {
  id: string;
  label: string;
  value: string;
}
interface Turn {
  key: string;
  id?: string;
  question: string;
  rulesInForceOn?: string;
  answer?: string | null;
  mode?: string;
  provider?: string;
  modelRejected?: string;
  /** Parts of the question no rule, source or manual passage covers (X-19.12). */
  notCoveredBySources?: string[];
  passages?: Passage[];
  computed?: Computed[];
  auditHead?: string;
  decision?: string | null;
  state: "waiting" | "sources" | "done" | "failed";
  problem?: string;
}
interface ThreadRow {
  id: string;
  title: string;
  lastAt?: string | null;
  startedAt: string;
}
interface Thread {
  id: string;
  caseId?: string | null;
  exchanges: (Omit<Turn, "key" | "state" | "id"> & { id: string })[];
}
const SUGGESTIONS = [
  "Which source supports this rule?",
  "Explain this rule in plain language.",
  "How is this case figure calculated?",
];
const DECISIONS: { key: "used" | "not_useful" | "wrong"; label: string }[] = [
  { key: "used", label: "Used it" },
  { key: "not_useful", label: "Not useful" },
  { key: "wrong", label: "Wrong" },
];

/** One cited source as a numbered chip; it opens the whole quote in the side panel. */
function SourceChip({
  n,
  p,
  open,
}: {
  n: number;
  p: Passage;
  open: (p: Passage) => void;
}) {
  return (
    <Button
      type="button"
      variant="plain"
      size="none"
      onClick={() => open(p)}
      title={p.label}
      aria-label={`Source ${n}: ${p.label.split(" - ")[0]}`}
      className="pc-source-chip inline-flex max-w-full items-center gap-2 rounded-full border px-3 py-1 text-left text-sm focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span className="pc-source-number grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs font-bold">
        {n}
      </span>
      <span className="pc-source-label">{p.label.split(" - ")[0]}</span>
    </Button>
  );
}

function Message({
  t,
  caseId,
  open,
  decide,
  onCopy,
}: {
  t: Turn;
  caseId?: string;
  open: (p: Passage) => void;
  decide: (t: Turn, d: "used" | "not_useful" | "wrong") => void;
  onCopy: (t: Turn) => void;
}) {
  const hasSources = !!t.passages?.length;
  return (
    <article className="pc-turn">
      <div className="pc-user-line">
        <p className="pc-user-message whitespace-pre-wrap">{t.question}</p>
      </div>
      <div className="pc-assistant" aria-live="polite">
        <div className="pc-assistant-head">
          <span className="pc-assistant-mark" aria-hidden="true">
            PC
          </span>
          <span className="pc-assistant-name">Policy assistant</span>
          {(t.state === "waiting" || t.state === "sources") && (
            <span className="pc-live-label">
              <span className="pc-live-dot" aria-hidden="true" />
              {t.state === "waiting"
                ? "Finding rules and sources"
                : "Preparing a checked answer"}
            </span>
          )}
        </div>
        {t.rulesInForceOn && (
          <p className="pc-policy-date">
            Policy date{" "}
            <time dateTime={t.rulesInForceOn}>{t.rulesInForceOn}</time>
          </p>
        )}
        {t.state === "waiting" && (
          <div
            className="pc-waiting flex items-center gap-2 text-sm"
            role="status"
          >
            <span
              className="h-2 w-2 animate-pulse rounded-full bg-primary"
              aria-hidden="true"
            />
            Looking through the rules and sources…
          </div>
        )}
        {t.state === "failed" && (
          <Banner tone="bad">
            {t.problem?.length
              ? t.problem
              : "The question could not be answered. Try again."}
          </Banner>
        )}
        {(t.state === "sources" || t.state === "done") && (
          <>
            {t.computed && t.computed.length > 0 && (
              <section
                className="pc-engine-results mb-3"
                aria-label="Deterministic results from QC's rules engine"
              >
                <h3 className="pc-engine-results-title">
                  QC rules-engine results
                </h3>
                <p className="pc-engine-results-note">
                  These values come from the deterministic rules engine. The
                  language assistant does not calculate or change them.
                </p>
                <details className="pc-engine-values">
                  <summary>
                    Calculation details
                    <span>{t.computed.length} values</span>
                  </summary>
                  <dl className="grid gap-2 sm:grid-cols-2">
                    {t.computed.map((c) => (
                      <div key={c.id} className="pc-computed rounded-lg border">
                        <dt className="text-xs text-muted-foreground">
                          {c.label}
                        </dt>
                        <dd className="font-bold">{c.value}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </section>
            )}
            {t.state === "sources" && (
              <p
                className="pc-writing-status mb-2 text-sm text-muted-foreground"
                role="status"
              >
                {t.answer
                  ? "Checked answer saved. Showing it…"
                  : `Found ${t.passages?.length ?? 0} ${t.passages?.length === 1 ? "source" : "sources"}. Checking the answer before showing it…`}
              </p>
            )}
            {hasSources && (
              <div
                className="pc-source-area"
                role="group"
                aria-label="Verified sources"
              >
                <p className="pc-source-heading">Verified sources</p>
                <div className="flex flex-wrap gap-2">
                  {t.passages!.map((p, i) => (
                    <SourceChip key={p.id} n={i + 1} p={p} open={open} />
                  ))}
                </div>
              </div>
            )}
            {t.answer && (
              <p className="pc-answer mb-3 whitespace-pre-wrap" aria-live="off">
                {t.answer}
              </p>
            )}
            {t.state === "done" && t.mode === "no_answer" && (
              <p className="pc-advisory mb-3 text-sm">
                The answer service failed, so no answer is shown. Try again
                later, or ask your supervisor.
              </p>
            )}
            {t.state === "done" &&
              t.mode !== "no_answer" &&
              !t.answer &&
              !hasSources &&
              !t.computed?.length && (
                <p className="pc-advisory mb-3 text-sm">
                  No stored rule or source covers this question, so nothing was
                  answered. Try other words, or ask your supervisor.
                </p>
              )}
            {t.state === "done" &&
              !t.answer &&
              t.provider !== "rules-engine" &&
              (hasSources || !!t.computed?.length) && (
                <p className="pc-advisory mb-3 text-sm">
                  {t.modelRejected
                    ? "The drafted answer did not pass the checks, so only the sources are shown."
                    : "Here is what the rules and sources say. No summary was written."}
                </p>
              )}
            {t.state === "done" && (
              <p className="sr-only" role="status" aria-live="polite">
                {t.mode === "model"
                  ? "The answer passed source and number checks and was saved for review. A person makes any case decision."
                  : t.provider === "rules-engine"
                    ? "The deterministic rules advisory is ready for human review. It is not an eligibility decision."
                    : t.mode === "no_answer"
                      ? "The answer service failed. No answer was shown."
                      : "Cited sources are available. No summary was written."}
              </p>
            )}
            {t.state === "done" && t.provider === "rules-engine" && caseId && (
              <p className="pc-advisory mb-3 text-sm">
                {t.computed?.some((f) =>
                  f.id.endsWith(":eligibility-result"),
                ) ? (
                  <a
                    className="underline"
                    href={`#/case/${caseId}?eligibility=${t.id}`}
                  >
                    Replay this calculation on the case
                  </a>
                ) : (
                  <a className="underline" href={`#/case/${caseId}`}>
                    Open the case to review inputs
                  </a>
                )}
              </p>
            )}
            {t.state === "done" && !!t.notCoveredBySources?.length && (
              <p className="pc-advisory mb-3 text-sm">
                No stored rule or source covers this part of your question:{" "}
                {(t.notCoveredBySources ?? []).map((u) => `"${u}"`).join(", ")}.
                Ask your supervisor about it.
              </p>
            )}
            {t.state === "done" && (
              <div className="pc-answer-meta flex flex-wrap items-center gap-2 text-sm">
                <Chip tone={t.mode === "model" ? "info" : "neutral"}>
                  {t.mode === "model"
                    ? "Drafted by the policy assistant. Check the sources."
                    : t.mode === "no_answer"
                      ? "No answer"
                      : t.provider === "rules-engine"
                        ? "Advisory only"
                        : "Sources only"}
                </Chip>
                <span className="text-muted-foreground">Was this right?</span>
                {DECISIONS.map((d) => (
                  <Button
                    key={d.key}
                    size="sm"
                    variant={t.decision === d.key ? "default" : "outline"}
                    aria-pressed={t.decision === d.key}
                    onClick={() => decide(t, d.key)}
                  >
                    {d.label}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onCopy(t)}
                  aria-label="Copy answer and citations"
                >
                  Copy
                </Button>
              </div>
            )}
            {t.state === "done" && t.auditHead && (
              <div className="pc-audit mt-2">
                <p>
                  Saved in the audit log (entry{" "}
                  <span className="mono">{t.auditHead.slice(0, 12)}</span>).
                  Advice only: a person decides.
                </p>
                <details>
                  <summary>Audit entry details</summary>
                  <code>{t.auditHead}</code>
                </details>
              </div>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** Ask about policy. A conversation, not a form: follow-ups are read in context, every answer shows its sources, and the eligibility rules do the calculating. */
export default function PolicyChat({
  embedded = false,
  contextCaseId,
  sectionContext,
}: {
  embedded?: boolean;
  contextCaseId?: string;
  sectionContext?: { section: string; title: string };
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [threadId, setThreadId] = useState<string | undefined>();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [caseId, setCaseId] = useState(contextCaseId ?? "");
  const [policyDate, setPolicyDate] = useState("");
  const [src, setSrc] = useState<Passage | null>(null);
  const [showList, setShowList] = useState(false);
  const [showLatest, setShowLatest] = useState(false);
  const [llmTarget, setLlmTarget] = useState<boolean | null>(null);
  const [llmReason, setLlmReason] = useState("");
  const [savingLlm, setSavingLlm] = useState(false);
  const status = useApi<{
    enabled: boolean;
    provider?: string;
    modelConfigured?: boolean;
    llmEnabled: boolean;
    canManageLlm: boolean;
  }>("/api/policy-chat/status");
  const threads = useApi<ThreadRow[]>("/api/policy-chat/threads", [
    threadId,
    turns.length,
  ]);
  const cases = useApi<Case[]>("/api/cases");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (embedded) {
      if (followLatest.current && transcript.current)
        transcript.current.scrollTop = transcript.current.scrollHeight;
    } else if (followLatest.current) {
      end.current?.scrollIntoView({ behavior: "auto", block: "end" });
    }
  }, [turns, embedded]);
  useEffect(() => {
    if (!embedded) return;
    const el = transcript.current;
    if (!el) return;
    const onScroll = () => {
      const atLatest = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
      followLatest.current = atLatest;
      setShowLatest(!atLatest);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [embedded]);
  useEffect(() => {
    const el = box.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 200) + "px";
    }
  }, [q]);
  const off = status.data?.enabled === false;
  const prefix = sectionContext
    ? `About section ${sectionContext.section} ${sectionContext.title}: `
    : "";
  const maxQuestion = Math.max(0, 1000 - prefix.length);
  const patch = (key: string, p: Partial<Turn>) =>
    setTurns((all) => all.map((t) => (t.key === key ? { ...t, ...p } : t)));
  const saveLlmSwitch = async () => {
    if (llmTarget === null || llmTarget === status.data?.llmEnabled) return;
    if (llmReason.trim().length < 5) {
      toast.error("Give a reason of at least five characters.");
      return;
    }
    setSavingLlm(true);
    try {
      await api("POST", "/api/llm/switch", {
        enabled: llmTarget,
        reason: llmReason.trim(),
      });
      setLlmTarget(null);
      setLlmReason("");
      await status.reload();
      toast.success(
        llmTarget ? "LLM assistance enabled." : "LLM assistance turned off.",
      );
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setSavingLlm(false);
    }
  };

  const send = async (text = q, eligibility = false) => {
    const question = text.trim();
    if (
      question.length < 3 ||
      question.length > maxQuestion ||
      busy ||
      off ||
      request.current
    )
      return;
    const controller = new AbortController();
    request.current = controller;
    const key = crypto.randomUUID();
    followLatest.current = true;
    setShowLatest(false);
    setQ("");
    setBusy(true);
    setTurns((all) => [...all, { key, question, state: "waiting" }]);
    // The stream ends with an answer or a problem. One that closes before either (a dropped connection) is a failed turn, not one left "writing" forever.
    let ended = false;
    try {
      await askStream(
        {
          question: prefix + question,
          ...(threadId ? { threadId } : caseId ? { caseId } : {}),
          ...(!caseId && policyDate ? { rulesInForceOn: policyDate } : {}),
          ...(eligibility ? { intent: "eligibility_advisory" } : {}),
        },
        (event, d) => {
          if (ended || controller.signal.aborted) return;
          if (event === "answer" || event === "problem") ended = true;
          if (event === "sources")
            patch(key, {
              state: "sources",
              passages: d.passages,
              computed: d.computed,
              rulesInForceOn: d.rulesInForceOn,
            });
          else if (event === "answer_delta" && typeof d.text === "string")
            setTurns((all) =>
              all.map((t) =>
                t.key === key
                  ? {
                      ...t,
                      state: "sources",
                      answer: (t.answer ?? "") + d.text,
                    }
                  : t,
              ),
            );
          else if (event === "answer") {
            setThreadId(d.threadId);
            patch(key, {
              state: "done",
              id: d.id,
              answer: d.answer,
              mode: d.mode,
              provider: d.provider,
              modelRejected: d.modelRejected,
              notCoveredBySources: d.notCoveredBySources,
              passages: d.passages,
              computed: d.computed,
              auditHead: d.auditHead,
              rulesInForceOn: d.rulesInForceOn,
            });
          } else if (event === "problem")
            patch(key, {
              state: "failed",
              passages: undefined,
              computed: undefined,
              problem: d.message,
            });
        },
        controller.signal,
      );
      if (!ended)
        patch(key, {
          state: "failed",
          passages: undefined,
          computed: undefined,
          problem:
            "The answer stopped before it was finished. Ask the question again.",
        });
    } catch (e) {
      patch(key, {
        state: "failed",
        passages: undefined,
        computed: undefined,
        problem: controller.signal.aborted
          ? "Stopped receiving. The server may still record the question."
          : e instanceof TypeError
            ? "The question did not reach the server. Check your connection and ask again."
            : errText(e),
      });
    }
    request.current = null;
    setBusy(false);
    box.current?.focus();
  };
  const decide = async (t: Turn, d: "used" | "not_useful" | "wrong") => {
    if (!t.id) return;
    try {
      await api("POST", `/api/policy-chat/exchanges/${t.id}/decision`, {
        decision: d,
      });
      patch(t.key, { decision: d });
      toast.success("Your decision is recorded");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const copy = async (t: Turn) => {
    const text = [
      t.answer,
      t.rulesInForceOn ? `Policy date: ${t.rulesInForceOn}` : null,
      ...(t.computed ?? []).map((c) => `${c.label}: ${c.value}`),
      ...(t.passages ?? []).map(
        (p, i) => `[${i + 1}] ${p.citation ?? p.label}`,
      ),
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Your browser blocked copying. Select the text and copy it.");
    }
  };
  const fresh = () => {
    if (busy) return;
    setTurns([]);
    setThreadId(undefined);
    setPolicyDate("");
    setQ("");
    setShowList(false);
    followLatest.current = true;
    setShowLatest(false);
    box.current?.focus();
  };
  const openThread = async (id: string) => {
    if (busy) return;
    try {
      const t = await api<Thread>("GET", `/api/policy-chat/threads/${id}`);
      if (contextCaseId && t.caseId !== contextCaseId) {
        toast.error("This conversation is not about the case in view.");
        return;
      }
      setThreadId(t.id);
      setCaseId(t.caseId ?? "");
      setPolicyDate(t.caseId ? "" : (t.exchanges.at(-1)?.rulesInForceOn ?? ""));
      setShowList(false);
      followLatest.current = true;
      setShowLatest(false);
      setTurns(
        t.exchanges.map((x) => ({
          key: x.id,
          id: x.id,
          question: x.question,
          rulesInForceOn: x.rulesInForceOn,
          answer: x.answer,
          mode: x.mode,
          provider: x.provider,
          notCoveredBySources: x.notCoveredBySources,
          passages: x.passages,
          computed: x.computed,
          auditHead: x.auditHead,
          decision: x.decision,
          state: "done" as const,
        })),
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const caseList = cases.data ?? [];
  const assistanceStatus = status.data
    ? !status.data.modelConfigured
      ? "Rules only"
      : status.data.llmEnabled
        ? "Language help on"
        : "Language help off"
    : "Checking settings";
  const jumpToLatest = () => {
    followLatest.current = true;
    setShowLatest(false);
    const el = transcript.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  };

  return (
    <div className={`pc-chat ${embedded ? "pc-embedded" : "pc-standalone"}`}>
      {!embedded && (
        <PageHead
          title="Policy chat"
          sub="Ask what the rules say. Every answer shows its sources, and the existing eligibility rules do all the calculating."
        />
      )}
      {off && (
        <div className="mb-4">
          <Banner tone="warn">
            The policy chat is turned off by an agency administrator.
          </Banner>
        </div>
      )}
      {status.data && (
        <details className="pc-admin-settings mb-3">
          <summary className="pc-assistance-summary">
            <span>Assistant settings</span>
            <span className="pc-assistance-mode">{assistanceStatus}</span>
          </summary>
          <div className="pc-assistance-body">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="llm-assistance-title" className="font-semibold">
                  Language-model assistance
                </h2>
                <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                  The rules engine handles eligibility and calculations. If a
                  provider is configured, a model can explain cited results; it
                  cannot decide eligibility or change a case.
                </p>
              </div>
              {status.data.canManageLlm ? (
                <div className="flex items-center gap-3">
                  <Label htmlFor="llm-assistance-switch">
                    Use language-model assistance
                  </Label>
                  <Switch
                    id="llm-assistance-switch"
                    aria-label="Use language-model assistance with rule-engine results"
                    checked={llmTarget ?? status.data.llmEnabled}
                    disabled={savingLlm}
                    onCheckedChange={setLlmTarget}
                  />
                  <span className="text-sm" aria-live="polite">
                    {(llmTarget ?? status.data.llmEnabled) ? "On" : "Off"}
                  </span>
                </div>
              ) : (
                <Chip
                  tone={
                    status.data.modelConfigured && status.data.llmEnabled
                      ? "ok"
                      : "neutral"
                  }
                >
                  {!status.data.modelConfigured
                    ? "Rules only"
                    : status.data.llmEnabled
                      ? "On"
                      : "Off"}
                </Chip>
              )}
            </div>
            {!status.data.modelConfigured && (
              <p className="mt-2 text-sm" role="status">
                This workspace uses rules and cited sources only. A
                language-model explanation is not available until a provider is
                configured.
              </p>
            )}
            {llmTarget !== null && llmTarget !== status.data.llmEnabled && (
              <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                <div>
                  <Label htmlFor="llm-switch-reason">
                    Reason for this change
                  </Label>
                  <Input
                    id="llm-switch-reason"
                    value={llmReason}
                    maxLength={300}
                    onChange={(e) => setLlmReason(e.target.value)}
                    autoComplete="off"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() => void saveLlmSwitch()}
                  disabled={savingLlm || llmReason.trim().length < 5}
                >
                  {savingLlm ? "Saving…" : "Save setting"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLlmTarget(null);
                    setLlmReason("");
                  }}
                  disabled={savingLlm}
                >
                  Keep current setting
                </Button>
              </div>
            )}
          </div>
        </details>
      )}
      <div
        className={
          embedded
            ? "pc-workspace grid min-w-0 gap-3"
            : "pc-workspace grid gap-6 lg:grid-cols-[16rem_1fr]"
        }
      >
        <aside
          aria-label="Your conversations"
          className={`pc-thread-list ${showList ? "block" : "hidden"} ${embedded ? "" : "lg:block"}`}
        >
          <Button
            className="mb-3 w-full"
            variant="outline"
            onClick={fresh}
            disabled={busy}
          >
            New chat
          </Button>
          {threads.loading ? (
            <Loading />
          ) : !threads.data?.length ? (
            <p className="text-sm text-muted-foreground">
              Your conversations will show here.
            </p>
          ) : (
            <ul className="pc-thread-items max-h-[60vh] divide-y overflow-auto rounded-lg border">
              {threads.data.map((t) => (
                <li key={t.id}>
                  <Button
                    type="button"
                    variant="plain"
                    size="none"
                    onClick={() => void openThread(t.id)}
                    disabled={busy}
                    aria-current={t.id === threadId ? "true" : undefined}
                    className={`block w-full px-3 py-2 text-left text-sm hover:bg-muted ${t.id === threadId ? "bg-muted font-bold" : ""}`}
                  >
                    <span className="line-clamp-2">{t.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {fmtD(t.lastAt ?? t.startedAt)}
                    </span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </aside>
        <section aria-label="Conversation" className="pc-conversation min-w-0">
          {(!!threads.data?.length || !!threadId) && (
            <Button
              className={`pc-list-toggle ${embedded ? "mb-2" : "mb-3 lg:hidden"}`}
              variant={embedded ? "ghost" : "outline"}
              size="sm"
              onClick={() => setShowList((v) => !v)}
            >
              {showList ? "Hide conversations" : "Your conversations"}
            </Button>
          )}
          {embedded && showLatest && (
            <div className="pc-latest-action">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={jumpToLatest}
                aria-label="Jump to the latest response"
              >
                Latest response
              </Button>
            </div>
          )}
          <div
            ref={transcript}
            className={
              embedded
                ? "pc-transcript overflow-y-auto overscroll-contain pr-1"
                : "pc-transcript"
            }
            role="log"
            aria-label="Policy conversation"
            aria-live="polite"
            aria-relevant="additions text"
          >
            {!turns.length ? (
              <div
                className={`pc-welcome mb-6 ${embedded ? "pc-embedded-welcome" : ""}`}
              >
                <p className="pc-eyebrow mb-3">
                  Policy, with its sources in view
                </p>
                <h2 className="mb-2 font-bold">
                  What do you need to understand?
                </h2>
                <p className="mb-4 text-muted-foreground">
                  Ask in your own words. You can pick a case below to ask with
                  its figures in view.
                </p>
                <div className="pc-suggestions">
                  {SUGGESTIONS.map((s) => (
                    <Button
                      key={s}
                      variant={embedded ? "ghost" : "outline"}
                      size="sm"
                      disabled={off || busy || s.length > maxQuestion}
                      onClick={() => void send(s)}
                    >
                      {s}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              turns.map((t) => (
                <Message
                  key={t.key}
                  t={t}
                  caseId={caseId || undefined}
                  open={setSrc}
                  decide={safely(decide)}
                  onCopy={safely(copy)}
                />
              ))
            )}
            <div ref={end} />
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="pc-composer sticky bottom-0 -mx-1 border-t px-1 pb-3 pt-3"
          >
            <div className="pc-composer-box">
              <Label htmlFor="chat-q" className="sr-only">
                Your question
              </Label>
              <div className="pc-composer-input-row">
                <Textarea
                  id="chat-q"
                  ref={box}
                  rows={1}
                  maxLength={maxQuestion}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  disabled={off}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                  placeholder={
                    turns.length
                      ? "Ask a follow-up"
                      : "Ask about a rule, a deduction, or a case"
                  }
                  className="pc-question-input block max-h-52 w-full resize-none bg-transparent"
                />
                {busy ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="pc-stop-button"
                    onClick={() => request.current?.abort()}
                  >
                    Stop
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    className="pc-send-button"
                    disabled={
                      q.trim().length < 3 ||
                      q.trim().length > maxQuestion ||
                      maxQuestion < 3 ||
                      off
                    }
                  >
                    Ask
                  </Button>
                )}
              </div>
              <div className="pc-composer-tools">
                {caseId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={off || busy}
                    onClick={() =>
                      void send(
                        "Calculate advisory SNAP eligibility for this case",
                        true,
                      )
                    }
                  >
                    Calculate SNAP eligibility
                  </Button>
                )}
                <details className="pc-composer-context">
                  <summary>
                    {caseId
                      ? "Case context selected"
                      : "Add case or policy date"}
                  </summary>
                  <div className="pc-composer-context-body">
                    <div className="flex items-center gap-2 text-sm">
                      <Label
                        htmlFor="chat-case"
                        className="text-muted-foreground"
                      >
                        About case
                      </Label>
                      <Select
                        value={caseId}
                        onValueChange={setCaseId}
                        disabled={!!threadId || off || busy || !!contextCaseId}
                      >
                        <SelectTrigger
                          id="chat-case"
                          className="pc-case-select mt-0 sm:max-w-48"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="">None</SelectItem>
                          {caseList.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.reviewNo}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {!caseId && (
                      <div className="pc-date-control">
                        <Label htmlFor="chat-policy-date">Policy as of</Label>
                        <Input
                          id="chat-policy-date"
                          type="date"
                          value={policyDate}
                          onChange={(e) => setPolicyDate(e.target.value)}
                          disabled={off || busy}
                          aria-describedby="chat-policy-date-help"
                        />
                        <span id="chat-policy-date-help">
                          Today if left blank
                        </span>
                      </div>
                    )}
                  </div>
                </details>
              </div>
            </div>
            <p className="pc-composer-note mt-2 text-xs text-muted-foreground">
              Enter sends; Shift+Enter adds a line. Do not enter an SSN;
              SSN-like numbers are removed before use or saving. Answers are
              advice only and never change a case.
              {embedded
                ? " The reading section is context; case questions use the sample month."
                : ""}
            </p>
          </form>
        </section>
      </div>
      <Sheet open={!!src} onOpenChange={(o) => !o && setSrc(null)}>
        <SheetContent className="w-full overflow-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>{src?.label.split(" - ")[0]}</SheetTitle>
            <SheetDescription>{src?.citation}</SheetDescription>
          </SheetHeader>
          <div className="pc-source-sheet px-4 pb-6">
            <dl className="pc-authority-details">
              <dt>Evidence type</dt>
              <dd>
                {src?.authority?.kind === "rule"
                  ? "Rule selected by the engine"
                  : src?.authority?.kind === "manual"
                    ? `Manual edition ${src.authority.edition}`
                    : "Reference text"}
              </dd>
              {src?.authority?.kind === "rule" && (
                <>
                  <dt>Jurisdiction</dt>
                  <dd>{src.authority.jurisdiction}</dd>
                </>
              )}
              <dt>Effective dates</dt>
              <dd>
                {src?.authority?.effectiveFrom ??
                  "Not verified for this passage"}
                {src?.authority?.kind === "rule" && src.authority.effectiveTo
                  ? ` through ${src.authority.effectiveTo}`
                  : ""}
              </dd>
            </dl>
            {src?.text ? (
              <blockquote className="border-l-4 pl-3 leading-relaxed">
                {src.text}
              </blockquote>
            ) : (
              <p className="text-muted-foreground">
                Ask again to read this passage's text.
              </p>
            )}
            {src?.url && (
              <p className="mt-4">
                <a
                  className="underline"
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open the full document
                </a>
              </p>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
