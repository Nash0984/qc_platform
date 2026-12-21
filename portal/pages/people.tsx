// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Household members of a case with their person numbers, and the dialogs to check whether a member is the same person as someone in another case or to undo a match.
 * @module pages/people
 * @remarks
 * Data handled: Member given and family names and person numbers. Date of birth and SSN last four are never shown, only the labels of which identifiers matched.
 * Access: Viewing follows case access; checking and undoing a match need person:review. Enforced by the server.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AreaField, Form } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";

const WHAT: Record<string, string> = {
  dob: "date of birth",
  ssn4: "last four of SSN",
  family: "family name",
};
const list = (a: string[]) => a.map((k) => WHAT[k]).join(" and ");

interface Member {
  id: string;
  personNo: string | null;
  givenName: string;
  familyName: string;
  relationship: string;
}
interface Proposal {
  personNo: string;
  caseIds: string[];
  otherCases: number;
  matchedOn: string[];
  differsOn: string[];
}

/** One person's row: their number, how many other cases they are in, and a way to check or undo a match. */
function PersonRow({
  m,
  canReview,
  onChanged,
}: {
  m: Member;
  canReview: boolean;
  onChanged: () => void;
}) {
  const where = useApi<{ cases: unknown[]; hiddenCases: number }>(
    m.personNo ? `/api/persons/${m.personNo}` : null,
    [m.personNo],
  );
  const [dlg, setDlg] = useState<"check" | "undo" | null>(null);
  const others = where.data
    ? where.data.cases.length - 1 + where.data.hiddenCases
    : 0;
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
      <span className="min-w-0 flex-1 basis-48">
        <b>
          {m.givenName} {m.familyName}
        </b>
        <span className="mono block text-xs text-muted-foreground">
          {m.personNo} · {m.relationship}
        </span>
      </span>
      <span className="min-h-8 self-center">
        {where.loading ? (
          "…"
        ) : others > 0 ? (
          <Chip tone="info">
            Also in {others} other {others === 1 ? "case" : "cases"}
          </Chip>
        ) : (
          <span className="text-sm text-muted-foreground">Only this case</span>
        )}
      </span>
      {canReview && (
        <span className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button variant="outline" size="sm" onClick={() => setDlg("check")}>
            Check for the same person
          </Button>
          {others > 0 && (
            <Button variant="outline" size="sm" onClick={() => setDlg("undo")}>
              Undo match
            </Button>
          )}
        </span>
      )}
      {dlg === "check" && (
        <CheckDialog
          m={m}
          onClose={() => setDlg(null)}
          onDone={() => {
            setDlg(null);
            onChanged();
          }}
        />
      )}
      {dlg === "undo" && (
        <UndoDialog
          m={m}
          onClose={() => setDlg(null)}
          onDone={() => {
            setDlg(null);
            onChanged();
          }}
        />
      )}
    </li>
  );
}

function CheckDialog({
  m,
  onClose,
  onDone,
}: {
  m: Member;
  onClose: () => void;
  onDone: () => void;
}) {
  const { data, loading, error } = useApi<Proposal[]>(
    `/api/members/${m.id}/proposals`,
  );
  const [pick, setPick] = useState("");
  const only = data?.length === 1 ? data[0].personNo : "";
  const chosen = pick || only;
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `/api/members/${m.id}/confirm`, {
        personNo: chosen,
        reason: reason.trim(),
      });
      toast.success("Matched. The change is saved in the history.");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Is {m.givenName} {m.familyName} someone already on file?
          </DialogTitle>
          <DialogDescription>
            These people share two of three identifiers. Nothing is matched
            until you choose and give a reason.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox e={error} />
        ) : !data?.length ? (
          <Empty>
            No close matches were found. This person has a number of their own.
          </Empty>
        ) : (
          <>
            <Form>
              <fieldset className="usa-fieldset">
                <legend className="usa-legend margin-top-0">
                  Possible matches
                </legend>
                {data.map((p) => {
                  const n = p.caseIds.length + p.otherCases;
                  return (
                    <div key={p.personNo} className="usa-radio">
                      <input
                        className="usa-radio__input"
                        type="radio"
                        id={`m-${p.personNo}`}
                        name="match"
                        value={p.personNo}
                        checked={chosen === p.personNo}
                        onChange={() => setPick(p.personNo)}
                      />
                      <label
                        className="usa-radio__label"
                        htmlFor={`m-${p.personNo}`}
                      >
                        <span className="mono">{p.personNo}</span> · matches on{" "}
                        {list(p.matchedOn)}; differs on {list(p.differsOn)}
                        <span className="usa-checkbox__label-description">
                          In {n} {n === 1 ? "case" : "cases"}
                          {p.otherCases
                            ? ` (${p.otherCases} you cannot open)`
                            : ""}
                        </span>
                      </label>
                    </div>
                  );
                })}
              </fieldset>
              <AreaField
                label="Why are these the same person?"
                hint="Write at least 3 characters. Saved with the match."
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Form>
          </>
        )}
        <DialogFooter>
          {!!data?.length && (
            <Button
              disabled={busy || !chosen || reason.trim().length < 3}
              onClick={safely(go)}
            >
              Match these people
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UndoDialog({
  m,
  onClose,
  onDone,
}: {
  m: Member;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `/api/members/${m.id}/unlink`, {
        reason: reason.trim(),
      });
      toast.success("Match undone. This person has a new number.");
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Undo the match for {m.givenName} {m.familyName}
          </DialogTitle>
          <DialogDescription>
            {m.givenName} gets a new person number. The earlier number stays on
            record and is never reused.
          </DialogDescription>
        </DialogHeader>
        <AreaField
          label="Reason"
          hint="Write at least 3 characters."
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <DialogFooter>
          <Button
            disabled={busy || reason.trim().length < 3}
            onClick={safely(go)}
          >
            Undo match
          </Button>
          <Button variant="outline" onClick={onClose}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** The people in a case's household, with the number that follows each person from case to case. */
export function PeoplePanel({ id }: { id: string }) {
  const { data, loading, error, reload } = useApi<Member[]>(
    `/api/cases/${id}/members`,
  );
  return (
    <Panel
      title="People in this household"
      hint="The same person number in two cases means the same person. Date of birth and SSN digits are never shown."
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <Empty>{error.message}</Empty>
      ) : !data?.length ? (
        <Empty>
          No household members have been received for this case yet. They arrive
          with the case from the eligibility system.
        </Empty>
      ) : (
        <ul className="divide-y">
          {data.map((m) => (
            <PersonRow
              key={m.id}
              m={m}
              canReview={has("person:review")}
              onChanged={safely(reload)}
            />
          ))}
        </ul>
      )}
    </Panel>
  );
}
