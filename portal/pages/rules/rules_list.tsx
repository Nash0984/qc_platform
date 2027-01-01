// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Rules health strip and a searchable, filterable table of rule versions, 25 to a page, where each rule title opens the detail panel.
 * @module pages/rules/rules_list
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - rule configuration only.
 * Access: none - gated by the Rules page.
 */
import { useMemo, useState } from "react";
import { Chip, Empty, Panel, Stat } from "@/components/app/bits";
import { Field } from "@/components/app/form";
import { Pager, usePages } from "@/components/app/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtD } from "@/lib/api";
import {
  STATUS_WORDS,
  TIER,
  place,
  span,
  type Health,
  type RuleRow,
} from "./rule_display";
import { ApprovalChip } from "./approval_chip";

const PAGE = 25;

/** A native dropdown with a visible label above it. "all" is the first choice. */
function Filter({
  value,
  onChange,
  label,
  all,
  opts,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  all: string;
  opts: [string, string][];
}) {
  return (
    <Field label={label} className="w-full sm:w-44">
      {(a) => (
        <Select value={value} onValueChange={onChange}>
          <SelectTrigger {...a}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{all}</SelectItem>
            {opts.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </Field>
  );
}

/** Tags only for what needs attention, so a clean row stays plain. */
function Status({ r }: { r: RuleRow }) {
  const tags = [
    r.status !== "active" && (
      <Chip key="s">{STATUS_WORDS[r.status] ?? r.status}</Chip>
    ),
    r.status === "active" && !r.inForce && <Chip key="f">Not in force</Chip>,
    r.problems > 0 && (
      <Chip key="p" tone="bad">
        {r.problems === 1 ? "1 problem" : `${r.problems} problems`}
      </Chip>
    ),
    r.hash === "mismatch" && (
      <Chip key="m" tone="bad">
        Quote changed
      </Chip>
    ),
    r.hash === "missing" && (
      <Chip key="h" tone="warn">
        Quote not locked
      </Chip>
    ),
  ].filter(Boolean);
  return tags.length ? (
    <div className="flex flex-wrap gap-1">{tags}</div>
  ) : (
    <span className="text-sm text-muted-foreground">No problems</span>
  );
}

/** Health strip + filterable table of every rule version, 25 to a page. The rule title opens its detail. */
export function RulesList({
  rows,
  health,
  onOpen,
}: {
  rows: RuleRow[];
  health: Health;
  onOpen: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const [live, setLive] = useState(true);
  const [attention, setAttention] = useState<
    "all" | "problems" | "no_approver" | "unlocked"
  >("all");
  const [f, setF] = useState({
    jurisdiction: "all",
    tier: "all",
    kind: "all",
    program: "all",
  });
  const baseRows = useMemo(
    () => rows.filter((r) => !live || r.inForce),
    [rows, live],
  );
  const problemCount = useMemo(
    () =>
      baseRows.filter((r) => r.problems > 0 || r.hash === "mismatch").length,
    [baseRows],
  );
  const noApproverCount = useMemo(
    () => baseRows.filter((r) => !r.approvedBy).length,
    [baseRows],
  );
  const unlockedCount = useMemo(
    () => baseRows.filter((r) => r.hash === "missing").length,
    [baseRows],
  );
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return baseRows.filter(
      (r) =>
        (attention === "all" ||
          (attention === "problems" &&
            (r.problems > 0 || r.hash === "mismatch")) ||
          (attention === "no_approver" && !r.approvedBy) ||
          (attention === "unlocked" && r.hash === "missing")) &&
        (f.jurisdiction === "all" || r.jurisdiction === f.jurisdiction) &&
        (f.tier === "all" || String(r.tier) === f.tier) &&
        (f.kind === "all" || r.kind === f.kind) &&
        (f.program === "all" || r.program === f.program) &&
        (!t ||
          r.id.toLowerCase().includes(t) ||
          r.title.toLowerCase().includes(t) ||
          r.citation.toLowerCase().includes(t)),
    );
  }, [baseRows, q, attention, f]);
  const hasActiveFilters =
    q.trim() !== "" ||
    attention !== "all" ||
    !live ||
    f.jurisdiction !== "all" ||
    f.tier !== "all" ||
    f.kind !== "all" ||
    f.program !== "all";
  const clearFilters = () => {
    setQ("");
    setLive(true);
    setAttention("all");
    setF({
      jurisdiction: "all",
      tier: "all",
      kind: "all",
      program: "all",
    });
  };
  const pg = usePages(
    list,
    PAGE,
    `${q}|${live}|${attention}|${f.jurisdiction}|${f.tier}|${f.kind}|${f.program}`,
  );
  const uniq = (k: "kind" | "program") =>
    [...new Set(rows.map((r) => r[k]))]
      .sort((a, b) => a.localeCompare(b))
      .map((x) => [x, x[0].toUpperCase() + x.slice(1)] as [string, string]);
  // Federal first, then the other jurisdictions that issued a rule, by name.
  const places = [...new Set(rows.map((r) => r.jurisdiction))]
    .map((j) => [j, place({ jurisdiction: j })] as [string, string])
    .sort(
      (a, b) =>
        Number(b[1] === "Federal") - Number(a[1] === "Federal") ||
        a[1].localeCompare(b[1]),
    );
  const issues =
    health.lintProblems + health.overlaps.length + health.hashMismatch;
  return (
    <>
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        <Stat
          label={`In force on ${fmtD(health.rulesInForceOn)}`}
          value={health.inForce}
          note={`${health.total} versions in all`}
        />
        <Stat
          label="In force, no approver recorded"
          value={health.noApprover}
          tone={health.noApprover ? "warn" : "ok"}
          note="Open the rule to see who approved it"
        />
        <Stat
          label="Problems"
          value={issues}
          tone={issues ? "bad" : "ok"}
          note={
            issues
              ? `${health.lintProblems} rule problems, ${health.overlaps.length} overlapping dates, ${health.hashMismatch} changed quotes`
              : "No rule problems, overlapping dates or changed quotes"
          }
        />
        <Stat
          label="Checked, quote not locked"
          value={health.hashMissingChecked}
          tone={health.hashMissingChecked ? "warn" : "ok"}
          note="Checked rules whose quote has no lock to show later changes"
        />
      </div>
      <div
        role="group"
        aria-label="Filter rules"
        className="workspace-panel mb-4 space-y-3 rounded-xl border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <Field
            label="Search rules"
            hint="Title, citation or rule id"
            className="w-full sm:w-72"
          >
            {(a) => (
              <Input
                {...a}
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            )}
          </Field>
          <Filter
            label="Jurisdiction"
            all="All jurisdictions"
            value={f.jurisdiction}
            onChange={(v) => setF({ ...f, jurisdiction: v })}
            opts={places}
          />
          <Filter
            label="Evidence"
            all="All evidence"
            value={f.tier}
            onChange={(v) => setF({ ...f, tier: v })}
            opts={[0, 1, 2, 3].map(
              (t) => [String(t), TIER[t].short] as [string, string],
            )}
          />
          <Filter
            label="Kind"
            all="All kinds"
            value={f.kind}
            onChange={(v) => setF({ ...f, kind: v })}
            opts={uniq("kind")}
          />
          <Filter
            label="Program"
            all="All programs"
            value={f.program}
            onChange={(v) => setF({ ...f, program: v })}
            opts={uniq("program")}
          />
          <div className="flex min-h-11 items-center gap-2">
            <Switch id="live" checked={live} onCheckedChange={setLive} />
            <Label htmlFor="live" className="text-base">
              In force today only
            </Label>
          </div>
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
          aria-label="Quick status filter"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All rules", baseRows.length],
                ["problems", "Needs attention", problemCount],
                ["no_approver", "No approver", noApproverCount],
                ["unlocked", "Quote not locked", unlockedCount],
              ] as const
            ).map(([key, label, count]) => {
              const active = attention === key;
              return (
                <Button
                  key={key}
                  type="button"
                  variant="plain"
                  size="none"
                  aria-pressed={active}
                  onClick={() => setAttention(key)}
                  className={cn(
                    "inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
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
            {list.length
              ? `Showing ${pg.from} to ${pg.to} of ${list.length} rules`
              : "No rules shown"}
            {list.length !== rows.length
              ? ` (${rows.length} versions in all)`
              : ""}
            .
          </p>
        </div>
      </div>
      <Panel className="[&>div]:p-0">
        {list.length === 0 ? (
          <Empty>
            <div className="space-y-3">
              <p>
                No rules match these filters. Clear the filters to see all rules
                in force.
              </p>
              {hasActiveFilters && (
                <Button type="button" variant="outline" onClick={clearFilters}>
                  Clear all filters
                </Button>
              )}
            </div>
          </Empty>
        ) : (
          <Table aria-label="Rules">
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>Jurisdiction</TableHead>
                <TableHead>Effective</TableHead>
                <TableHead>Evidence</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pg.rows.map((r) => (
                <TableRow
                  key={`${r.id}|${r.jurisdiction}|${r.from}|${r.status}`}
                  className="hover:bg-accent/30"
                >
                  <TableCell>
                    <Button
                      variant="ghost"
                      type="button"
                      className="text-left font-bold"
                      onClick={() => onOpen(r.id)}
                    >
                      {r.title}
                    </Button>
                    <div className="mt-0.5 text-sm text-muted-foreground">
                      {r.citation}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {place(r)}
                    <div className="text-sm text-muted-foreground">
                      {r.program}, {r.kind}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{span(r)}</TableCell>
                  <TableCell>
                    <ApprovalChip approver={r.approvedBy} />
                  </TableCell>
                  <TableCell>
                    <Status r={r} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Pager
        label="Rules pages"
        page={pg.page}
        pages={pg.pages}
        onPage={pg.setPage}
      />
    </>
  );
}
