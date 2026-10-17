// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Static checks run before a rule can be approved: citation and quote, dates, layer and jurisdiction, override authority, declared inputs; also finds overlapping versions.
 * @module rules/lint
 * @see DE-9.1 and DE-9.5 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: none - works on rule records only.
 * Access: none - pure computation.
 */
import { reads } from "./expr.js";
import { exprProblems } from "./exprShape.js";
import type { RuleSet } from "./ruleset.js";
import { OVERRIDE_AUTHORITIES, type RuleRecord } from "./types.js";

const isoDate = (d: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
/** Kinds that decide who may do what. Only the Federal layer may define them; a State or office rule that reuses the id would loosen a control. */
const FEDERAL_ONLY_KINDS = new Set(["gate", "permission", "transition"]);

/** Static checks that run before a rule can be approved. Returns problems; empty means the rule record is well formed. */
export function lintRule(r: RuleRecord, rules: RuleSet): string[] {
  const p: string[] = [];
  if (!r.source.citation.trim()) p.push("A citation is required");
  if (r.source.tier <= 1 && !r.source.snippet)
    p.push("Tier 0 and 1 rules must quote the source passage");
  if (!isoDate(r.effective.from))
    p.push(
      `Effective start "${r.effective.from}" is not a real YYYY-MM-DD date`,
    );
  if (r.effective.to !== undefined && !isoDate(r.effective.to))
    p.push(`Effective end "${r.effective.to}" is not a real YYYY-MM-DD date`);
  if (r.effective.to && r.effective.to < r.effective.from)
    p.push("Effective end is before the start");
  if (r.layer === "office" && !r.office?.trim())
    p.push("An office rule must name its office");
  if (r.layer !== "office" && r.office)
    p.push("Only an office rule may name an office");
  if (r.layer === "federal" && r.jurisdiction !== "US")
    p.push('A Federal rule must have jurisdiction "US"');
  if (r.layer !== "federal" && r.jurisdiction === "US")
    p.push('A State or office rule needs a State code, not "US"');
  if (r.layer !== "federal" && FEDERAL_ONLY_KINDS.has(r.kind))
    p.push(
      `A ${r.kind} rule can only be Federal; State and office rules may not override it`,
    );
  if (r.authority && r.layer === "federal")
    p.push("Only a State or office rule carries an authority label");
  if (r.federalId !== undefined) {
    if (r.layer === "federal")
      p.push("Only a State or office rule names a Federal counterpart");
    else if (r.federalId === r.id)
      p.push(
        "A rule that reuses the Federal id is already paired with it; leave federalId out",
      );
    else if (!rules.versions(r.federalId).some((x) => x.layer === "federal"))
      p.push(`federalId "${r.federalId}" is not a Federal rule`);
  }
  const overridesFederal =
    r.layer !== "federal" &&
    rules.versions(r.id).some((x) => x.layer === "federal");
  if (overridesFederal && !r.authority)
    p.push(
      "A State or office rule that reuses a Federal rule id must say what authority lets it differ (option, demonstration, waiver, state_only or state_set_fns_approved)",
    );
  if (
    overridesFederal &&
    r.authority &&
    !OVERRIDE_AUTHORITIES.includes(r.authority)
  )
    p.push(
      `Authority "${r.authority}" records a federal requirement; it cannot override the Federal rule "${r.id}"`,
    );
  if (r.kind === "parameter") {
    if (r.value === undefined) p.push("A parameter needs a value");
    if (r.expr) p.push("A parameter cannot have an expression");
    return p;
  }
  if (!r.expr) {
    p.push("A rule needs an expression");
    return p;
  }
  const shape = exprProblems(r.expr);
  if (shape.length) return [...p, ...shape]; // reads() below assumes a well-formed tree
  const used = reads(r.expr);
  const declared = new Set(r.inputs ?? []);
  for (const f of used.facts)
    if (!declared.has(`fact:${f}`))
      p.push(`Reads fact "${f}" but does not declare it in inputs`);
  for (const x of used.refs) {
    if (!declared.has(x))
      p.push(`Reads "${x}" but does not declare it in inputs`);
    if (!rules.versions(x).length) p.push(`Reads "${x}", which does not exist`);
  }
  for (const d of declared)
    if (d.startsWith("fact:") ? !used.facts.has(d.slice(5)) : !used.refs.has(d))
      p.push(`Declares input "${d}" that the expression does not read`);
  return p;
}

/** Two active versions of one rule (same id, layer, jurisdiction and office) whose date ranges overlap: which one applies would depend on start dates alone. */
export function overlaps(
  rules: RuleSet,
): { id: string; a: string; b: string }[] {
  const out: { id: string; a: string; b: string }[] = [];
  for (const id of rules.ids()) {
    const groups = new Map<string, RuleRecord[]>();
    for (const r of rules.versions(id).filter((x) => x.status === "active")) {
      const k = `${r.layer}|${r.jurisdiction}|${r.office ?? ""}`;
      groups.set(k, [...(groups.get(k) ?? []), r]);
    }
    for (const g of groups.values()) {
      g.sort((x, y) => x.effective.from.localeCompare(y.effective.from));
      for (let i = 1; i < g.length; i++) {
        const prev = g[i - 1];
        if (!prev.effective.to || prev.effective.to >= g[i].effective.from)
          out.push({ id, a: prev.effective.from, b: g[i].effective.from });
      }
    }
  }
  return out;
}

export function lintAll(
  rules: RuleSet,
): { id: string; layer: string; problems: string[] }[] {
  const found: { id: string; layer: string; problems: string[] }[] = rules
    .all()
    .map((r) => ({ id: r.id, layer: r.layer, problems: lintRule(r, rules) }));
  for (const o of overlaps(rules))
    found.push({
      id: o.id,
      layer: "any",
      problems: [
        `Versions starting ${o.a} and ${o.b} overlap; end the earlier one the day before the later one starts`,
      ],
    });
  return found.filter((x) => x.problems.length);
}
