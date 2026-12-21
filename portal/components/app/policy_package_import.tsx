// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Owner-controlled delivered policy import, usable before casework reference data is available.
 * @module components/app/policy_package_import
 * @remarks Data handled: package digest, counts and conflict keys only.
 * Access: owner-only UI; the server independently checks ownership.
 */
import { useState } from "react";
import { api, errText } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { ErrorBox, Loading, Panel } from "./bits";
import { CheckRow } from "./form";

type PackageEndpoint = "/api/policy-package" | "/api/captured-policy-package";

export function PolicyPackageImport({
  onInstalled,
  endpoint = "/api/policy-package",
  title = "Install delivered policy rules",
  description = "Import the policy package shipped with this application. This adds missing rules and jurisdiction records, preserves existing rules, and records the import in the audit trail. It creates no accounts or case records. Future policy changes still use the rule-change review.",
  approvalLabel = "I approve importing this policy package into this agency database.",
  importLabel = "Import delivered policy rules",
}: {
  onInstalled: () => void;
  endpoint?: PackageEndpoint;
  title?: string;
  description?: string;
  approvalLabel?: string;
  importLabel?: string;
}) {
  const { data, error, loading, reload } = useApi<{
    digest: string;
    total: number;
    missing: number;
    conflicts: string[];
    active?: number;
    draft?: number;
    unresolved?: number;
    sourceVersionsResolved?: number;
    reusedEducationRules?: number;
  }>(endpoint);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  return (
    <Panel title={title}>
      <p className="mb-4">{description}</p>
      {loading && <Loading />}
      {error && <ErrorBox e={error} retry={() => void reload()} />}
      {data && (
        <>
          <p>
            {data.missing} missing of {data.total} packaged rules.
          </p>
          {data.active !== undefined &&
            data.draft !== undefined &&
            data.unresolved !== undefined && (
              <div
                className="my-3"
                role="group"
                aria-label="Captured package rule counts"
              >
                <p>{data.active} rules would be active after import.</p>
                <p>{data.draft} rules would remain drafts.</p>
                <p>
                  {data.unresolved} unresolved source versions are withheld from
                  this package.
                </p>
                {data.sourceVersionsResolved !== undefined && (
                  <p>
                    {data.sourceVersionsResolved} source versions have an
                    executable proposal.
                  </p>
                )}
                {data.reusedEducationRules !== undefined && (
                  <p>
                    {data.reusedEducationRules} packaged education-credit rules
                    are also included.
                  </p>
                )}
              </div>
            )}
          <details className="my-3">
            <summary>Package fingerprint</summary>
            <code className="break-all">{data.digest}</code>
          </details>
          {data.conflicts.length > 0 ? (
            <div>
              <p role="alert">
                {data.conflicts.length} existing rules differ. Nothing will be
                overwritten. Review those rules through Changes before
                importing.
              </p>
              <details className="my-3">
                <summary>Conflicting rule records</summary>
                <ul className="list-disc pl-6">
                  {data.conflicts.map((key) => (
                    <li key={key} className="break-all">
                      {key}
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          ) : (
            <>
              <div className="my-4">
                <CheckRow
                  label={approvalLabel}
                  checked={confirmed}
                  onChange={setConfirmed}
                />
              </div>
              <Button
                type="button"
                disabled={busy || !confirmed}
                onClick={() =>
                  void (async () => {
                    setBusy(true);
                    setFailure("");
                    try {
                      await api("POST", `${endpoint}/import`, {
                        digest: data.digest,
                      });
                      onInstalled();
                      await reload();
                    } catch (e) {
                      setFailure(errText(e));
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              >
                {busy ? "Importing rules…" : importLabel}
              </Button>
            </>
          )}
        </>
      )}
      {failure && (
        <p role="alert" className="mt-4">
          {failure}
        </p>
      )}
    </Panel>
  );
}
