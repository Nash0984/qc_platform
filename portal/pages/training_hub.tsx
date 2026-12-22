// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Training hub: take lessons and quizzes, see assignments and badges, and (for supervisors) assign lessons, view error trends against training, and add or check lessons.
 * @module pages/training_hub
 * @remarks
 * Data handled: The user's own assignments and quiz answers; the team view lists reviewer names with progress counts.
 * Access: Any signed-in user for their own training; My team and Errors and training need training:manage; Add or check lessons needs training:author or training:verify; Error patterns needs ca:read.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD, todayYmd } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { RadioGroup } from "@/components/ui/radio_group";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  Group,
  PickField,
  TextField,
  useCheck,
  RadioRow,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import Patterns from "@/pages/training";

interface Assigned {
  id: string;
  title: string;
  reason: string;
  due?: string | null;
  overdue?: boolean;
}
interface ModuleRow {
  id: string;
  title: string;
  status: string;
  kind?: string;
  required?: boolean;
  description?: string;
  minutes?: number | null;
  element?: string | number | null;
}
interface Badge {
  code: string;
  title: string;
  awardedAt: string;
}
interface Lesson {
  id: string;
  title: string;
  body: string;
  verification: string;
  keyTerms: { term: string; meaning: string }[];
  scenarios: { title: string; facts: string; answer: string }[];
  commonErrors: { title: string; explanation: string }[];
  citations: string[];
  questions: { prompt: string; options: string[] }[];
}
type ModuleDetail = ModuleRow & { objectives: string[]; lessons: Lesson[] };
interface Attempt {
  score: number;
  passScore: number;
  passed: boolean;
  badges?: string[];
  review: { lesson: string; i: number; correct: number; explanation: string }[];
}
interface Progress {
  userId: string;
  name: string;
  passed: number;
  outstanding: number;
}
interface Trend {
  window: {
    current: [string, string];
    previous: [string, string];
  };
  population: {
    source: string;
    unit: string;
    reviews: { current: number; previous: number };
    limitation: string;
  };
  elements: {
    element: string | number;
    current: number;
    previous: number;
    trend: "up" | "down" | "flat";
    modules: { title: string }[];
  }[];
  uncovered: (string | number)[];
}

const today = () => todayYmd().slice(0, 7);
const err = (e: unknown) => toast.error((e as Error).message);

