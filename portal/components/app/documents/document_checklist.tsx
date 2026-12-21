// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The checklist of items the agency asks for on a case, showing which have a document and which do not, with a verify or "not acceptable" choice for a person who did not upload the file.
 * @see X-6.1
 * @module components/app/documents/document_checklist
 * @remarks
 * Data handled: checklist item titles and status, document ids, and a verifier's note; nothing is kept in the browser.
 * Access: anyone who can open the case sees the list; recording a decision needs doc:verify, and the server stops the uploader from verifying their own file.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import {
  api,
  has,
  errText,
  type Checklist,
  type ChecklistItem,
} from "@/lib/api";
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
import { plural } from "@/lib/terms";

const err = (e: unknown) => toast.error(errText(e));
const STATUS: Record<string, [string, "ok" | "warn" | "bad" | "neutral"]> = {
  verified: ["Verified", "ok"],
  awaiting_verification: ["Waiting for a person to verify", "warn"],
  reverify: ["Newer version needs verifying", "warn"],
  stale: ["Too old", "bad"],
  needs_period: ["Add the period the document covers", "warn"],
  not_acceptable: ["Not acceptable", "bad"],
  missing: ["No document yet", "bad"],
};
const detail = (i: ChecklistItem) =>
  i.status === "stale"
    ? `${plural(i.detail.ageDays!, "day")} old. The limit is ${plural(i.detail.maxAgeDays!, "day")}`
    : i.status === "reverify"
      ? `Version ${i.detail.verifiedVersion} was verified; the file is now at version ${i.detail.latestVersion}`
      : "";

/** Checklist table with verify buttons. */
export function DocumentChecklist({
  caseId,
  list,
  reload,
}: {
  caseId: string;
  list: Checklist;
  reload: () => void;
}) {
  const [note, setNote] = useState<Record<string, string>>({});
  const [miss, setMiss] = useState<Record<string, boolean>>({});
  const can = has("doc:verify");
  const decide = async (i: ChecklistItem, outcome: string) => {
    try {
      await api("POST", `/api/cases/${caseId}/document-verifications`, {
        requirementCode: i.code,
        documentId: i.documentId,
        outcome,
        ...(note[i.code] ? { note: note[i.code] } : {}),
      });
      toast.success("Decision recorded");
      reload();
    } catch (e) {
      err(e);
    }
  };
  if (!list.items.length)
    return <Empty>No checklist items are in force yet.</Empty>;
  const have = list.items.filter((i) => i.documentId).length;
  return (
    <div>
      <p className="mb-2 text-sm">
        {have} of {list.items.length} items have a document.{" "}
        {list.items.filter((i) => i.status === "verified").length} are verified.
      </p>
      <div className="overflow-x-auto">
        <Table aria-label="Checklist items and their status">
          <TableHeader>
            <TableRow>
              <TableHead>Item</TableHead>
              <TableHead>Status</TableHead>
              {can && <TableHead>Your decision</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.items.map((i) => {
              const [label, tone] = STATUS[i.status] ?? [i.status, "neutral"];
              return (
                <TableRow key={i.code}>
                  <TableCell>
                    {i.title}
                    <div className="text-sm text-muted-foreground">
                      {i.plainLanguage}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Chip tone={tone}>{label}</Chip>
                    {detail(i) && <div className="text-sm">{detail(i)}</div>}
                  </TableCell>
                  {can && (
                    <TableCell>
                      {i.documentId &&
                      [
                        "awaiting_verification",
                        "reverify",
                        "needs_period",
                      ].includes(i.status) ? (
                        <div>
                          <TextField
                            label={`Note on ${i.title} (needed if not acceptable)`}
                            error={
                              miss[i.code] && !(note[i.code] ?? "").trim()
                                ? "Write a note to mark this not acceptable."
                                : undefined
                            }
                            value={note[i.code] ?? ""}
                            onChange={(e) =>
                              setNote({ ...note, [i.code]: e.target.value })
                            }
                          />
                          <Actions>
                            <Button
                              size="sm"
                              aria-label={`Verify the document for ${i.title}`}
                              onClick={safely(() => decide(i, "verified"))}
                            >
                              Verify the document
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              aria-label={`Mark ${i.title} not acceptable`}
                              onClick={safely(() =>
                                (note[i.code] ?? "").trim()
                                  ? decide(i, "not_acceptable")
                                  : setMiss({ ...miss, [i.code]: true }),
                              )}
                            >
                              Mark not acceptable
                            </Button>
                          </Actions>
                        </div>
                      ) : null}
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {!!list.notInForce.length && (
        <p className="mt-2 text-sm text-muted-foreground">
          Not counted yet, because the agency has not approved them:{" "}
          {list.notInForce.map((n) => n.title).join("; ")}.
        </p>
      )}
    </div>
  );
}
