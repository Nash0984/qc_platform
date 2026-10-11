import { useState } from "react";
import { api, money, S } from "@/lib/api";
import { Banner, Chip, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { showValue } from "./ruleDisplay";
import { TierChip } from "./TierChip";
import { parseFacts } from "./parseFacts";

/** What-if evaluation against the live rules, with the same trace the review screens use. Read-only. */
export function TryIt({ ids }: { ids: string[] }) {
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10)); const [state, setState] = useState(S.pub?.brand?.stateCode ?? "");
  const [targets, setTargets] = useState("snap.param.tolerance"); const [facts, setFacts] = useState("# one input per line, money in whole cents\n");
  const [out, setOut] = useState<any>(null); const [err, setErr] = useState<{ message: string; ruleId?: string } | null>(null); const [busy, setBusy] = useState(false);
  const run = async () => {
    setErr(null); setOut(null);
    const p = parseFacts(facts); if (p.errors.length) { setErr({ message: p.errors.join(" ") }); return; }
    setBusy(true);
    try { setOut(await api("POST", "/api/rules/evaluate", { asOf, ...(state ? { state: state.toUpperCase() } : {}), facts: p.facts, targets: targets.split(",").map((t) => t.trim()).filter(Boolean) })); }
    catch (e: any) { setErr({ message: e.message, ruleId: e.detail?.ruleId }); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
      <Panel title="Inputs" hint="Evaluates the rules in force on the date. Nothing is saved.">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <div><Label htmlFor="asof">As of</Label><Input id="asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} required /></div>
          <div><Label htmlFor="st">State (2 letters, optional)</Label><Input id="st" maxLength={2} value={state} onChange={(e) => setState(e.target.value)} className="w-20 uppercase" /></div>
          <div><Label htmlFor="tg">Rules to evaluate (comma separated)</Label><Input id="tg" list="rule-ids" value={targets} onChange={(e) => setTargets(e.target.value)} className="mono text-xs" required />
            <datalist id="rule-ids">{ids.map((i) => <option key={i} value={i} />)}</datalist></div>
          <div><Label htmlFor="fx">Facts</Label><Textarea id="fx" rows={6} value={facts} onChange={(e) => setFacts(e.target.value)} className="mono text-xs" spellCheck={false} /></div>
          <Button type="submit" disabled={busy}>{busy ? "Evaluating…" : "Evaluate"}</Button>
        </form>
      </Panel>
      <div className="space-y-3" aria-live="polite">
        {err && <Banner tone="bad">{err.message}{err.ruleId ? <span className="mono"> ({err.ruleId})</span> : null}</Banner>}
        {!out && !err && <Panel><p className="text-sm text-muted-foreground">Pick a rule, enter any facts it reads, and evaluate. A rule that needs a fact you did not give will say which one.</p></Panel>}
        {out && (
          <>
            {out.trace.some((t: any) => t.tier >= 2) && <Banner tone="warn">Some rules used here are not checked against a primary source (tier 2 or 3). Marked below.</Banner>}
            <Panel title="Result">
              <ul className="divide-y">{Object.entries<any>(out.values).filter(([k]) => targets.split(",").map((t) => t.trim()).includes(k)).map(([k, v]) =>
                <li key={k} className="flex items-baseline justify-between gap-3 py-2"><span className="mono text-sm">{k}</span><span className="serif text-xl">{showValue(v, out.trace.find((t: any) => t.id === k)?.unit)}</span></li>)}</ul>
            </Panel>
            <Panel title="Trace" hint="Each rule that was read, in the order it was evaluated.">
              <ol className="space-y-2">
                {out.trace.map((t: any) => (
                  <li key={t.id} className="rounded-md border p-2 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><span className="mono">{t.id}</span><TierChip tier={t.tier} />{t.tier >= 2 && <Chip tone="warn">Not checked</Chip>}
                      {t.overrides?.length > 0 && <Chip tone="info">Overrides {t.overrides.map((o: any) => o.layer).join(", ")}</Chip>}</div>
                    <div className="mt-1 text-muted-foreground">{t.title} · {t.layer === "federal" ? "Federal" : t.jurisdiction} · {t.effectiveFrom} → {t.effectiveTo ?? "open"}</div>
                    <div className="mt-1">= <span className="mono break-all">{t.unit === "cents" && typeof t.value === "number" ? money(t.value) + ` (${t.value})` : showValue(t.value, t.unit)}</span></div>
                    <div className="mt-0.5 text-xs text-muted-foreground">{t.citation}</div>
                  </li>
                ))}
              </ol>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
