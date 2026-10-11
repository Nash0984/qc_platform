import { LAYER_RANK, RuleError, type RuleRecord, type Scope } from './types.js';

const inForce = (r: RuleRecord, asOf: string) => r.status === 'active' && r.effective.from <= asOf && (!r.effective.to || r.effective.to >= asOf);
const applies = (r: RuleRecord, s: Scope) => r.layer === 'federal' || (r.jurisdiction === s.state && (r.layer === 'state' || r.office === s.office));

/** All versions of all rules, with layered resolution: office over State over Federal; within a layer the latest start date in force wins. */
export class RuleSet {
  private byId = new Map<string, RuleRecord[]>();
  constructor(rules: RuleRecord[] = []) { for (const r of rules) this.add(r); }
  add(r: RuleRecord): void {
    const list = this.byId.get(r.id) ?? [];
    const dup = list.findIndex((x) => x.layer === r.layer && x.jurisdiction === r.jurisdiction && x.office === r.office && x.effective.from === r.effective.from);
    if (dup >= 0) list[dup] = r; else list.push(r);
    this.byId.set(r.id, list);
  }
  all(): RuleRecord[] { return [...this.byId.values()].flat(); }
  ids(): string[] { return [...this.byId.keys()].sort(); }
  versions(id: string): RuleRecord[] { return [...(this.byId.get(id) ?? [])].sort((a, b) => LAYER_RANK[a.layer] - LAYER_RANK[b.layer] || a.effective.from.localeCompare(b.effective.from)); }

  /** The rule in force, plus the lower-layer versions it overrides. */
  resolve(id: string, s: Scope): { rule: RuleRecord; overrides: RuleRecord[] } {
    const cands = (this.byId.get(id) ?? []).filter((r) => inForce(r, s.asOf) && applies(r, s));
    if (!cands.length) throw new RuleError('no_rule', `No rule "${id}" is in force on ${s.asOf}${s.state ? ` for ${s.state}` : ''}`, id);
    cands.sort((a, b) => LAYER_RANK[b.layer] - LAYER_RANK[a.layer] || b.effective.from.localeCompare(a.effective.from));
    const [rule, ...rest] = cands;
    return { rule, overrides: rest.filter((x) => LAYER_RANK[x.layer] < LAYER_RANK[rule.layer]) };
  }
  /** Ids that have at least one rule in force at `s`. */
  activeIds(s: Scope): string[] { return this.ids().filter((id) => { try { this.resolve(id, s); return true; } catch { return false; } }); }
}
