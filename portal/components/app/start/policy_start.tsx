// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The policy staff start page: the next step, then "Rules and sources" with four counts and, when there are any, the rules that end soon, the rules that ended with no later version, and the rule changes that wait for a decision.
 * @module components/app/start/policy_start
 * @remarks
 * Data handled: rule titles, citations and effective dates; the name of the person who proposed a rule change and the reason given; role duty text from /api/how-it-works. No household or worker detail.
 * Access: shown for a role whose settings menu.start is "policy". It reads GET /api/rules (open to any signed-in user), /api/how-it-works and, only with config:read or param:propose, /api/rule-changes. The next step for rules that ended needs param:propose. It adds no permission; the server limits each list and the page list comes from /api/auth/me.
 */
import type { ReactNode } from "react";
import jurisdictionFile from "../../../../reference_data/jurisdictions.json";
import { S, fmtD, hasAny, dueSoonDays } from "@/lib/api";
import { plural } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Chip,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
} from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import { nextStep } from "@/lib/next_step";
import {
  changeView,
  changesToDecide,
  jurisdictionChain,
  daysBetween,
  endsIn,
  moreChanges,
  moreRules,
  rulesView,
  type ChangeView,
  type RuleIn,
  type RuleList,
  type TextEnv,
} from "@/lib/policy_start";
import { place, span, type Health } from "@/pages/rules/rule_display";
import type { RuleChangeRow, RuleRow } from "@/pages/rules/rule_display";

const env: TextEnv = { plural };

/** One rule: its title, the citation exactly as the rule record gives it, who issued it and its effective dates, and a note beside it when there is one. */
function RuleItem({ rule, note }: { rule: RuleIn; note?: ReactNode }) {
  return (
    <li className="min-w-0 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 font-medium wrap-break-word">
          {rule.title}
        </span>
        {note}
      </div>
      <div className="text-sm wrap-break-word">{rule.citation}</div>
      <div className="text-sm text-muted-foreground">
        {place(rule)}, {span(rule)}
      </div>
    </li>
  );
}

/** A short list of rules under a heading with its count. */
function RuleGroup({
  id,
  title,
  list,
  note,
}: {
  id: string;
  title: string;
  list: RuleList;
  note: (r: RuleIn) => ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-5">
      <h3 id={id} className="mb-1 text-base font-bold">
        {title} <span className="font-normal">({list.count})</span>
      </h3>
      <ul className="m-0 list-none divide-y p-0">
        {list.shown.map((r) => (
          <RuleItem
            key={`${r.id}|${r.jurisdiction}|${r.from}`}
            rule={r}
            note={note(r)}
          />
        ))}
      </ul>
      {list.more > 0 && (
        <p className="mt-2 mb-0 text-sm text-muted-foreground">
          {moreRules(list.more)}.
        </p>
      )}
    </section>
  );
}

/** The rule changes that wait for a decision, the longest wait first. */
function ChangeGroup({
  view,
  decider,
  go,
}: {
  view: ChangeView;
  decider: string | null;
  go: (to: string) => void;
}) {
  return (
    <section aria-labelledby="rule-changes-waiting" className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="rule-changes-waiting" className="m-0 text-base font-bold">
          Rule changes waiting{" "}
          <span className="font-normal">({view.count})</span>
        </h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() => go("/rules?tab=changes")}
        >
          Open rule changes
        </Button>
      </div>
      <ul className="m-0 list-none divide-y p-0">
        {view.shown.map((c) => (
          <li key={c.id} className="min-w-0 py-2">
            <div className="font-medium wrap-break-word">{c.title}</div>
            <div className="text-sm text-muted-foreground">
              {c.proposedBy ? `Proposed by ${c.proposedBy}` : "Proposed"} on{" "}
              {fmtD(c.proposedAt)}. Waiting for a decision
              {decider ? ` by the ${decider}` : ""}.
            </div>
            <div className="text-sm wrap-break-word">Reason: {c.reason}</div>
          </li>
        ))}
      </ul>
      {view.more > 0 && (
        <p className="mt-2 mb-0 text-sm text-muted-foreground">
          {moreChanges(view.more)}.
        </p>
      )}
    </section>
  );
}

