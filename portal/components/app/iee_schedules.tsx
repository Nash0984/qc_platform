// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scheduled loads of eligibility-system extracts: the list with the last result, a form to set one up, and buttons to turn one on or off or run it now.
 * @module components/app/iee_schedules
 * @see X-4.4
 * @remarks
 * Data handled: schedule names, jurisdiction, where the two files are (a file name in the deployment's folder or an https address), run time, and the last result; no extract content and no passwords.
 * Access: anyone with iee:read sees the list; setting one up needs iee:configure; turning one on and running one now need iee:load, and the person who set it up cannot turn it on. The server enforces all of it.
 */
import { safely } from "@/lib/safely";
import { toast } from "sonner";
import { useState } from "react";
import { api, has, fmtD, errText } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { jurisdictionName } from "@/lib/terms";

const err = (e: unknown) => toast.error(errText(e));
const KINDS = [
  { value: "path", label: "A file in the deployment's folder" },
  { value: "http", label: "An https address on the allowed list" },
];
interface Sched {
  id: string;
  stateCode: string;
  label: string;
  kind: string;
  casesSource: string;
  membersSource: string;
  runAt: string;
  enabled: boolean;
  lastStatus: string | null;
  lastMessage: string | null;
  lastRunAt: string | null;
}

/** The scheduled loads panel. */
export function IeeSchedules({ states }: { states: string[] }) {
  const { data, error, loading, reload } =
    useApi<Sched[]>("/api/iee/schedules");
  const [f, setF] = useState({
    stateCode: "",
    label: "",
    kind: "path",
    casesSource: "",
    membersSource: "",
    runAt: "06:00",
  });
  const chk = useCheck([
    ["state", !!f.stateCode, "Choose a jurisdiction"],
    [
      "label",
      f.label.trim().length >= 3,
      "Write a name of at least 3 characters",
    ],
    ["cases", !!f.casesSource.trim(), "Say where the cases file is"],
    ["members", !!f.membersSource.trim(), "Say where the members file is"],
    [
      "time",
      /^([01]\d|2[0-3]):[0-5]\d$/.test(f.runAt),
      "Write the time like 06:30, in UTC",
    ],
  ]);
  const create = async () => {
    try {
      await api("POST", "/api/iee/schedules", {
        ...f,
        label: f.label.trim(),
        casesSource: f.casesSource.trim(),
        membersSource: f.membersSource.trim(),
      });
      toast.success("Schedule saved. A different person turns it on.");
      setF({ ...f, label: "", casesSource: "", membersSource: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const turn = async (s: Sched, enabled: boolean) => {
    try {
      await api("POST", `/api/iee/schedules/${s.id}/enable`, { enabled });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const run = async (s: Sched) => {
    try {
      const r = await api<{ status: string; message: string }>(
        "POST",
        `/api/iee/schedules/${s.id}/run`,
      );
      if (r.status === "failed") toast.error(r.message);
      else toast.success(r.message);
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Scheduled loads"
      hint="Each day at the time you set (UTC), the files are read and loaded under the approved mapping. A failed load is tried up to 3 times that day and changes nothing already loaded."
      className="mb-4"
    >
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : !data?.length ? (
        <Empty>No scheduled loads are set up.</Empty>
      ) : (
        <ul className="divide-y">
          {data.map((s) => (
            <li key={s.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <b>{s.label}</b>
                <span>
                  {s.stateCode}, daily at {s.runAt} UTC
                </span>
                <Chip tone={s.enabled ? "ok" : "neutral"}>
                  {s.enabled ? "On" : "Off"}
                </Chip>
                {s.lastStatus && (
                  <Chip tone={s.lastStatus === "failed" ? "bad" : "ok"}>
                    {s.lastStatus === "failed"
                      ? "Last run failed"
                      : s.lastStatus === "unchanged"
                        ? "Last run: no change"
                        : "Last run worked"}
                  </Chip>
                )}
              </div>
              {s.lastMessage && (
                <p className="mt-1 text-muted-foreground">
                  {s.lastRunAt ? fmtD(s.lastRunAt) + ": " : ""}
                  {s.lastMessage}
                </p>
              )}
              <Actions>
                {has("iee:load") && !s.enabled && (
                  <Button
                    size="sm"
                    aria-label={`Turn on ${s.label}`}
                    onClick={safely(() => turn(s, true))}
                  >
                    Turn on
                  </Button>
                )}
                {(has("iee:load") || has("iee:configure")) && s.enabled && (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Turn off ${s.label}`}
                    onClick={safely(() => turn(s, false))}
                  >
                    Turn off
                  </Button>
                )}
                {has("iee:load") && (
                  <Button
                    size="sm"
                    variant="outline"
                    aria-label={`Run ${s.label} now`}
                    onClick={safely(() => run(s))}
                  >
                    Run now
                  </Button>
                )}
              </Actions>
            </li>
          ))}
        </ul>
      )}
      {has("iee:configure") && (
        <div className="mt-4">
          <h3 className="font-semibold">Set up a schedule</h3>
          <Form check={chk} onSubmit={chk.submit(create)}>
            <PickField
              id={chk.id("state")}
              error={chk.err("state")}
              label="Jurisdiction"
              value={f.stateCode}
              onChange={(v) => setF({ ...f, stateCode: v })}
              options={states.map((s) => ({
                value: s,
                label: jurisdictionName(s),
              }))}
              className="max-w-xs"
            />
            <TextField
              id={chk.id("label")}
              error={chk.err("label")}
              label="Name"
              hint="For example: Nightly extract"
              className="max-w-md"
              value={f.label}
              onChange={(e) => setF({ ...f, label: e.target.value })}
            />
            <PickField
              label="Where the files are"
              value={f.kind}
              onChange={(v) => setF({ ...f, kind: v })}
              options={KINDS}
              className="max-w-md"
            />
            <TextField
              id={chk.id("cases")}
              error={chk.err("cases")}
              label="Cases file"
              hint={
                f.kind === "path"
                  ? "The file name, for example cases.txt"
                  : "The full https address"
              }
              value={f.casesSource}
              onChange={(e) => setF({ ...f, casesSource: e.target.value })}
            />
            <TextField
              id={chk.id("members")}
              error={chk.err("members")}
              label="Members file"
              value={f.membersSource}
              onChange={(e) => setF({ ...f, membersSource: e.target.value })}
            />
            <TextField
              id={chk.id("time")}
              error={chk.err("time")}
              label="Time of day (UTC)"
              hint="For example 06:30"
              className="max-w-xs"
              value={f.runAt}
              onChange={(e) => setF({ ...f, runAt: e.target.value })}
            />
            <Actions>
              <Button type="submit">Save the schedule</Button>
            </Actions>
          </Form>
        </div>
      )}
    </Panel>
  );
}
