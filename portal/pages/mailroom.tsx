// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Benefits mail intake, worklist and agency queue administration.
 * @module pages/mailroom
 * @remarks Data handled: staff worklist and queue settings; no data kept in browser storage.
 * Access: mailroom:work for intake and work, mailroom:configure for settings.
 */
import { useState } from "react";
import { ApiError, api, errText, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Banner,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { PickField, TextField } from "@/components/app/form";
import { MailroomIntake } from "@/components/app/mailroom/mailroom_intake";
import {
  MailFlags,
  MailroomWorkItem,
  WorkHistory,
} from "@/components/app/mailroom/mailroom_work_item";
import {
  dateTime,
  type Queue,
  type QueueSettings,
  type Work,
  type WorkSummary,
} from "@/components/app/mailroom/mailroom_types";

const fields = [
  ["priority", "Urgent screening destination"],
  ["matching", "Uncertain match destination"],
  ["general", "General review destination"],
  ["escalation", "Overdue escalation destination"],
  ["priorityMinutes", "Minutes to escalate urgent screening"],
  ["matchingMinutes", "Minutes to escalate unresolved matching"],
] as const;

/** True when the agency has never saved its mailroom settings. That is a first step to take, not a failure. */
const notSetUp = (e: unknown) =>
  e instanceof ApiError && e.code === "MAILROOM_SETTINGS_NOT_CONFIGURED";

function QueueConfiguration() {
  const a = useApi<{ settings: QueueSettings; revision: number }>(
    "/api/mailroom/settings",
  );
  const history = useApi<
    (Work["history"][number] & {
      before: QueueSettings | null;
      after: QueueSettings;
    })[]
  >("/api/mailroom/settings/history");
  // Before the first save there is nothing to load: the form starts empty and saves as revision 0.
  const current = notSetUp(a.error) ? { settings: null, revision: 0 } : a.data;
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const save = async (f: FormData, revision: number) => {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await api("PUT", "/api/mailroom/settings", {
        revision,
        reason: f.get("reason"),
        settings: Object.fromEntries(
          fields.map(([k]) => [
            k,
            k.endsWith("Minutes") ? Number(f.get(k)) : f.get(k),
          ]),
        ),
      });
      setStatus("Operational queue settings saved.");
      await Promise.all([a.reload(), history.reload()]);
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Mailroom queue settings">
      <p className="mb-3">
        These settings control internal destinations and escalation. Zero
        minutes means immediate attention. Time changes apply to new intake and
        do not extend existing deadlines. They cannot change SNAP filing dates
        or statutory deadlines.
      </p>
      {a.error && !current ? (
        <ErrorBox e={a.error} />
      ) : !current ? (
        <Loading />
      ) : (
        <form
          className="space-y-3"
          key={current.revision}
          onSubmit={(e) => {
            e.preventDefault();
            void save(new FormData(e.currentTarget), current.revision);
          }}
        >
          {fields.map(([k, label]) => (
            <TextField
              key={k}
              label={label}
              name={k}
              required
              defaultValue={current.settings?.[k]}
              type={k.endsWith("Minutes") ? "number" : "text"}
              min={0}
              max={k === "priorityMinutes" ? 1440 : 10080}
              maxLength={160}
            />
          ))}
          <TextField
            label="Reason for the settings change"
            name="reason"
            required
            minLength={5}
            maxLength={500}
          />
          <Button type="submit" disabled={busy}>
            Save queue settings
          </Button>
        </form>
      )}
      {error && (
        <div role="alert">
          <Banner tone="bad">{error}</Banner>
        </div>
      )}
      {status && <p role="status">{status}</p>}
      <div className="mt-4">
        <h3 className="font-semibold">Queue settings history</h3>
        {history.error ? (
          <ErrorBox e={history.error} />
        ) : !history.data ? (
          <Loading />
        ) : !history.data.length ? (
          <p>No changes recorded.</p>
        ) : (
          history.data.map((event) => (
            <div className="border-b py-2" key={`${event.time}-${event.actor}`}>
              <WorkHistory events={[event]} />
              <ul className="list-disc pl-8">
                {fields
                  .filter(([k]) => event.before?.[k] !== event.after[k])
                  .map(([k, label]) => (
                    <li key={k}>
                      {label}: {event.before ? event.before[k] : "Not set"} →{" "}
                      {event.after[k]}
                    </li>
                  ))}
              </ul>
            </div>
          ))
        )}
      </div>
    </Panel>
  );
}

function Worklist({ go }: { go: (s: string) => void }) {
  const [id, setId] = useState<string | null>(null);
  const [mode, setMode] = useState("open");
  const [filter, setFilter] = useState("all");
  const [destination, setDestination] = useState("all");
  const [offset, setOffset] = useState(0);
  const [intake, setIntake] = useState(false);
  const w = useApi<{
    items: WorkSummary[];
    hasMore: boolean;
    destinations: Record<Queue, string>;
  }>(
    `/api/mailroom/work?mode=${mode}&filter=${filter}&destination=${destination}&offset=${offset}`,
  );
  const updated = () => {
    void w.reload();
  };
  if (id)
    return (
      <>
        <Button variant="outline" className="mb-4" onClick={() => setId(null)}>
          Back to mailroom worklist
        </Button>
        <MailroomWorkItem id={id} go={go} open={setId} updated={updated} />
      </>
    );
  return (
    <div className="space-y-4">
      <Button
        aria-expanded={intake}
        variant="outline"
        onClick={() => setIntake(!intake)}
      >
        {intake ? "Hide scan intake" : "Receive scanned mail"}
      </Button>
      {intake && <MailroomIntake done={updated} open={setId} />}
      <Panel title="Staff worklist">
        <p className="mb-3 text-sm text-muted-foreground">
          Urgency and uncertainty are separate. An unmatched item can still need
          immediate screening. Nothing is attached until a person confirms the
          case and pages.
        </p>
        <div className="mb-3 flex flex-wrap items-end gap-3 border-b border-border/70 pb-3">
          <PickField
            label="Work status"
            placeholder={null}
            value={mode}
            onChange={(v) => {
              setMode(v);
              setOffset(0);
            }}
            options={[
              { value: "open", label: "Open" },
              { value: "resolved", label: "Resolved" },
            ]}
          />
          <PickField
            label="Review flag"
            placeholder={null}
            value={filter}
            onChange={(v) => {
              setFilter(v);
              setOffset(0);
            }}
            options={[
              { value: "all", label: "All" },
              { value: "urgent", label: "Possible urgency" },
              { value: "uncertain", label: "Uncertain match" },
            ]}
          />
          <PickField
            label="Destination queue"
            placeholder={null}
            value={destination}
            onChange={(v) => {
              setDestination(v);
              setOffset(0);
            }}
            options={[
              { value: "all", label: "All destinations" },
              ...Object.entries(w.data?.destinations ?? {}).map(
                ([value, label]) => ({ value, label }),
              ),
            ]}
          />
          <Button variant="outline" onClick={updated}>
            Refresh worklist
          </Button>
          {w.data && (
            <p
              className="ml-auto self-center text-sm text-muted-foreground"
              role="status"
            >
              {w.data.items.length}{" "}
              {w.data.items.length === 1 ? "item" : "items"}
            </p>
          )}
        </div>
        {w.loading ? (
          <Loading />
        ) : notSetUp(w.error) ? (
          <Banner heading="The mailroom is not set up yet">
            {has("mailroom:configure")
              ? "Select Queue settings above and fill in the form. Mail items appear here after that."
              : "An administrator must fill in the queue settings first. Mail items appear here after that."}
          </Banner>
        ) : w.error ? (
          <ErrorBox e={w.error} />
        ) : !w.data?.items.length ? (
          <Empty>No mail items in this view.</Empty>
        ) : (
          <ul className="divide-y">
            {w.data.items.map((item) => (
              <li
                className="-mx-2 rounded-md px-2 py-3 transition-colors hover:bg-accent/30"
                key={item.id}
              >
                <Button
                  variant="link"
                  className="h-auto px-0 font-semibold"
                  onClick={() => setId(item.id)}
                >
                  {item.title}
                </Button>{" "}
                <MailFlags item={item} />
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {item.destination} · Review due {dateTime(item.dueAt)} ·{" "}
                  {item.assignedTo ? "Assigned" : "Unassigned"}
                </p>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2">
          {offset > 0 && (
            <Button
              variant="outline"
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              Previous items
            </Button>
          )}
          {w.data?.hasMore && (
            <Button variant="outline" onClick={() => setOffset(offset + 50)}>
              More items
            </Button>
          )}
        </div>
      </Panel>
    </div>
  );
}

export default function Mailroom({ go }: { go: (s: string) => void }) {
  const work = has("mailroom:work");
  const configure = has("mailroom:configure");
  const [settings, setSettings] = useState(!work);
  return (
    <>
      <PageHead
        title="Benefits mailroom"
        sub="Receive scans, screen for urgency, and hand off confirmed case evidence."
      />
      {work && configure && (
        <div className="mb-4 flex gap-2">
          <Button
            aria-pressed={!settings}
            variant={!settings ? "default" : "outline"}
            onClick={() => setSettings(false)}
          >
            Mail worklist
          </Button>
          <Button
            aria-pressed={settings}
            variant={settings ? "default" : "outline"}
            onClick={() => setSettings(true)}
          >
            Queue settings
          </Button>
        </div>
      )}
      {settings && configure ? (
        <QueueConfiguration />
      ) : work ? (
        <Worklist go={go} />
      ) : null}
    </>
  );
}
