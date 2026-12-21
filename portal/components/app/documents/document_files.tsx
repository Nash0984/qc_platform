// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The documents on a case: versions with download, the retention date, hold and release, and the proposed disposal of documents past their date, with a second person approving.
 * @see X-6.1
 * @module components/app/documents/document_files
 * @remarks
 * Data handled: titles, dates, hold reasons and disposal reasons; a download hands the file to the browser for that click only and nothing is kept.
 * Access: anyone who can open the case sees the list; retention needs doc:retention:manage, holds need doc:hold, approving a disposal needs doc:dispose:approve and a different person from the proposer. The server enforces all of it.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, errText, fmtD, type CaseDocument } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, TextField } from "@/components/app/form";
import { Chip, Empty } from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const err = (e: unknown) => toast.error(errText(e));
/** The written name of a document kind, from the server's list. Empty while the list loads, so a person never reads a code. */
const kindLabel = (
  types: { value: string; label: string }[] | null | undefined,
  code: string,
) => types?.find((t) => t.value === code)?.label ?? "";
const STATE: Record<string, string> = {
  received: "Received",
  accepted: "Accepted",
  rejected: "Not accepted",
  disposed: "Disposed of",
};

export async function downloadCaseDocument(docId: string, version: number) {
  try {
    const r = await api<{
      contentBase64: string;
      mediaType: string;
      fileName: string;
    }>("GET", `/api/documents/${docId}/content?version=${version}`);
    const bytes = Uint8Array.from(atob(r.contentBase64), (c) =>
      c.charCodeAt(0),
    );
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([bytes], { type: r.mediaType }));
    a.href = url;
    a.download = r.fileName;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    err(e);
  }
}

