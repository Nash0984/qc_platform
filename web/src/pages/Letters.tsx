// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Letters to sampled households: choose cases and prepare letters or a print batch, manage approved templates, set letter languages and their State-entered legal text, and record a household's consent to be contacted.
 * @module pages/Letters
 * @remarks
 * Data handled: Household head names and case numbers; the Contact permission tab collects a phone number, email or mailing address and quiet hours. All go to the server; nothing is kept in the browser.
 * Access: letter:send, letter:edit or letter:approve to open the page; writing templates needs letter:edit; approving them and changing languages or the reading limit needs letter:approve. Enforced by App and the server.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Actions, AreaField, Form, PickField, TextField, useCheck } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const KIND: Record<string, string> = { interview_request: "Interview request", verification_request: "Request for documents", reminder: "Reminder" };
const FIELDS = ["review_no", "case_number", "household_head", "sample_month", "sent_on", "response_due", "contact_number", "return_address"];
const err = (e: unknown) => toast.error((e as Error).message);

export default function Letters() {
  return (
    <>
      <PageHead title="Letters" sub="Letters to the households in your sample. A supervisor approves each template before it can be used." />
      <Tabs defaultValue="send">
        <TabsList className="mb-4"><TabsTrigger value="send">Prepare letters</TabsTrigger><TabsTrigger value="templates">Templates</TabsTrigger><TabsTrigger value="languages">Languages</TabsTrigger><TabsTrigger value="consent">Contact permission</TabsTrigger></TabsList>
        <TabsContent value="send"><Send /></TabsContent>
        <TabsContent value="templates"><Templates /></TabsContent>
        <TabsContent value="languages"><Languages /></TabsContent>
        <TabsContent value="consent"><Consent /></TabsContent>
      </Tabs>
    </>
  );
}

function Send() {
  const cases = useApi<any[]>("/api/cases");
  const [sel, setSel] = useState<string[]>([]); const [kind, setKind] = useState("interview_request"); const [lang, setLang] = useState("en"); const langs = useApi<any>("/api/letter-languages"); const [out, setOut] = useState<any>(null); const [prev, setPrev] = useState<any>(null);
  if (cases.loading) return <Loading />; if (cases.error) return <ErrorBox e={cases.error} />;
  const list = cases.data ?? [];
  const items = sel.map((caseId) => ({ caseId, kind, language: lang }));
  const langOptions = (langs.data?.languages ?? []).filter((l: any) => l.enabled).map((l: any) => ({ value: l.code, label: l.ready ? l.label : `${l.label} (legal text missing)` }));
  const preview = async () => { try { setPrev(await api("POST", "/api/letters/preview", { caseId: sel[0], kind, language: lang })); } catch (e) { err(e); } };
  const make = async () => { try { setOut(await api("POST", "/api/letters/generate", { items })); toast.success("Letters prepared"); } catch (e) { err(e); } };
  const batch = async () => { try { const b: any = await api("POST", "/api/letter-batches", { letterIds: out.letterIds }); const files: any = await api("GET", `/api/letter-batches/${b.id}/files`); setOut({ ...out, batch: b.id, files }); } catch (e) { err(e); } };
  return (
    <Panel title="Choose cases and a letter">
      <Form className="text-base">
        <PickField className="max-w-sm" label="Letter" value={kind} onChange={(v) => setKind(v || "interview_request")} placeholder="Choose a letter" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} />
        <PickField className="max-w-sm" label="Language" value={lang} onChange={(v) => setLang(v || "en")} placeholder="Choose a language" options={langOptions} />
        <fieldset><legend className="font-medium">Cases ({sel.length} chosen)</legend>
          <div className="mt-1 max-h-64 divide-y overflow-y-auto rounded border">{list.map((c) => (
            <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2">
              <Checkbox checked={sel.includes(c.id)} onCheckedChange={(v) => setSel(v ? [...sel, c.id] : sel.filter((x) => x !== c.id))} />
              <span>{c.reviewNo} · {c.head}</span>
            </label>))}</div></fieldset>
        <Actions>
          <Button type="button" variant="outline" disabled={sel.length !== 1} onClick={preview}>Preview one letter</Button>
          <Button type="button" disabled={!sel.length} onClick={make}>Prepare {sel.length || ""} letter{sel.length === 1 ? "" : "s"}</Button>
        </Actions>
        {prev && <div className="rounded border bg-secondary/40 p-4">{prev.warnings?.map((w: string) => <p key={w} role="status" className="mb-2"><Chip tone="warn">Check</Chip> {w}</p>)}<div className="whitespace-pre-line">{prev.text}</div></div>}
        {out && <div role="status" className="rounded border p-4">
          <p>{out.letterIds?.length ?? 0} prepared. {out.skipped?.length ? `${out.skipped.length} skipped.` : ""}</p>
          {out.skipped?.map((s: any) => <p key={s.caseId} className="text-muted-foreground">Skipped: {s.reason}</p>)}
          {out.letterIds?.length > 0 && !out.batch && <Button className="mt-3" variant="outline" size="sm" onClick={batch}>Put in a print batch</Button>}
          {out.batch && <p className="mt-2"><Chip tone="ok">Batch ready</Chip> The print file and the address list were created.</p>}
        </div>}
      </Form>
    </Panel>
  );
}

