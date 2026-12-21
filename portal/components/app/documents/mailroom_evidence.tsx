// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows received mail in case Evidence Review with its exact handed-off version.
 * @module components/app/documents/mailroom_evidence
 * @remarks Data handled: authorized receipt evidence and the selected case document version.
 * Access: the existing case and document permissions gate all reads.
 */
import { toast } from "sonner";
import { useState } from "react";
import { api, errText, type CaseDocument } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { ErrorBox, Panel } from "@/components/app/bits";
import { TextField } from "@/components/app/form";
import { SnapTimeline } from "@/components/app/mailroom/mailroom_review";
import {
  dateTime,
  downloadScan,
  formText,
  type Receipt,
  type Screening,
} from "@/components/app/mailroom/mailroom_types";

export function MailroomEvidence({
  caseId,
  documents,
  onWithdrawal,
}: {
  caseId: string;
  documents: CaseDocument[];
  onWithdrawal: () => void;
}) {
  const path = `/api/cases/${caseId}/mailroom-evidence`;
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notices = useApi<
    { reference: string; withdrawnAt: string; pending: boolean }[]
  >(`/api/cases/${caseId}/mailroom-filing-notices`);
  const a = useApi<
    {
      documentId: string;
      version: number;
      receipt: Receipt;
      intakeAt: string;
      screening: Screening | null;
      revision: number;
      canWithdraw: boolean;
      corrected: boolean;
    }[]
  >(path);
  const target = new URLSearchParams(location.hash.split("?")[1] ?? "").get(
    "document",
  );
  if (a.error) return <ErrorBox e={a.error} />;
  if (notices.error) return <ErrorBox e={notices.error} />;
  if (!a.data?.length && !notices.data?.length) return null;
  return (
    <Panel title="Evidence Review: mailroom scans">
      {notices.data?.map((notice) => (
        <div
          className="my-2 rounded border p-3"
          key={notice.reference}
          role="status"
        >
          <p className="font-semibold">Scan withdrawn from this case</p>
          <p>
            {dateTime(notice.withdrawnAt)}.{" "}
            {notice.pending
              ? "Mailroom correction is pending."
              : "Mailroom correction is complete."}
          </p>
          <p>
            Do not rely on this scan. Review any decisions that used it. Prior
            decisions are preserved; no case outcome was changed automatically.
          </p>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-bad">
          {error}
        </p>
      )}
      <ul className="divide-y">
        {[...(a.data ?? [])]
          .sort(
            (x, y) =>
              Number(y.documentId === target) - Number(x.documentId === target),
          )
          .map((e) => {
            const doc = documents.find((d) => d.id === e.documentId);
            const version = doc?.versions.find((v) => v.version === e.version);
            if (!doc || !version) return null;
            return (
              <li key={e.documentId} className="space-y-2 py-3">
                <h3 className="font-semibold">
                  {doc.title}
                  {e.documentId === target ? " — selected scan" : ""}
                </h3>
                {e.corrected && (
                  <p>
                    Refiled from verified mailroom pages. Review it as new
                    evidence for this case.
                  </p>
                )}
                <p>
                  Source receipt:{" "}
                  {e.receipt.kind === "agency"
                    ? "Agency receipt"
                    : e.receipt.kind === "carrier"
                      ? "Carrier event only"
                      : "Not established"}{" "}
                  {e.receipt.receivedAt && dateTime(e.receipt.receivedAt)}.{" "}
                  {e.receipt.evidence}
                </p>
                <p>
                  Software intake: {dateTime(e.intakeAt)}.{" "}
                  {e.receipt.postmark && `Postmark: ${e.receipt.postmark}.`}
                </p>
                <SnapTimeline screening={e.screening} />
                <Button
                  variant="outline"
                  disabled={version.disposed}
                  onClick={() =>
                    void downloadScan(
                      `/api/documents/${e.documentId}/content?version=${e.version}`,
                    ).catch((error) => toast.error(errText(error)))
                  }
                >
                  {version.disposed
                    ? "Scan disposed of"
                    : "Download the handed-off scan"}
                </Button>
                {e.canWithdraw &&
                  (withdrawing === e.documentId ? (
                    <form
                      className="space-y-2 rounded border p-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const reason = formText(
                          new FormData(event.currentTarget),
                          "reason",
                        );
                        setBusy(true);
                        setError("");
                        void api("POST", `${path}/${e.documentId}/withdraw`, {
                          reason,
                          revision: e.revision,
                        })
                          .then(() => {
                            setWithdrawing(null);
                            onWithdrawal();
                            return Promise.all([a.reload(), notices.reload()]);
                          })
                          .catch((err) => setError(errText(err)))
                          .finally(() => setBusy(false));
                      }}
                    >
                      <p>
                        Withdraw this scan immediately and send it to the
                        mailroom for correction. This does not delete the
                        original or change a case decision.
                      </p>
                      <TextField
                        label="Wrong-case filing reason"
                        name="reason"
                        required
                        minLength={5}
                        maxLength={500}
                        hint="Do not enter household names or other sensitive details."
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" disabled={busy}>
                          Confirm withdrawal
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setWithdrawing(null)}
                        >
                          Keep scan on this case
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <Button
                      variant="outline"
                      className="ml-2"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setWithdrawing(e.documentId);
                      }}
                    >
                      Withdraw wrong-case scan
                    </Button>
                  ))}
              </li>
            );
          })}
      </ul>
    </Panel>
  );
}