function Lifecycle({ d, reload }: { d: CaseDocument; reload: () => void }) {
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(d.keepUntil ?? "");
  const [cat, setCat] = useState(d.retentionCategory ?? "");
  const [tryR, setTryR] = useState(false);
  const [tryH, setTryH] = useState(false);
  const act = async (path: string, body: object, ok: string) => {
    try {
      await api("POST", `/api/documents/${d.id}/${path}`, body);
      toast.success(ok);
      setReason("");
      reload();
    } catch (e) {
      err(e);
    }
  };
  const manage = has("doc:retention:manage"),
    hold = has("doc:hold");
  if (d.state === "disposed" || (!manage && !hold)) return null;
  const r5 = reason.trim().length >= 5;
  return (
    <div className="mt-2 space-y-2">
      {manage && (
        <div className="flex flex-wrap items-end gap-2">
          <TextField
            label="Keep until"
            hint="For example 2029-10-14"
            error={
              tryR && !/^\d{4}-\d{2}-\d{2}$/.test(until)
                ? "Write the date like 2029-10-14."
                : undefined
            }
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
          <TextField
            label="Retention category"
            error={
              tryR && cat.trim().length < 2 ? "Write the category." : undefined
            }
            value={cat}
            onChange={(e) => setCat(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            onClick={safely(() =>
              /^\d{4}-\d{2}-\d{2}$/.test(until) && cat.trim().length >= 2
                ? act(
                    "retention",
                    { category: cat.trim(), until },
                    "Retention date saved",
                  )
                : setTryR(true),
            )}
          >
            Save the retention date
          </Button>
        </div>
      )}
      <TextField
        label="Reason (at least 5 characters, for a hold or a disposal)"
        error={tryH && !r5 ? "Write at least 5 characters." : undefined}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Actions>
        {hold && !d.hold && (
          <Button
            size="sm"
            variant="outline"
            onClick={safely(() =>
              r5 ? act("hold", { reason }, "Hold placed") : setTryH(true),
            )}
          >
            Place a hold
          </Button>
        )}
        {hold && d.hold && (
          <Button
            size="sm"
            variant="outline"
            onClick={safely(() =>
              r5
                ? act("hold/release", { reason }, "Hold released")
                : setTryH(true),
            )}
          >
            Release the hold
          </Button>
        )}
        {manage && d.scheduledForDisposal && !d.hold && (
          <Button
            size="sm"
            onClick={safely(() =>
              r5
                ? act(
                    "dispose",
                    { reason },
                    "Disposal proposed. A second person must approve it.",
                  )
                : setTryH(true),
            )}
          >
            Propose disposal
          </Button>
        )}
      </Actions>
    </div>
  );
}

function Disposals({ reload }: { reload: () => void }) {
  const log = useApi<
    { id: string; status: string; proposedAt: string; reason: string }[]
  >("/api/document-disposals");
  const approve = has("doc:dispose:approve");
  if (log.loading || log.error) return null;
  const open = (log.data ?? []).filter((x) => x.status === "proposed");
  const decide = async (id: string, yes: boolean) => {
    try {
      await api("POST", `/api/document-disposals/${id}/decide`, {
        approve: yes,
      });
      toast.success(
        yes
          ? "Disposed of. The file is removed; its fingerprints and the log stay."
          : "Disposal rejected",
      );
      void log.reload();
      reload();
    } catch (e) {
      err(e);
    }
  };
  if (!open.length) return null;
  return (
    <div className="mt-3">
      <h3 className="font-semibold">Disposals waiting for a second person</h3>
      <ul className="mt-1 space-y-1">
        {open.map((x) => (
          <li key={x.id} className="text-sm">
            Proposed {fmtD(x.proposedAt)}: {x.reason}{" "}
            {approve && (
              <span className="ml-2">
                <Button size="sm" onClick={safely(() => decide(x.id, true))}>
                  Approve the disposal
                </Button>{" "}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={safely(() => decide(x.id, false))}
                >
                  Reject it
                </Button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The case's documents, each with its versions and lifecycle controls. */
export function DocumentFiles({
  docs,
  reload,
}: {
  docs: CaseDocument[];
  reload: () => void;
}) {
  const types = useApi<{ value: string; label: string }[]>(
    "/api/document-types",
  );
  const sweep = async () => {
    try {
      const r = await api<{ marked: string[] }>(
        "POST",
        "/api/document-retention/sweep",
        {},
      );
      toast.success(
        r.marked.length
          ? `${r.marked.length} document(s) are past their date and can be proposed for disposal`
          : "No document is past its date",
      );
      reload();
    } catch (e) {
      err(e);
    }
  };
  if (!docs.length)
    return (
      <Empty>
        No documents on this case yet. Use the form above to add one.
      </Empty>
    );
  return (
    <div>
      <div className="overflow-x-auto">
        <Table aria-label="Documents on this case">
          <TableHeader>
            <TableRow>
              <TableHead>Document</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Keep until</TableHead>
              <TableHead>Versions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {docs.map((d) => (
              <TableRow key={d.id}>
                <TableCell>
                  {d.title}
                  {kindLabel(types.data, d.docType) && (
                    <div className="text-sm text-muted-foreground">
                      {kindLabel(types.data, d.docType)}
                    </div>
                  )}
                  <Lifecycle d={d} reload={reload} />
                </TableCell>
                <TableCell>
                  {d.periodStart || d.periodEnd
                    ? `${d.periodStart ?? "?"} to ${d.periodEnd ?? "?"}`
                    : "Not given"}
                </TableCell>
                <TableCell>
                  {STATE[d.state] ?? d.state}
                  {d.hold && (
                    <div>
                      <Chip tone="bad">Hold</Chip>
                      <div className="text-sm">{d.holdReason}</div>
                    </div>
                  )}
                  {d.scheduledForDisposal && (
                    <div>
                      <Chip tone="warn">Past its retention date</Chip>
                    </div>
                  )}
                </TableCell>
                <TableCell>{d.keepUntil ?? "Not set"}</TableCell>
                <TableCell>
                  {d.versions.map((v) => (
                    <div key={v.version} className="text-sm">
                      Version {v.version}: {v.fileName}{" "}
                      {v.disposed ? (
                        "(file disposed of)"
                      ) : v.scanStatus !== "clean" ? (
                        <span className="text-sm text-muted-foreground">
                          {v.scanStatus === "infected"
                            ? "Blocked by the scanner"
                            : v.scanStatus === "failed"
                              ? "Scan failed; file remains blocked"
                              : "Waiting for a clean scan"}
                        </span>
                      ) : (
                        <Button
                          variant="link"
                          size="sm"
                          aria-label={`Download version ${v.version} of ${d.title}`}
                          onClick={safely(() =>
                            downloadCaseDocument(d.id, v.version),
                          )}
                        >
                          Download
                        </Button>
                      )}
                    </div>
                  ))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {has("doc:retention:manage") && (
        <Actions>
          <Button variant="outline" size="sm" onClick={safely(sweep)}>
            Find documents past their retention date
          </Button>
        </Actions>
      )}
      {/* The server lists disposals only for doc:retention:manage (DocumentRetentionService.disposalLog); others would get a 403 and a deny audit row. */}
      {has("doc:retention:manage") && <Disposals reload={reload} />}
    </div>
  );
}