function Templates() {
  const { data, error, loading, reload } = useApi<any[]>("/api/letter-templates");
  const [f, setF] = useState({ kind: "interview_request", language: "en", title: "", summary: "", body: "" });
  const langs = useApi<any>("/api/letter-languages");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const add = async () => { try { const r: any = await api("POST", "/api/letter-templates", f); toast.success(r.readingGrade ? `Saved as a draft. Reads at grade ${r.readingGrade}.` : "Saved as a draft."); (r.warnings ?? []).forEach((w: string) => toast.warning(w)); setF({ ...f, title: "", summary: "", body: "" }); reload(); } catch (e) { err(e); } };
  const approve = async (id: string) => { try { await api("POST", `/api/letter-templates/${id}/approve`, {}); reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Templates" className="mb-4">
        {!data?.length ? <Empty>No letter templates are set up yet. Ask a supervisor to add them.</Empty> : <ul className="divide-y text-sm">{data.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{t.title}</b> · {KIND[t.kind] ?? t.kind} · {t.language}{t.readingGrade ? ` · grade ${t.readingGrade}` : ""}</span>
            <span>{t.status === "approved" ? <Chip tone="ok">Approved</Chip> : <><Chip tone="warn">Draft</Chip> {has("letter:approve") && <Button className="ml-2" variant="outline" size="sm" onClick={() => approve(t.id)}>Approve</Button>}</>}</span></li>))}</ul>}
      </Panel>
      {has("letter:edit") && (
        <Panel title="Write a template">
          <Form onSubmit={add}>
            <PickField className="max-w-sm" label="Letter" value={f.kind} onChange={(v) => setF({ ...f, kind: v || "interview_request" })} placeholder="Choose a letter" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} />
            <PickField className="max-w-sm" label="Language" value={f.language} onChange={(v) => setF({ ...f, language: v || "en" })} placeholder="Choose a language" options={(langs.data?.languages ?? []).filter((l: any) => l.enabled).map((l: any) => ({ value: l.code, label: l.label }))} />
            <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            <AreaField label="Summary" rows={3} hint="Two or three plain sentences at the top: what this letter is and what the household must do." value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
            <AreaField label="Text of the letter" rows={8} hint={<>To put in case details, write a name in double braces, for example {"{{household_head}}"}. You can use: {FIELDS.join(", ")}.</>} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
            <Actions><Button type="submit" disabled={f.title.trim().length < 3 || f.summary.trim().length < 10 || f.body.trim().length < 20}>Save as draft</Button></Actions>
          </Form>
        </Panel>)}
    </>
  );
}

function Languages() {
  const { data, error, loading, reload } = useApi<any>("/api/letter-languages");
  const lib = useApi<any[]>("/api/letter-languages/library");
  const [pick, setPick] = useState(""); const [grade, setGrade] = useState("");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const canEdit = has("letter:approve");
  const add = async () => { const l = (lib.data ?? []).find((x) => x.code === pick); if (!l) return; try { await api("PUT", `/api/letter-languages/${l.code}`, { label: l.name, tagline: "", fairHearing: "", enabled: true }); setPick(""); reload(); } catch (e) { err(e); } };
  const saveGrade = async () => { try { await api("PUT", "/api/letter-settings", { maxGrade: Number(grade) }); toast.success("Saved"); setGrade(""); reload(); } catch (e) { err(e); } };
  const have = new Set((data?.languages ?? []).map((l: any) => l.code));
  return (
    <>
      <Panel title="Letter languages" hint="Your State writes the language-help line and the fair hearing text for each language. Nothing is supplied for you. A language cannot be used for letters until both are filled in." className="mb-4">
        {!data?.languages?.length ? <Empty>No languages yet. Add one below.</Empty> : <div className="space-y-4">{data.languages.map((l: any) => <LanguageRow key={l.code} l={l} canEdit={canEdit} onSaved={reload} />)}</div>}
      </Panel>
      {canEdit && (
        <>
          <Panel title="Add a language" className="mb-4">
            <Form onSubmit={add}>
              <PickField className="max-w-sm" label="Language" value={pick} onChange={(v) => setPick(v || "")} placeholder="Choose a language" options={(lib.data ?? []).filter((l) => !have.has(l.code)).map((l) => ({ value: l.code, label: `${l.name} (${l.native})` }))} />
              <Actions><Button type="submit" disabled={!pick}>Add language</Button></Actions>
            </Form>
          </Panel>
          <Panel title="Reading level" hint={`Letters in English are checked against this school grade. A letter above it gets a warning, and can still be sent. Now: grade ${data?.maxGrade}.`}>
            <Form onSubmit={saveGrade}>
              <TextField className="max-w-[8rem]" label="Highest grade" type="number" min={3} max={16} value={grade} onChange={(e) => setGrade(e.target.value)} />
              <Actions><Button type="submit" disabled={!grade}>Save</Button></Actions>
            </Form>
          </Panel>
        </>)}
    </>
  );
}

