// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The form that saves the number of active cases for a sample month, which the payment error rate needs.
 * @module components/app/active_case_count
 * @see 7 CFR 275.23
 * @remarks
 * Data handled: a number of cases per month; no personal data.
 * Access: show it only with sample:manage. It sends PUT /api/sample/frames; the server checks the permission again.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtM } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/app/bits";
import {
  Actions,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";

/** The number of active cases in a sample month. The rate weights each month's finished reviews by it, so a month without it blocks the rate. Shown to people who manage the sample, on the Payment error rate page and on the director's Home. The server checks the permission again. */
export function ActiveCaseCount({
  months,
  onSaved,
}: {
  months: string[];
  onSaved: () => void;
}) {
  const [month, setMonth] = useState("");
  const [count, setCount] = useState("");
  const chosen = months.includes(month) ? month : months[0];
  const size = Number(count.trim());
  const chk = useCheck([
    [
      "count",
      /^\d+$/.test(count.trim()) && size >= 1 && size <= 5_000_000,
      "Enter the number of active cases as a whole number from 1 to 5,000,000",
    ],
  ]);
  const save = chk.submit(async () => {
    try {
      await api("PUT", "/api/sample/frames", {
        sampleMonth: chosen,
        caseType: "Active",
        universeSize: size,
      });
      toast.success(`Saved the count for ${fmtM(chosen)}.`);
      setCount("");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  });
  return (
    <Panel
      title={`How many active cases were there in ${fmtM(chosen)}?`}
      hint="The payment error rate cannot be worked out without this number."
      className="mb-4"
    >
      <Form onSubmit={save} check={chk}>
        {months.length > 1 && (
          <PickField
            label="Sample month"
            value={chosen}
            onChange={setMonth}
            options={months.map((m) => ({ value: m, label: fmtM(m) }))}
            placeholder={null}
            className="w-full sm:w-64"
          />
        )}
        <TextField
          id={chk.id("count")}
          label="Number of active cases"
          value={count}
          onChange={(e) => setCount(e.target.value)}
          inputMode="numeric"
          error={chk.err("count")}
          className="w-full sm:w-64"
        />
        <Actions>
          <Button type="submit" aria-disabled={chk.busy}>
            Save the number
          </Button>
        </Actions>
      </Form>
    </Panel>
  );
}
