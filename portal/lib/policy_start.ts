// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shapes the policy staff start page from the rule list the Rules page already reads: rules in force grouped by program with the rules that cite the Code of Federal Regulations first, rules that end soon, rules that ended with no later version, and the rule changes that wait for a decision.
 * @module lib/policy_start
 * @remarks
 * Data handled: rule titles, citations, effective dates and who proposed a rule change, as already sent to the signed-in person. No household or worker detail. Nothing is stored.
 * Access: none - pure computation. The server limits each list (the rule list is open to any signed-in user; rule changes need config:read or param:propose); this code only groups, counts and words them. Whether a rule is in force comes from the server (`inForce`), so the dating logic is not repeated here.
 */

/** Words the caller supplies so this file needs no browser code: a count with its plural. */
export interface TextEnv {
  plural: (n: number, one: string, many?: string) => string;
}

/** One rule version as /api/rules sends it. The server marks `inForce` for its own date, `health.rulesInForceOn`. */
export interface RuleIn {
  id: string;
  title: string;
  jurisdiction: string;
  program: string;
  kind: string;
  status: string;
  from: string;
  to: string | null;
  /** The citation as the rule record holds it. This file never changes or builds one. */
  citation: string;
  inForce: boolean;
}

/** Rules listed under each program. */
export const PROGRAM_RULE_LIMIT = 5;
/** Rules listed under "Ending soon" and "No version in force". */
export const ATTENTION_LIMIT = 5;
/** Rule changes listed under "Rule changes waiting". */
export const CHANGE_LIMIT = 3;

/** True when the citation names the Code of Federal Regulations ("7 CFR 273.9", "42 CFR § 435.916"). The test reads the record's own words; it adds none. */
export const citesCfr = (citation: string): boolean => /\bCFR\b/.test(citation);

/** Whole days from one YYYY-MM-DD date to another. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (+new Date(`${to}T00:00:00Z`) - +new Date(`${from}T00:00:00Z`)) / 864e5,
  );
}

/** How soon a rule ends, in words: "Ends today" or "Ends in 12 days". */
export function endsIn(days: number, env: TextEnv): string {
  return days <= 0 ? "Ends today" : `Ends in ${env.plural(days, "day")}`;
}

/** "3 more rules not shown", or "1 more rule not shown". */
export function moreRules(more: number): string {
  return `${more} more ${more === 1 ? "rule" : "rules"} not shown`;
}

const groupKey = (r: Pick<RuleIn, "id" | "jurisdiction">): string =>
  `${r.id}|${r.jurisdiction}`;

const byText = (a: string, b: string): number =>
  a.localeCompare(b, "en", { numeric: true });

/** In-force rules that cite a CFR section first, then by citation, title and jurisdiction. The order is the same for every program. */
export function citationsFirst<
  T extends Pick<RuleIn, "citation" | "title" | "jurisdiction">,
>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      Number(citesCfr(b.citation)) - Number(citesCfr(a.citation)) ||
      byText(a.citation, b.citation) ||
      byText(a.title, b.title) ||
      byText(a.jurisdiction, b.jurisdiction),
  );
}

export interface ProgramGroup {
  program: string;
  /** Rules in force in the program. */
  inForce: number;
  /** How many of them cite a CFR section. */
  cfr: number;
  shown: RuleIn[];
  /** Rules in force that are not listed. */
  more: number;
}

/** In-force rules by program, the program with the most rules first. Each program lists its first PROGRAM_RULE_LIMIT rules, those that cite a CFR section before the rest. */
export function programGroups(rows: readonly RuleIn[]): ProgramGroup[] {
  const live = rows.filter((r) => r.inForce);
  const programs = [...new Set(live.map((r) => r.program))];
  return programs
    .map((program) => {
      const mine = citationsFirst(live.filter((r) => r.program === program));
      return {
        program,
        inForce: mine.length,
        cfr: mine.filter((r) => citesCfr(r.citation)).length,
        shown: mine.slice(0, PROGRAM_RULE_LIMIT),
        more: Math.max(0, mine.length - PROGRAM_RULE_LIMIT),
      };
    })
    .sort((a, b) => b.inForce - a.inForce || byText(a.program, b.program));
}

/**
 * Rules in force today that end within `withinDays` days (today counts) and have no later version of the same rule for the same jurisdiction,
 * soonest end first. A rule whose next version starts later is not listed, because the next version takes over.
 * `asOf` is the date the server marked `inForce` for (`health.rulesInForceOn`), so the page and the server agree.
 */
export function endingSoon(
  rows: readonly RuleIn[],
  asOf: string,
  withinDays: number,
): RuleIn[] {
  const active = rows.filter((r) => r.status === "active");
  return rows
    .filter((r) => {
      if (!r.inForce || !r.to) return false;
      const days = daysBetween(asOf, r.to);
      if (days < 0 || days > withinDays) return false;
      return !active.some(
        (o) => o !== r && groupKey(o) === groupKey(r) && o.from > r.from,
      );
    })
    .sort(
      (a, b) =>
        byText(a.to!, b.to!) ||
        byText(a.citation, b.citation) ||
        byText(a.title, b.title),
    );
}

