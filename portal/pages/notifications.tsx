// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the user's notification list from notices about their own account (such as a role request decision), live cases (late, due soon, waiting for supervisory review, returned by a supervisor with the comment), the decision queue, fair hearing deadlines and arbitration deadlines, with read marks and filters. Home shows the hearing and arbitration deadlines too.
 * @module pages/notifications
 * @remarks
 * Data handled: Household head names, review numbers and a supervisor's return comment inside notice text. Read marks (ids only) are kept in browser local storage per user.
 * Access: Any signed-in user; case notices need a case read permission, supervisory review notices need case:clear, hearing deadlines need hearing:manage or hearing:decide, and arbitration deadlines need dispute:decide or dispute:respond.
 */
import { useEffect, useMemo, useState } from "react";
import {
  S,
  api,
  has,
  hasAny,
  daysLeft,
  dueSoonDays,
  isOpen,
  marks,
  type Case,
  type HitlTask,
} from "@/lib/api";
import {
  supervisoryReviewStage,
  fmtLong,
  inSentence,
  plural,
} from "@/lib/terms";
import {
  PageHead,
  Panel,
  Loading,
  Chip,
  Empty,
  ErrorBox,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { AlertTriangle, ClipboardCheck, Clock, Check } from "lucide-react";

export interface Note {
  id: string;
  kind: "action" | "approval" | "alert";
  title: string;
  body: string;
  when: string;
  to: string;
  /** A case past its limit. Counts as action needed. */
  late?: boolean;
}
const key = () => `read:${S.me?.user?.id}`;
const readSet = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(key()) || "[]"));
  } catch {
    return new Set();
  }
};

interface HearingDue {
  id: string;
  reviewNo: string;
  status: string;
  finalActionDue: string;
  complianceDue?: string | null;
  compliedOn?: string | null;
}
interface DisputeDue {
  id: string;
  reviewNo: string;
  status: string;
  lastDay: string;
  windowOpen: boolean;
}
/** One deadline as a note: late, or due within the due-soon days. Anything further off gives none. */
function due(
  id: string,
  title: string,
  body: string,
  on: string,
  to: string,
): Note | null {
  const d = daysLeft(on.slice(0, 10));
  if (d > dueSoonDays()) return null;
  return {
    id,
    kind: "alert",
    title: d < 0 ? `Late: ${title}` : title,
    body:
      d < 0
        ? `${body} was due ${fmtLong(on.slice(0, 10))}, ${plural(-d, "day")} ago.`
        : `${body} is due ${fmtLong(on.slice(0, 10))}.`,
    when: on.slice(0, 10),
    to,
    late: d < 0,
  };
}
/**
 * Fair hearing and arbitration deadlines, read from the hearing and dispute lists for the people who act on them.
 * A hearing decision is due 60 days from the request (7 CFR 273.15(c)(1)); an order to carry out is due by its compliance date;
 * an arbitration request is due by the dispute's last day (FNS Handbook 310 section 1400). Home shows the same notes.
 */
/** Hearing and arbitration deadlines. A failed load rejects, so a screen can say it did not load instead of showing nothing due. */
export async function deadlineNotes(): Promise<Note[]> {
  const out: (Note | null)[] = [];
  if (hasAny("hearing:manage", "hearing:decide")) {
    const hs = await api<HearingDue[]>("GET", "/api/hearings");
    for (const h of hs) {
      if (!["decided", "withdrawn"].includes(h.status))
        out.push(
          due(
            `hearing:${h.id}`,
            "Hearing decision due",
            `The hearing decision for review ${h.reviewNo}`,
            h.finalActionDue,
            "/hearings",
          ),
        );
      if (h.status === "decided" && h.complianceDue && !h.compliedOn)
        out.push(
          due(
            `hearing-order:${h.id}`,
            "Hearing order to carry out",
            `The hearing order for review ${h.reviewNo}`,
            h.complianceDue,
            "/hearings",
          ),
        );
    }
  }
  if (hasAny("dispute:decide", "dispute:respond")) {
    const ds = await api<DisputeDue[]>("GET", "/api/disputes");
    for (const d of ds)
      if (d.status === "Informal resolution" && d.windowOpen)
        out.push(
          due(
            `dispute:${d.id}`,
            has("dispute:decide")
              ? "Arbitration request due"
              : "Arbitration deadline",
            `The arbitration request for review ${d.reviewNo}`,
            d.lastDay,
            "/disputes",
          ),
        );
  }
  return out.filter((n): n is Note => n !== null);
}

