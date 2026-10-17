// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Holds all versions of all rules and resolves which one applies on a date: office over State over Federal, then latest start date; also compares State rules with the Federal ones.
 * @module rules/ruleset
 * @see DE-9.1, DE-9.2 and DE-9.4 (docs/TEST_MAP.md; DE-9.4 is named in this file)
 * @remarks
 * Data handled: none - rule records only.
 * Access: none - pure computation.
 */
import { LAYER_RANK, RuleError, type RuleRecord, type Scope } from "./types.js";

const inForce = (r: RuleRecord, rulesInForceOn: string) =>
  r.status === "active" &&
  r.effective.from <= rulesInForceOn &&
  (!r.effective.to || r.effective.to >= rulesInForceOn);
const applies = (r: RuleRecord, s: Scope) =>
  r.layer === "federal" ||
  (r.jurisdiction === s.state &&
    (r.layer === "state" || r.office === s.office));

/** All versions of all rules, with layered resolution: office over State over Federal; within a layer the latest start date in force wins. */
export class RuleSet {
  private byId = new Map<string, RuleRecord[]>();
  constructor(rules: RuleRecord[] = []) {
    for (const r of rules) this.add(r);
  }
  add(r: RuleRecord): void {
    const list = this.byId.get(r.id) ?? [];
    const dup = list.findIndex(
      (x) =>
        x.layer === r.layer &&
        x.jurisdiction === r.jurisdiction &&
        x.office === r.office &&
        x.effective.from === r.effective.from,
    );
    if (dup >= 0) list[dup] = r;
    else list.push(r);
    this.byId.set(r.id, list);
  }
  all(): RuleRecord[] {
    return [...this.byId.values()].flat();
  }
  ids(): string[] {
    return [...this.byId.keys()].sort();
  }
  versions(id: string): RuleRecord[] {
    return [...(this.byId.get(id) ?? [])].sort(
      (a, b) =>
        LAYER_RANK[a.layer] - LAYER_RANK[b.layer] ||
        a.effective.from.localeCompare(b.effective.from),
    );
  }

  /** The rule in force, plus the lower-layer versions it overrides. */
  resolve(id: string, s: Scope): { rule: RuleRecord; overrides: RuleRecord[] } {
    const cands = (this.byId.get(id) ?? []).filter(
      (r) => inForce(r, s.rulesInForceOn) && applies(r, s),
    );
    if (!cands.length)
      throw new RuleError(
        "no_rule",
        `No rule "${id}" is in force on ${s.rulesInForceOn}${s.state ? ` for ${s.state}` : ""}`,
        id,
      );
    cands.sort(
      (a, b) =>
        LAYER_RANK[b.layer] - LAYER_RANK[a.layer] ||
        b.effective.from.localeCompare(a.effective.from),
    );
    const [rule, ...rest] = cands;
    return {
      rule,
      overrides: rest.filter(
        (x) => LAYER_RANK[x.layer] < LAYER_RANK[rule.layer],
      ),
    };
  }
  /** Ids that have at least one rule in force at `s`. */
  activeIds(s: Scope): string[] {
    return this.ids().filter((id) => {
      try {
        this.resolve(id, s);
        return true;
      } catch {
        return false;
      }
    });
  }

  /** DE-9.4: every State (or office) rule in force at `s` beside the Federal rule it stands in for, by shared id or by its federalId.
   *  `federal` is null when no Federal rule is in force that day; `differs` is judged on parameter values only. */
  compare(s: Scope): StateComparison[] {
    const out: StateComparison[] = [];
    for (const id of this.ids()) {
      let own: RuleRecord;
      try {
        own = this.resolve(id, s).rule;
      } catch {
        continue;
      }
      if (own.layer === "federal") continue;
      const fid = own.federalId ?? id;
      let fed: RuleRecord | null = null;
      try {
        fed = this.resolve(fid, { rulesInForceOn: s.rulesInForceOn }).rule;
      } catch {
        fed = null;
      }
      if (fed && fed.layer !== "federal") fed = null;
      const sv = own.kind === "parameter" ? own.value : undefined,
        fv = fed && fed.kind === "parameter" ? fed.value : undefined;
      out.push({
        id,
        title: own.title,
        layer: own.layer,
        jurisdiction: own.jurisdiction,
        authority: own.authority ?? null,
        unit: own.unit,
        stateValue: sv ?? null,
        federalId: fed ? fid : null,
        federalTitle: fed?.title ?? null,
        federalValue: fv ?? null,
        federalCitation: fed?.source.citation ?? null,
        differs:
          sv !== undefined && fv !== undefined
            ? JSON.stringify(sv) !== JSON.stringify(fv)
            : null,
        citation: own.source.citation,
        tier: own.source.tier,
      });
    }
    return out
      .filter((c) => c.federalId !== null)
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}

export interface StateComparison {
  id: string;
  title: string;
  layer: RuleRecord["layer"];
  jurisdiction: string;
  authority: string | null;
  unit: string;
  stateValue: unknown;
  federalId: string | null;
  federalTitle: string | null;
  federalValue: unknown;
  federalCitation: string | null;
  differs: boolean | null;
  citation: string;
  tier: number;
}
