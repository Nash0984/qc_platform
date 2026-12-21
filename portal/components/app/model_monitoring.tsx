// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Displays exact approved general and element model monitoring on later closed QC outcomes.
 * @module components/app/model_monitoring
 * @remarks Data handled: model digests and aggregate counts only.
 * Access: second-look read/configure permission, enforced by the API.
 */
import { useApi } from "@/lib/hooks";
import { api, has } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { ErrorBox, Loading, Panel } from "@/components/app/bits";
import type { VersionMonitoring } from "@/lib/predictive_contracts";
import { useState } from "react";

export function ModelMonitoring() {
  const report = useApi<{ models: VersionMonitoring[] }>(
    "/api/second-look/monitoring",
  );
  const [error, setError] = useState<Error | null>(null);
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      await api("POST", "/api/second-look/monitoring/check", {});
      await report.reload();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  if (report.loading) return <Loading />;
  if (report.error) return <ErrorBox e={report.error} />;
  return (
    <div className="space-y-4">
      <p>
        These checks score exact approved artifacts on later closed random QC
        reviews. Worker correction responses are not independent accuracy
        labels. Unlinked pre-approval observations remain unmeasured.
      </p>
      {has("second_look:configure") && (
        <Button disabled={busy} onClick={() => void check()}>
          Check model monitoring
        </Button>
      )}
      {error && <ErrorBox e={error} />}
      {!report.data?.models.length && (
        <p>No approved model versions to monitor.</p>
      )}
      {report.data?.models.map((m) => (
        <Panel
          key={`${m.elementCode}:${m.version}`}
          title={`${m.elementCode ? `Element ${m.elementCode}` : "General QC model"} · version ${m.version} · ${m.status}`}
        >
          <p>{m.note}</p>
          <p className="break-all text-xs font-mono">
            {m.listFile} · {m.rulesSha256 ?? "Digest unavailable"}
          </p>
          <p>
            Evaluation cutoff: {m.afterMonth ?? "Not documented"}. Unlinked
            pre-approval flags: {m.unlinkedPreapprovalFlags}.
          </p>
          {m.elementCode && (
            <p>
              Unknown element outcomes excluded: {m.unknownElementOutcomes}.
            </p>
          )}
          {m.metrics && (
            <p>
              {m.metrics.nScored} scored; {m.metrics.nUnavailable} unavailable.
              True flags: {m.metrics.confusion.truePositive}; false flags:{" "}
              {m.metrics.confusion.falsePositive}; missed errors:{" "}
              {m.metrics.confusion.falseNegative}. Precision:{" "}
              {m.metrics.precision.estimate === null
                ? "unmeasured"
                : `${(100 * m.metrics.precision.estimate).toFixed(1)}%`}
              .
            </p>
          )}
          {!!m.months.length && (
            <ul className="mt-2 space-y-2 text-sm">
              {m.months.map((month) => (
                <li key={month.month}>
                  <b>
                    {month.month} · {month.level}:
                  </b>{" "}
                  {month.note}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
            {m.retrainingTrigger && (
              <p>
                <b>
                  Retraining status (
                  {m.retrainingTrigger.recommendation.replace("_", " ")}):
                </b>{" "}
                {m.retrainingTrigger.note}
              </p>
            )}
            {m.outcomeStarvation &&
              m.outcomeStarvation.level !== "not_applicable" && (
                <p>
                  <b>Outcome feedback ({m.outcomeStarvation.level}):</b>{" "}
                  {m.outcomeStarvation.note}
                </p>
              )}
            {m.recallDrift && (
              <p>
                <b>Recall drift ({m.recallDrift.level}):</b>{" "}
                {m.recallDrift.note}
              </p>
            )}
            {m.flagRateDrift && (
              <p>
                <b>Flag-rate drift ({m.flagRateDrift.level}):</b>{" "}
                {m.flagRateDrift.note}
              </p>
            )}
            {m.featureDrift && (
              <p>
                <b>Input feature drift ({m.featureDrift.level}):</b>{" "}
                {m.featureDrift.note}
              </p>
            )}
            {m.ongoingFairness && (
              <p>
                <b>Ongoing subgroup fairness:</b> {m.ongoingFairness.note}
              </p>
            )}
          </div>
        </Panel>
      ))}
    </div>
  );
}
