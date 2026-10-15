// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Parts of the case page: stage and assignment history, the Regional Office outcome panel, and the dialog that asks for a reason when a case is reassigned.
 * @module pages/CaseExtras
 * @remarks
 * Data handled: Reviewer names, change reasons and Regional Office notes and letter dates; no household identifiers.
 * Access: History: whoever can open the case. Recording an outcome needs regional:record on a released case. The reassign dialog is gated by its caller (case:assign on the Cases page).
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Actions, AreaField, Form, PickField, TextField, useCheck } from "@/components/app/form";
import { Chip, Empty, Panel } from "@/components/app/bits";

const HOW: Record<string, string> = { normal: "", skip: "Skipped ahead", return: "Returned", system: "Automatic" };
const when = (s: string) => s.slice(0, 16).replace("T", " ");

/** Case history: every stage move and every assignment, with who, when and why. */
export function CaseHistory({ id }: { id: string }) {
  const { data, error, loading } = useApi<any[]>(`/api/cases/${id}/events`);
  return (
    <Panel title="Stage and assignment history" hint="Entries cannot be edited or removed.">
      {loading ? <Empty>Loading…</Empty> : error ? <Empty>{error.message}</Empty> : !data?.length ? <Empty>No stage moves or assignments have been recorded for this case.</Empty> : (
        <ol className="space-y-2">
          {data.slice().reverse().map((e, i) => (
            <li key={i} className="text-sm">
              <span className="mono text-xs text-muted-foreground">{when(e.at)}</span>{" "}
              <b>{e.kind === "stage" ? "Stage" : "Reviewer"}</b>: {e.from_value ?? e.from ?? "—"} to {e.to_value ?? e.to}
              {HOW[e.how] ? <> <Chip tone={e.how === "return" ? "warn" : "info"}>{HOW[e.how]}</Chip></> : null}
              {e.by_user || e.by ? <span className="text-muted-foreground"> · by {e.byName ?? "a former user"}</span> : null}
              {e.reason && <div className="ml-4 text-muted-foreground">Reason: {e.reason}</div>}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

/** Regional Office outcome for a released case. */
export function RegionalPanel({ id, released }: { id: string; released: boolean }) {
  const { data, reload } = useApi<any[]>(`/api/cases/${id}/regional-outcomes`);
  const [f, setF] = useState({ outcome: "", letterDate: "", note: "" }); const [els, setEls] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const ref = useApi<any>("/api/reference");
  const elOpts = (ref.data?.ELEMS ?? []).flatMap((g: any) => g[1].map((e: any) => ({ value: String(e[0]), label: `${e[0]} ${e[1]}` })));
  const needEls = f.outcome === "returned" || f.outcome === "disagreement";
  const can = has("regional:record") && released;
  const chk = useCheck([["out", !!f.outcome, "Choose an outcome"], ["date", /^\d{4}-\d{2}-\d{2}$/.test(f.letterDate), "Enter the date on the letter"], ["note", f.note.trim().length >= 5, "Write at least 5 characters"], ["els", !needEls || els.length > 0, "Choose each element the Regional Office found differently"]]);
  const save = async () => {
    setBusy(true);
    try { await api("POST", `/api/cases/${id}/regional-outcomes`, { ...f, note: f.note.trim(), elements: needEls ? els.map(Number) : [] }); toast.success("Outcome recorded"); setF({ outcome: "", letterDate: "", note: "" }); setEls([]); reload(); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  if (!can && !data?.length) return null;
  const label: Record<string, string> = { approved: "Approved", returned: "Returned for rework", disagreement: "Disagreement" };
  return (
    <Panel title="Regional Office outcome" hint="Record what the FNA Regional Office decided after the case was released.">
      {(data ?? []).map((o) => (
        <div key={o.id} className="mb-2 border-b pb-2 text-sm">
          <Chip tone={o.outcome === "approved" ? "ok" : o.outcome === "returned" ? "warn" : "bad"}>{label[o.outcome] ?? o.outcome}</Chip> letter dated {fmtD(o.letterDate)}
          <p className="mt-1 text-muted-foreground">{o.note}</p>
          {!!o.elements?.length && <p className="text-xs">Elements that differed: {o.elements.map((e: number) => ref.data?.ELNAME?.[String(e)] ? `${e} ${ref.data.ELNAME[String(e)]}` : e).join(", ")}.</p>}
          {o.disputeId && <p className="text-xs">A dispute was opened for this disagreement.</p>}
          {o.reopenedTo != null && <p className="text-xs">The case was reopened for further review.</p>}
        </div>
      ))}
      {can && (
        <Form className="mt-3" check={chk} onSubmit={chk.submit(save)}>
          <fieldset>
            <legend className="text-base font-medium">Outcome</legend>
            <RadioGroup className="mt-1" value={f.outcome} onValueChange={(v) => setF({ ...f, outcome: v })}>
              {Object.entries(label).map(([k, l]) => <label key={k} className="flex min-h-11 cursor-pointer items-center gap-3"><RadioGroupItem value={k} />{l}</label>)}
            </RadioGroup>
          </fieldset>
          {f.outcome === "returned" && <p className="text-sm text-muted-foreground">This reopens the case at the stage your state has set for returns.</p>}
          {needEls && <div id={chk.id("els")}>
            <PickField label="Elements the Regional Office found differently from the State" hint="Add one at a time. Include an element the State did not find if the Regional Office added it." error={chk.err("els")} value="" onChange={(v) => v && !els.includes(v) && setEls([...els, v])} options={elOpts.filter((o: any) => !els.includes(o.value))} placeholder="Add an element" />
            <ul className="mt-1 flex flex-wrap gap-2">{els.map((v) => <li key={v}><Button type="button" size="sm" variant="outline" aria-label={`Remove element ${elOpts.find((o: any) => o.value === v)?.label ?? v}`} onClick={() => { setEls(els.filter((x) => x !== v)); setTimeout(() => document.getElementById(chk.id("els"))?.querySelector<HTMLElement>("select")?.focus(), 0); }}>{elOpts.find((o: any) => o.value === v)?.label ?? v}: remove</Button></li>)}</ul>
          </div>}
          <TextField label="Date on the Regional Office letter" id={chk.id("date")} error={chk.err("date")} type="date" className="max-w-xs" value={f.letterDate} onChange={(e) => setF({ ...f, letterDate: e.target.value })} />
          <AreaField label="Note" id={chk.id("note")} error={chk.err("note")} hint="Write at least 5 characters." rows={3} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
          <Actions><Button type="submit" disabled={busy}>Record outcome</Button></Actions>
        </Form>
      )}
    </Panel>
  );
}

/** Asks why before a case is moved from one reviewer to another. */
export function ReassignDialog({ caseNo, toName, onCancel, onSubmit }: { caseNo: string; toName: string; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const [r, setR] = useState("");
  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reassign {caseNo} to {toName}</DialogTitle>
          <DialogDescription>The case already has a reviewer. Your reason is saved in the case history.</DialogDescription>
        </DialogHeader>
        <AreaField label="Reason" hint="Write at least 5 characters." rows={3} value={r} onChange={(e) => setR(e.target.value)} />
        <DialogFooter>
          <Button disabled={r.trim().length < 5} onClick={() => onSubmit(r.trim())}>Reassign</Button>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
