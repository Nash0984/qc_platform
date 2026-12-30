// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Side panel showing one proposed rule change (who, why, what differs, evidence) with approve, reject and withdraw controls.
 * @module pages/rules/change_review
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Names of the proposer and decider and the rule text under review.
 * Access: Opening the list needs config:read or param:propose; the server decides whether this person may approve or reject, including the configured solo-owner exception and step-up.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtD } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Banner, Chip, ErrorBox, Loading } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AreaField, useCheck } from "@/components/app/form";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { S } from "@/lib/api";
import {
  CHANGE_TONE,
  place,
  STATUS_WORDS,
  type RuleChangeDetail,
} from "./rule_display";
import { fmtLong } from "@/lib/terms";
import { ChangeTest } from "./change_test";

const show = (v: unknown) =>
  v === null || v === undefined
    ? "(none)"
    : typeof v === "string" ||
        typeof v === "number" ||
        typeof v === "boolean" ||
        typeof v === "bigint"
      ? String(v)
      : JSON.stringify(v);

/** One proposal: who asked for what and why, exactly what differs, current problems, and the decision controls. */
export function ChangeReview({
  id,
  onClose,
  onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const {
    data: c,
    error,
    loading,
    reload,
  } = useApi<RuleChangeDetail>(id ? `/api/rule-changes/${id}` : null);
  const stepUp = useStepUp();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const chk = useCheck([
    ["note", note.trim().length >= 5, "Write at least 5 characters to reject"],
  ]);
  const mine = c && c.proposedById === S.me?.user?.id;
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setErr("");
    try {
      await stepUp(fn);
      toast.success(done);
      setNote("");
      await reload();
      onChanged();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const decide = (approve: boolean) =>
    act(
      () => api("POST", `/api/rule-changes/${id}/decide`, { approve, note }),
      approve ? "Approved. The rule is now live." : "Rejected.",
    );
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-x-hidden overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="serif break-words text-base">
            {c?.proposed?.title ?? "Rule change"}
          </SheetTitle>
          <SheetDescription>
            {c
              ? `${c.kind === "new" ? "New version" : "Revision"} proposed by ${c.proposedBy ?? "unknown"} on ${fmtLong(c.proposedAt)}`
              : "Loading"}
          </SheetDescription>
        </SheetHeader>
        <div className="min-w-0 space-y-4 px-4 pb-6">
          {loading && <Loading />}
          {error && <ErrorBox e={error} />}
          {c && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Chip tone={CHANGE_TONE[c.status]}>
                  {STATUS_WORDS[c.status] ?? c.status}
                </Chip>
                <span className="text-sm text-muted-foreground">
                  {place(c.proposed)} · from {c.proposed.effective.from}
                  {c.proposed.effective.to
                    ? ` to ${c.proposed.effective.to}`
                    : ""}
                </span>
              </div>
              <section>
                <h3 className="text-sm font-semibold">Why</h3>
                <p className="mt-1 text-sm">{c.reason}</p>
              </section>
              <section>
                <h3 className="text-sm font-semibold">
                  {c.kind === "new" ? "What is being added" : "What changes"}
                </h3>
                {c.kind === "new" ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    A new version of the rule. Its value or expression is shown
                    below.
                  </p>
                ) : (
                  <Table aria-label="What changes" className="mt-1 text-sm">
                    <TableHeader className="text-left text-xs text-muted-foreground">
                      <TableRow>
                        <TableHead className="py-1 pr-2">Field</TableHead>
                        <TableHead className="pr-2">Now</TableHead>
                        <TableHead>Proposed</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {c.changes.map((d) => (
                        <TableRow key={d.field} className="border-t align-top">
                          <TableCell className="mono py-1 pr-2 text-xs">
                            {d.field}
                          </TableCell>
                          <TableCell className="break-all pr-2 text-muted-foreground line-through decoration-1">
                            {show(d.from)}
                          </TableCell>
                          <TableCell className="break-all">
                            {show(d.to)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
                {c.kind === "new" && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm font-medium">
                      View rule definition
                    </summary>
                    <pre
                      tabIndex={0}
                      role="region"
                      aria-label="Rule definition"
                      className="mono mt-2 max-h-48 overflow-auto rounded-sm bg-secondary p-2 text-xs"
                    >
                      {JSON.stringify(
                        c.proposed.kind === "parameter"
                          ? c.proposed.value
                          : c.proposed.expr,
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                )}
              </section>
              <section>
                <h3 className="text-sm font-semibold">Evidence</h3>
                <p className="mt-1 text-sm">{c.proposed.source.citation}</p>
                {c.proposed.source.snippet && (
                  <blockquote className="mt-1 border-l-2 pl-2 text-sm italic">
                    {c.proposed.source.snippet}
                  </blockquote>
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.proposed.source.verifiedBy
                    ? `Checked by ${c.proposed.source.verifiedBy} on ${c.proposed.source.verifiedAt ? fmtD(c.proposed.source.verifiedAt) : "an unknown date"}`
                    : "No approver recorded"}
                </p>
              </section>
              {c.proposed.origin?.repository === "Nash0984/jawnarch" && (
                <section className="min-w-0 rounded-md border p-3">
                  <h3 className="text-sm font-semibold">
                    Captured policy source version
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    The QC rule-version hash identifies the normalized source
                    policy body. Each captured JSON payload and source-capture
                    hash is retained separately.
                  </p>
                  <dl className="mt-2 grid min-w-0 gap-2 text-xs sm:grid-cols-2">
                    <div>
                      <dt className="font-semibold">Source rule</dt>
                      <dd className="break-all">
                        {c.proposed.origin.sourceId}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Source location</dt>
                      <dd className="break-all">{c.proposed.origin.locator}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">QC rule-version SHA-256</dt>
                      <dd className="break-all font-mono">
                        {c.proposed.origin.versionSha256}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">
                        Captured JSON payload SHA-256
                      </dt>
                      <dd className="break-all font-mono">
                        {c.proposed.origin.sourcePayloadSha256 ??
                          "Not recorded"}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">
                        Capture manifest SHA-256
                      </dt>
                      <dd className="break-all font-mono">
                        {c.proposed.origin.captureSourceRecordSha256 ??
                          "Not recorded"}
                      </dd>
                    </div>
                  </dl>
                  {c.proposed.origin.sourceOccurrences?.length ? (
                    <details className="mt-3">
                      <summary className="min-h-11 cursor-pointer py-2 font-medium">
                        Source revisions and branches (
                        {c.proposed.origin.sourceOccurrences.length})
                      </summary>
                      <ul className="space-y-2 text-xs">
                        {c.proposed.origin.sourceOccurrences.map(
                          (occurrence, index) => (
                            <li
                              key={`${occurrence.revision}-${occurrence.sourcePath}-${index}`}
                              className="min-w-0 border-t pt-2"
                            >
                              <p className="break-all">
                                Revisions:{" "}
                                {occurrence.revisions?.join(", ") ??
                                  occurrence.revision ??
                                  "Not recorded"}
                              </p>
                              <p className="break-words">
                                Branches:{" "}
                                {occurrence.branches.join(", ") ||
                                  "None recorded"}
                              </p>
                              <p className="break-all">
                                {occurrence.sourcePath}
                                {occurrence.exportName
                                  ? ` · ${occurrence.exportName}`
                                  : ""}
                                {occurrence.sourcePointer
                                  ? ` · ${typeof occurrence.sourcePointer === "string" ? occurrence.sourcePointer : `${occurrence.sourcePointer.sheet} row ${occurrence.sourcePointer.row}`}`
                                  : ""}
                              </p>
                              <p className="break-all font-mono">
                                Source body SHA-256:{" "}
                                {occurrence.sourceBodySha256}
                              </p>
                            </li>
                          ),
                        )}
                      </ul>
                    </details>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      No branch-level source occurrences were captured for this
                      proposal.
                    </p>
                  )}
                  {c.proposed.origin.sourceRecordCopies?.map((copy, index) => (
                    <details
                      key={`${copy.family}-${copy.sourceKey}-${index}`}
                      className="mt-2"
                    >
                      <summary className="min-h-11 cursor-pointer py-2 font-medium">
                        {copy.family} source copy: {copy.sourceKey}
                      </summary>
                      <p className="break-all text-xs">{copy.sourcePath}</p>
                      <p className="break-all font-mono text-xs">
                        Captured payload SHA-256: {copy.sourcePayloadSha256}
                      </p>
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label={`Original ${copy.family} rule body`}
                        className="mono mt-2 max-h-72 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-sm bg-secondary p-2 text-xs"
                      >
                        {(() => {
                          try {
                            return JSON.stringify(
                              JSON.parse(copy.payloadJson),
                              null,
                              2,
                            );
                          } catch {
                            return copy.payloadJson;
                          }
                        })()}
                      </pre>
                    </details>
                  ))}
                  {c.proposed.origin.sourceRecordJson && (
                    <details className="mt-2">
                      <summary className="min-h-11 cursor-pointer py-2 font-medium">
                        View original source rule body
                      </summary>
                      <pre
                        tabIndex={0}
                        role="region"
                        aria-label="Original captured policy source rule"
                        className="mono max-h-72 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-sm bg-secondary p-2 text-xs"
                      >
                        {(() => {
                          try {
                            return JSON.stringify(
                              JSON.parse(c.proposed.origin.sourceRecordJson),
                              null,
                              2,
                            );
                          } catch {
                            return c.proposed.origin.sourceRecordJson;
                          }
                        })()}
                      </pre>
                    </details>
                  )}
                  <p className="mt-2 text-xs text-muted-foreground">
                    Captured source status and owner labels do not establish
                    legal authority or upgrade the rule&apos;s evidence tier.
                  </p>
                </section>
              )}
              {c.status === "proposed" &&
                c.proposed.status === "active" &&
                !c.stale &&
                c.problems.length === 0 && <ChangeTest key={c.id} change={c} />}
              {c.status === "proposed" && c.stale && (
                <Banner tone="bad">
                  The rule has changed since this was proposed, so it cannot be
                  approved. Withdraw it and propose again from the current
                  version.
                </Banner>
              )}
              {c.status === "proposed" && c.problems.length > 0 && (
                <Banner tone="bad">
                  This no longer passes its checks: {c.problems.join("; ")}
                </Banner>
              )}
              {c.status !== "proposed" && (
                <Banner tone={c.status === "approved" ? "info" : "warn"}>
                  {c.status[0].toUpperCase() + c.status.slice(1)}
                  {c.decidedBy ? ` by ${c.decidedBy}` : ""}
                  {c.decidedAt ? ` on ${fmtLong(c.decidedAt)}` : ""}.
                  {c.decisionNote ? ` ${c.decisionNote}` : ""}
                </Banner>
              )}
              {c.status === "proposed" && (
                <section className="space-y-2 rounded-md border p-3">
                  {c.canDecide ? (
                    <>
                      <AreaField
                        optional
                        label="Note"
                        id={chk.id("note")}
                        error={chk.err("note")}
                        hint="Required to reject."
                        rows={2}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={
                            busy || Boolean(c.stale) || c.problems.length > 0
                          }
                          onClick={safely(() => decide(true))}
                        >
                          Approve and apply
                        </Button>
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={chk.submit(() => decide(false))}
                        >
                          Reject
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Approving needs a recent second sign-in step. The change
                        takes effect at once for every review.
                      </p>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {mine
                        ? S.me?.softwareOwner?.enabled &&
                          S.me.softwareOwner.soloApproval
                          ? "You proposed this. As the solo software owner, you may decide it after the required sign-in check."
                          : "You proposed this, so another authorized person must decide it."
                        : (c.decideBlockedBy ?? "Only a director can decide.")}
                    </p>
                  )}
                  {mine && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={safely(() =>
                        act(
                          () => api("POST", `/api/rule-changes/${id}/withdraw`),
                          "Withdrawn.",
                        ),
                      )}
                    >
                      Withdraw this proposal
                    </Button>
                  )}
                  {err && (
                    <p role="alert" className="text-sm text-bad">
                      {err}
                    </p>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
