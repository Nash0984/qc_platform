// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Table of proposed, approved, rejected and withdrawn rule changes, opening the review panel on click.
 * @module pages/rules/ChangesTab
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Proposer names and change reasons; no personal data.
 * Access: config:read or param:propose (the tab is shown only with one).
 */
import { useState } from "react";
import { fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChangeReview } from "./ChangeReview";
import { CHANGE_TONE, STATUS_WORDS } from "./ruleDisplay";

/** "waiting for a decision", "approved": the status inside a sentence. */
const inSentenceStatus = (s: string) => (STATUS_WORDS[s] ?? s).toLowerCase();

/** Proposed, approved, rejected and withdrawn rule changes. */
export function ChangesTab({
  onChanged,
  focus,
}: {
  onChanged: () => void;
  focus?: string | null;
}) {
  const [status, setStatus] = useState("proposed");
  const [open, setOpen] = useState<string | null>(focus ?? null);
  const { data, error, loading, reload } = useApi<any[]>(
    `/api/rule-changes?status=${status}`,
  );
  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={status}
          onValueChange={(v) => v && setStatus(v)}
          aria-label="Status"
        >
          {["proposed", "approved", "rejected", "withdrawn"].map((s) => (
            <ToggleGroupItem key={s} value={s}>
              {STATUS_WORDS[s]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : (
        <Panel className="[&>div]:p-0">
          {!data?.length ? (
            <Empty>
              No rule changes are {inSentenceStatus(status)}. Proposed changes
              appear here when someone suggests a new figure or rule.
            </Empty>
          ) : (
            <Table aria-label="Proposed rule changes">
              <TableHeader>
                <TableRow>
                  <TableHead>Rule</TableHead>
                  <TableHead>Change</TableHead>
                  <TableHead>Proposed by</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => setOpen(c.id)}
                    onKeyDown={(e) =>
                      (e.key === "Enter" || e.key === " ") &&
                      (e.preventDefault(), setOpen(c.id))
                    }
                  >
                    <TableCell>
                      <div className="font-medium">{c.title}</div>
                      <div className="mono text-xs text-muted-foreground">
                        {c.ruleId}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {c.kind === "new"
                        ? "New version"
                        : (c.changes as any[]).map((d) => d.field).join(", ") ||
                          "Revision"}
                      <div
                        className="max-w-xs truncate text-xs text-muted-foreground"
                        title={c.reason}
                      >
                        {c.reason}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {c.proposedBy}
                      <div className="text-xs text-muted-foreground">
                        {fmtD(c.proposedAt)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Chip tone={CHANGE_TONE[c.status]}>
                        {STATUS_WORDS[c.status] ?? c.status}
                      </Chip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
      <ChangeReview
        id={open}
        onClose={() => setOpen(null)}
        onChanged={() => {
          reload();
          onChanged();
        }}
      />
    </>
  );
}
