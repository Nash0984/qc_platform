// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Letters to sampled households: choose cases and prepare letters or a print batch, manage approved templates (non-English ones need a translation review), and record a household's consent to be contacted.
 * @module pages/Letters
 * @see X-13.3
 * @remarks
 * Data handled: Household head names and case numbers; mailing addresses shown when the mail check flags a move or a bad address; the Contact permission tab collects a phone number, email or mailing address and quiet hours. All go to the server; nothing is kept in the browser.
 * Access: letter:send, letter:edit or letter:approve to open the page; writing templates needs letter:edit; approving them and reviewing translations needs letter:approve. Languages, legal wording and the reading limit are on the Language access page. Enforced by App and the server.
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

const KIND: Record<string, string> = { interview_request: "Interview request", verification_request: "Request for documents", reminder: "Reminder", adverse_action: "Notice of change to benefits" };
const FIELDS = ["review_no", "case_number", "household_head", "sample_month", "sent_on", "response_due", "effective_date", "appeal_deadline", "contact_number", "return_address"];
const err = (e: unknown) => toast.error((e as Error).message);

export default function Letters() {
  return (
    <>
      <PageHead title="Letters" sub="Letters to the households in your sample. A supervisor approves each template before it can be used." />
      <Tabs defaultValue="send">
        <TabsList className="mb-4"><TabsTrigger value="send">Prepare letters</TabsTrigger><TabsTrigger value="templates">Templates</TabsTrigger><TabsTrigger value="consent">Contact permission</TabsTrigger></TabsList>
        <TabsContent value="send"><Send /></TabsContent>
        <TabsContent value="templates"><Templates /></TabsContent>
        <TabsContent value="consent"><Consent /></TabsContent>
      </Tabs>
    </>
  );
}

function Send() {
  const cases = useApi<any[]>("/api/cases");
  const [sel, setSel] = useState<string[]>([]); const [kind, setKind] = useState("interview_request"); const [lang, setLang] = useState(""); const [eff, setEff] = useState(""); const [prior, setPrior] = useState(""); const langs = useApi<any>("/api/language-access/languages"); const [out, setOut] = useState<any>(null); const [prev, setPrev] = useState<any>(null); const [done, setDone] = useState<Record<string, string>>({});
  if (cases.loading) return <Loading />; if (cases.error) return <ErrorBox e={cases.error} />;
  const list = cases.data ?? [];
  const pending: any[] = (out?.held ?? []).filter((h: any) => !done[h.letterId]);
  const adverse = kind === "adverse_action";
  const items = sel.map((caseId) => ({ caseId, kind, ...(lang ? { language: lang } : {}), ...(adverse ? { effectiveDate: eff, ...(prior ? { priorBenefit: Number(prior) } : {}) } : {}) }));
  const langOptions = (langs.data?.languages ?? []).filter((l: any) => l.enabled).map((l: any) => ({ value: l.code, label: l.ready ? l.label : `${l.label} (legal text missing)` }));
  const preview = async () => { try { setPrev(await api("POST", "/api/letters/preview", { caseId: sel[0], kind, ...(lang ? { language: lang } : {}), ...(adverse ? { effectiveDate: eff } : {}) })); } catch (e) { err(e); } };
  const make = async () => { try { setOut(await api("POST", "/api/letters/generate", { items })); toast.success("Letters prepared"); } catch (e) { err(e); } };
  const batch = async () => { try { const b: any = await api("POST", "/api/letter-batches", { letterIds: out.letterIds }); const bid = b.batchId ?? b.id; const files: any = await api("GET", `/api/letter-batches/${bid}/files`); setOut({ ...out, batch: bid, files }); } catch (e) { err(e); } };
  return (
    <Panel title="Choose cases and a letter">
      <Form className="text-base">
        <PickField className="max-w-sm" label="Letter" value={kind} onChange={(v) => setKind(v || "interview_request")} placeholder="Choose a letter" options={Object.entries(KIND).map(([value, label]) => ({ value, label }))} />
        <PickField className="max-w-sm" label="Language" hint="Leave empty to use each household's written-language choice. English is used only when none is recorded." value={lang} onChange={(v) => setLang(v || "")} placeholder="Use the household's choice" options={langOptions} />
        {adverse && <><TextField className="max-w-[12rem]" label="Change takes effect on" type="date" value={eff} onChange={(e) => setEff(e.target.value)} /><TextField optional className="max-w-[12rem]" label="Monthly benefit before the change" type="number" min={0} value={prior} onChange={(e) => setPrior(e.target.value)} hint="Used to hold the benefit if the household asks for a hearing in time." /></>}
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
          {out.held?.length > 0 && !out.batch && <div className="mt-3 grid gap-3"><p className="font-medium">{pending.length ? `${pending.length} letter${pending.length === 1 ? " needs" : "s need"} an address decision before printing.` : "Every address decision is made."}</p>
            {out.held.map((h: any) => <AddressDecision key={h.letterId} h={h} done={done[h.letterId]} onDone={(d) => setDone({ ...done, [h.letterId]: d })} />)}</div>}
          {out.letterIds?.length > 0 && !out.batch && <Button className="mt-3" variant="outline" size="sm" disabled={pending.length > 0} onClick={batch}>Put in a print batch</Button>}
          {pending.length > 0 && !out.batch && <p className="mt-1 text-sm">The print batch unlocks when each address above has a decision.</p>}
          {out.batch && <p className="mt-2"><Chip tone="ok">Batch ready</Chip> The print file and the address list were created.</p>}
        </div>}
      </Form>
    </Panel>
  );
}