/**
 * Rules that ended and have nothing after them: an active rule for a jurisdiction with no version in force and none that starts later.
 * One row for each rule and jurisdiction, the version that ended last, most recently ended first.
 * A rule with a version that has not started yet is left out, because it is waiting, not lapsed.
 * Known gap: a rule that lapsed for a State may still resolve to the Federal rule above it (`RuleSet.resolve`), and this list would still show it.
 * The delivered rule files never hit this on 2026-12-01 (test/policy_start.test.ts checks each listed rule against the server lookup). The backlog holds the fix.
 */
export function lapsedRules(rows: readonly RuleIn[], asOf: string): RuleIn[] {
  const groups = new Map<string, RuleIn[]>();
  for (const r of rows)
    if (r.status === "active")
      groups.set(groupKey(r), [...(groups.get(groupKey(r)) ?? []), r]);
  const out: RuleIn[] = [];
  for (const versions of groups.values()) {
    if (versions.some((v) => v.inForce || v.from > asOf)) continue;
    const ended = versions.filter((v) => v.to);
    if (!ended.length) continue;
    out.push(ended.sort((a, b) => byText(b.to!, a.to!))[0]);
  }
  return out.sort(
    (a, b) =>
      byText(b.to!, a.to!) ||
      byText(a.citation, b.citation) ||
      byText(a.title, b.title),
  );
}

export interface RuleList {
  count: number;
  shown: RuleIn[];
  more: number;
}

const firstOf = (rows: RuleIn[]): RuleList => ({
  count: rows.length,
  shown: rows.slice(0, ATTENTION_LIMIT),
  more: Math.max(0, rows.length - ATTENTION_LIMIT),
});

export interface RulesView {
  /** The date the server marked `inForce` for. */
  asOf: string;
  /** Rule versions in force on that date. */
  inForce: number;
  /** Rule versions of every status and date. */
  total: number;
  /** In-force rules that cite a CFR section. */
  cfr: number;
  programs: ProgramGroup[];
  ending: RuleList;
  lapsed: RuleList;
  /** True when the server sent no rule at all. */
  none: boolean;
  /** One sentence for what the rule list holds. */
  summary: string;
}

/** One row of the jurisdiction list (reference_data/jurisdictions.json). */
export interface JurisdictionIn {
  id: string;
  parents: readonly string[];
}

/** The deployment's jurisdiction and every jurisdiction above it (for Virginia: VA and US). With no jurisdiction set the deployment is Federal only, so the answer is the top ones with no parent. */
export function jurisdictionChain(
  jurisdiction: string | undefined,
  list: readonly JurisdictionIn[],
): Set<string> {
  const out = new Set<string>(
    jurisdiction
      ? [jurisdiction]
      : list.filter((j) => !j.parents.length).map((j) => j.id),
  );
  for (const id of out)
    for (const p of list.find((j) => j.id === id)?.parents ?? []) out.add(p);
  return out;
}

/** The people who may decide a rule change (gate HG-7) get the count of changes; everyone else gets 0, because the change is not theirs to decide. */
export function changesToDecide(
  count: number,
  roles: readonly string[],
  deciderRole: string | undefined,
): number {
  return deciderRole && roles.includes(deciderRole) ? count : 0;
}

/**
 * The numbers and lists of the rules section, made from the one list /api/rules sent.
 * Only rules that apply here count: those of `applies` (the deployment's jurisdiction chain), not the rules of other States.
 */
export function rulesView(
  allRows: readonly RuleIn[],
  asOf: string,
  soonDays: number,
  env: TextEnv,
  applies: ReadonlySet<string>,
): RulesView {
  const rows = allRows.filter((r) => applies.has(r.jurisdiction));
  const live = rows.filter((r) => r.inForce);
  const cfr = live.filter((r) => citesCfr(r.citation)).length;
  return {
    asOf,
    inForce: live.length,
    total: rows.length,
    cfr,
    programs: programGroups(rows),
    ending: firstOf(endingSoon(rows, asOf, soonDays)),
    lapsed: firstOf(lapsedRules(rows, asOf)),
    none: rows.length === 0,
    summary: rows.length
      ? `${env.plural(live.length, "rule")} in force, ${cfr} of them citing the Code of Federal Regulations (CFR), out of ${env.plural(rows.length, "rule version")} in all.`
      : "No rules are on file.",
  };
}

/** One line of /api/rule-changes. */
export interface ChangeIn {
  id: string;
  title: string;
  ruleId: string;
  reason: string;
  proposedBy?: string | null;
  proposedAt: string;
}

export interface ChangeView {
  count: number;
  /** The changes that have waited longest, first. */
  shown: ChangeIn[];
  more: number;
}

/** "2 more changes not shown", or "1 more change not shown". */
export function moreChanges(more: number): string {
  return `${more} more ${more === 1 ? "change" : "changes"} not shown`;
}

/** The rule changes that wait for a decision, the longest wait first, and the first CHANGE_LIMIT of them. */
export function changeView(changes: readonly ChangeIn[]): ChangeView {
  const waiting = [...changes].sort((a, b) =>
    byText(a.proposedAt, b.proposedAt),
  );
  return {
    count: waiting.length,
    shown: waiting.slice(0, CHANGE_LIMIT),
    more: Math.max(0, waiting.length - CHANGE_LIMIT),
  };
}
