// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Language access: the State's languages and the language-help line for each, titled legal wording sections with a source, the reading limit, the plain-language word list, interpreter requests, and a short report.
 * @module pages/LanguageAccess
 * @see X-13.5
 * @remarks
 * Data handled: State-entered wording and word lists; interpreter requests show a case id, a language and a date. Everything goes to the server; nothing is kept in the browser.
 * Access: language:manage to change anything; letter:send, letter:edit, letter:approve or call:handle to open the page and view. Enforced by App and the server.
 */
import { InterpreterLists } from "@/components/app/InterpreterLists";
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Actions, AreaField, Form, PickField, TextField } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const err = (e: unknown) => toast.error((e as Error).message);
/** Names for the codes in one of the State's interpreter lists. A switched-off choice keeps its name for old requests. */
const names = (l: any[] | undefined) => Object.fromEntries((l ?? []).map((o) => [o.code, o.label])) as Record<string, string>;
const onlyOn = (l: any[] | undefined) => Object.fromEntries((l ?? []).filter((o) => o.enabled).map((o) => [o.code, o.label])) as Record<string, string>;

export default function LanguageAccess() {
  return (
    <>
      <PageHead title="Language access" sub="The languages your State uses in letters and other contact, the required wording for each, and help for people who need an interpreter." />
      <Tabs defaultValue="languages">
        <TabsList className="mb-4"><TabsTrigger value="languages">Languages</TabsTrigger><TabsTrigger value="reading">Plain language</TabsTrigger><TabsTrigger value="interpreters">Interpreters</TabsTrigger><TabsTrigger value="report">Report</TabsTrigger></TabsList>
        <TabsContent value="languages"><Languages /></TabsContent>
        <TabsContent value="reading"><Reading /></TabsContent>
        <TabsContent value="interpreters"><Interpreters /></TabsContent>
        <TabsContent value="report"><Report /></TabsContent>
      </Tabs>
    </>
  );
}

function Languages() {
  const { data, error, loading, reload } = useApi<any>("/api/language-access/languages");
  const lib = useApi<any[]>("/api/language-access/library");
  const [pick, setPick] = useState("");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const canEdit = has("language:manage");
  const add = async () => { const l = (lib.data ?? []).find((x) => x.code === pick); if (!l) return; try { await api("PUT", `/api/language-access/languages/${l.code}`, { label: l.name, tagline: "", enabled: true }); setPick(""); reload(); } catch (e) { err(e); } };
  const have = new Set((data?.languages ?? []).map((l: any) => l.code));
  return (
    <>
      <Panel title="Your languages" hint="Your State writes the language-help line and the fair hearing wording for each language. Nothing is supplied for you. A language cannot be used in letters until both are filled in." className="mb-4">
        {!data?.languages?.length ? <Empty>No languages yet. Add one below.</Empty> : <div className="space-y-4">{data.languages.map((l: any) => <LanguageRow key={l.code} l={l} canEdit={canEdit} onSaved={reload} />)}</div>}
      </Panel>
      {canEdit && (
        <Panel title="Add a language">
          <Form onSubmit={add}>
            <PickField className="max-w-sm" label="Language" value={pick} onChange={(v) => setPick(v || "")} placeholder="Choose a language" options={(lib.data ?? []).filter((l) => !have.has(l.code)).map((l) => ({ value: l.code, label: `${l.name} (${l.native})` }))} />
            <Actions><Button type="submit" disabled={!pick}>Add language</Button></Actions>
          </Form>
        </Panel>)}
    </>
  );
}

