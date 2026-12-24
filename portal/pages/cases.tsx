// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file All-cases or my-cases view as a stage board or a list, with filters and (for supervisors) reviewer assignment.
 * @module pages/cases
 * @remarks
 * Data handled: Household head name, review number and office. Search text stays in memory; stage, office and view are restored from the browser-history entry.
 * Access: case:read:assigned, case:read:unit or case:read:all to see cases; assigning a reviewer needs case:assign.
 */
import { safely } from "@/lib/safely";
import type React from "react";
import { ReassignDialog } from "@/pages/case_extras";
import { useEffect, useMemo, useState } from "react";
import {
  dueSoonDays,
  S,
  api,
  has,
  isOpen,
  isDueSoon,
  isLate,
  type Case,
} from "@/lib/api";
import { useApi } from "@/lib/hooks";
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  DueChip,
  Empty,
  CaseRow,
  Chip,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PickField, TextField } from "@/components/app/form";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle_group";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { plural } from "@/lib/terms";
import { caseSearchFor, rememberCaseSearch } from "@/lib/case_search_memory";

type CaseView = "board" | "list";
type UrgencyFilter = "all" | "open" | "soon" | "late";
interface CaseFilters {
  stage: string;
  office: string;
  q: string;
  urgency: UrgencyFilter;
}
interface PersistedCaseFilters {
  stage: string;
  office: string;
}
interface CaseListContext {
  filters: PersistedCaseFilters;
  view: CaseView;
}
const CASE_LIST_CONTEXT_KEY = "qcpCaseList";
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Read non-text list context from the current browser-history entry. */
function caseListContext(): CaseListContext | null {
  const state: unknown = history.state;
  if (!isRecord(state)) return null;
  const value = state[CASE_LIST_CONTEXT_KEY];
  if (!isRecord(value)) return null;
  const saved = value;
  const filters = saved.filters;
  if (!filters || typeof filters !== "object" || Array.isArray(filters))
    return null;
  if (saved.view !== "board" && saved.view !== "list") return null;
  const raw = filters as Record<string, unknown>;
  return {
    view: saved.view,
    filters: {
      stage: typeof raw.stage === "string" ? raw.stage : "",
      office: typeof raw.office === "string" ? raw.office : "",
    },
  };
}

/** Save only non-text filters on this history entry; search text remains in memory. */
function saveCaseListContext(filters: CaseFilters, view: CaseView): void {
  const currentState: unknown = history.state;
  const state = isRecord(currentState) ? currentState : {};
  history.replaceState(
    {
      ...state,
      [CASE_LIST_CONTEXT_KEY]: {
        filters: { stage: filters.stage, office: filters.office },
        view,
      },
    },
    "",
    location.href,
  );
}

