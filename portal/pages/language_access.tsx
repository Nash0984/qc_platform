// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Language access: the agency's languages and the language-help line for each, turning a language on for letters once its wording is in, ordered legal wording sections of fixed kinds with a source, the reading limit, the plain-language word list, interpreter requests, and a short report.
 * @module pages/language_access
 * @see X-13.5
 * @remarks
 * Data handled: Agency-entered wording and word lists; interpreter requests show a case id, a language and a date. Everything goes to the server; nothing is kept in the browser.
 * Access: language:manage to change anything; letter:send, letter:edit, letter:approve or call:handle to open the page and view. Interpreter requests tied to a case show only when the person may read that case, so letter:edit alone sees only requests with no case. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { InterpreterLists } from "@/components/app/interpreter_lists";
import { useState } from "react";
import { toast } from "sonner";
import {
  api,
  has,
  fmtD,
  type InterpreterOption,
  type InterpreterOptions,
  type Languages as LanguageList,
} from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const err = (e: unknown) => toast.error((e as Error).message);
/** Names for the codes in one of the agency's interpreter lists. A switched-off choice keeps its name for old requests. */
const names = (l: InterpreterOption[] | undefined) =>
  Object.fromEntries((l ?? []).map((o) => [o.code, o.label])) as Record<
    string,
    string
  >;
const onlyOn = (l: InterpreterOption[] | undefined) =>
  Object.fromEntries(
    (l ?? []).filter((o) => o.enabled).map((o) => [o.code, o.label]),
  ) as Record<string, string>;

type LanguageItem = LanguageList["languages"][number];
interface Section {
  key: string;
  title: string;
  content: string;
  source: string;
  sortOrder: number;
  enabled: boolean;
}
interface Term {
  term: string;
  plain: string;
  enabled: boolean;
}
interface InterpreterRequest {
  id: string;
  language: string;
  serviceType: string;
  context: string;
  neededOn: string | null;
  status: string;
  booking: "not_booked" | "booked" | "declined" | "unavailable";
  bookingReference: string | null;
  bookedFor: string | null;
  bookingNote: string | null;
}
interface LangReport {
  letters: { language: string; letters: number }[];
  households: { language: string; households: number }[];
  interpreterRequests: { language: string; status: string; n: number }[];
}

export default function LanguageAccess() {
  const [tab, setTab] = useUrlTab("languages", [
    "languages",
    "reading",
    "interpreters",
    "report",
  ]);
  return (
    <>
      <PageHead
        title="Language access"
        sub="The languages your agency uses in letters and other contact, the required wording for each, and help for people who need an interpreter."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="languages">Languages</TabsTrigger>
          <TabsTrigger value="reading">Plain language</TabsTrigger>
          <TabsTrigger value="interpreters">Interpreters</TabsTrigger>
          <TabsTrigger value="report">Report</TabsTrigger>
        </TabsList>
        <TabsContent value="languages">
          <Languages />
        </TabsContent>
        <TabsContent value="reading">
          <Reading />
        </TabsContent>
        <TabsContent value="interpreters">
          <Interpreters />
        </TabsContent>
        <TabsContent value="report">
          <Report />
        </TabsContent>
      </Tabs>
    </>
  );
}

