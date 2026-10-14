// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Deadline and attention alerts: the user's own inbox (acknowledge, snooze, pass to supervisor), delivery preferences, and the alert rules editor.
 * @module pages/Alerts
 * @remarks
 * Data handled: Alert messages with case references and dates; no household names. An email-delivery preference is saved.
 * Access: alert:own or alert:admin to open the page; the Alert rules tab needs alert:admin. Enforced by App and the server.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Actions, CheckRow, Form, Group, PickField, TextField, useCheck } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const TRIGGER: Record<string, string> = { days_to_deadline: "Days left before the deadline", days_in_stage: "Days a case has sat in one stage", item_missing: "A required item is missing", federal_return: "FNA sent a case back", returned_mail: "A letter came back undelivered" };
const WHO: Record<string, string> = { reviewer: "The reviewer", supervisor: "The supervisor", manager: "The manager" };
const err = (e: unknown) => toast.error((e as Error).message);

export default function Alerts() {
  const admin = has("alert:admin"); const own = has("alert:own");
  return (
    <>
      <PageHead title="Alerts" sub="Reminders about deadlines and cases that need attention." />
      <Tabs defaultValue={own ? "inbox" : "rules"}>
        <TabsList className="mb-4">{own && <TabsTrigger value="inbox">My alerts</TabsTrigger>}{own && <TabsTrigger value="prefs">How I get alerts</TabsTrigger>}{admin && <TabsTrigger value="rules">Alert rules</TabsTrigger>}</TabsList>
        {own && <TabsContent value="inbox"><Inbox /></TabsContent>}
        {own && <TabsContent value="prefs"><Prefs /></TabsContent>}
        {admin && <TabsContent value="rules"><Rules /></TabsContent>}
      </Tabs>
    </>
  );
}

function Inbox() {
  const { data, error, loading, reload } = useApi<any[]>("/api/alerts");
  const [esc, setEsc] = useState<{ id: string; note: string } | null>(null);
  const act = async (id: string, what: string, body: object = {}) => { try { await api("POST", `/api/alerts/${id}/${what}`, body); reload(); } catch (e) { err(e); } };
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  return (
    <Panel title="Open alerts">
      {!data?.length ? <Empty>You have no open alerts.</Empty> : (
        <ul className="divide-y">{data.map((a) => (
          <li key={a.id} className="py-3">
            <div>{a.message} {a.status === "snoozed" && <Chip>Snoozed until {fmtD(a.snoozedUntil)}</Chip>}</div>
            <div className="text-sm text-muted-foreground">Case {a.caseRef} · raised {fmtD(a.createdAt)}</div>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => act(a.id, "acknowledge")}>I have seen this</Button>
              <Button variant="outline" size="sm" onClick={() => act(a.id, "snooze", { hours: 24 })}>Remind me tomorrow</Button>
              <Button variant="outline" size="sm" onClick={() => setEsc({ id: a.id, note: "" })}>Pass to my supervisor</Button>
            </div>
            {esc?.id === a.id && (
              <Form className="mt-3 max-w-md" onSubmit={async () => { if ((esc?.note ?? "").trim().length < 3) return; await act(a.id, "escalate", { note: (esc?.note ?? "").trim() }); setEsc(null); }}>
                <TextField label="Tell your supervisor why" value={(esc?.note ?? "")} onChange={(e) => setEsc({ id: a.id, note: e.target.value })} />
                <Actions><Button type="submit" size="sm" disabled={(esc?.note ?? "").trim().length < 3}>Send</Button><Button type="button" size="sm" variant="outline" onClick={() => setEsc(null)}>Cancel</Button></Actions>
              </Form>)}
          </li>))}</ul>)}
    </Panel>
  );
}

function Prefs() {
  const [mode, setMode] = useState<"individual" | "digest">("individual"); const [email, setEmail] = useState(true);
  const save = async () => { try { await api("PUT", "/api/alert-preferences", { mode, emailEnabled: email }); toast.success("Saved"); } catch (e) { err(e); } };
  return (
    <Panel title="How I get alerts">
      <Form onSubmit={save}>
        <Group legend="How often">
          <RadioGroup value={mode} onValueChange={(v) => setMode(v as "individual" | "digest")}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3"><RadioGroupItem value="individual" />Each alert as it happens</label>
            <label className="flex min-h-11 cursor-pointer items-center gap-3"><RadioGroupItem value="digest" />One summary a day</label>
          </RadioGroup>
        </Group>
        <CheckRow label="Also send alerts by email" checked={email} onChange={setEmail} />
        <Actions><Button type="submit">Save</Button></Actions>
      </Form>
    </Panel>
  );
}