/** One letter whose address the mail check flagged: the person picks the corrected address, keeps the old one with a reason, or types a new one. */
function AddressDecision({ h, done, onDone }: { h: any; done?: string; onDone: (d: string) => void }) {
  const moved = h.check === "moved";
  const [mode, setMode] = useState<"" | "keep" | "replace">("");
  const [text, setText] = useState("");
  const chk = useCheck([["text", mode === "keep" ? text.trim().length >= 5 : mode === "replace" ? text.trim().length >= 10 : true, mode === "keep" ? "Write a short reason, at least 5 characters" : "Type the full new address"]]);
  const send = async (decision: string) => {
    try {
      await api("POST", `/api/letters/${h.letterId}/address-review`, { decision, ...(decision === "keep" ? { note: text.trim() } : {}), ...(decision === "replace" ? { address: text.trim() } : {}) });
      onDone(decision); toast.success("Address decision saved");
    } catch (e) { err(e); }
  };
  const label = { use_corrected: "Used the corrected address", keep: "Kept the old address", replace: "Used the new address" } as Record<string, string>;
  return (
    <div className="rounded border p-3" role="group" aria-label={`Address for ${h.address}`}>
      <p><Chip tone="warn">{moved ? "Moved" : "Cannot be delivered"}</Chip> {moved ? "The mail check says this household moved." : "The mail check says mail cannot be delivered to this address."}</p>
      <p className="text-sm">On the case: {h.address}</p>
      {moved && h.suggestedAddress && <p className="text-sm">Mail check suggests: {h.suggestedAddress}</p>}
      {done ? <p className="mt-2" role="status"><Chip tone="ok">Decided</Chip> {label[done]}.</p> : (
        <Form check={chk} className="mt-2" onSubmit={chk.submit(() => send(mode))}>
          <Actions>
            {moved && h.suggestedAddress && <Button type="button" size="sm" onClick={() => send("use_corrected")}>Use the corrected address</Button>}
            <Button type="button" size="sm" variant="outline" onClick={() => { setMode("keep"); setText(""); }}>Keep this address</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => { setMode("replace"); setText(""); }}>Type a new address</Button>
          </Actions>
          {mode && <>
            <TextField label={mode === "keep" ? "Why keep this address?" : "New address"} id={chk.id("text")} error={chk.err("text")} value={text} onChange={(e) => setText(e.target.value)} />
            <Actions><Button type="submit" size="sm">Save the decision</Button></Actions></>}
        </Form>)}
    </div>
  );
}

function Templates() {
  const { data, error, loading, reload } = useApi<any[]>("/api/letter-templates");
  const [f, setF] = useState({ kind: "interview_request", language: "en", title: "", summary: "", body: "" });
  const langs = useApi<any>("/api/language-access/languages");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const add = async () => { try { const r: any = await api("POST", "/api/letter-templates", f); toast.success(r.readingGrade ? `Saved as a draft. Reads at grade ${r.readingGrade}.` : "Saved as a draft."); (r.warnings ?? []).forEach((w: string) => toast.warning(w)); setF({ ...f, title: "", summary: "", body: "" }); reload(); } catch (e) { err(e); } };
  const approve = async (id: string) => { try { await api("POST", `/api/letter-templates/${id}/approve`, {}); reload(); } catch (e) { err(e); } };
  const review = async (id: string) => { try { await api("POST", `/api/letter-templates/${id}/review`, {}); toast.success("Translation reviewed"); reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Templates" className="mb-4">
        {!data?.length ? <Empty>No letter templates are set up yet. Ask a supervisor to add them.</Empty> : <ul className="divide-y text-sm">{data.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{t.title}</b> · {KIND[t.kind] ?? t.kind} · {t.language}{t.readingGrade ? ` · grade ${t.readingGrade}` : ""}</span>
            <span>{t.status === "approved" ? <Chip tone="ok">Approved</Chip> : <><Chip tone="warn">Draft</Chip> {has("letter:approve") && t.language.split("-")[0] !== "en" && !t.translationReviewedBy && <Button className="ml-2" variant="outline" size="sm" onClick={() => review(t.id)}>Mark translation reviewed</Button>} {has("letter:approve") && <Button className="ml-2" variant="outline" size="sm" onClick={() => approve(t.id)}>Approve</Button>}</>}</span></li>))}</ul>}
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
