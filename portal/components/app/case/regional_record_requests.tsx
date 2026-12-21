// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case page panel for Regional Office requests for case records. It lists each request with its due date and days left, records a new request, and records that the records were sent.
 * @see 7 CFR 275.21(b)(3)
 * @module components/app/case/regional_record_requests
 * @remarks
 * Data handled: request text, dates and notes that staff type; nothing is kept in the browser.
 * Access: listing needs regional:record, case:read:all or case:read:state; recording and answering need regional:record. The server enforces these.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtD, has, todayYmd } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Chip, Empty, Panel } from "@/components/app/bits";

interface RecordRequest {
  id: string;
  receivedDate: string;
  requestText: string;
  notes: string | null;
  dueDate: string;
  daysLeft: number;
  status: "open" | "supplied" | "supplied_late" | "overdue";
  suppliedDate: string | null;
  suppliedNote: string | null;
}

const MIN_TEXT = 5;
const MAX_TEXT = 2000;
const TEXT_HINT = `Write between ${MIN_TEXT} and ${MAX_TEXT} characters.`;
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const dayWord = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

const STATUS: Record<
  RecordRequest["status"],
  { label: string; tone: "info" | "ok" | "warn" | "bad" }
> = {
  open: { label: "Open", tone: "info" },
  supplied: { label: "Sent on time", tone: "ok" },
  supplied_late: { label: "Sent late", tone: "warn" },
  overdue: { label: "Overdue", tone: "bad" },
};

/** What the days left mean for each status, in plain words. */
const timing = (r: RecordRequest): string => {
  if (r.status === "open")
    return `Due ${fmtD(r.dueDate)}. ${dayWord(r.daysLeft)} left.`;
  if (r.status === "overdue")
    return `Was due ${fmtD(r.dueDate)}. ${dayWord(-r.daysLeft)} late.`;
  const sent = `Sent ${fmtD(r.suppliedDate ?? r.dueDate)}.`;
  return r.status === "supplied_late"
    ? `${sent} ${dayWord(-r.daysLeft)} after the due date, ${fmtD(r.dueDate)}.`
    : `${sent} Due ${fmtD(r.dueDate)}.`;
};