function Rules() {
  const { data, error, loading, reload } = useApi<any[]>("/api/alert-rules");
  const [f, setF] = useState({ name: "", trigger: "days_to_deadline", threshold: "", recipients: ["reviewer"] as string[], channels: ["in_app"] as string[] });
  const chk = useCheck([["name", f.name.trim().length >= 3, "Enter a name of at least 3 characters"], ["who", f.recipients.length > 0, "Choose who gets it"], ["how", f.channels.length > 0, "Choose how it is sent"], ["n", !(f.trigger === "days_to_deadline" || f.trigger === "days_in_stage") || f.threshold !== "", "Enter the number of days"]]);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const needsN = f.trigger === "days_to_deadline" || f.trigger === "days_in_stage";
  const tog = (k: "recipients" | "channels", v: string) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const add = async () => { try { await api("POST", "/api/alert-rules", { name: f.name.trim(), trigger: f.trigger, threshold: needsN ? Number(f.threshold) : null, recipients: f.recipients, channels: f.channels }); toast.success("Rule added"); setF({ ...f, name: "", threshold: "" }); reload(); } catch (e) { err(e); } };
  const patch = async (id: string, b: object) => { try { await api("PATCH", `/api/alert-rules/${id}`, b); reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Current rules" hint="Your state sets the number of days. Rules start switched off until it does." className="mb-4">
        {!data?.length ? <Empty>No alert rules are set up. Use "Add the standard set of rules" below, or add your own.</Empty> : (
          <Table>
            <TableCaption className="sr-only">Alert rules</TableCaption>
            <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead>When</TableHead><TableHead>Days</TableHead><TableHead>On</TableHead></TableRow></TableHeader>
            <TableBody>{data.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{TRIGGER[r.trigger] ?? r.trigger}</TableCell>
                <TableCell><Input aria-label={`Days for ${r.name}`} type="number" min={0} max={400} className="h-10 w-24" defaultValue={r.threshold ?? ""} onBlur={(e) => e.target.value !== "" && Number(e.target.value) !== r.threshold && patch(r.id, { threshold: Number(e.target.value) })} /></TableCell>
                <TableCell><CheckRow label={`Turn on ${r.name}`} checked={!!r.enabled} onChange={(v) => patch(r.id, { enabled: v })} /></TableCell>
              </TableRow>))}</TableBody>
          </Table>)}
        {!data?.length && <Button className="mt-2" variant="outline" onClick={async () => { try { await api("POST", "/api/alert-rules/defaults", {}); reload(); } catch (e) { err(e); } }}>Add the standard set of rules</Button>}
      </Panel>
      <Panel title="Add a rule">
        <Form check={chk} onSubmit={chk.submit(add)}>
          <TextField label="Name" id={chk.id("name")} error={chk.err("name")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <PickField className="max-w-md" label="Send an alert when" value={f.trigger} onChange={(v) => setF({ ...f, trigger: v || "days_to_deadline" })} options={Object.entries(TRIGGER).map(([value, label]) => ({ value, label }))} />
          {needsN && <TextField className="max-w-[10rem]" label="Number of days" id={chk.id("n")} error={chk.err("n")} type="number" min={0} max={400} value={f.threshold} onChange={(e) => setF({ ...f, threshold: e.target.value })} />}
          <Group legend="Who gets it" id={chk.id("who")} error={chk.err("who")}>{Object.entries(WHO).map(([k, l]) => <CheckRow key={k} label={l} checked={f.recipients.includes(k)} onChange={() => tog("recipients", k)} />)}</Group>
          <Group legend="How" id={chk.id("how")} error={chk.err("how")}>{[["in_app", "In the app"], ["email", "Email"]].map(([k, l]) => <CheckRow key={k} label={l} checked={f.channels.includes(k)} onChange={() => tog("channels", k)} />)}</Group>
          <Actions><Button type="submit">Add rule</Button></Actions>
        </Form>
      </Panel>
    </>
  );
}
