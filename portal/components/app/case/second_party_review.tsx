// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case page panel for the optional second-party review. It shows only for a case the agency chose for that review. It tells the reviewer who is next, lists the review once it is recorded, and lets a person with permission record that they agree with the findings or change the case narrative, the worksheet narrative or the disposition, with a reason.
 * @see FNS Handbook 310 section 154.6
 * @module components/app/case/second_party_review
 * @remarks
 * Data handled: review reasons and narrative text that staff type; nothing is kept in the browser.
 * Access: viewing needs a case read permission; recording needs case:second_party_review. The server enforces these.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Chip, Panel } from "@/components/app/bits";

interface Review {
  id: string;
  reviewerName: string | null;
  outcome: "agrees" | "changes";
  changes: { item: string; from: unknown; to: unknown }[];
  reason: string | null;
  recordedAt: string;
}
interface Status {
  enabled: boolean;
  decided: boolean;
  selected: boolean;
  required: boolean;
  canRecord: boolean;
  reviews: Review[];
}
interface CaseNow {
  summary: { version: number; disposition: string | null };
  data: { narrE: string; narrF: string };
}

const MIN_REASON = 5;
const MAX_TEXT = 2000;
const ITEMS: Record<string, string> = {
  narrE: "Case narrative",
  narrF: "Worksheet narrative",
  disposition: "Disposition",
  findings: "Findings",
  sq: "QC figures",
};
const OUTCOMES = [
  { value: "agrees", label: "I agree with the findings" },
  { value: "changes", label: "I changed the review" },
];
const CHANGEABLE = [
  { value: "narrE", label: ITEMS.narrE },
  { value: "narrF", label: ITEMS.narrF },
  { value: "disposition", label: ITEMS.disposition },
];

/** The form that records the review. A change names one item, shows its current value and takes the new one. */
function RecordForm({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: now } = useApi<CaseNow>(`/api/cases/${id}`);
  const [f, setF] = useState({
    outcome: "",
    item: "",
    to: "",
    reason: "",
    touched: false,
  });
  const changes = f.outcome === "changes";
  const current = (item: string): string =>
    item === "disposition"
      ? (now?.summary.disposition ?? "")
      : item === "narrE" || item === "narrF"
        ? (now?.data[item] ?? "")
        : "";
  const reason = f.reason.trim();
  const chk = useCheck([
    ["outcome", f.outcome, "Choose whether you agree or changed the review."],
    ["item", !changes || f.item, "Choose the item you changed."],
    [
      "to",
      !changes || (f.touched && f.to !== current(f.item)),
      "Enter the new value. It must differ from the value now on the case.",
    ],
    [
      "reason",
      reason.length <= MAX_TEXT &&
        (changes
          ? reason.length >= MIN_REASON
          : !reason || reason.length >= MIN_REASON),
      changes
        ? `Say why you changed it. Write between ${MIN_REASON} and ${MAX_TEXT} characters.`
        : `A reason needs at least ${MIN_REASON} characters, or leave it empty.`,
    ],
  ]);
  const save = async () => {
    try {
      await api("POST", `/api/cases/${id}/second-party-review`, {
        outcome: f.outcome,
        ...(reason ? { reason } : {}),
        ...(changes
          ? {
              version: now?.summary.version,
              changes: [{ item: f.item, from: current(f.item), to: f.to }],
            }
          : {}),
      });
      toast.success("Second-party review recorded");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Form className="mt-3" check={chk} onSubmit={chk.submit(save)}>
      <PickField
        label="Your review"
        id={chk.id("outcome")}
        error={chk.err("outcome")}
        value={f.outcome}
        options={OUTCOMES}
        onChange={(v) => setF({ ...f, outcome: v })}
      />
      {changes && (
        <>
          <PickField
            label="What you changed"
            id={chk.id("item")}
            error={chk.err("item")}
            hint="Changes to findings and QC figures cannot be recorded on this page yet."
            value={f.item}
            options={CHANGEABLE}
            onChange={(v) =>
              setF({ ...f, item: v, to: current(v), touched: false })
            }
          />
          {f.item === "disposition" ? (
            <TextField
              label="New disposition code"
              id={chk.id("to")}
              error={chk.err("to")}
              className="max-w-xs"
              value={f.to}
              onChange={(e) =>
                setF({ ...f, to: e.target.value, touched: true })
              }
            />
          ) : (
            f.item && (
              <AreaField
                label="New text"
                id={chk.id("to")}
                error={chk.err("to")}
                rows={5}
                value={f.to}
                onChange={(e) =>
                  setF({ ...f, to: e.target.value, touched: true })
                }
              />
            )
          )}
        </>
      )}
      <AreaField
        label="Reason"
        id={chk.id("reason")}
        error={chk.err("reason")}
        optional={!changes}
        hint={`Write between ${MIN_REASON} and ${MAX_TEXT} characters.`}
        rows={3}
        value={f.reason}
        onChange={(e) => setF({ ...f, reason: e.target.value })}
      />
      <Actions>
        <Button type="submit" aria-disabled={chk.busy}>
          Record review
        </Button>
      </Actions>
    </Form>
  );
}

/** The second-party review of one case. Shows nothing unless the agency chose this case for it. */
export default function SecondPartyReview({ id }: { id: string }) {
  const { data, reload } = useApi<Status>(
    `/api/cases/${id}/second-party-review`,
  );
  if (!data?.selected) return null;
  return (
    <Panel
      title="Second-party review"
      hint="The agency chose this case for a second review by another person. The choice does not depend on the findings. Any change to the review is recorded here and in the case history."
    >
      {data.required ? (
        <p className="text-sm">
          <Chip tone="warn">Not done yet</Chip> The case cannot go to
          supervisory review until a second-party review is recorded.
        </p>
      ) : null}
      {data.reviews.map((r) => (
        <div key={r.id} className="mb-2 border-b pb-2 text-sm">
          <Chip tone={r.outcome === "agrees" ? "ok" : "info"}>
            {r.outcome === "agrees" ? "Agreed" : "Changed the review"}
          </Chip>{" "}
          {r.reviewerName ?? "A former user"}, {fmtD(r.recordedAt)}.
          {r.reason && <p className="mt-1">{r.reason}</p>}
          {r.changes.length > 0 && (
            <p className="text-muted-foreground">
              Changed:{" "}
              {r.changes.map((c) => ITEMS[c.item] ?? c.item).join(", ")}.
            </p>
          )}
        </div>
      ))}
      {data.required && data.canRecord && (
        <RecordForm id={id} onDone={() => void reload()} />
      )}
    </Panel>
  );
}