/** Notifications are derived from live case, decision-queue, hearing and dispute state; nothing here is stored except the per-viewer read marks. */
export async function loadNotes(): Promise<Note[]> {
  // Notices about the person's own account, such as the decision on a role request they sent.
  const out: Note[] = (await deadlineNotes()).concat(
    (S.me?.notices ?? []).map((n) => ({
      id: `acct:${n.id}`,
      kind: "alert" as const,
      title:
        n.kind === "role_request_decided"
          ? "Role request decided"
          : "About your account",
      body: n.message,
      when: n.createdAt,
      to: n.kind === "role_request_decided" ? "/accounts" : "/",
    })),
  );
  if (!hasAny("case:read:assigned", "case:read:unit", "case:read:all"))
    return sortNotes(out);
  const cases = await api<Case[]>("GET", "/api/cases");
  const tasks: HitlTask[] = await api<HitlTask[]>("GET", "/api/hitl");
  for (const c of cases.filter(isOpen)) {
    const d = daysLeft(c.due);
    if (d < 0)
      out.push({
        id: `late:${c.id}`,
        kind: "alert",
        title: `Past the ${S.ref!.dispositionDays}-day limit`,
        body: `${c.head} (${c.reviewNo}) is ${plural(-d, "day")} past the limit, at stage ${c.stageName}.`,
        when: c.due,
        to: `/case/${c.id}`,
        late: true,
      });
    else if (d <= dueSoonDays())
      out.push({
        id: `soon:${c.id}`,
        kind: "alert",
        title: `Due within ${plural(dueSoonDays(), "day")}`,
        body: `${c.head} (${c.reviewNo}) is due ${fmtLong(c.due)}, at stage ${c.stageName}.`,
        when: c.due,
        to: `/case/${c.id}`,
      });
    if (c.returnComment && c.reviewerId === S.me?.user?.id)
      out.push({
        id: `ret:${c.id}`,
        kind: "action",
        title: "Returned by a supervisor",
        body: `A supervisor returned ${c.head} (${c.reviewNo}) to you. The supervisor wrote: "${c.returnComment}"`,
        when: c.due,
        to: `/case/${c.id}`,
      });
    if (c.stage === marks().supervisory_review && has("case:clear"))
      out.push({
        id: `rev:${c.id}`,
        kind: "approval",
        title: `Waiting for ${inSentence(supervisoryReviewStage())}`,
        body: `${c.head} (${c.reviewNo}) was sent to ${inSentence(supervisoryReviewStage())}. Open it to clear it or return it.`,
        when: c.due,
        to: `/case/${c.id}`,
      });
  }
  for (const t of tasks.filter((x) => x.gate !== "HG-3"))
    out.push({
      id: `task:${t.id}`,
      kind: "action",
      title: "Decision needed",
      body: `${t.reviewNo ?? "A case"} has a suggested change. Open the case to accept or reject it.`,
      when: t.createdAt,
      to: t.caseId ? `/case/${t.caseId}` : "/cases",
    });
  return sortNotes(out);
}
/** Alerts first, then by date. */
const sortNotes = (out: Note[]) =>
  out.sort(
    (a, b) =>
      (a.kind === "alert" ? 0 : 1) - (b.kind === "alert" ? 0 : 1) ||
      a.when.localeCompare(b.when),
  );
export const unreadCount = (n: Note[]) => {
  const r = readSet();
  return n.filter((x) => !r.has(x.id)).length;
};