function LanguageRow({ l, canEdit, onSaved }: { l: any; canEdit: boolean; onSaved: () => void }) {
  const [f, setF] = useState({ tagline: l.tagline, fairHearing: l.fairHearing, sourceNote: l.sourceNote ?? "", enabled: l.enabled });
  const save = async () => { try { await api("PUT", `/api/letter-languages/${l.code}`, { label: l.label, ...f }); toast.success("Saved"); onSaved(); } catch (e) { err(e); } };
  return (
    <details className="rounded border p-3" open={!l.ready}>
      <summary className="cursor-pointer font-medium">{l.label} {l.ready ? <Chip tone="ok">Ready</Chip> : <Chip tone="warn">Legal text missing</Chip>} {!l.enabled && <Chip tone="warn">Off</Chip>}</summary>
      <Form className="mt-3" onSubmit={save}>
        <AreaField label="Language-help line" rows={3} hint="The line that tells readers how to get free language help." disabled={!canEdit} value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} />
        <AreaField label="Fair hearing text" rows={5} hint="What the household may do if they disagree, and by when." disabled={!canEdit} value={f.fairHearing} onChange={(e) => setF({ ...f, fairHearing: e.target.value })} />
        <TextField optional label="Where this wording comes from" hint="For example the State rule or law it follows." disabled={!canEdit} value={f.sourceNote} onChange={(e) => setF({ ...f, sourceNote: e.target.value })} />
        <label className="flex min-h-11 items-center gap-3"><Checkbox disabled={!canEdit} checked={f.enabled} onCheckedChange={(v) => setF({ ...f, enabled: !!v })} /> Use this language</label>
        {canEdit && <Actions><Button type="submit">Save</Button></Actions>}
      </Form>
    </details>
  );
}

function Consent() {
  const [f, setF] = useState({ caseRef: "", channel: "sms", address: "", source: "", language: "en", timezone: "America/New_York", quietStart: "", quietEnd: "" });
  const chk = useCheck([["case", !!f.caseRef, "Enter the case number"], ["addr", f.address.trim().length >= 3, "Enter how to reach them"], ["src", f.source.trim().length >= 2, "Say where they agreed"]]);
  const save = async () => { try { const { quietStart, quietEnd, ...rest } = f; await api("POST", "/api/notifications/consent", { ...rest, ...(quietStart && quietEnd ? { quietStart, quietEnd } : {}) }); toast.success("Permission recorded"); setF({ ...f, caseRef: "", address: "", source: "" }); } catch (e) { err(e); } };
    return (
    <Panel title="Record that a household agreed to be contacted" hint="Only contact a household by text, email or phone after they have said yes. Write down where and when they said it.">
      <Form check={chk} onSubmit={chk.submit(save)}>
        <TextField className="max-w-sm" label="Case number" id={chk.id("case")} error={chk.err("case")} value={f.caseRef} onChange={(e) => setF({ ...f, caseRef: e.target.value })} />
        <PickField className="max-w-sm" label="How to reach them" value={f.channel} onChange={(v) => setF({ ...f, channel: v || "sms" })} options={[{ value: "sms", label: "Text message" }, { value: "email", label: "Email" }, { value: "voice", label: "Phone call" }, { value: "mail", label: "Mail" }]} />
        <TextField className="max-w-sm" label="Phone number, email or address" id={chk.id("addr")} error={chk.err("addr")} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        <TextField className="max-w-sm" label="Where did they agree?" id={chk.id("src")} error={chk.err("src")} hint="For example: interview on the phone." value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
        <TextField className="max-w-[8rem]" label="Language code" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} />
        <div className="flex flex-wrap gap-4">
          <TextField optional label="Do not contact before" type="time" value={f.quietStart} onChange={(e) => setF({ ...f, quietStart: e.target.value })} />
          <TextField optional label="Do not contact after" type="time" value={f.quietEnd} onChange={(e) => setF({ ...f, quietEnd: e.target.value })} />
        </div>
        <Actions><Button type="submit">Record permission</Button></Actions>
      </Form>
    </Panel>
  );
}
