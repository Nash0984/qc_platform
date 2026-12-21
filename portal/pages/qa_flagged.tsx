// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The daily list of cases flagged for likely errors before they reach QC, and the flag rules the State sets.
 * @see X-2.6
 * @module pages/qa_flagged
 * @remarks
 * Data handled: keyed case digests, worker references and the reasons for each flag; flag rules name income and expense fields (earned income, other income) with dollar thresholds; nothing is kept in the browser.
 * Access: sample:manage, enforced by the server; the menu entry hides without it.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtD, errText } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Actions,
  Field,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const err = (e: unknown) => toast.error(errText(e));
/** Case facts a rule can test. Money facts are stored in cents; people type and read dollars. */
const FIELD: Record<string, string> = {
  householdSize: "household size",
  earnedCents: "earned income",
  unearnedCents: "other income",
  medicalCents: "medical costs",
  dependentCareCents: "dependent care",
  childSupportCents: "child support paid",
  rentCents: "rent or mortgage",
  utilityCents: "utilities",
  monthsSinceCert: "months since certification",
  recomputeDifferenceCents: "difference from the agency's benefit amount",
};
const OP: Record<string, string> = {
  gt: "is more than",
  lt: "is less than",
  eq: "is exactly",
};
const isMoney = (field: string) => field.endsWith("Cents");
const show = (field: string, v: number) =>
  isMoney(field)
    ? `$${(v / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : String(v);

interface FlagRule {
  id: string;
  name: string;
  field: string;
  op: string;
  value: number;
  enabled: boolean;
}

function Rules() {
  const rules = useApi<FlagRule[]>("/api/qa/flag-rules");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({
    name: "",
    field: "earnedCents",
    op: "gt",
    value: "",
  });
  const money = isMoney(f.field);
  const num = Number(f.value);
  const chk = useCheck([
    [
      "name",
      f.name.trim().length >= 3,
      "Enter a rule name of at least 3 characters",
    ],
    [
      "value",
      f.value.trim() !== "" && Number.isFinite(num) && num >= 0,
      money
        ? "Enter a dollar amount, for example 500"
        : "Enter a number, for example 3",
    ],
  ]);
  if (rules.loading) return <Loading />;
  if (rules.error) return <ErrorBox e={rules.error} />;
  const add = async () => {
    try {
      await api("POST", "/api/qa/flag-rules", {
        name: f.name.trim(),
        field: f.field,
        op: f.op,
        value: money ? Math.round(num * 100) : num,
      });
      toast.success("Rule added");
      setF({ ...f, name: "", value: "" });
      setOpen(false);
      void rules.reload();
    } catch (e) {
      err(e);
    }
  };
  const flip = async (r: FlagRule) => {
    try {
      await api("PUT", `/api/qa/flag-rules/${r.id}`, { enabled: !r.enabled });
      void rules.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Flag rules"
      className="mt-4"
      actions={
        !open && (
          <Button variant="outline" onClick={() => setOpen(true)}>
            Add a rule
          </Button>
        )
      }
    >
      <Banner>
        A case is also flagged when the benefit amount this tool works out
        differs from the agency's. A rule skips a case that is missing the fact
        it tests.
      </Banner>
      {!rules.data?.length ? (
        <Empty>No rules yet. Choose Add a rule to make the first one.</Empty>
      ) : (
        <Table aria-label="Flag rules">
          <TableHeader>
            <TableRow>
              <TableHead>Rule</TableHead>
              <TableHead>Flags a case when</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Action</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.data.map((r) => (
              <TableRow key={r.id}>
                <TableCell>{r.name}</TableCell>
                <TableCell>
                  The {FIELD[r.field] ?? "case fact"} {OP[r.op]}{" "}
                  {show(r.field, r.value)}
                </TableCell>
                <TableCell>
                  {r.enabled ? <Chip tone="ok">On</Chip> : <Chip>Off</Chip>}
                </TableCell>
                <TableCell>
                  <Button
                    variant="link"
                    size="sm"
                    onClick={safely(() => flip(r))}
                  >
                    {r.enabled ? "Turn off" : "Turn on"}
                    <span className="sr-only"> {r.name}</span>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {open && (
        <Form check={chk} onSubmit={chk.submit(add)} className="mt-4">
          <TextField
            id={chk.id("name")}
            error={chk.err("name")}
            className="max-w-md"
            label="Rule name"
            hint="A short name your team will know, for example High wages"
            value={f.name}
            onChange={(e) => setF({ ...f, name: e.target.value })}
          />
          <fieldset className="usa-fieldset">
            <legend className="usa-legend margin-top-0 text-lg font-bold">
              Flag a case when
            </legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <PickField
                label="Case fact"
                value={f.field}
                onChange={(v) => setF({ ...f, field: v || "earnedCents" })}
                options={Object.entries(FIELD).map(([value, label]) => ({
                  value,
                  label: label[0].toUpperCase() + label.slice(1),
                }))}
              />
              <PickField
                label="Comparison"
                value={f.op}
                onChange={(v) => setF({ ...f, op: v || "gt" })}
                options={Object.entries(OP).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <Field
                id={chk.id("value")}
                error={chk.err("value")}
                label={money ? "Amount" : "Number"}
              >
                {(a) =>
                  money ? (
                    <div
                      className={`usa-input-group${chk.err("value") ? " usa-input--error" : ""}`}
                    >
                      <div className="usa-input-prefix" aria-hidden="true">
                        $
                      </div>
                      <Input
                        {...a}
                        inputMode="decimal"
                        value={f.value}
                        onChange={(e) => setF({ ...f, value: e.target.value })}
                      />
                    </div>
                  ) : (
                    <Input
                      {...a}
                      inputMode="numeric"
                      value={f.value}
                      onChange={(e) => setF({ ...f, value: e.target.value })}
                    />
                  )
                }
              </Field>
            </div>
          </fieldset>
          <Actions>
            <Button type="submit">Add the rule</Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel adding a rule
            </Button>
          </Actions>
        </Form>
      )}
    </Panel>
  );
}

export default function QaFlagged() {
  const lists =
    useApi<{ id: string; date: string; items: number }[]>("/api/qa/flag-lists");
  const [shown, setShown] = useState("");
  const list = useApi<{
    date: string;
    items: { caseKey: string; workerRef: string; reasons: string[] }[];
  }>(shown ? `/api/qa/flag-lists/${shown}` : null, [shown]);
  if (lists.loading) return <Loading />;
  if (lists.error) return <ErrorBox e={lists.error} />;
  const make = async () => {
    try {
      const r = await api<{ items: number; listId: string }>(
        "POST",
        "/api/qa/flag-lists",
        {},
      );
      toast.success(`${r.items} case(s) flagged`);
      void lists.reload();
      setShown(r.listId);
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <PageHead
        title="Flagged cases"
        sub="Cases that look likely to have an error, listed before they reach QC."
      />
      <Panel className="overflow-x-auto">
        <Actions>
          <Button onClick={safely(make)}>Make today's list now</Button>
        </Actions>
        {!lists.data?.length ? (
          <Empty>
            No list yet. A list is made each day after new case data arrives.
          </Empty>
        ) : (
          <Table aria-label="Flagged cases by date">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Cases flagged</TableHead>
                <TableHead>
                  <span className="sr-only">Open</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lists.data.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{fmtD(l.date)}</TableCell>
                  <TableCell>{l.items}</TableCell>
                  <TableCell>
                    <Button
                      variant="link"
                      size="sm"
                      onClick={() => setShown(l.id)}
                    >
                      Show the list
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {shown && list.data && (
        <Panel
          title={`List for ${fmtD(list.data.date)}`}
          className="mt-4 overflow-x-auto"
        >
          {!list.data.items.length ? (
            <Empty>No cases were flagged.</Empty>
          ) : (
            <Table aria-label="Flagged cases on the chosen list">
              <TableHeader>
                <TableRow>
                  <TableHead>Worker</TableHead>
                  <TableHead>Case reference</TableHead>
                  <TableHead>Why it was flagged</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((i) => (
                  <TableRow key={i.caseKey}>
                    <TableCell>{i.workerRef}</TableCell>
                    <TableCell>
                      <code>{i.caseKey.slice(0, 12)}</code>
                    </TableCell>
                    <TableCell>{i.reasons.join("; ")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
      <Rules />
    </div>
  );
}
