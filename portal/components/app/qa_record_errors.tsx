// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Panel that turns a QA case's findings into errors with a cause, a due date and a named worker and supervisor.
 * @see X-2.4; X-2.5
 * @module components/app/qa_record_errors
 * @remarks
 * Data handled: finding element and amount shown from the QA case; nothing is kept in the browser.
 * Access: sample:manage, enforced by the server.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, money, todayYmd } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, Form, PickField, TextField } from "@/components/app/form";
import { Banner, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";

const plusDays = (n: number) => todayYmd(new Date(Date.now() + n * 86_400_000));

/** The findings on one QA review, each with a cause and a due date to record it as an error. */
export default function QaRecordErrors({
  reviewId,
  onClose,
}: {
  reviewId: string;
  onClose: () => void;
}) {
  const findings = useApi<
    {
      index: number;
      element: string;
      amount: number;
      note?: string | null;
      recorded?: boolean;
    }[]
  >(`/api/qa/reviews/${reviewId}/findings`);
  const causes = useApi<{ id: string; name: string }[]>("/api/qa/causes");
  const [pick, setPick] = useState<
    Record<number, { cause: string; due: string }>
  >({});
  if (findings.loading || causes.loading) return <Loading />;
  if (findings.error) return <ErrorBox e={findings.error} />;
  const get = (i: number) => pick[i] ?? { cause: "", due: plusDays(14) };
  const set = (i: number, v: Partial<{ cause: string; due: string }>) =>
    setPick({ ...pick, [i]: { ...get(i), ...v } });
  const record = async (i: number) => {
    try {
      const r = await api<{ workerFound: boolean }>(
        "POST",
        `/api/qa/reviews/${reviewId}/errors`,
        {
          findingIndex: i,
          causeId: get(i).cause,
          due: get(i).due,
        },
      );
      toast.success(
        r.workerFound
          ? "Error recorded and sent to the worker and supervisor"
          : "Error recorded. No staff record matched the worker, so only the supervisor was named.",
      );
      void findings.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Panel title="Record the errors this review found" className="mt-4">
      <Banner>
        Each finding on the QA case can be sent to the worker and supervisor
        with a cause and a due date. It stays open until someone logs the
        correction.
      </Banner>
      {!findings.data?.length ? (
        <Empty>
          The reviewer has not recorded any findings on this case yet.
        </Empty>
      ) : (
        findings.data.map((f) => (
          <div key={f.index} className="mb-3 rounded border p-3">
            <p className="mb-2 text-sm">
              Finding {f.index + 1}: element {f.element}, {money(f.amount)}
              {f.note ? `. ${f.note}` : ""}
            </p>
            {f.recorded ? (
              <p className="text-sm text-muted-foreground">
                Already recorded as an error.
              </p>
            ) : (
              <Form onSubmit={safely(() => record(f.index))}>
                <PickField
                  label="Cause"
                  value={get(f.index).cause}
                  onChange={(v) => set(f.index, { cause: v })}
                  options={(causes.data ?? []).map((c) => ({
                    value: c.id,
                    label: c.name,
                  }))}
                />
                <TextField
                  label="Correction due"
                  type="date"
                  value={get(f.index).due}
                  onChange={(e) => set(f.index, { due: e.target.value })}
                />
                <Actions>
                  <Button type="submit" disabled={!get(f.index).cause}>
                    Record the error
                  </Button>
                </Actions>
              </Form>
            )}
          </div>
        ))
      )}
      <Actions>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </Actions>
    </Panel>
  );
}
