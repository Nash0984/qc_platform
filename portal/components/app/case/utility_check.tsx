// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The utility standard panel: asks the server which utility standard applies to the case and shows the answer with its rule.
 * @module components/app/case/utility_check
 * @remarks
 * Data handled: Household utility costs and the standard the jurisdiction allows; nothing is stored in the browser.
 * Access: Needs a case read permission; the server decides the answer and enforces access.
 */
import { safely } from "@/lib/safely";
import { useEffect, useState } from "react";
import { api, money, cite } from "@/lib/api";
import { Panel } from "@/components/app/bits";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { type Inputs } from "@/components/app/case/case_data";

const utilityFacts = (): [string, string, string][] => [
  [
    "heatCool",
    "Pays its own heating or cooling cost, separate from rent",
    `Gives the heating and cooling standard (${cite("heating_cooling_standard")}).`,
  ],
  [
    "energyAssistance",
    "Energy-assistance payment of more than $20 in this or the last 12 months",
    "LIHEAP or a similar program, paid to or for the household. Qualifies for the heating and cooling standard only with an elderly or disabled member (P.L. 119-21).",
  ],
  [
    "otherUtility",
    "Pays another utility (electric, gas, water, sewer, trash)",
    "Gives the limited standard where the jurisdiction has one.",
  ],
  ["phone", "Pays for a telephone", "Gives the telephone standard."],
];
const BASIS: Record<string, string> = {
  heating_cooling: "Jurisdiction heating and cooling standard",
  non_heating: "Jurisdiction limited utility standard",
  phone_only: "Jurisdiction telephone standard",
};
interface UtilityResult {
  status: string;
  reason?: string;
  basis?: string;
  amount?: number;
  relation?: string;
  entered?: number;
  ruleId?: string;
}
/** What the utility standard panel says for each answer of the server's utility check. */
function utilityMessage(r: UtilityResult | null): string {
  if (!r) return "Checking";
  if (r.status === "facts_missing")
    return "Record the utility facts to see the jurisdiction standard.";
  if (r.status === "no_state")
    return "This agency runs on Federal rules only, so there is no jurisdiction utility standard to compare.";
  if (r.status === "resolved") {
    if (r.basis === "none")
      return "No qualifying utility cost, so no standard applies.";
    return `${BASIS[r.basis!] ?? "Jurisdiction utility standard"}: ${money(r.amount!)}.`;
  }
  if (r.status === "needs_rule")
    return "The energy-assistance rule is not in force for this date, so the standard cannot be decided yet. See Rules and sources.";
  if (r.status === "no_rule")
    return `No ${(BASIS[r.basis!] ?? "Jurisdiction utility standard").replace(/^Jurisdiction /, "")} is in force for this date. See Rules and sources.`;
  return "The check could not be run. Reload the page to try again.";
}
/** The jurisdiction's utility standard for the QC finding, from the rules, beside the amount the reviewer entered. */
export function UtilityCheck({
  id,
  sq,
  editable,
  version,
  patch,
}: {
  id: string;
  sq: Inputs;
  editable: boolean;
  version: number;
  patch: (p: object) => Promise<void>;
}) {
  const [r, setR] = useState<UtilityResult | null>(null);
  const key = JSON.stringify([sq.uf, sq.util, sq.hh, sq.ed, version]);
  useEffect(() => {
    let on = true;
    api<UtilityResult>("GET", `/api/cases/${id}/utility-check`)
      .then((x) => on && setR(x))
      .catch(
        () =>
          on && setR({ status: "error", reason: "The check could not be run" }),
      );
    return () => {
      on = false;
    };
  }, [id, key]);
  const uf = sq.uf ?? {
    heatCool: false,
    energyAssistance: false,
    otherUtility: false,
    phone: false,
  };
  const msg = utilityMessage(r);
  return (
    <Panel title="Utility standard">
      <div className="space-y-2">
        {utilityFacts().map(([k, l, h]) => (
          <div key={k} className="flex items-start gap-2 text-sm">
            <Checkbox
              id={`uf-${id}-${k}`}
              disabled={!editable}
              checked={!!uf[k as keyof typeof uf]}
              onCheckedChange={safely((c) =>
                patch({ sq: { ...sq, uf: { ...uf, [k]: !!c } } }),
              )}
              aria-label={l}
              className="mt-0.5"
            />
            <Label
              htmlFor={`uf-${id}-${k}`}
              className="font-normal leading-snug"
            >
              {l}
              <span className="block text-xs text-muted-foreground">{h}</span>
            </Label>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm" role="status">
        <b>{msg}</b>
      </p>
      {r?.status === "resolved" && r.basis !== "none" && (
        <p
          className={cn(
            "text-xs",
            r.relation === "differs" ? "text-bad" : "text-muted-foreground",
          )}
        >
          {r.relation === "equals"
            ? "The utilities entered above match it."
            : `The utilities entered above are ${money(r.entered!)}. A different amount is allowed only if the household uses its actual costs.`}{" "}
          Rule: {r.ruleId}.
        </p>
      )}
    </Panel>
  );
}