export default function Notifications({ go }: { go: (t: string) => void }) {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [read, setRead] = useState(readSet());
  const [f, setF] = useState("all");
  const [loadErr, setLoadErr] = useState<Error | null>(null);
  useEffect(() => {
    loadNotes()
      .then(setNotes)
      .catch((e) => setLoadErr(e));
  }, []);
  const mark = (ids: string[]) => {
    const r = new Set(read);
    ids.forEach((i) => r.add(i));
    setRead(r);
    try {
      localStorage.setItem(key(), JSON.stringify([...r]));
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event("qc:notes"));
  };
  const shown = useMemo(
    () =>
      (notes ?? []).filter(
        (n) =>
          f === "all" ||
          (f === "unread" && !read.has(n.id)) ||
          (f === "action" && (n.kind !== "alert" || n.late)),
      ),
    [notes, f, read],
  );
  if (loadErr) return <ErrorBox e={loadErr} />;
  if (!notes) return <Loading />;
  const unread = notes.filter((n) => !read.has(n.id)).length;
  const Icon = {
    action: ClipboardCheck,
    approval: ClipboardCheck,
    alert: Clock,
  };
  if (notes.length === 0)
    return (
      <>
        <PageHead
          title="Notifications"
          sub="Deadlines and decisions on your cases. The Alerts page holds the alerts your agency sets up."
        />
        <Panel>
          <Empty>
            You have no notifications. New ones appear here when a case nears
            its deadline or a decision is waiting for you.
          </Empty>
        </Panel>
      </>
    );
  const FILTERS: [string, string, number][] = [
    ["all", "All", notes.length],
    ["unread", "Unread", unread],
    [
      "action",
      "Action needed",
      notes.filter((n) => n.kind !== "alert" || n.late).length,
    ],
  ];
  return (
    <>
      <PageHead
        title="Notifications"
        sub="Deadlines and decisions on your cases. The Alerts page holds the alerts your agency sets up."
      />
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <ul
          className="usa-button-group usa-button-group--segmented"
          aria-label="Which notifications to show"
        >
          {FILTERS.map(([v, l, n]) => (
            <li key={v} className="usa-button-group__item">
              <Button
                type="button"
                variant={f === v ? "default" : "outline"}
                aria-pressed={f === v}
                onClick={() => setF(v)}
              >
                {l} ({n})
              </Button>
            </li>
          ))}
        </ul>
        <div className="text-right">
          <Button
            variant="outline"
            size="sm"
            onClick={() => mark(notes.map((n) => n.id))}
          >
            <Check className="mr-1 h-4 w-4" />
            Mark all read
          </Button>
          <p className="usa-hint mt-1">
            Read marks are kept on this device only.
          </p>
        </div>
      </div>
      <Panel className="p-0">
        {shown.length === 0 ? (
          <Empty>
            No notifications match this filter. Choose All to see every one.
          </Empty>
        ) : (
          <ul className="divide-y">
            {shown.map((n) => {
              const I = n.late ? AlertTriangle : Icon[n.kind];
              return (
                <li key={n.id} className="flex items-start gap-3 px-4 py-3">
                  <I
                    className={`mt-0.5 h-4 w-4 shrink-0 ${n.late ? "text-bad" : "text-muted-foreground"}`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <b className={read.has(n.id) ? "font-normal" : ""}>
                        {n.title}
                      </b>
                      <Chip
                        tone={
                          n.late
                            ? "bad"
                            : n.kind === "alert"
                              ? "warn"
                              : n.kind === "approval"
                                ? "info"
                                : "neutral"
                        }
                      >
                        {n.late
                          ? "Past the limit"
                          : n.kind === "alert"
                            ? "Deadline"
                            : n.kind === "approval"
                              ? "Approval"
                              : "Action needed"}
                      </Chip>
                    </div>
                    <p className="text-sm text-muted-foreground">{n.body}</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      mark([n.id]);
                      go(n.to);
                    }}
                  >
                    Open<span className="usa-sr-only"> {n.title}</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </>
  );
}
