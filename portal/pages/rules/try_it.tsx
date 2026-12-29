// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file What-if evaluator: runs chosen rules on a date and state with typed-in facts and shows the result and trace. Read-only; nothing is saved.
 * @module pages/rules/try_it
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Facts the user types, which are sent to the server for evaluation and not saved.
 * Access: Enforced by the server; the tab is part of the Rules page.
 */
import { useState } from "react";
import jurisdictionFile from "../../../reference_data/jurisdictions.json";
import { api, money, S, type ApiError, todayYmd } from "@/lib/api";
import { Banner, Chip, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Form,
  Actions,
  TextField,
  AreaField,
  useCheck,
} from "@/components/app/form";
import { place, showValue, span, type RuleEvaluation } from "./rule_display";
import { ApprovalChip } from "./approval_chip";
import { personApproval } from "../../../server/rules/provenance";
import { parseFacts } from "./parse_facts";

/** What-if evaluation against the live rules, with the same trace the review screens use. Read-only. */
export function TryIt({ ids }: { ids: string[] }) {
  const [rulesInForceOn, setRulesInForceOn] = useState(() => todayYmd());
  const [state, setState] = useState(S.pub?.brand?.jurisdictionId ?? "");
  const [targets, setTargets] = useState("snap.param.tolerance");
  const [facts, setFacts] = useState(
    "# one input per line, money in whole cents\n",
  );
  const [out, setOut] = useState<RuleEvaluation | null>(null);
  const [err, setErr] = useState<{ message: string; ruleId?: string } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    [
      "asof",
      /^\d{4}-\d{2}-\d{2}$/.test(rulesInForceOn),
      "Enter the date to evaluate on",
    ],
    [
      "tg",
      targets.split(",").some((t) => t.trim()),
      "Enter at least one rule id",
    ],
  ]);
  const run = async () => {
    setErr(null);
    setOut(null);
    const p = parseFacts(facts);
    if (p.errors.length) {
      setErr({ message: p.errors.join(" ") });
      return;
    }
    setBusy(true);
    try {
      setOut(
        await api<RuleEvaluation>("POST", "/api/rules/evaluate", {
          rulesInForceOn,
          ...(state ? { jurisdiction: state.toUpperCase() } : {}),
          facts: p.facts,
          targets: targets
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      );
    } catch (e) {
      setErr({
        message: (e as Error).message,
        ruleId: (e as ApiError).detail
          ? ((e as ApiError).detail as { ruleId?: string }).ruleId
          : undefined,
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Panel
        className="min-w-0"
        title="Inputs"
        hint="Evaluates the rules in force on the date. Nothing is saved."
      >
        <Form check={chk} onSubmit={chk.submit(run)}>
          <TextField
            label="As of"
            id={chk.id("asof")}
            error={chk.err("asof")}
            type="date"
            value={rulesInForceOn}
            onChange={(e) => setRulesInForceOn(e.target.value)}
          />
          <TextField
            optional
            label="Jurisdiction"
            hint="Jurisdiction code, for example DE or NYC."
            maxLength={12}
            list="jurisdiction-codes"
            className="max-w-40"
            value={state}
            onChange={(e) => setState(e.target.value)}
          />
          <datalist id="jurisdiction-codes">
            {jurisdictionFile.jurisdictions.map((j) => (
              <option key={j.id} value={j.id}>
                {j.name}
              </option>
            ))}
          </datalist>
          <div className="field-mono">
            <TextField
              label="Rules to evaluate"
              id={chk.id("tg")}
              error={chk.err("tg")}
              hint="Rule ids, separated by commas."
              list="rule-ids"
              value={targets}
              onChange={(e) => setTargets(e.target.value)}
            />
            <datalist id="rule-ids">
              {ids.map((i) => (
                <option key={i} value={i} />
              ))}
            </datalist>
          </div>
          <div className="field-mono">
            <AreaField
              optional
              label="Facts"
              hint="One input per line. Money is in whole cents."
              rows={6}
              spellCheck={false}
              value={facts}
              onChange={(e) => setFacts(e.target.value)}
            />
          </div>
          <Actions>
            <Button type="submit" disabled={busy}>
              {busy ? "Evaluating" : "Evaluate"}
            </Button>
          </Actions>
        </Form>
      </Panel>
      <div className="min-w-0 space-y-3" aria-live="polite">
        {err && (
          <Banner tone="bad">
            {err.message}
            {err.ruleId ? <span className="mono"> ({err.ruleId})</span> : null}
          </Banner>
        )}
        {!out && !err && (
          <Panel>
            <p className="text-sm text-muted-foreground">
              Pick a rule, enter any facts it reads, and evaluate. A rule that
              needs a fact you did not give will say which one.
            </p>
          </Panel>
        )}
        {out && (
          <>
            {out.trace.some((t) => !personApproval(t.verifiedBy)) && (
              <Banner tone="warn">
                Some rules used here have no approver recorded. They are marked
                below.
              </Banner>
            )}
            <Panel title="Result">
              <ul className="divide-y">
                {Object.entries(out.values)
                  .filter(([k]) =>
                    targets
                      .split(",")
                      .map((t) => t.trim())
                      .includes(k),
                  )
                  .map(([k, v]) => (
                    <li
                      key={k}
                      className="flex min-w-0 items-baseline justify-between gap-3 py-2"
                    >
                      <span className="min-w-0 break-all text-sm">
                        {out.trace.find((t) => t.id === k)?.title ?? k}
                        <span className="mono block break-all text-xs text-muted-foreground">
                          {k}
                        </span>
                      </span>
                      <span className="serif shrink-0 text-xl">
                        {showValue(v, out.trace.find((t) => t.id === k)?.unit)}
                      </span>
                    </li>
                  ))}
              </ul>
            </Panel>
            <Panel
              title="Trace"
              hint="Each rule that was read, in the order it was evaluated."
            >
              <ol className="space-y-2">
                {out.trace.map((t) => (
                  <li
                    key={t.id}
                    className="min-w-0 rounded-md border p-2 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{t.title}</span>
                      <span className="mono min-w-0 break-all text-xs text-muted-foreground">
                        {t.id}
                      </span>
                      <ApprovalChip approver={t.verifiedBy} />
                      {(t.overrides?.length ?? 0) > 0 && (
                        <Chip tone="info">
                          Overrides {t.overrides!.map(place).join(", ")}
                        </Chip>
                      )}
                    </div>
                    <div className="mt-1 text-muted-foreground">
                      {place(t)} ·{" "}
                      {span({ from: t.effectiveFrom, to: t.effectiveTo })}
                    </div>
                    <div className="mt-1">
                      ={" "}
                      <span className="mono break-all">
                        {t.unit === "cents" && typeof t.value === "number"
                          ? money(t.value) + ` (${t.value})`
                          : showValue(t.value, t.unit)}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {t.citation}
                    </div>
                  </li>
                ))}
              </ol>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
