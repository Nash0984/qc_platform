// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Table of proposed, approved, rejected and withdrawn rule changes, opening the review panel on click.
 * @module pages/rules/changes_tab
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: Proposer names and change reasons; no personal data.
 * Access: config:read or param:propose (the tab is shown only with one).
 */
import { useState } from "react";
import { fmtD, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle_group";
import { ChangeReview } from "./change_review";
import { CHANGE_TONE, STATUS_WORDS, type RuleChangeRow } from "./rule_display";
import { RuleBundleImport } from "./rule_bundle_import";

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
  const open = focus ?? null;
  const [importOpen, setImportOpen] = useState(false);
  const { data, error, loading, reload } = useApi<RuleChangeRow[]>(
    `/api/rule-changes?status=${status}`,
  );
  const setOpen = (id: string | null) => {
    const [path, rawQuery] = location.hash.split("?");
    const params = new URLSearchParams(rawQuery ?? "");
    if (id) {
      params.set("tab", "changes");
      params.set("change", id);
    } else {
      params.delete("change");
    }
    history.pushState(null, "", `${path}${params.size ? `?${params}` : ""}`);
    window.dispatchEvent(new Event("qc:tab"));
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          className="flex-wrap"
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
        <div className="flex flex-wrap items-center gap-3">
          {!loading && !error && (
            <p className="text-sm text-muted-foreground" role="status">
              {data?.length ?? 0}{" "}
              {(data?.length ?? 0) === 1 ? "change" : "changes"}
            </p>
          )}
          {has("param:propose") && (
            <Button onClick={() => setImportOpen(true)}>
              Upload rule bundle
            </Button>
          )}
        </div>
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : (
        <Panel className="overflow-x-auto [&>div]:p-0">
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
                    className="cursor-pointer transition-colors hover:bg-accent/30"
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
                        : c.changes.map((d) => d.field).join(", ") ||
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
          void reload();
          onChanged();
        }}
      />
      <RuleBundleImport
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          void reload();
          onChanged();
        }}
      />
    </>
  );
}