function LanguageRow({ l, canEdit, onSaved }: { l: any; canEdit: boolean; onSaved: () => void }) {
  const [f, setF] = useState({ tagline: l.tagline, sourceNote: l.sourceNote ?? "", enabled: l.enabled, rtl: !!l.rtl });
  const save = async () => { try { await api("PUT", `/api/language-access/languages/${l.code}`, { label: l.label, ...f }); toast.success("Saved"); onSaved(); } catch (e) { err(e); } };
  return (
    <details className="rounded border p-3" open={!l.ready}>
      <summary className="cursor-pointer font-medium">{l.label} {l.ready ? <Chip tone="ok">Ready</Chip> : <Chip tone="warn">Wording missing</Chip>} {!l.enabled && <Chip tone="warn">Off</Chip>} {l.rtl && <Chip tone="info">Reads right to left</Chip>}</summary>
      <Form className="mt-3" onSubmit={save}>
        <AreaField label="Language-help line" rows={3} hint="The line that tells readers how to get free language help." disabled={!canEdit} value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} />
        <TextField optional label="Where this line comes from" hint="For example the State notice it was copied from." disabled={!canEdit} value={f.sourceNote} onChange={(e) => setF({ ...f, sourceNote: e.target.value })} />
        <label className="flex min-h-11 items-center gap-3"><Checkbox disabled={!canEdit} checked={f.enabled} onCheckedChange={(v) => setF({ ...f, enabled: !!v })} /> Use this language</label>
        <label className="flex min-h-11 items-center gap-3"><Checkbox disabled={!canEdit} checked={f.rtl} onCheckedChange={(v) => setF({ ...f, rtl: !!v })} /> This language reads right to left</label>
        {canEdit && <Actions><Button type="submit">Save</Button></Actions>}
      </Form>
      <Sections code={l.code} canEdit={canEdit} onSaved={onSaved} />
    </details>
  );
}

function Sections({ code, canEdit, onSaved }: { code: string; canEdit: boolean; onSaved: () => void }) {
  const { data, error, loading, reload } = useApi<any[]>(`/api/language-access/languages/${code}/sections`);
  const [f, setF] = useState({ key: "fair_hearing", title: "", content: "", source: "", sortOrder: "1" });
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const save = async (s: { key: string; title: string; content: string; source: string; sortOrder: number; enabled?: boolean }) => { try { await api("PUT", `/api/language-access/languages/${code}/sections/${s.key}`, { title: s.title, content: s.content, source: s.source, sortOrder: s.sortOrder, enabled: s.enabled ?? true }); toast.success("Saved"); reload(); onSaved(); } catch (e) { err(e); } };
  return (
    <div className="mt-4 border-t pt-3">
      <h3 className="mb-2 text-base font-semibold">Required wording (such as fair hearing rights)</h3>
      {!data?.length ? <Empty>No wording yet. Add the fair hearing wording from your State's approved notice.</Empty> : <ul className="space-y-3 text-sm">{data.map((s) => (
        <li key={s.key} className="rounded border p-2"><b>{s.title}</b> {!s.enabled && <Chip tone="warn">Off</Chip>}<p className="whitespace-pre-wrap">{s.content}</p><p className="text-muted-foreground">Source: {s.source}</p>
          {canEdit && <Button className="mt-1" variant="outline" size="sm" onClick={() => setF({ key: s.key, title: s.title, content: s.content, source: s.source, sortOrder: String(s.sortOrder) })}>Edit</Button>}</li>))}</ul>}
      {canEdit && (
        <Form className="mt-3" onSubmit={() => save({ ...f, sortOrder: Number(f.sortOrder) || 0 })}>
          <TextField className="max-w-sm" label="Short name" hint="Lowercase letters and underscores, for example fair_hearing." value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} />
          <TextField label="Title shown in the letter" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          <AreaField label="Wording" rows={5} hint="Copy it from your State's approved notice." value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
          <TextField label="Source" hint="The rule, law or notice the wording came from." value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
          <TextField className="max-w-[8rem]" label="Order" type="number" min={0} value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: e.target.value })} />
          <Actions><Button type="submit" disabled={f.title.trim().length < 2 || f.content.trim().length < 2 || f.source.trim().length < 3}>Save wording</Button></Actions>
        </Form>)}
    </div>
  );
}