/** Training: take lessons, see what is assigned to you, and (for supervisors) assign training and see which errors need it. */
export default function TrainingHub({ go }: { go: (t: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const manage = has("training:manage");
  const author = has("training:author") || has("training:verify");
  const tabs: [string, string, boolean][] = [
    ["mine", "My training", true],
    ["library", "All lessons", true],
    ["badges", "My badges", true],
    ["team", "My team", manage || has("training:progress:team")],
    ["trends", "Errors and training", manage],
    ["patterns", "Error patterns", has("ca:read")],
    ["create", "Add or check lessons", author],
  ];
  const [tab, setTab] = useUrlTab(
    "mine",
    tabs.filter((t) => t[2]).map((t) => t[0]),
  );
  if (open) return <ModuleView id={open} onBack={() => setOpen(null)} />;
  return (
    <>
      <PageHead title="Training" sub="Lessons on reviewing cases correctly." />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start">
          {tabs
            .filter((t) => t[2])
            .map(([k, l]) => (
              <TabsTrigger key={k} value={k}>
                {l}
              </TabsTrigger>
            ))}
        </TabsList>
        <TabsContent value="mine">
          <Mine onOpen={setOpen} toLibrary={() => setTab("library")} />
        </TabsContent>
        <TabsContent value="library">
          <Library onOpen={setOpen} />
        </TabsContent>
        <TabsContent value="badges">
          <Badges />
        </TabsContent>
        {(manage || has("training:progress:team")) && (
          <TabsContent value="team">
            <Team canAssign={manage} />
          </TabsContent>
        )}
        {manage && (
          <TabsContent value="trends">
            <Trends />
          </TabsContent>
        )}
        {has("ca:read") && (
          <TabsContent value="patterns">
            <Patterns go={go} />
          </TabsContent>
        )}
        {author && (
          <TabsContent value="create">
            <Author />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

function Mine({
  onOpen,
  toLibrary,
}: {
  onOpen: (id: string) => void;
  toLibrary: () => void;
}) {
  const { data, error, loading } = useApi<Assigned[]>("/api/training/mine");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  return (
    <Panel title="Assigned to me">
      {!data?.length ? (
        <Empty>
          Nothing is assigned to you right now.
          <div className="mt-3">
            <Button variant="outline" onClick={toLibrary}>
              Browse all lessons
            </Button>
          </div>
        </Empty>
      ) : (
        <ul className="divide-y">
          {data.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <div>
                <Button
                  variant="link"
                  className="h-auto p-0 font-bold"
                  onClick={() => onOpen(a.id)}
                >
                  {a.title}
                </Button>
                <div className="text-muted-foreground">Why: {a.reason}</div>
              </div>
              {a.due && (
                <Chip tone={a.overdue ? "bad" : "neutral"}>
                  {a.overdue ? "Late. Was due " : "Due "}
                  {fmtD(a.due)}
                </Chip>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Library({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, error, loading } = useApi<ModuleRow[]>("/api/training/modules");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const list = (data ?? []).filter((m) => m.status === "published");
  return (
    <Panel title="All lessons">
      {!list.length ? (
        <Empty>No lessons have been published yet.</Empty>
      ) : (
        <ul className="divide-y">
          {list.map((m) => (
            <li key={m.id} className="py-3">
              <Button
                variant="link"
                className="h-auto p-0 font-bold"
                onClick={() => onOpen(m.id)}
              >
                {m.title}
              </Button>{" "}
              {m.kind === "guide" && <Chip>Guide</Chip>}{" "}
              {m.required && <Chip tone="warn">Required</Chip>}
              <div className="text-muted-foreground">{m.description}</div>
              <div className="text-sm text-muted-foreground">
                {m.minutes ? `${m.minutes} minutes` : ""}
                {m.element ? ` · About element ${m.element}` : ""}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Badges() {
  const { data, error, loading } = useApi<Badge[]>("/api/training/badges/mine");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  return (
    <Panel title="Badges I have earned">
      {!data?.length ? (
        <Empty>No badges yet. You earn them by passing lessons.</Empty>
      ) : (
        <ul className="space-y-2 text-sm">
          {data.map((b) => (
            <li key={b.code}>
              <Chip tone="ok">{b.title}</Chip>{" "}
              <span className="text-muted-foreground">
                earned {fmtD(b.awardedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function ModuleView({ id, onBack }: { id: string; onBack: () => void }) {
  const { data, error, loading } = useApi<ModuleDetail>(
    `/api/training/modules/${id}`,
  );
  const [ans, setAns] = useState<Record<string, number[]>>({});
  const [res, setRes] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const m = data!;
  const hasQuiz = m.lessons.some((l) => l.questions.length);
  const pick = (lid: string, qi: number, v: number) =>
    setAns((a) => {
      const x = [...(a[lid] ?? [])];
      x[qi] = v;
      return { ...a, [lid]: x };
    });
  const total = m.lessons.reduce((s, l) => s + l.questions.length, 0);
  const answered = m.lessons.reduce(
    (s, l) =>
      s +
      l.questions.filter((_, i) => (ans[l.id] ?? [])[i] !== undefined).length,
    0,
  );
  const submit = async () => {
    setBusy(true);
    try {
      setRes(
        await api("POST", `/api/training/modules/${id}/attempt`, {
          answers: ans,
        }),
      );
    } catch (e) {
      err(e);
    }
    setBusy(false);
  };
  const read = async () => {
    try {
      await api("POST", `/api/training/modules/${id}/read`, {});
      toast.success("Marked as read");
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Button variant="link" className="mb-3 h-auto p-0" onClick={onBack}>
        Back to training
      </Button>
      <PageHead title={m.title} sub={m.description} />
      {m.objectives.length > 0 && (
        <Panel title="What you will learn" className="mb-4">
          <ul className="list-disc pl-5 text-sm">
            {m.objectives.map((o: string) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Panel>
      )}
      {m.lessons.map((l) => (
        <Panel
          key={l.id}
          title={l.title}
          className="mb-4"
          actions={
            l.verification !== "verified" ? (
              <Chip tone="warn">Not yet checked by a second person</Chip>
            ) : undefined
          }
        >
          <div className="whitespace-pre-line text-sm">{l.body}</div>
          {l.keyTerms.length > 0 && (
            <dl className="mt-3 text-sm">
              {l.keyTerms.map((k) => (
                <div key={k.term} className="mt-1">
                  <dt className="inline font-semibold">{k.term}: </dt>
                  <dd className="inline">{k.meaning}</dd>
                </div>
              ))}
            </dl>
          )}
          {l.scenarios.map((s) => (
            <details key={s.title} className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">
                Example: {s.title}
              </summary>
              <p className="mt-1">{s.facts}</p>
              <p className="mt-1 font-medium">Answer: {s.answer}</p>
            </details>
          ))}
          {l.commonErrors.length > 0 && (
            <div className="mt-3 text-sm">
              <h3 className="font-semibold">Mistakes to avoid</h3>
              <ul className="list-disc pl-5">
                {l.commonErrors.map((c) => (
                  <li key={c.title}>
                    <b>{c.title}.</b> {c.explanation}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {l.citations.length > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              Where this comes from: {l.citations.join("; ")}
            </p>
          )}
          {l.questions.map((q, qi) => (
            <fieldset key={qi} className="mt-4 border-t pt-3" disabled={!!res}>
              <legend className="font-medium">
                Question {qi + 1}. {q.prompt}
              </legend>
              <RadioGroup
                className="mt-1"
                disabled={!!res}
                value={
                  (ans[l.id] ?? [])[qi] === undefined
                    ? ""
                    : String((ans[l.id] ?? [])[qi])
                }
                onValueChange={(v) => pick(l.id, qi, Number(v))}
              >
                {q.options.map((o: string, oi: number) => (
                  <RadioRow key={oi} value={String(oi)} label={o} />
                ))}
              </RadioGroup>
              {res &&
                (() => {
                  const r = res.review.find(
                    (x) => x.lesson === l.id && x.i === qi,
                  );
                  return r ? (
                    <p
                      className={`mt-1 ${(ans[l.id] ?? [])[qi] === r.correct ? "text-ok" : "text-bad"}`}
                    >
                      {(ans[l.id] ?? [])[qi] === r.correct
                        ? "Correct."
                        : `Not quite. The right answer is: ${q.options[r.correct]}.`}{" "}
                      {r.explanation}
                    </p>
                  ) : null;
                })()}
            </fieldset>
          ))}
        </Panel>
      ))}
      {hasQuiz ? (
        res ? (
          <div role="status">
            <Banner tone={res.passed ? "ok" : "warn"}>
              You scored {res.score}%. The pass mark is {res.passScore}%.{" "}
              {res.passed
                ? "You passed."
                : "You did not pass this time. Ask your supervisor if you have attempts left."}
              {res.badges?.length
                ? ` You earned: ${res.badges.join(", ")}.`
                : ""}
            </Banner>
          </div>
        ) : (
          <Button disabled={busy || answered < total} onClick={safely(submit)}>
            Check my answers ({answered} of {total} answered)
          </Button>
        )
      ) : (
        <Button onClick={safely(read)}>I have read this</Button>
      )}
    </>
  );
}

function Team({ canAssign }: { canAssign: boolean }) {
  const prog = useApi<Progress[]>("/api/training/progress");
  const mods = useApi<ModuleRow[]>(canAssign ? "/api/training/modules" : null);
  const [f, setF] = useState({ moduleId: "", due: "", reason: "" });
  const [who, setWho] = useState<string[]>([]);
  const chk = useCheck([
    ["lesson", !!f.moduleId, "Choose a lesson"],
    ["who", who.length > 0, "Choose at least one person"],
    ["why", f.reason.trim().length >= 3, "Say why you are assigning this"],
  ]);
  if (prog.loading || mods.loading) return <Loading />;
  if (prog.error) return <ErrorBox e={prog.error} />;
  const ok = f.moduleId && who.length && f.reason.trim().length >= 3;
  const send = async () => {
    if (!ok) return;
    try {
      await api("POST", `/api/training/modules/${f.moduleId}/push`, {
        userIds: who,
        reason: f.reason.trim(),
        ...(f.due ? { due: f.due } : {}),
      });
      toast.success("Lesson assigned");
      setWho([]);
      void prog.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      {canAssign && (
        <Panel
          title="Assign a lesson"
          hint="Choose the lesson and the people, then say why."
          className="mb-4"
        >
          <Form check={chk} onSubmit={chk.submit(send)}>
            <PickField
              className="max-w-md"
              label="Lesson"
              id={chk.id("lesson")}
              error={chk.err("lesson")}
              placeholder="Choose a lesson"
              value={f.moduleId}
              onChange={(v) => setF({ ...f, moduleId: v })}
              options={(mods.data ?? [])
                .filter((m) => m.status === "published")
                .map((m) => ({ value: m.id, label: m.title }))}
            />
            <Group legend="People" id={chk.id("who")} error={chk.err("who")}>
              {(prog.data ?? []).map((p) => (
                <CheckRow
                  key={p.userId}
                  label={p.name}
                  checked={who.includes(p.userId)}
                  onChange={(v) =>
                    setWho(
                      v
                        ? [...who, p.userId]
                        : who.filter((x) => x !== p.userId),
                    )
                  }
                />
              ))}
            </Group>
            <TextField
              optional
              className="max-w-xs"
              label="Due date"
              type="date"
              value={f.due}
              onChange={(e) => setF({ ...f, due: e.target.value })}
            />
            <TextField
              label="Why are you assigning this?"
              id={chk.id("why")}
              error={chk.err("why")}
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
            <Actions>
              <Button type="submit">Assign</Button>
            </Actions>
          </Form>
        </Panel>
      )}
      <Panel title="Progress">
        <Table aria-label="Training progress by person">
          <TableCaption className="sr-only">
            Training progress for your team
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Passed</TableHead>
              <TableHead>Still to do</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(prog.data ?? []).map((p) => (
              <TableRow key={p.userId}>
                <TableCell className="font-medium">{p.name}</TableCell>
                <TableCell>{p.passed}</TableCell>
                <TableCell>
                  {p.outstanding ? (
                    <Chip tone="warn">{p.outstanding}</Chip>
                  ) : (
                    "0"
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}

function Trends() {
  const [end, setEnd] = useState(today());
  const [n, setN] = useState(3);
  const { data, error, loading } = useApi<Trend>(
    `/api/training/error-trends?endMonth=${end}&months=${n}`,
    [],
  );
  return (
    <Panel
      title="QC finding counts and related training"
      hint="Compares counted findings across two periods of completed QC reviews. Training coverage is a topic match, not a measured training effect."
    >
      <div className="mb-4 flex flex-wrap gap-4">
        <TextField
          className="w-52"
          label="Last month to include"
          type="month"
          value={end}
          onChange={(e) => e.target.value && setEnd(e.target.value)}
        />
        <PickField
          className="w-52"
          label="Months to compare"
          value={String(n)}
          onChange={(v) => v && setN(Number(v))}
          placeholder="3"
          options={[1, 2, 3, 6, 12].map((x) => ({
            value: String(x),
            label: String(x),
          }))}
        />
      </div>
      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorBox e={error} />
      ) : (
        <>
          <div className="mb-4 rounded-md border p-3">
            <h3 className="font-semibold">
              Count basis and comparison periods
            </h3>
            <dl className="mt-2 grid min-w-0 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="font-semibold">Current period</dt>
                <dd className="break-words">
                  {data!.window.current[0]} to {data!.window.current[1]}
                  {" · "}
                  {data!.population.reviews.current} cleared QC reviews
                  {data!.population.reviews.current === 0 &&
                    " — no cleared QC reviews are available"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Previous period</dt>
                <dd className="break-words">
                  {data!.window.previous[0]} to {data!.window.previous[1]}
                  {" · "}
                  {data!.population.reviews.previous} cleared QC reviews
                  {data!.population.reviews.previous === 0 &&
                    " — no cleared QC reviews are available"}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Count source</dt>
                <dd className="break-words">{data!.population.source}</dd>
              </div>
              <div className="min-w-0">
                <dt className="font-semibold">Counted unit</dt>
                <dd className="break-words">{data!.population.unit}</dd>
              </div>
              <div className="min-w-0 sm:col-span-2">
                <dt className="font-semibold">Limitation</dt>
                <dd className="break-words">{data!.population.limitation}</dd>
              </div>
            </dl>
          </div>
          {!data!.elements.length ? (
            <Empty>
              {data!.population.reviews.current === 0 ||
              data!.population.reviews.previous === 0
                ? "No cleared QC reviews are available in one or both comparison periods, so the finding counts cannot be compared."
                : "No counted findings were returned for these periods."}
            </Empty>
          ) : (
            <>
              {data!.uncovered.length > 0 && (
                <Banner tone="warn">
                  No training covers element
                  {data!.uncovered.length > 1 ? "s" : ""}{" "}
                  {data!.uncovered.join(", ")}. These elements had counted
                  findings during the selected periods.
                </Banner>
              )}
              <div
                className="overflow-x-auto"
                tabIndex={0}
                role="region"
                aria-label="Counted QC findings by element and period"
              >
                <Table
                  aria-label="Counted QC findings by element and period"
                  className="min-w-[42rem]"
                >
                  <TableCaption className="sr-only">
                    Counted findings by element compared with related training
                  </TableCaption>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Element</TableHead>
                      <TableHead>Current finding count</TableHead>
                      <TableHead>Previous finding count</TableHead>
                      <TableHead>Count direction</TableHead>
                      <TableHead>Related training</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data!.elements.map((e) => (
                      <TableRow key={e.element}>
                        <TableCell className="font-medium">
                          {e.element}
                        </TableCell>
                        <TableCell>{e.current}</TableCell>
                        <TableCell>{e.previous}</TableCell>
                        <TableCell>
                          {e.trend === "up" ? (
                            <Chip tone="bad">More counted</Chip>
                          ) : e.trend === "down" ? (
                            <Chip tone="ok">Fewer counted</Chip>
                          ) : (
                            <Chip>Same count</Chip>
                          )}
                        </TableCell>
                        <TableCell>
                          {e.modules.length ? (
                            e.modules.map((m) => m.title).join(", ")
                          ) : (
                            <Chip tone="warn">None</Chip>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </>
      )}
    </Panel>
  );
}

function Author() {
  const list = useApi<ModuleRow[]>("/api/training/modules");
  const [json, setJson] = useState("");
  const add = async () => {
    try {
      JSON.parse(json);
    } catch {
      return toast.error(
        "That is not valid JSON. Check for a missing comma or quote.",
      );
    }
    try {
      await api("POST", "/api/training/modules", JSON.parse(json));
      toast.success("Saved as a draft");
      setJson("");
      void list.reload();
    } catch (e) {
      err(e);
    }
  };
  const drafts = (list.data ?? []).filter((m) => m.status === "draft");
  return (
    <>
      <Panel
        title="Add lessons"
        hint="Paste a lesson file in JSON format. It is saved as a draft. Nobody sees it until a second person checks every lesson and it is published."
        className="mb-4"
      >
        <Form onSubmit={safely(add)}>
          <AreaField
            label="Lesson file (JSON)"
            rows={8}
            className="[&_textarea]:mono"
            value={json}
            onChange={(e) => setJson(e.target.value)}
          />
          <Actions>
            <Button type="submit" disabled={!json.trim()}>
              Save as draft
            </Button>
          </Actions>
        </Form>
      </Panel>
      <Panel title="Drafts waiting to be checked">
        {!drafts.length ? (
          <Empty>
            No lesson drafts. Paste a lesson above and save it as a draft.
          </Empty>
        ) : (
          <ul className="divide-y">
            {drafts.map((m) => (
              <Draft key={m.id} m={m} onDone={safely(list.reload)} />
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}

function Draft({ m, onDone }: { m: ModuleRow; onDone: () => void }) {
  const { data, reload } = useApi<ModuleDetail>(
    `/api/training/modules/${m.id}`,
  );
  const [note, setNote] = useState("");
  const verify = async (lid: string) => {
    try {
      await api("POST", `/api/training/lessons/${lid}/verify`, {
        note: note.trim(),
      });
      toast.success("Lesson checked");
      setNote("");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const publish = async () => {
    try {
      await api("POST", `/api/training/modules/${m.id}/publish`, {});
      toast.success("Published");
      onDone();
    } catch (e) {
      err(e);
    }
  };
  return (
    <li className="py-3">
      <div className="font-semibold">{m.title}</div>
      {(data?.lessons ?? []).map((l) => (
        <div key={l.id} className="mt-2 flex flex-wrap items-end gap-3">
          <span>{l.title}</span>
          {l.verification === "verified" ? (
            <Chip tone="ok">Checked</Chip>
          ) : has("training:verify") ? (
            <>
              <TextField
                label="What did you check against the source?"
                className="w-full sm:w-72"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <Button
                variant="outline"
                size="sm"
                disabled={note.trim().length < 3}
                onClick={safely(() => verify(l.id))}
              >
                Mark as checked
              </Button>
            </>
          ) : (
            <Chip tone="warn">Waiting for a check</Chip>
          )}
        </div>
      ))}
      {has("training:manage") && (
        <Button className="mt-3" onClick={safely(publish)}>
          Publish
        </Button>
      )}
    </li>
  );
}
