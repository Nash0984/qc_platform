// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case-page panel that lists every look the extra check list took at one case: the sample month, the result, the rules that fired and the rule list used. Shown only to people who may read screen results.
 * @module pages/SecondLookCasePanel
 * @see docs/SECOND_LOOK_DESIGN.md (blinding); HG-10
 * @remarks
 * Data handled: Result, fired rule ranks, list file name and run date for one case. Feature values and the comparison seed are never sent by the server.
 * Access: Rendered only with second_look:read (State QC director and auditors). The person working the list's list does not hold second_look:read, so they never see why a case was listed before they decide it. The server checks the same permission and the right to read the case.
 */
import { fmtD, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";

type Look = { id: string; runKind: string; sampleMonth: string; listFile: string; budget: string; result: string; unavailableReason: string | null; firedRanks: number[]; provenance: string; runBy: string; createdAt: string };
const RESULT: Record<string, { word: string; tone: "warn" | "neutral" | "info" }> = { flagged: { word: "On the list", tone: "warn" }, not_flagged: { word: "Not on the list", tone: "neutral" }, unavailable: { word: "Could not be scored", tone: "info" } };

/** Every look the list took at this case. Renders nothing for people without second_look:read. */
export function SecondLookCasePanel({ id }: { id: string }) {
  const allowed = has("second_look:read");
  const { data, error, loading } = useApi<Look[]>(allowed ? `/api/second-look/cases/${id}` : null, [id]);
  if (!allowed) return null;
  return (
    <Panel title="Extra check list" hint="Why this case was or was not listed for an extra check. A starting point only, not a finding. It never changes sampling or what the household receives.">
      {loading ? <Loading /> : error ? <ErrorBox e={error} /> : !data?.length ? <Empty>The extra check list has not looked at this case.</Empty> : (
        <ul className="divide-y text-sm">{data.map((l) => {
          const r = RESULT[l.result] ?? { word: l.result, tone: "neutral" as const };
          return (
            <li key={l.id} className="min-w-0 py-2 [overflow-wrap:anywhere]">
              <Chip tone={r.tone}>{r.word}</Chip> <span className="text-xs text-muted-foreground">Sample month {l.sampleMonth} · {fmtD(l.createdAt)}</span>
              {l.firedRanks.length > 0 && <div className="mt-1">Rules that fired: {l.firedRanks.join(", ")}</div>}
              {l.unavailableReason && <div className="mt-1">{l.unavailableReason}</div>}
              <div className="mt-1 text-xs text-muted-foreground">{l.listFile}{l.provenance === "unvalidated_prior" ? " · built from other States' data, not yet checked on this State's results" : ""}</div>
            </li>);
        })}</ul>)}
    </Panel>
  );
}