export function PolicyStart({ go }: { go: (to: string) => void }) {
  const rules = useApi<{ rows: RuleRow[]; health: Health }>("/api/rules");
  const canChanges = hasAny("config:read", "param:propose");
  const changes = useApi<RuleChangeRow[]>(
    canChanges ? "/api/rule-changes?status=proposed" : null,
  );
  const how = useApi<{
    roles: Record<
      string,
      {
        kind: string;
        label: string;
        duties: { text: string; source: string }[];
      }
    >;
    gates?: { id: string; requiredRole: string }[];
  }>("/api/how-it-works");
  if (rules.loading) return <Loading />;
  const view = rules.data
    ? rulesView(
        rules.data.rows,
        rules.data.health.rulesInForceOn,
        dueSoonDays(),
        env,
        jurisdictionChain(
          S.pub?.brand?.jurisdictionId,
          jurisdictionFile.jurisdictions,
        ),
      )
    : null;
  const waiting = changes.data ? changeView(changes.data) : null;
  // The role that decides a rule change (gate HG-7), in the words of the role list. Unknown until the list loads.
  const deciderRole = how.data?.gates?.find(
    (g) => g.id === "HG-7",
  )?.requiredRole;
  const decider = deciderRole
    ? (how.data?.roles[deciderRole]?.label ?? null)
    : null;
  const step = nextStep(
    {
      open: [],
      work: [],
      roleRequests: 0,
      isOwner: false,
      waiting: 0,
      canRules: canChanges,
      canCases: canCases(),
      ruleChanges: changesToDecide(
        changes.data?.length ?? 0,
        S.me?.user?.roles ?? [],
        deciderRole,
      ),
      rulesLapsed: view?.lapsed.count,
    },
    nextStepEnv(),
  );
  return (
    <>
      <PageHead title="Home" />
      <NextStepCard step={step} go={go} />
      <div className="mb-6">
        <Panel
          title="Rules and sources"
          hint="What needs attention. Every rule is on the Rules and sources page."
          actions={
            <Button variant="outline" size="sm" onClick={() => go("/rules")}>
              Open rules and sources
            </Button>
          }
        >
          {rules.error ? (
            <ErrorBox
              e={rules.error}
              what="section"
              retry={() => void rules.reload()}
            />
          ) : view?.none ? (
            <p className="m-0 text-muted-foreground">
              No rules are on file yet. An agency administrator loads the rule
              records, then they appear here.
            </p>
          ) : (
            view && (
              <>
                <div className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
                  <Stat
                    label="Rules in force"
                    value={view.inForce}
                    note={`On ${fmtD(view.asOf)}.`}
                  />
                  <Stat
                    label="Ending soon"
                    value={view.ending.count}
                    tone={view.ending.count ? "warn" : undefined}
                    note={`Within ${plural(dueSoonDays(), "day")}, with no later version.`}
                  />
                  <Stat
                    label="No version in force"
                    value={view.lapsed.count}
                    tone={view.lapsed.count ? "bad" : undefined}
                    note="Ended, and no later version has started."
                  />
                  {canChanges && waiting && (
                    <Stat
                      label="Rule changes waiting"
                      value={waiting.count}
                      note="Proposed, not yet decided."
                    />
                  )}
                </div>
                {view.ending.count > 0 && (
                  <RuleGroup
                    id="rules-ending-soon"
                    title="Ending soon"
                    list={view.ending}
                    note={(r) => (
                      <Chip tone="warn">
                        {endsIn(daysBetween(view.asOf, r.to!), env)}
                      </Chip>
                    )}
                  />
                )}
                {view.lapsed.count > 0 && (
                  <RuleGroup
                    id="rules-no-version"
                    title="No version in force"
                    list={view.lapsed}
                    note={(r) => <Chip tone="bad">Ended {fmtD(r.to!)}</Chip>}
                  />
                )}
                {canChanges &&
                  (changes.error ? (
                    <div className="mt-5">
                      <ErrorBox
                        e={changes.error}
                        what="section"
                        retry={() => void changes.reload()}
                      />
                    </div>
                  ) : (
                    !!waiting?.count && (
                      <ChangeGroup view={waiting} decider={decider} go={go} />
                    )
                  ))}
              </>
            )
          )}
        </Panel>
      </div>
    </>
  );
}