function Languages() {
  const { data, error, loading, reload } = useApi<LanguageList>(
    "/api/language-access/languages",
  );
  const lib = useApi<{ code: string; name: string; native: string }[]>(
    "/api/language-access/library",
  );
  const [pick, setPick] = useState("");
  const chk = useCheck([["pick", !!pick, "Choose a language to add"]]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const canEdit = has("language:manage");
  const add = async () => {
    const l = (lib.data ?? []).find((x) => x.code === pick);
    if (!l) return;
    try {
      await api("PUT", `/api/language-access/languages/${l.code}`, {
        label: l.name,
        tagline: "",
        enabled: false,
      });
      setPick("");
      toast.success(`${l.name} added. Add its help line and wording next.`);
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const have = new Set((data?.languages ?? []).map((l) => l.code));
  return (
    <>
      <Panel title="Your languages" className="mb-4">
        <p className="mb-2">
          Your agency writes the wording for each language. Nothing is supplied
          for you. For each language:
        </p>
        <ol className="usa-process-list mb-4">
          <li className="usa-process-list__item">
            <h3 className="usa-process-list__heading">
              Add the language-help line
            </h3>
            <p className="margin-top-05">
              It tells readers how to get free language help.
            </p>
          </li>
          <li className="usa-process-list__item">
            <h3 className="usa-process-list__heading">
              Add the required wording
            </h3>
            <p className="margin-top-05">
              At least the fair hearing rights, copied from your jurisdiction's
              approved notice.
            </p>
          </li>
          <li className="usa-process-list__item">
            <h3 className="usa-process-list__heading">
              Turn the language on for letters
            </h3>
            <p className="margin-top-05">
              You can do this once steps 1 and 2 are saved.
            </p>
          </li>
        </ol>
        {!data?.languages?.length ? (
          <Empty>No languages yet. Add one below.</Empty>
        ) : (
          <div className="space-y-4">
            {data.languages.map((l) => (
              <LanguageRow
                key={l.code}
                l={l}
                canEdit={canEdit}
                onSaved={safely(reload)}
              />
            ))}
          </div>
        )}
      </Panel>
      {canEdit && (
        <Panel title="Add a language">
          <Form check={chk} onSubmit={chk.submit(add)}>
            <PickField
              id={chk.id("pick")}
              error={chk.err("pick")}
              className="max-w-sm"
              label="Language"
              value={pick}
              onChange={(v) => setPick(v || "")}
              placeholder="Choose a language"
              options={(lib.data ?? [])
                .filter((l) => !have.has(l.code))
                .map((l) => ({
                  value: l.code,
                  label: `${l.name} (${l.native})`,
                }))}
            />
            <Actions>
              <Button type="submit">Add language</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

function LanguageRow({
  l,
  canEdit,
  onSaved,
}: {
  l: LanguageItem;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const [f, setF] = useState({
    tagline: l.tagline,
    sourceNote: l.sourceNote ?? "",
    rtl: !!l.rtl,
  });
  const chk = useCheck([
    ["tagline", f.tagline.trim().length >= 2, "Write the language-help line"],
  ]);
  const put = (enabled: boolean, ok: string) => async () => {
    try {
      await api("PUT", `/api/language-access/languages/${l.code}`, {
        label: l.label,
        tagline: l.tagline,
        sourceNote: l.sourceNote ?? "",
        rtl: !!l.rtl,
        enabled,
      });
      toast.success(ok);
      onSaved();
    } catch (e) {
      err(e);
    }
  };
  const save = async () => {
    try {
      await api("PUT", `/api/language-access/languages/${l.code}`, {
        label: l.label,
        ...f,
        enabled: l.enabled,
      });
      toast.success("Help line saved");
      onSaved();
    } catch (e) {
      err(e);
    }
  };
  return (
    <details className="rounded border p-3" open={!l.ready}>
      <summary className="cursor-pointer font-bold">
        {l.label}{" "}
        {l.enabled && !l.ready ? (
          <Chip tone="warn">On, not ready</Chip>
        ) : (
          <>
            {l.ready ? (
              <Chip tone="ok">Ready</Chip>
            ) : (
              <Chip tone="warn">Not ready</Chip>
            )}{" "}
            {l.enabled ? <Chip tone="ok">On</Chip> : <Chip>Off</Chip>}
          </>
        )}{" "}
        {l.rtl && <Chip tone="info">Right to left</Chip>}
      </summary>
      <div className="mt-3">
        {l.ready ? (
          <p>
            {l.enabled
              ? `${l.label} is used in letters.`
              : `${l.label} is ready. Turn it on to use it in letters.`}
          </p>
        ) : (
          <p>
            {l.label} can't be used in letters yet.{" "}
            {!l.tagline?.trim() && "Add the language-help line. "}
            {!l.sections && "Add at least one required wording."}
          </p>
        )}
        {canEdit && (l.enabled || l.ready) && (
          <Actions>
            <Button
              variant={l.enabled ? "outline" : "default"}
              onClick={safely(
                put(
                  !l.enabled,
                  l.enabled
                    ? "Turned off for letters"
                    : "Turned on for letters",
                ),
              )}
            >
              {l.enabled ? "Turn off for letters" : "Turn on for letters"}
            </Button>
          </Actions>
        )}
      </div>
      <div className="mt-4 border-t pt-3">
        <h3 className="mb-2 text-lg font-bold">Language-help settings</h3>
        <Form check={canEdit ? chk : undefined} onSubmit={chk.submit(save)}>
          <AreaField
            id={chk.id("tagline")}
            error={chk.err("tagline")}
            label="Language-help line"
            rows={3}
            hint="The line that tells readers how to get free language help."
            disabled={!canEdit}
            value={f.tagline}
            onChange={(e) => setF({ ...f, tagline: e.target.value })}
          />
          <TextField
            optional
            label="Where this line comes from"
            hint="For example the agency notice it was copied from."
            disabled={!canEdit}
            value={f.sourceNote}
            onChange={(e) => setF({ ...f, sourceNote: e.target.value })}
          />
          <CheckRow
            disabled={!canEdit}
            checked={f.rtl}
            onChange={(v) => setF({ ...f, rtl: v })}
            label="This language reads right to left"
          />
          {canEdit && (
            <Actions>
              <Button type="submit">Save help line</Button>
            </Actions>
          )}
        </Form>
      </div>
      <Sections code={l.code} canEdit={canEdit} onSaved={onSaved} />
    </details>
  );
}

/** Kinds of required wording. The key links the same notice across languages, so it comes from this list, never from a title. */
const KINDS: Record<string, string> = {
  fair_hearing: "Fair hearing rights",
  nondiscrimination: "Nondiscrimination statement",
};

function Sections({
  code,
  canEdit,
  onSaved,
}: {
  code: string;
  canEdit: boolean;
  onSaved: () => void;
}) {
  const { data, error, loading, reload } = useApi<Section[]>(
    `/api/language-access/languages/${code}/sections`,
  );
  const blank = {
    key: "fair_hearing",
    title: "",
    content: "",
    source: "",
    editing: false,
  };
  const [f, setF] = useState(blank);
  const chk = useCheck([
    ["key", !!f.key, "Choose the kind of wording"],
    [
      "title",
      f.title.trim().length >= 2,
      "Enter the title shown in the letter",
    ],
    ["content", f.content.trim().length >= 2, "Paste the wording"],
    [
      "source",
      f.source.trim().length >= 3,
      "Say where the wording came from, at least 3 characters",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const list = data ?? [];
  const put = (
    s: Pick<Section, "key" | "title" | "content" | "source"> & {
      enabled?: boolean;
    },
    sortOrder: number,
  ) =>
    api("PUT", `/api/language-access/languages/${code}/sections/${s.key}`, {
      title: s.title,
      content: s.content,
      source: s.source,
      sortOrder,
      enabled: s.enabled ?? true,
    });
  const save = async () => {
    const old = list.find((s) => s.key === f.key);
    const order = old
      ? old.sortOrder
      : list.reduce((m, s) => Math.max(m, s.sortOrder ?? 0), 0) + 1;
    try {
      await put(f, order);
      toast.success(old ? "Wording saved" : "Wording added");
      setF(blank);
      void reload();
      onSaved();
    } catch (e) {
      err(e);
    }
  };
  const move = async (i: number, by: -1 | 1) => {
    const next = [...list];
    const [it] = next.splice(i, 1);
    next.splice(i + by, 0, it);
    try {
      await Promise.all(
        next.flatMap((s, j) => (s.sortOrder === j + 1 ? [] : [put(s, j + 1)])),
      );
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const kindName = (k: string) =>
    KINDS[k] ?? list.find((s) => s.key === k)?.title ?? "Other wording";
  const keyOpts = [
    ...new Set([...Object.keys(KINDS), ...list.map((s) => s.key)]),
  ].map((k) => ({ value: k, label: kindName(k) }));
  return (
    <div className="mt-4 border-t pt-3">
      <h3 className="mb-2 text-lg font-bold">Required wording</h3>
      {!list.length ? (
        <Empty>
          No wording yet. Add the fair hearing rights from your jurisdiction's
          approved notice.
        </Empty>
      ) : (
        <ul className="space-y-3">
          {list.map((s, i) => (
            <li key={s.key} className="rounded border p-3">
              <b>{s.title}</b> {!s.enabled && <Chip tone="warn">Off</Chip>}
              <p className="whitespace-pre-wrap">{s.content}</p>
              <p className="text-muted-foreground">Source: {s.source}</p>
              {canEdit && (
                <Actions>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setF({
                        key: s.key,
                        title: s.title,
                        content: s.content,
                        source: s.source,
                        editing: true,
                      })
                    }
                  >
                    Edit<span className="sr-only"> {s.title}</span>
                  </Button>
                  {i > 0 && (
                    <Button
                      variant="link"
                      size="sm"
                      onClick={safely(() => move(i, -1))}
                    >
                      Move up<span className="sr-only"> {s.title}</span>
                    </Button>
                  )}
                  {i < list.length - 1 && (
                    <Button
                      variant="link"
                      size="sm"
                      onClick={safely(() => move(i, 1))}
                    >
                      Move down<span className="sr-only"> {s.title}</span>
                    </Button>
                  )}
                </Actions>
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <Form check={chk} className="mt-3" onSubmit={chk.submit(save)}>
          {f.editing ? (
            <p className="font-bold">Editing: {kindName(f.key)}</p>
          ) : (
            <PickField
              id={chk.id("key")}
              error={chk.err("key")}
              className="max-w-sm"
              label="Kind of wording"
              hint="Wording of the same kind is matched across languages."
              value={f.key}
              onChange={(v) => setF({ ...f, key: v })}
              options={keyOpts}
            />
          )}
          <TextField
            id={chk.id("title")}
            error={chk.err("title")}
            label="Title shown in the letter"
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          />
          <AreaField
            id={chk.id("content")}
            error={chk.err("content")}
            label="Wording"
            rows={5}
            hint="Copy it from your jurisdiction's approved notice."
            value={f.content}
            onChange={(e) => setF({ ...f, content: e.target.value })}
          />
          <TextField
            id={chk.id("source")}
            error={chk.err("source")}
            label="Source"
            hint="The rule, law or notice the wording came from."
            value={f.source}
            onChange={(e) => setF({ ...f, source: e.target.value })}
          />
          <Actions>
            <Button type="submit">
              {f.editing ? "Save wording" : "Add wording"}
            </Button>
            {f.editing && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setF(blank)}
              >
                Cancel editing
              </Button>
            )}
          </Actions>
        </Form>
      )}
    </div>
  );
}

function Reading() {
  const langs = useApi<LanguageList>("/api/language-access/languages");
  const terms = useApi<Term[]>("/api/language-access/terms");
  const [grade, setGrade] = useState("");
  const [t, setT] = useState({ term: "", plain: "" });
  const g = Number(grade);
  const gradeChk = useCheck([
    [
      "grade",
      Number.isInteger(g) && g >= 3 && g <= 16,
      "Enter a grade from 3 to 16",
    ],
  ]);
  const termChk = useCheck([
    [
      "term",
      t.term.trim().length >= 2,
      "Enter the word or phrase, at least 2 characters",
    ],
    ["plain", !!t.plain.trim(), "Enter the plainer choice"],
  ]);
  if (langs.loading || terms.loading) return <Loading />;
  if (langs.error) return <ErrorBox e={langs.error} />;
  if (terms.error) return <ErrorBox e={terms.error} />;
  const canEdit = has("language:manage");
  const saveGrade = async () => {
    try {
      await api("PUT", "/api/language-access/reading-limit", {
        maxGrade: Number(grade),
      });
      toast.success("Saved");
      setGrade("");
      void langs.reload();
    } catch (e) {
      err(e);
    }
  };
  const saveTerm = async (term: string, plain: string, enabled = true) => {
    try {
      await api(
        "PUT",
        `/api/language-access/terms/${encodeURIComponent(term)}`,
        { plain, enabled },
      );
      setT({ term: "", plain: "" });
      void terms.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel
        title="Reading level"
        hint={`English letters are checked against this school grade. A letter above it gets a warning and can still be sent. Other languages are checked by a person who reads them. Now: grade ${langs.data?.maxGrade}.`}
        className="mb-4"
      >
        {canEdit ? (
          <Form check={gradeChk} onSubmit={gradeChk.submit(saveGrade)}>
            <TextField
              id={gradeChk.id("grade")}
              error={gradeChk.err("grade")}
              className="max-w-32"
              label="Highest grade"
              type="number"
              min={3}
              max={16}
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
            />
            <Actions>
              <Button type="submit">Save reading level</Button>
            </Actions>
          </Form>
        ) : (
          <p className="text-sm">A supervisor or director can change this.</p>
        )}
      </Panel>
      <Panel
        title="Words to replace"
        hint="When a letter uses a word on this list, the writer is shown the plainer choice."
        className="mb-4"
      >
        {!terms.data?.length && (
          <Empty>No words yet. Add the words your agency wants replaced.</Empty>
        )}
        <ul className="divide-y text-sm">
          {(terms.data ?? []).map((r) => (
            <li
              key={r.term}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <span>
                <b>{r.term}</b> → {r.plain}{" "}
                {!r.enabled && <Chip tone="warn">Off</Chip>}
              </span>
              {canEdit && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={safely(() => saveTerm(r.term, r.plain, !r.enabled))}
                >
                  {r.enabled ? "Turn off" : "Turn on"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {canEdit && (
        <Panel title="Add or change a word">
          <Form
            check={termChk}
            onSubmit={termChk.submit(() => saveTerm(t.term, t.plain))}
          >
            <TextField
              id={termChk.id("term")}
              error={termChk.err("term")}
              className="max-w-sm"
              label="Word or phrase"
              value={t.term}
              onChange={(e) => setT({ ...t, term: e.target.value })}
            />
            <TextField
              id={termChk.id("plain")}
              error={termChk.err("plain")}
              className="max-w-sm"
              label="Plainer choice"
              value={t.plain}
              onChange={(e) => setT({ ...t, plain: e.target.value })}
            />
            <Actions>
              <Button type="submit">Save word</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

function Interpreters() {
  const { data, error, loading, reload } = useApi<InterpreterRequest[]>(
    "/api/language-access/interpreter-requests",
  );
  const opts = useApi<InterpreterOptions>(
    "/api/language-access/interpreter-options",
  );
  const SERVICE = names(opts.data?.serviceTypes),
    CONTEXT = names(opts.data?.contexts),
    STATUS = names(opts.data?.statuses);
  const [f, setF] = useState({
    caseId: "",
    language: "",
    serviceType: "phone",
    context: "interview",
    neededOn: "",
    note: "",
  });
  const chk = useCheck([
    [
      "lang",
      f.language.trim().length >= 2,
      "Enter the language code, for example es",
    ],
  ]);
  if (loading || opts.loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (opts.error) return <ErrorBox e={opts.error} />;
  const canAsk =
    has("letter:send") || has("call:handle") || has("language:manage");
  const canUpdate = has("call:handle") || has("language:manage");
  const add = async () => {
    try {
      await api("POST", "/api/language-access/interpreter-requests", {
        language: f.language.trim(),
        serviceType: f.serviceType,
        context: f.context,
        ...(f.caseId.trim() ? { caseId: f.caseId.trim() } : {}),
        ...(f.neededOn ? { neededOn: f.neededOn } : {}),
        ...(f.note.trim() ? { note: f.note.trim() } : {}),
      });
      toast.success("Request recorded");
      setF({ ...f, caseId: "", note: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const rebook = async (id: string) => {
    try {
      const r = await api<{ booking: string; bookingReference?: string }>(
        "POST",
        `/api/language-access/interpreter-requests/${id}/book`,
        {},
      );
      if (r.booking === "booked")
        toast.success(`Booked. Reference ${r.bookingReference}`);
      else toast.warning("Not booked. The request is still open.");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const setStatus = async (id: string, status: string) => {
    try {
      await api(
        "PUT",
        `/api/language-access/interpreter-requests/${id}/status`,
        { status },
      );
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel
        title="Interpreter requests"
        hint="If your agency has set up an interpreter service, a new request is sent to it and a booked request shows as confirmed. If not, or if the service does not answer, the request stays open: book the interpreter by hand, then mark it confirmed."
        className="mb-4"
      >
        {!data?.length ? (
          <Empty>No interpreter requests.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {data.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  <b>{r.language}</b> · {SERVICE[r.serviceType]} ·{" "}
                  {CONTEXT[r.context]}
                  {r.neededOn
                    ? ` · needed ${fmtD(String(r.neededOn).slice(0, 10))}`
                    : ""}{" "}
                  ·{" "}
                  <Chip
                    tone={
                      r.status === "confirmed" || r.status === "completed"
                        ? "ok"
                        : "warn"
                    }
                  >
                    {STATUS[r.status]}
                  </Chip>
                  {r.booking === "booked" && (
                    <span>
                      {" "}
                      · Booked, reference {r.bookingReference}
                      {r.bookedFor
                        ? ` for ${fmtD(String(r.bookedFor).slice(0, 10))}`
                        : ""}
                    </span>
                  )}
                  {(r.booking === "declined" ||
                    r.booking === "unavailable") && (
                    <span> · Not booked: {r.bookingNote}</span>
                  )}
                </span>
                {canUpdate &&
                  r.status === "requested" &&
                  r.booking !== "booked" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Try to book the ${r.language} interpreter again`}
                      onClick={safely(() => rebook(r.id))}
                    >
                      Try to book again
                    </Button>
                  )}
                {canUpdate && (
                  <PickField
                    className="w-44"
                    label="Change status"
                    value={r.status}
                    onChange={safely(
                      (v) => v && v !== r.status && setStatus(r.id, v),
                    )}
                    options={Object.entries(onlyOn(opts.data?.statuses)).map(
                      ([value, label]) => ({ value, label }),
                    )}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {canAsk && (
        <Panel title="Request an interpreter">
          <Form check={chk} onSubmit={chk.submit(add)}>
            <TextField
              id={chk.id("lang")}
              error={chk.err("lang")}
              className="max-w-40"
              label="Language code"
              hint="For example es or vi."
              value={f.language}
              onChange={(e) => setF({ ...f, language: e.target.value })}
            />
            <PickField
              className="max-w-sm"
              label="Type of help"
              value={f.serviceType}
              onChange={(v) => setF({ ...f, serviceType: v || "phone" })}
              options={Object.entries(onlyOn(opts.data?.serviceTypes)).map(
                ([value, label]) => ({ value, label }),
              )}
            />
            <PickField
              className="max-w-sm"
              label="For a"
              value={f.context}
              onChange={(v) => setF({ ...f, context: v || "interview" })}
              options={Object.entries(onlyOn(opts.data?.contexts)).map(
                ([value, label]) => ({ value, label }),
              )}
            />
            <TextField
              optional
              className="max-w-sm"
              label="Review number"
              hint="Or the agency's case number."
              value={f.caseId}
              onChange={(e) => setF({ ...f, caseId: e.target.value })}
            />
            <TextField
              optional
              className="max-w-48"
              label="Needed on"
              type="date"
              value={f.neededOn}
              onChange={(e) => setF({ ...f, neededOn: e.target.value })}
            />
            <TextField
              optional
              label="Note"
              value={f.note}
              onChange={(e) => setF({ ...f, note: e.target.value })}
            />
            <Actions>
              <Button type="submit">Record request</Button>
            </Actions>
          </Form>
        </Panel>
      )}
      {has("language:manage") && (
        <InterpreterLists data={opts.data} reload={safely(opts.reload)} />
      )}
    </>
  );
}

function Report() {
  const { data, error, loading } = useApi<LangReport>(
    "/api/language-access/report",
  );
  const STATUS = names(
    useApi<InterpreterOptions>("/api/language-access/interpreter-options").data
      ?.statuses,
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const rows = <T,>(
    title: string,
    items: T[] | undefined,
    line: (r: T) => string,
  ) => (
    <Panel title={title} className="mb-4">
      {!items?.length ? (
        <Empty>Nothing yet.</Empty>
      ) : (
        <ul className="divide-y text-sm">
          {items.map((r, i) => (
            <li key={i} className="py-2">
              {line(r)}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
  return (
    <>
      {rows(
        "Letters made, by language",
        data?.letters,
        (r) => `${r.language}: ${r.letters}`,
      )}
      {rows(
        "Households by written language",
        data?.households,
        (r) => `${r.language}: ${r.households}`,
      )}
      {rows(
        "Interpreter requests",
        data?.interpreterRequests,
        (r) => `${r.language}, ${STATUS[r.status] ?? r.status}: ${r.n}`,
      )}
    </>
  );
}
