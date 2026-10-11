import { useState } from "react";
import { toast } from "sonner";
import { api, S } from "@/lib/api";
import { Banner } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TIER } from "./ruleDisplay";

const SERVER_OWNED = ["inForce", "hash", "problems", "changedBy", "changedAt", "reason"];
const pretty = (v: unknown) => (v === undefined ? "" : JSON.stringify(v, null, 2));

/** What the server sends back for a rejected proposal: a message plus, for lint failures, the list of problems. */
type Failure = { message: string; problems?: string[] };

/**
 * Proposes a new version of a rule, or a revision of an existing version. Nothing changes until a director approves it.
 * Identity fields (id, layer, jurisdiction, office, start date) are fixed when revising, because they are what names the version.
 */
export function ChangeForm({ base, mode, onClose, onDone }: { base: any; mode: "revise" | "new"; onClose: () => void; onDone: () => void }) {
  const clean = Object.fromEntries(Object.entries(base).filter(([k]) => !SERVER_OWNED.includes(k)));
  const [f, setF] = useState(() => ({
    title: base.title as string, program: base.program as string, unit: base.unit as string, status: base.status as string,
    from: mode === "revise" ? base.effective.from : "", to: (base.effective.to ?? "") as string,
    value: pretty(base.value), expr: pretty(base.expr), inputs: (base.inputs ?? []).join(", "),
    tier: String(base.source.tier), citation: base.source.citation as string, url: (base.source.url ?? "") as string, snippet: (base.source.snippet ?? "") as string,
    verifiedBy: (mode === "revise" && base.source.verifiedBy) || S.me?.user?.email || "", verifiedAt: new Date().toISOString().slice(0, 10),
    notes: (base.notes ?? "") as string, why: "",
  }));
  const [fail, setFail] = useState<Failure | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const isParam = base.kind === "parameter";

  const submit = async () => {
    setFail(null);
    let value: unknown, expr: unknown;
    try { value = isParam ? JSON.parse(f.value) : undefined; } catch { setFail({ message: "The value is not valid JSON. Numbers and true/false are fine as they are; text needs quotes." }); return; }
    try { expr = isParam ? undefined : JSON.parse(f.expr); } catch { setFail({ message: "The expression is not valid JSON." }); return; }
    const tier = Number(f.tier);
    const record = {
      ...clean, title: f.title, program: f.program, unit: f.unit, status: f.status, notes: f.notes || undefined,
      effective: { from: f.from, ...(f.to ? { to: f.to } : {}) },
      ...(isParam ? { value } : { expr, inputs: f.inputs.split(",").map((s: string) => s.trim()).filter(Boolean) }),
      source: { citation: f.citation, tier, ...(f.url ? { url: f.url } : {}), ...(f.snippet ? { snippet: f.snippet } : {}), ...(tier <= 1 ? { verifiedBy: f.verifiedBy, verifiedAt: f.verifiedAt } : f.verifiedBy && base.source.verifiedBy ? { verifiedBy: base.source.verifiedBy, verifiedAt: base.source.verifiedAt } : {}) },
    };
    setBusy(true);
    try { await api("POST", "/api/rule-changes", { record, reason: f.why }); toast.success("Change proposed. A director will review it."); onDone(); }
    catch (e: any) { setFail({ message: e.message, problems: e.detail?.problems }); } finally { setBusy(false); }
  };

  const fieldCls = "mt-1";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="serif">{mode === "revise" ? "Propose a change to this version" : "Propose a new version"}</DialogTitle>
          <DialogDescription><span className="mono">{base.id}</span> · {base.layer === "federal" ? "Federal" : base.jurisdiction}{base.office ? ` · ${base.office}` : ""}. Nothing changes until a director other than you approves it.</DialogDescription>
        </DialogHeader>
        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          {mode === "new" && <Banner tone="info">A new version must start after the current one ends. If the current version has no end date, first propose ending it the day before.</Banner>}
          <div><Label htmlFor="cf-title">Title</Label><Input id="cf-title" className={fieldCls} value={f.title} onChange={set("title")} required /></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><Label htmlFor="cf-from">Effective from</Label><Input id="cf-from" type="date" className={fieldCls} value={f.from} onChange={set("from")} disabled={mode === "revise"} required /></div>
            <div><Label htmlFor="cf-to">Effective to</Label><Input id="cf-to" type="date" className={fieldCls} value={f.to} onChange={set("to")} /></div>
            <div><Label htmlFor="cf-status">Status</Label>
              <select id="cf-status" className="mt-1 h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={f.status} onChange={set("status")}><option>active</option><option>draft</option><option>retired</option></select></div>
            <div><Label htmlFor="cf-unit">Unit</Label><Input id="cf-unit" className={fieldCls} value={f.unit} onChange={set("unit")} required /></div>
          </div>
          {isParam
            ? <div><Label htmlFor="cf-value">Value (JSON; money in whole cents)</Label><Textarea id="cf-value" rows={3} className="mono mt-1 text-xs" value={f.value} onChange={set("value")} spellCheck={false} required /></div>
            : <>
              <div><Label htmlFor="cf-expr">Expression (JSON)</Label><Textarea id="cf-expr" rows={8} className="mono mt-1 text-xs" value={f.expr} onChange={set("expr")} spellCheck={false} required /></div>
              <div><Label htmlFor="cf-inputs">Reads (comma separated: rule ids and fact:name)</Label><Input id="cf-inputs" className="mono mt-1 text-xs" value={f.inputs} onChange={set("inputs")} /></div>
            </>}
          <fieldset className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">Evidence</legend>
            <div><Label htmlFor="cf-tier">How far has it been checked?</Label>
              <select id="cf-tier" className="mt-1 h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={f.tier} onChange={set("tier")}>{[0, 1, 2, 3].map((t) => <option key={t} value={t}>{TIER[t].short}: {TIER[t].long}</option>)}</select></div>
            <div><Label htmlFor="cf-cite">Citation</Label><Input id="cf-cite" className={fieldCls} value={f.citation} onChange={set("citation")} required /></div>
            <div><Label htmlFor="cf-url">Link to the source (optional)</Label><Input id="cf-url" type="url" className={fieldCls} value={f.url} onChange={set("url")} /></div>
            <div><Label htmlFor="cf-snip">Quoted passage{Number(f.tier) <= 1 ? " (required for tier 0 and 1)" : ""}</Label><Textarea id="cf-snip" rows={3} className={fieldCls} value={f.snippet} onChange={set("snippet")} /></div>
            {Number(f.tier) <= 1 && <div className="grid grid-cols-2 gap-3">
              <div><Label htmlFor="cf-by">Checked by</Label><Input id="cf-by" className={fieldCls} value={f.verifiedBy} onChange={set("verifiedBy")} required /></div>
              <div><Label htmlFor="cf-at">Checked on</Label><Input id="cf-at" type="date" className={fieldCls} value={f.verifiedAt} onChange={set("verifiedAt")} required /></div>
            </div>}
          </fieldset>
          <div><Label htmlFor="cf-notes">Notes for readers (optional)</Label><Textarea id="cf-notes" rows={2} className={fieldCls} value={f.notes} onChange={set("notes")} /></div>
          <div><Label htmlFor="cf-why">Why is this changing?</Label><Textarea id="cf-why" rows={2} className={fieldCls} value={f.why} onChange={set("why")} required minLength={5} placeholder="What changed, and what supports it" /></div>
          {fail && <div role="alert" className="rounded-md border-l-4 border-bad bg-bad-soft px-3 py-2 text-sm text-bad">{fail.message}{fail.problems && <ul className="mt-1 list-disc pl-5">{fail.problems.map((p) => <li key={p}>{p}</li>)}</ul>}</div>}
          <div className="flex gap-2"><Button type="submit" disabled={busy}>{busy ? "Sending…" : "Propose change"}</Button><Button type="button" variant="ghost" onClick={onClose}>Cancel</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
