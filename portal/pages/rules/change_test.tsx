// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Read-only sample-fact testing in the existing rule proposal review.
 * @module pages/rules/change_test
 * @remarks
 * Data handled: Synthetic policy facts only; this form does not save them.
 * Access: Proposal access is enforced by the server.
 */
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { Banner } from "@/components/app/bits";
import { AreaField, TextField } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { parseFacts, parseFactValue } from "./parse_facts";
import {
  place,
  showValue,
  type RuleChangeDetail,
  type RuleEvaluation,
} from "./rule_display";

const labelFor = (key: string) => {
  const label = key.replace(/^[^.]+\./, "").replaceAll("_", " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export function ChangeTest({ change }: { change: RuleChangeDetail }) {
  const rule = change.proposed;
  const keys = [
    ...new Set(
      (rule.inputs ?? [])
        .filter((k) => k.startsWith("fact:"))
        .map((k) => k.slice(5)),
    ),
  ];
  const [date, setDate] = useState(rule.effective.from);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<RuleEvaluation>();
  const run = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setResult(undefined);
    const parsed = parseFacts(extra);
    if (parsed.errors.length) {
      setError(parsed.errors.join(" "));
      return;
    }
    const facts = {
      ...parsed.facts,
      ...Object.fromEntries(
        keys.flatMap((key) => {
          const value = inputs[key]?.trim();
          return value ? [[key, parseFactValue(value)]] : [];
        }),
      ),
    };
    setBusy(true);
    try {
      setResult(
        await api<RuleEvaluation>(
          "POST",
          `/api/rule-changes/${change.id}/test`,
          {
            rulesInForceOn: date,
            facts,
          },
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const value = result?.values[rule.id];
  return (
    <section
      aria-label="Test proposed rule"
      className="min-w-0 space-y-3 rounded-md border p-3"
    >
      <div>
        <h3 className="text-sm font-semibold">Test proposed rule</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Use sample facts only. This tests the proposed rule for {place(rule)}{" "}
          using its installed dependencies. It does not save your facts, approve
          the proposal, or make a case decision.
        </p>
        {rule.notes && (
          <details className="mt-2">
            <summary className="cursor-pointer text-sm font-medium">
              What this rule does and does not check
            </summary>
            <p className="mt-1 text-sm">{rule.notes}</p>
          </details>
        )}
      </div>
      <form onSubmit={(event) => void run(event)} className="space-y-3">
        <fieldset disabled={busy} className="min-w-0 space-y-3">
          <TextField
            label="Test date"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setResult(undefined);
              setError("");
            }}
          />
          {keys.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2">
              {keys.map((key) => (
                <TextField
                  key={key}
                  optional
                  label={labelFor(key)}
                  maxLength={200}
                  value={inputs[key] ?? ""}
                  onChange={(e) => {
                    const value = e.target.value;
                    setInputs((previous) => ({ ...previous, [key]: value }));
                    setResult(undefined);
                    setError("");
                  }}
                />
              ))}
            </div>
          )}
          {rule.kind !== "parameter" && (
            <>
              <p className="text-xs text-muted-foreground">
                Use true or false for yes/no facts. Enter money in whole cents.
                Leave unknown facts blank; the test tells you if they are
                needed.
              </p>
              <details>
                <summary className="cursor-pointer text-sm font-medium">
                  Additional facts for dependencies
                </summary>
                <AreaField
                  optional
                  label="Additional facts"
                  hint="One name=value per line."
                  rows={3}
                  maxLength={12000}
                  value={extra}
                  onChange={(e) => {
                    setExtra(e.target.value);
                    setResult(undefined);
                    setError("");
                  }}
                />
              </details>
            </>
          )}
          <Button type="submit">{busy ? "Running test…" : "Run test"}</Button>
        </fieldset>
      </form>
      <div aria-live="polite" className="space-y-2">
        {error && <Banner tone="bad">{error}</Banner>}
        {result && (
          <>
            <p className="text-sm font-semibold">
              Test result:{" "}
              {typeof value === "boolean"
                ? value
                  ? "Condition met"
                  : "Condition not met"
                : showValue(value, rule.unit)}
            </p>
            <details>
              <summary className="cursor-pointer text-sm font-medium">
                Rules and citations used
              </summary>
              <ul className="mt-2 space-y-2">
                {result.trace.map((entry) => (
                  <li
                    key={entry.id}
                    className="break-words rounded-md border p-2 text-sm"
                  >
                    <div className="font-medium">{entry.title}</div>
                    <div>
                      {place(entry)} · from {entry.effectiveFrom}:{" "}
                      {showValue(entry.value, entry.unit)}
                    </div>
                    <div className="text-muted-foreground">
                      {entry.citation}
                    </div>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </div>
    </section>
  );
}
