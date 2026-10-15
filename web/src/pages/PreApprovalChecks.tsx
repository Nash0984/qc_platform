// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Extra checks before approval: the cases a pattern suggests may have an error in one element, why, and a place to record what was done. Workers look up a case by number, supervisors see their team's cases and a count per element.
 * @module pages/PreApprovalChecks
 * @see docs/PRE_APPROVAL_CHECKS.md
 * @remarks
 * Data handled: keyed case digests (first 12 characters), worker references for supervisors, element names and the plain reasons for each check. A case number typed into the lookup is sent once and is not kept in the browser.
 * Access: preapproval:read to see, preapproval:record to record what was done; the server enforces both, the menu entry hides without the first.
 */
import { useState } from "react";
import { toast } from "sonner";
import { S, api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Actions,
  AreaField,
  Form,
  Group,
  TextField,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  SummaryBox,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Response = {
  outcome: string;
  label: string;
  reason: string | null;
  at: string;
};
type Flag = {
  id: string;
  element: { code: string; name: string };
  why: string[];
  response: Response | null;
};
type Item = { caseCode: string; workerRef?: string; flags: Flag[] };
type View = {
  checkedAt: string | null;
  practiceData: boolean;
  uncheckedCases: number;
  items: Item[];
  summary?: { code: string; name: string; flagged: number; answered: number }[];
};

const OUTCOMES: [string, string][] = [
  ["checked_no_change", "Checked, no change needed"],
  ["checked_fixed", "Checked and fixed"],
  ["not_needed", "Not needed"],
];
const err = (e: unknown) =>
  toast.error(
    e instanceof Error ? e.message : "Something went wrong. Try again.",
  );
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

function Answer({ flag, onDone }: { flag: Flag; onDone: () => void }) {
  const [outcome, setOutcome] = useState(flag.response?.outcome ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const needReason = outcome === "not_needed";
  const short = needReason && reason.trim().length < 10;
  const save = async () => {
    setBusy(true);
    try {
      await api("POST", "/api/pre-approval/respond", {
        flagId: flag.id,
        outcome,
        reason: needReason ? reason.trim() : undefined,
      });
      toast.success("Saved. The case itself did not change.");
      onDone();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Form onSubmit={save} className="mt-2">
      <Group legend={`What did you do about ${flag.element.name}?`}>
        <RadioGroup value={outcome} onValueChange={setOutcome}>
          {OUTCOMES.map(([k, l]) => (
            <label
              key={k}
              className="flex min-h-11 cursor-pointer items-center gap-3"
            >
              <RadioGroupItem value={k} />
              {l}
            </label>
          ))}
        </RadioGroup>
      </Group>
      {needReason && (
        <AreaField
          label="Why is it not needed?"
          hint="Write at least 10 characters. Your supervisor can read this."
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={reason && short ? "Write at least 10 characters." : undefined}
        />
      )}
      <Actions>
        <Button type="submit" disabled={!outcome || short || busy}>
          Save
        </Button>
      </Actions>
    </Form>
  );
}

function FlagRow({
  flag,
  canRecord,
  onDone,
}: {
  flag: Flag;
  canRecord: boolean;
  onDone: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const r = flag.response;
  return (
    <li className="border-t border-border py-3 first:border-t-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{flag.element.name}</span>
        <span className="text-sm text-muted-foreground">
          Element {flag.element.code}
        </span>
        {r ? (
          <Chip tone="ok">{r.label}</Chip>
        ) : (
          <Chip tone="info">Not answered yet</Chip>
        )}
      </div>
      {r && (
        <p className="mt-1 text-sm text-muted-foreground">
          Recorded {when(r.at)}.{r.reason ? ` Reason: ${r.reason}` : ""}
        </p>
      )}
      <Disclosure summary="Why this check is suggested" className="mt-2">
        <ul className="list-disc pl-5">
          {flag.why.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-muted-foreground">
          This is a pattern in past cases. It does not mean this case has an
          error.
        </p>
      </Disclosure>
      {canRecord &&
        (editing || !r ? (
          <Answer
            flag={flag}
            onDone={() => {
              setEditing(false);
              onDone();
            }}
          />
        ) : (
          <Button variant="link" size="sm" onClick={() => setEditing(true)}>
            Change the answer
          </Button>
        ))}
    </li>
  );
}

function CaseCard({
  item,
  canRecord,
  onDone,
}: {
  item: Item;
  canRecord: boolean;
  onDone: () => void;
}) {
  return (
    <Panel
      className="mb-4"
      title={`Case ${item.caseCode}`}
      hint={item.workerRef ? `Worker ${item.workerRef}` : undefined}
    >
      <ul>
        {item.flags.map((f) => (
          <FlagRow key={f.id} flag={f} canRecord={canRecord} onDone={onDone} />
        ))}
      </ul>
    </Panel>
  );
}

function Lookup({
  canRecord,
  onDone,
}: {
  canRecord: boolean;
  onDone: () => void;
}) {
  const [num, setNum] = useState("");
  const [found, setFound] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    try {
      setFound(
        await api("POST", "/api/pre-approval/lookup", {
          caseNumber: num.trim(),
        }),
      );
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel
      title="Look up a case"
      hint="Type the case number from the eligibility system. The number is not saved."
    >
      <Form onSubmit={look}>
        <TextField
          label="Case number"
          value={num}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setNum(e.target.value);
            setFound(null);
          }}
        />
        <Actions>
          <Button type="submit" disabled={num.trim().length < 3 || busy}>
            Look up the case
          </Button>
        </Actions>
      </Form>
      <div aria-live="polite" className="mt-3">
        {found &&
          (found.items.length ? (
            found.items.map((i) => (
              <CaseCard
                key={i.caseCode}
                item={i}
                canRecord={canRecord}
                onDone={() => {
                  onDone();
                  void look();
                }}
              />
            ))
          ) : (
            <Empty>
              No extra checks found for this case number, or the case is not on
              your list.
            </Empty>
          ))}
      </div>
    </Panel>
  );
}

export default function PreApprovalChecks() {
  const view = useApi<View>("/api/pre-approval");
  const canRecord = has("preapproval:record");
  if (view.loading) return <Loading />;
  if (view.error) return <ErrorBox e={view.error} />;
  const v = view.data!;
  const open = v.items.reduce(
    (n, i) => n + i.flags.filter((f) => !f.response).length,
    0,
  );
  return (
    <div>
      <PageHead
        title="Extra checks before approval"
        sub="Cases where a pattern from past reviews suggests a second look at one element before you approve."
      />
      <SummaryBox title="Advice only">
        <p>
          An extra check never holds up an approval. It never changes the {S.ref.processingDays}-day
          processing clock. Approve on time, and use the check if it helps you.
        </p>
      </SummaryBox>
      {v.practiceData && (
        <Banner tone="warn">
          These checks use practice data. Do not rely on them for real cases.
        </Banner>
      )}
      {v.uncheckedCases > 0 && (
        <Banner>
          {v.uncheckedCases} cases could not be checked in the last run. A case
          that is not listed here was not necessarily clear.
        </Banner>
      )}
      <p className="mb-4 text-sm text-muted-foreground">
        {v.checkedAt
          ? `Last checked ${when(v.checkedAt)}.`
          : "No check has run yet."}
      </p>

      <Lookup canRecord={canRecord} onDone={view.reload} />

      {v.summary && (
        <Panel
          className="mt-4 overflow-x-auto"
          title="Checks by element"
          hint="Counts for your team. No count is kept for a single worker."
        >
          {!v.summary.length ? (
            <Empty>No checks are listed for your team.</Empty>
          ) : (
            <Table aria-label="Extra checks by element">
              <TableHeader>
                <TableRow>
                  <TableHead>Element</TableHead>
                  <TableHead>Suggested</TableHead>
                  <TableHead>Answered</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {v.summary.map((s) => (
                  <TableRow key={s.code}>
                    <TableCell>
                      {s.name}{" "}
                      <span className="text-sm text-muted-foreground">
                        ({s.code})
                      </span>
                    </TableCell>
                    <TableCell>{s.flagged}</TableCell>
                    <TableCell>{s.answered}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}

      <section aria-label="Cases with extra checks" className="mt-6">
        <h2 className="mb-3 text-xl font-bold">
          Cases with extra checks{open ? ` (${open} not answered)` : ""}
        </h2>
        {!v.items.length ? (
          <Empty>
            No cases are listed. Cases appear here after the next check runs.
          </Empty>
        ) : (
          v.items.map((i) => (
            <CaseCard
              key={i.caseCode}
              item={i}
              canRecord={canRecord}
              onDone={view.reload}
            />
          ))
        )}
      </section>
    </div>
  );
}