export default function Cases({ go }: { go: (t: string) => void }) {
  const { data, error, loading, reload } = useApi<Case[]>("/api/cases");
  const [savedContext] = useState(caseListContext);
  const [view, setView] = useState<CaseView>(() => {
    if (savedContext) return savedContext.view;
    try {
      return localStorage.getItem("view") === "board" ? "board" : "list";
    } catch {
      return "list";
    }
  });
  const [f, setF] = useState<CaseFilters>(() => ({
    stage: savedContext?.filters.stage ?? "",
    office: savedContext?.filters.office ?? "",
    q: caseSearchFor(S.me?.user?.id),
    urgency: "all",
  }));
  const [contextError, setContextError] = useState("");
  const [people, setPeople] = useState<Record<string, string>>({});
  const [re, setRe] = useState<{ c: Case; v: string } | null>(null);
  const persistContext = (filters: CaseFilters, selectedView: CaseView) => {
    try {
      saveCaseListContext(filters, selectedView);
      setContextError("");
      return true;
    } catch {
      setContextError(
        "Your filters are active, but could not be saved for return navigation.",
      );
      return false;
    }
  };
  const updateFilters = (filters: CaseFilters) => {
    setF(filters);
    rememberCaseSearch(S.me?.user?.id, filters.q);
    if (filters.stage !== f.stage || filters.office !== f.office)
      persistContext(filters, view);
  };
  const openCase = (id: string) => {
    persistContext(f, view);
    go(`/case/${id}`);
  };
  const assignTo = async (c: Case, v: string, reason?: string) => {
    try {
      await api("POST", `/api/cases/${c.id}/assign`, {
        reviewerId: v,
        ...(reason ? { reason } : {}),
      });
      toast.success("Case assigned");
      setRe(null);
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const mineOnly =
    has("case:read:assigned") &&
    !has("case:read:unit") &&
    !has("case:read:all");
  useEffect(() => {
    if (has("case:assign"))
      api<{ id: string; name: string }[]>("GET", "/api/coaching")
        .then((u) =>
          setPeople(Object.fromEntries(u.map((x) => [x.id, x.name]))),
        )
        .catch(() =>
          toast.error(
            "Staff names did not load, so the assign list is empty. Reload the page to try again.",
          ),
        );
  }, []);
  const list = useMemo(
    () =>
      (data ?? [])
        .filter(
          (c) =>
            (f.stage === "" || String(c.stage) === f.stage) &&
            (f.office === "" || c.office === f.office) &&
            (f.urgency === "all" ||
              (f.urgency === "open" && isOpen(c)) ||
              (f.urgency === "soon" && isOpen(c) && isDueSoon(c)) ||
              (f.urgency === "late" && isOpen(c) && isLate(c))) &&
            (!f.q.trim() ||
              `${c.head} ${c.reviewNo}`
                .toLowerCase()
                .includes(f.q.trim().toLowerCase())),
        )
        .sort((a, b) => a.due.localeCompare(b.due)),
    [data, f],
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const all = data ?? [];
  const stages: string[] = S.ref!.stages;
  const offices = [...new Set(all.map((c) => c.office))];
  const open = all.filter(isOpen);
  const soon = open.filter(isDueSoon).length;
  const late = open.filter(isLate).length;
  const hasActiveFilters =
    f.q.trim() !== "" ||
    f.stage !== "" ||
    f.office !== "" ||
    f.urgency !== "all";
  const clearFilters = () =>
    updateFilters({ stage: "", office: "", q: "", urgency: "all" });
  const setView2 = (v: string) => {
    if (v !== "board" && v !== "list") return;
    setView(v);
    try {
      localStorage.setItem("view", v);
    } catch {
      /* ignore */
    }
    persistContext(f, v);
  };
  return (
    <>
      <PageHead
        title="Cases"
        sub={
          mineOnly
            ? `Cases assigned to you. Each needs a final decision (disposition) within ${S.ref!.dispositionDays} days of the end of the sample month.`
            : "Find a review, check its due date, and open the case to continue work."
        }
        actions={
          <ToggleGroup
            type="single"
            value={view}
            onValueChange={setView2}
            variant="outline"
            aria-label="Show cases as"
          >
            <ToggleGroupItem value="board">By stage</ToggleGroupItem>
            <ToggleGroupItem value="list">List</ToggleGroupItem>
          </ToggleGroup>
        }
      />
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="Open cases" value={open.length} />
        <Stat
          label={`Due within ${plural(dueSoonDays(), "day")}`}
          value={soon}
          tone={soon ? "warn" : undefined}
        />
        <Stat
          label={`Past the ${S.ref!.dispositionDays}-day limit`}
          value={late}
          tone={late ? "bad" : undefined}
        />
      </div>
      <div
        role="group"
        aria-label="Filter cases"
        className="workspace-panel mb-4 space-y-3 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-end gap-4">
          <TextField
            label="Find a case"
            hint="Household name or review number"
            className="w-full min-w-0 sm:w-64"
            value={f.q}
            onChange={(e) => updateFilters({ ...f, q: e.target.value })}
          />
          <PickField
            label="Stage"
            placeholder="All stages"
            className="w-full sm:w-48"
            value={f.stage}
            onChange={(v) => updateFilters({ ...f, stage: v })}
            options={stages.map((s, i) => ({ value: String(i), label: s }))}
          />
          <PickField
            label="Office"
            placeholder="All offices"
            className="w-full sm:w-48"
            value={f.office}
            onChange={(v) => updateFilters({ ...f, office: v })}
            options={offices.map((o) => ({ value: o, label: o }))}
          />
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          )}
        </div>
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3"
          role="group"
          aria-label="Quick urgency filter"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All cases", all.length],
                ["open", "Open", open.length],
                ["soon", "Due soon", soon],
                ["late", "Past due", late],
              ] as const
            ).map(([key, label, count]) => {
              const active = f.urgency === key;
              return (
                <Button
                  variant="ghost"
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFilters({ ...f, urgency: key })}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-accent/60",
                  )}
                >
                  <span>{label}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                      active
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {count}
                  </span>
                </Button>
              );
            })}
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            Showing {list.length} of {all.length} cases
          </p>
        </div>
        {contextError && (
          <p className="w-full text-sm text-bad" role="alert">
            {contextError}
          </p>
        )}
      </div>
      {view === "board" ? (
        <div
          className="grid grid-cols-1 gap-3 pb-2 md:overflow-x-auto md:grid-cols-[repeat(var(--n),minmax(190px,1fr))]"
          style={{ "--n": stages.length } as React.CSSProperties}
        >
          {stages.map((s, i) => {
            const col = list.filter((c) => c.stage === i);
            return (
              <div
                key={s}
                className="rounded-xl border border-border bg-card p-2.5"
              >
                <h2 className="mb-2.5 flex items-center justify-between gap-2 px-1 text-sm font-semibold text-foreground">
                  <span className="truncate">{s}</span>
                  <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    {col.length}
                  </span>
                </h2>
                <div className="space-y-2">
                  {col.map((c) => (
                    <CaseRow
                      key={c.id}
                      onOpen={() => openCase(c.id)}
                      variant="card"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <b className="text-sm leading-snug">{c.head}</b>
                      </div>
                      <div className="mono mt-1 text-xs text-muted-foreground">
                        {c.reviewNo} · {c.type} · {c.office}
                      </div>
                      <div className="mt-2">
                        <DueChip due={c.due} stage={c.stage} />
                      </div>
                    </CaseRow>
                  ))}
                  {!col.length && (
                    <div className="rounded-md border border-dashed border-border/70 p-3 text-center text-xs text-muted-foreground">
                      No cases
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Panel className="overflow-x-auto p-0">
          {all.length === 0 ? (
            <Empty>
              {mineOnly
                ? "You have no cases yet. A supervisor assigns cases to you from the sample."
                : "No cases yet. Cases appear here when they come in from the sample list."}
            </Empty>
          ) : list.length === 0 ? (
            <Empty>
              <div className="space-y-3">
                <p>
                  No cases match these filters. Clear the filters to see all{" "}
                  {all.length} cases.
                </p>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={clearFilters}
                  >
                    Clear all filters
                  </Button>
                )}
              </div>
            </Empty>
          ) : (
            <Table aria-label="Cases that match the filters">
              <TableHeader>
                <TableRow>
                  <TableHead>Review</TableHead>
                  <TableHead>Household</TableHead>
                  <TableHead>Office</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Due</TableHead>
                  {has("case:assign") && <TableHead>Reviewer</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((c) => (
                  <TableRow key={c.id} className="hover:bg-accent/30">
                    <TableCell className="mono whitespace-nowrap">
                      <a
                        className="font-semibold underline underline-offset-2"
                        href={`#/case/${c.id}`}
                        onClick={(event) => {
                          if (
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          openCase(c.id);
                        }}
                      >
                        {c.reviewNo}
                      </a>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          className="font-medium text-foreground hover:underline"
                          href={`#/case/${c.id}`}
                          onClick={(event) => {
                            if (
                              event.button !== 0 ||
                              event.metaKey ||
                              event.ctrlKey ||
                              event.shiftKey ||
                              event.altKey
                            )
                              return;
                            event.preventDefault();
                            openCase(c.id);
                          }}
                        >
                          {c.head}
                        </a>
                        <Chip
                          tone={c.type === "Negative" ? "info" : "neutral"}
                          className="text-xs font-medium"
                        >
                          {c.type}
                        </Chip>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {c.office}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="inline-flex rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-foreground">
                        {c.stageName}
                      </span>
                    </TableCell>
                    <TableCell>
                      <DueChip due={c.due} stage={c.stage} />
                    </TableCell>
                    {has("case:assign") && (
                      <TableCell>
                        <Select
                          value={c.reviewerId ?? ""}
                          onValueChange={(v) => {
                            if (c.reviewerId && c.reviewerId !== v)
                              setRe({ c, v });
                            else void assignTo(c, v);
                          }}
                        >
                          <SelectTrigger className="w-40" aria-label="Reviewer">
                            <SelectValue
                              placeholder={
                                people[c.reviewerId ?? ""] ?? "Unassigned"
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(people).map(([id, n]) => (
                              <SelectItem key={id} value={id}>
                                {n}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
      {re && (
        <ReassignDialog
          caseNo={re.c.reviewNo}
          toName={people[re.v] ?? "reviewer"}
          onCancel={() => setRe(null)}
          onSubmit={safely((r) => assignTo(re.c, re.v, r))}
        />
      )}
    </>
  );
}