function Reading() {
  const langs = useApi<any>("/api/language-access/languages");
  const terms = useApi<any[]>("/api/language-access/terms");
  const [grade, setGrade] = useState(""); const [t, setT] = useState({ term: "", plain: "" });
  if (langs.loading || terms.loading) return <Loading />; if (langs.error) return <ErrorBox e={langs.error} />; if (terms.error) return <ErrorBox e={terms.error} />;
  const canEdit = has("language:manage");
  const saveGrade = async () => { try { await api("PUT", "/api/language-access/reading-limit", { maxGrade: Number(grade) }); toast.success("Saved"); setGrade(""); langs.reload(); } catch (e) { err(e); } };
  const saveTerm = async (term: string, plain: string, enabled = true) => { try { await api("PUT", `/api/language-access/terms/${encodeURIComponent(term)}`, { plain, enabled }); setT({ term: "", plain: "" }); terms.reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Reading level" hint={`English letters are checked against this school grade. A letter above it gets a warning and can still be sent. Other languages are checked by a person who reads them. Now: grade ${langs.data?.maxGrade}.`} className="mb-4">
        {canEdit ? <Form onSubmit={saveGrade}><TextField className="max-w-[8rem]" label="Highest grade" type="number" min={3} max={16} value={grade} onChange={(e) => setGrade(e.target.value)} /><Actions><Button type="submit" disabled={!grade}>Save</Button></Actions></Form> : <p className="text-sm">A supervisor or director can change this.</p>}
      </Panel>
      <Panel title="Words to replace" hint="When a letter uses a word on this list, the writer is shown the plainer choice." className="mb-4">
        {!terms.data?.length && <Empty>No words yet. Add the words your State wants replaced.</Empty>}<ul className="divide-y text-sm">{(terms.data ?? []).map((r) => (
          <li key={r.term} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{r.term}</b> → {r.plain} {!r.enabled && <Chip tone="warn">Off</Chip>}</span>
            {canEdit && <Button variant="outline" size="sm" onClick={() => saveTerm(r.term, r.plain, !r.enabled)}>{r.enabled ? "Turn off" : "Turn on"}</Button>}</li>))}</ul>
      </Panel>
      {canEdit && <Panel title="Add or change a word"><Form onSubmit={() => saveTerm(t.term, t.plain)}>
        <TextField className="max-w-sm" label="Word or phrase" value={t.term} onChange={(e) => setT({ ...t, term: e.target.value })} />
        <TextField className="max-w-sm" label="Plainer choice" value={t.plain} onChange={(e) => setT({ ...t, plain: e.target.value })} />
        <Actions><Button type="submit" disabled={t.term.trim().length < 2 || !t.plain.trim()}>Save word</Button></Actions></Form></Panel>}
    </>
  );
}

function Interpreters() {
  const { data, error, loading, reload } = useApi<any[]>("/api/language-access/interpreter-requests");
  const opts = useApi<any>("/api/language-access/interpreter-options");
  const SERVICE = names(opts.data?.serviceTypes), CONTEXT = names(opts.data?.contexts), STATUS = names(opts.data?.statuses);
  const [f, setF] = useState({ caseId: "", language: "", serviceType: "phone", context: "interview", neededOn: "", note: "" });
  if (loading || opts.loading) return <Loading />; if (error) return <ErrorBox e={error} />; if (opts.error) return <ErrorBox e={opts.error} />;
  const canAsk = has("letter:send") || has("call:handle") || has("language:manage"); const canUpdate = has("call:handle") || has("language:manage");
  const add = async () => { try { await api("POST", "/api/language-access/interpreter-requests", { language: f.language.trim(), serviceType: f.serviceType, context: f.context, ...(f.caseId.trim() ? { caseId: f.caseId.trim() } : {}), ...(f.neededOn ? { neededOn: f.neededOn } : {}), ...(f.note.trim() ? { note: f.note.trim() } : {}) }); toast.success("Request recorded"); setF({ ...f, caseId: "", note: "" }); reload(); } catch (e) { err(e); } };
  const rebook = async (id: string) => { try { const r: any = await api("POST", `/api/language-access/interpreter-requests/${id}/book`, {}); if (r.booking === "booked") toast.success(`Booked. Reference ${r.bookingReference}`); else toast.warning("Not booked. The request is still open."); reload(); } catch (e) { err(e); } };
  const setStatus = async (id: string, status: string) => { try { await api("PUT", `/api/language-access/interpreter-requests/${id}/status`, { status }); reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Interpreter requests" hint="If your State has set up an interpreter service, a new request is sent to it and a booked request shows as confirmed. If not, or if the service does not answer, the request stays open: book the interpreter by hand, then mark it confirmed." className="mb-4">
        {!data?.length ? <Empty>No interpreter requests.</Empty> : <ul className="divide-y text-sm">{data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{r.language}</b> · {SERVICE[r.serviceType]} · {CONTEXT[r.context]}{r.neededOn ? ` · needed ${String(r.neededOn).slice(0, 10)}` : ""} · <Chip tone={r.status === "confirmed" || r.status === "completed" ? "ok" : "warn"}>{STATUS[r.status]}</Chip>
            {r.booking === "booked" && <span> · Booked, reference {r.bookingReference}{r.bookedFor ? ` for ${String(r.bookedFor).slice(0, 10)}` : ""}</span>}
            {(r.booking === "declined" || r.booking === "unavailable") && <span> · Not booked: {r.bookingNote}</span>}</span>
            {canUpdate && r.status === "requested" && r.booking !== "booked" && <Button type="button" size="sm" variant="outline" aria-label={`Try to book the ${r.language} interpreter again`} onClick={() => rebook(r.id)}>Try to book again</Button>}
            {canUpdate && <PickField className="w-44" label="Change status" value={r.status} onChange={(v) => v && v !== r.status && setStatus(r.id, v)} options={Object.entries(onlyOn(opts.data?.statuses)).map(([value, label]) => ({ value, label }))} />}</li>))}</ul>}
      </Panel>
      {canAsk && <Panel title="Request an interpreter"><Form onSubmit={add}>
        <TextField className="max-w-[10rem]" label="Language code" hint="For example es or vi." value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} />
        <PickField className="max-w-sm" label="Type of help" value={f.serviceType} onChange={(v) => setF({ ...f, serviceType: v || "phone" })} options={Object.entries(onlyOn(opts.data?.serviceTypes)).map(([value, label]) => ({ value, label }))} />
        <PickField className="max-w-sm" label="For a" value={f.context} onChange={(v) => setF({ ...f, context: v || "interview" })} options={Object.entries(onlyOn(opts.data?.contexts)).map(([value, label]) => ({ value, label }))} />
        <TextField optional className="max-w-sm" label="Case id" value={f.caseId} onChange={(e) => setF({ ...f, caseId: e.target.value })} />
        <TextField optional className="max-w-[12rem]" label="Needed on" type="date" value={f.neededOn} onChange={(e) => setF({ ...f, neededOn: e.target.value })} />
        <TextField optional label="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        <Actions><Button type="submit" disabled={f.language.trim().length < 2}>Record request</Button></Actions></Form></Panel>}
      {has("language:manage") && <InterpreterLists data={opts.data} reload={opts.reload} />}
    </>
  );
}

function Report() {
  const { data, error, loading } = useApi<any>("/api/language-access/report");
  const STATUS = names((useApi<any>("/api/language-access/interpreter-options").data)?.statuses);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const rows = (title: string, items: any[], line: (r: any) => string) => (
    <Panel title={title} className="mb-4">{!items?.length ? <Empty>Nothing yet.</Empty> : <ul className="divide-y text-sm">{items.map((r, i) => <li key={i} className="py-2">{line(r)}</li>)}</ul>}</Panel>);
  return (
    <>
      {rows("Letters made, by language", data?.letters, (r) => `${r.language}: ${r.letters}`)}
      {rows("Households by written language", data?.households, (r) => `${r.language}: ${r.households}`)}
      {rows("Interpreter requests", data?.interpreterRequests, (r) => `${r.language}, ${STATUS[r.status] ?? r.status}: ${r.n}`)}
    </>
  );
}