/** The form that records that the records were sent for one request. */
function AnswerForm({
  caseId,
  request,
  onDone,
  onCancel,
}: {
  caseId: string;
  request: RecordRequest;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [f, setF] = useState({ suppliedDate: "", suppliedNote: "" });
  const chk = useCheck([
    [
      "date",
      isDate(f.suppliedDate) &&
        f.suppliedDate >= request.receivedDate &&
        f.suppliedDate <= todayYmd(),
      `Enter the date the records were sent. It cannot be before ${fmtD(request.receivedDate)} or in the future.`,
    ],
    [
      "note",
      f.suppliedNote.trim().length >= MIN_TEXT &&
        f.suppliedNote.trim().length <= MAX_TEXT,
      `Say what was sent and how. ${TEXT_HINT}`,
    ],
  ]);
  const save = async () => {
    try {
      await api(
        "POST",
        `/api/cases/${caseId}/regional-record-requests/${request.id}/answer`,
        { ...f, suppliedNote: f.suppliedNote.trim() },
      );
      toast.success("Answer recorded");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Form className="mt-3" check={chk} onSubmit={chk.submit(save)}>
      <TextField
        label="Date the records were sent"
        id={chk.id("date")}
        error={chk.err("date")}
        type="date"
        className="max-w-xs"
        value={f.suppliedDate}
        onChange={(e) => setF({ ...f, suppliedDate: e.target.value })}
      />
      <AreaField
        label="What was sent and how"
        id={chk.id("note")}
        error={chk.err("note")}
        hint={TEXT_HINT}
        rows={3}
        value={f.suppliedNote}
        onChange={(e) => setF({ ...f, suppliedNote: e.target.value })}
      />
      <Actions>
        <Button type="submit" aria-disabled={chk.busy}>
          Record answer
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close without saving
        </Button>
      </Actions>
    </Form>
  );
}

/** Regional Office requests for case records on one case. Shows nothing to a person who cannot read them. */
export default function RegionalRecordRequests({ id }: { id: string }) {
  const canRecord = has("regional:record");
  const canRead = canRecord || has("case:read:all") || has("case:read:state");
  const { data, reload } = useApi<RecordRequest[]>(
    canRead ? `/api/cases/${id}/regional-record-requests` : null,
  );
  const [f, setF] = useState({ receivedDate: "", requestText: "", notes: "" });
  const [answering, setAnswering] = useState<string | null>(null);
  const chk = useCheck([
    [
      "date",
      isDate(f.receivedDate) && f.receivedDate <= todayYmd(),
      "Enter the date the agency got the request. It cannot be in the future.",
    ],
    [
      "text",
      f.requestText.trim().length >= MIN_TEXT &&
        f.requestText.trim().length <= MAX_TEXT,
      `Say what the Regional Office asked for. ${TEXT_HINT}`,
    ],
    [
      "notes",
      f.notes.trim().length <= MAX_TEXT,
      `Shorten the notes to ${MAX_TEXT} characters or fewer.`,
    ],
  ]);
  const save = async () => {
    try {
      await api("POST", `/api/cases/${id}/regional-record-requests`, {
        receivedDate: f.receivedDate,
        requestText: f.requestText.trim(),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      });
      toast.success("Request recorded");
      setF({ receivedDate: "", requestText: "", notes: "" });
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  if (!canRead) return null;
  if (!canRecord && !data?.length) return null;
  return (
    <Panel
      title="Regional Office requests for case records"
      hint="The agency must send the records within the days the federal rule gives, counted from the day it got the request (7 CFR 275.21(b)(3))."
    >
      {data?.length === 0 && <Empty>No requests are recorded.</Empty>}
      {(data ?? []).map((r) => (
        <div key={r.id} className="mb-2 border-b pb-2 text-sm">
          <Chip tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Chip>{" "}
          Received {fmtD(r.receivedDate)}. {timing(r)}
          <p className="mt-1">{r.requestText}</p>
          {r.notes && <p className="text-muted-foreground">{r.notes}</p>}
          {r.suppliedNote && (
            <p className="text-muted-foreground">Sent: {r.suppliedNote}</p>
          )}
          {canRecord && !r.suppliedDate && answering !== r.id && (
            <Button
              className="mt-2"
              size="sm"
              variant="outline"
              onClick={() => setAnswering(r.id)}
            >
              Record that the records were sent
            </Button>
          )}
          {answering === r.id && (
            <AnswerForm
              caseId={id}
              request={r}
              onCancel={() => setAnswering(null)}
              onDone={() => {
                setAnswering(null);
                void reload();
              }}
            />
          )}
        </div>
      ))}
      {canRecord && (
        <Form className="mt-3" check={chk} onSubmit={chk.submit(save)}>
          <h3 className="text-base font-medium">Record a new request</h3>
          <TextField
            label="Date the agency got the request"
            id={chk.id("date")}
            error={chk.err("date")}
            type="date"
            className="max-w-xs"
            value={f.receivedDate}
            onChange={(e) => setF({ ...f, receivedDate: e.target.value })}
          />
          <AreaField
            label="What the Regional Office asked for"
            id={chk.id("text")}
            error={chk.err("text")}
            hint={TEXT_HINT}
            rows={3}
            value={f.requestText}
            onChange={(e) => setF({ ...f, requestText: e.target.value })}
          />
          <AreaField
            label="Notes"
            id={chk.id("notes")}
            error={chk.err("notes")}
            optional
            rows={2}
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
          <Actions>
            <Button type="submit" aria-disabled={chk.busy}>
              Record request
            </Button>
          </Actions>
        </Form>
      )}
    </Panel>
  );
}
