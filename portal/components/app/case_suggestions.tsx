// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Assigned reviewers accept or reject case suggestions with a reason.
 * @module components/app/case_suggestions
 * @remarks
 * Data handled: existing case suggestions and decision reasons, rendered as text.
 * Access: the parent checks assignment; the API enforces the gate, role and MFA.
 */
import { useId, useState } from "react";
import { api } from "@/lib/api";
import { useStepUp } from "@/lib/hooks";
import { AreaField, ErrorSummary } from "@/components/app/form";
import { Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export interface CaseSuggestion {
  id: string;
  gate_id: string;
  status: string;
  payload: { note?: unknown; rules?: unknown };
}

function Suggestion({
  task,
  onDecided,
}: {
  task: CaseSuggestion;
  onDecided: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const reasonId = useId();
  const stepUp = useStepUp();
  const title =
    task.gate_id === "HG-4" ? "Intake exception" : "Model suggestion";
  const rules = Array.isArray(task.payload?.rules)
    ? task.payload.rules.filter((r): r is string => typeof r === "string")
    : [];
  const decide = async (accept: boolean) => {
    if (busy) return;
    if (!reason.trim()) {
      setError("Enter the reason for your decision.");
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await stepUp(() =>
        api("POST", `/api/hitl/${encodeURIComponent(task.id)}/decide`, {
          accept,
          reason: reason.trim(),
        }),
      );
      toast.success(`${title} ${accept ? "accepted" : "rejected"}`);
      onDecided();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title={title}
      hint="A suggestion is not a finding. Review the evidence and record your own decision. Accepting does not change case figures, benefits or findings."
    >
      {typeof task.payload?.note === "string" && (
        <p className="mb-2 wrap-anywhere">{task.payload.note}</p>
      )}
      {rules.length > 0 && (
        <ul className="mb-3 list-disc space-y-1 pl-5">
          {rules.map((rule, i) => (
            <li key={i} className="wrap-anywhere">
              {rule}
            </li>
          ))}
        </ul>
      )}
      <ErrorSummary errors={error ? [{ id: reasonId, message: error }] : []} />
      <AreaField
        id={reasonId}
        label={`Reason for this ${title.toLowerCase()} decision`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={4000}
        error={error}
      />
      <div className="mt-3 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void decide(true)}>
          Accept {title.toLowerCase()}
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void decide(false)}
        >
          Reject {title.toLowerCase()}
        </Button>
      </div>
    </Panel>
  );
}

export function CaseSuggestions({
  tasks,
  onDecided,
}: {
  tasks: CaseSuggestion[];
  onDecided: () => void;
}) {
  return tasks
    .filter((t) => t.status === "open" && ["HG-2", "HG-4"].includes(t.gate_id))
    .map((task) => (
      <Suggestion key={task.id} task={task} onDecided={onDecided} />
    ));
}
