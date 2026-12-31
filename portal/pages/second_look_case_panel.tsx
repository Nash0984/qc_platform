// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Case-page panel showing each SNAP QC review-prioritization result, its sample month, fired rules and rule list to authorized readers.
 * @module pages/second_look_case_panel
 * @see docs/SECOND_LOOK_DESIGN.md (blinding); HG-10
 * @remarks
 * Data handled: Result, why a case could not be scored (in plain words, never the raw reason code), fired rule ranks, the rule list (shown by its plain name) and run date for one case. Feature values and the comparison seed are never sent by the server.
 * Access: Rendered only with second_look:read (the QC director and auditors). The person working the list's list does not hold second_look:read, so they never see why a case was listed before they decide it. The server checks the same permission and the right to read the case.
 */
import { fmtD, fmtM, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";

interface Look {
  id: string;
  runKind: string;
  sampleMonth: string;
  listFile: string;
  budget: string;
  result: string;
  unavailableReason: string | null;
  firedRanks: number[];
  errorProbability?: number | null;
  conformalUncertainty?: string | null;
  voteCount?: number | null;
  expectedErrorDollars?: number | null;
  provenance: string;
  runBy: string;
  createdAt: string;
}
const REVIEW_BAND_WORDS: Record<string, string> = {
  confident_error: "High chance of an error",
  confident_clean: "Low chance of an error",
  uncertain: "Uncertain, check by hand",
  unavailable: "Not scored",
};
function fmtDollars(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}
/** A rule list's plain name from its file name, for example "blended_delivery_Delaware_2022_2024_budget05.csv" becomes "Blended, Delaware 2022 to 2024, flags about 5% of cases". The file name stays in the value sent to the server only. */
export function listLabel(file: string): string {
  const m =
    /^([a-z]+)_delivery_([A-Za-z]+)_(\d{4})_(\d{4})_budget(\d+)\.csv$/.exec(
      file,
    );
  if (m)
    return `${m[1].charAt(0).toUpperCase()}${m[1].slice(1)}, ${m[2]} ${m[3]} to ${m[4]}, flags about ${Number(m[5])}% of cases`;
  if (file.startsWith("learned_"))
    return "Learned from this jurisdiction's past QC results";
  return file.replace(/\.csv$/, "").replace(/_/g, " ");
}
const RESULT: Record<
  string,
  { word: string; tone: "warn" | "neutral" | "info" }
> = {
  flagged: { word: "On the list", tone: "warn" },
  not_flagged: { word: "Not on the list", tone: "neutral" },
  unavailable: { word: "Could not be scored", tone: "info" },
};

/**
 * Why a case could not be scored, and what to do, in plain words for each reason the server records (`unavailable_reason`).
 * The codes stay in the data; a person sees only these sentences (docs/COPY_STANDARD.md, errors).
 */
const UNAVAILABLE_WORDS: Record<string, string> = {
  bad_list:
    "Not scored. The rule list did not pass its safety check when the run started. Turn the list off, and ask an agency administrator to fix the list, prepare new evidence and send it for approval again.",
  list_changed:
    "Not scored. The rule list, or the code that scores it, changed after it was approved. Turn the list off, and ask an agency administrator to prepare new evidence and send it for approval again.",
  household_size_unavailable:
    "Not scored. The case record has no household size. Add it to the case, and the next run will score the case.",
  rule_inputs_unavailable:
    "Not scored. The case record is missing facts the rules need. Fill in the missing facts, and the next run will score the case.",
  no_rules_for_band:
    "Not scored. The rule list has no rule for a household of this size. Nothing needs to be done.",
  case_type_not_modelled:
    "Not scored. The list checks active cases only. Nothing needs to be done.",
  program_not_modelled:
    "Not scored. The list checks SNAP cases only. Nothing needs to be done.",
  calculation_failed:
    "Not scored. The benefit could not be worked out from the certified figures. Check the figures on the case.",
  case_data_unreadable:
    "Not scored. The case record could not be read. Tell the platform team which case this is.",
};
/** The plain words for a reason; a reason this page does not know yet still says what to do. */
function unavailableWords(reason: string): string {
  return Object.hasOwn(UNAVAILABLE_WORDS, reason)
    ? UNAVAILABLE_WORDS[reason]
    : "Not scored. Tell the platform team which case this is, so they can find out why.";
}

/** Every look the list took at this case. Renders nothing for people without second_look:read. */
export function SecondLookCasePanel({ id }: { id: string }) {
  const allowed = has("second_look:read");
  const { data, error, loading } = useApi<Look[]>(
    allowed ? `/api/second-look/cases/${id}` : null,
    [id],
  );
  if (!allowed) return null;
  return (
    <Panel
      title="Recheck flagged cases"
      hint="Why this case was flagged for additional human review, was not flagged, or could not be scored. This is review guidance, not an official QC finding; it does not change sample selection, eligibility, or benefits."
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : !data?.length ? (
        <Empty>
          No SNAP QC review-prioritization result exists for this case.
        </Empty>
      ) : (
        <ul className="divide-y text-sm">
          {data.map((l) => {
            const r = RESULT[l.result] ?? {
              word: l.result,
              tone: "neutral" as const,
            };
            const bandWord =
              l.conformalUncertainty &&
              Object.hasOwn(REVIEW_BAND_WORDS, l.conformalUncertainty)
                ? REVIEW_BAND_WORDS[l.conformalUncertainty]
                : null;
            return (
              <li key={l.id} className="min-w-0 py-2 wrap-anywhere">
                <Chip tone={r.tone}>{r.word}</Chip>{" "}
                <span className="text-xs text-muted-foreground">
                  Sample month {fmtM(l.sampleMonth)} · {fmtD(l.createdAt)}
                </span>
                {l.firedRanks.length > 0 && (
                  <div className="mt-1">
                    Rules that fired: {l.firedRanks.join(", ")}
                  </div>
                )}
                {(l.errorProbability !== null &&
                  l.errorProbability !== undefined) ||
                bandWord ||
                (l.voteCount !== null && l.voteCount !== undefined) ||
                (l.expectedErrorDollars !== null &&
                  l.expectedErrorDollars !== undefined) ? (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {[
                      l.errorProbability !== null &&
                      l.errorProbability !== undefined
                        ? `Estimated error chance: ${(l.errorProbability * 100).toFixed(0)}%`
                        : null,
                      bandWord ? `Review band: ${bandWord}` : null,
                      l.voteCount !== null && l.voteCount !== undefined
                        ? `Matching rule votes: ${l.voteCount}`
                        : null,
                      l.expectedErrorDollars !== null &&
                      l.expectedErrorDollars !== undefined
                        ? `Expected error dollars: ${fmtDollars(l.expectedErrorDollars)}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                ) : null}
                {l.unavailableReason && (
                  <div className="mt-1">
                    {unavailableWords(l.unavailableReason)}
                  </div>
                )}
                <div className="mt-1 text-xs text-muted-foreground">
                  {listLabel(l.listFile)}
                  {l.provenance === "unvalidated_prior"
                    ? " · built from other jurisdictions' data, not yet checked on this jurisdiction's results"
                    : ""}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
