// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns the rules a result depends on, plus the facts of one case, into SMT-LIB 2 text. Comparisons take whole numbers as Int and percents or rates as Real. `compile` lists every missing fact and can name each rule and fact for an unsat core; rules/solve uses it to have Z3 decide the case. `proveResult` writes a script an outside solver can check: it re-derives the result and states that the claimed value is wrong, so the answer `unsat` proves the claim. Both carry a hash of the exact rules used.
 * @module rules/smt
 * @see X-10.3
 * @remarks
 * Data handled: household facts passed in by the caller become constants in the script text; nothing is stored here. Callers that save or send a script handle it as case data.
 * Access: none - pure computation.
 */
import {createHash} from 'node:crypto';
import {evaluate} from './evaluate.js';
import type {RuleSet} from './ruleset.js';
import type {Expr, Facts, RuleRecord, Scope} from './types.js';

export class SmtUnsupported extends Error {
  constructor(
    public ruleId: string,
    why: string,
  ) {
    super(`Rule "${ruleId}" cannot be written for the solver: ${why}`);
    this.name = 'SmtUnsupported';
  }
}
export type Sort = 'Int' | 'Bool' | 'Real';
interface Term {
  s: Sort;
  t: string;
  /** Stands in for a missing fact so the rest of the rules can still be read and every missing fact listed. Such a script is never solved. */
  hole?: true;
}
interface Def {
  name: string;
  s: Sort;
  hole?: true;
}
export interface Proof {
  smt: string;
  ruleSetHash: string;
  claimed: Record<string, number | boolean>;
  rulesUsed: string[];
}

const dec = (n: number): string => (Number.isInteger(n) ? `${n}.0` : String(n));
const lit = (n: number): Term => {
  const a = Math.abs(n);
  const t = Number.isInteger(n) ? String(a) : dec(a);
  const s: Sort = Number.isInteger(n) ? 'Int' : 'Real';
  return {s, t: n < 0 ? `(- ${t})` : t};
};
const ident = (prefix: string, s: string, taken: Set<string>): string => {
  let n = prefix + s.replace(/[^A-Za-z0-9_]/g, '_');
  while (taken.has(n)) n += '_';
  taken.add(n);
  return n;
};

export interface CompileOptions {
  /** Write each rule and fact as a named assertion, so the solver can name the ones behind an `unsat` answer. */
  named?: boolean;
}
/** The rules a set of targets depends on and one case's facts, as SMT-LIB 2 text with no question asked yet. */
export interface Compiled {
  /** Comment lines and `set-logic`. */
  head: string[];
  /** Declarations, definitions and fact assertions. */
  body: string[];
  /** The SMT-LIB name and type of each target. */
  targets: Record<string, {name: string; s: Sort}>;
  /** Text values, numbered: each text value is the whole number it stands for. */
  codes: Map<string, number>;
  ruleSetHash: string;
  rulesUsed: string[];
  /** Facts the rules read that the case did not supply. Nothing is solved while any is missing. */
  missing: string[];
  /** With `named`: each assertion name, mapped to `rule:<id>` or `fact:<key>`. */
  named: Record<string, string>;
}

/** Builds the script. The claimed values come from the rule engine; the solver independently re-derives them from the rules and facts. */
export function proveResult(
  rules: RuleSet,
  facts: Facts,
  scope: Scope,
  targets: string[],
): Proof {
  const claimed: Record<string, number | boolean> = {};
  const vals = evaluate(rules, facts, scope, targets).values;
  for (const t of targets) {
    const v = vals[t];
    if (typeof v !== 'number' && typeof v !== 'boolean')
      throw new SmtUnsupported(
        t,
        'only numbers and true/false results can be proved',
      );
    claimed[t] = v;
  }
  const c = compile(rules, facts, scope, targets);
  if (c.missing.length)
    throw new SmtUnsupported(
      targets[0],
      `input "${c.missing[0]}" has no value`,
    );
  const goals = targets.map(t => {
    const d = c.targets[t];
    const v = claimed[t];
    return `(= ${d.name} ${typeof v === 'boolean' ? String(v) : lit(v).t})`;
  });
  const smt = [
    ...c.head,
    `; Expected answer: unsat (the claimed result cannot be wrong).`,
    ...c.body,
    `(assert (not (and ${goals.join(' ')})))`,
    '(check-sat)',
    '',
  ].join('\n');
  return {smt, ruleSetHash: c.ruleSetHash, claimed, rulesUsed: c.rulesUsed};
}

/** Writes the rules `targets` depend on, and the facts they read, as SMT-LIB 2. Every fact becomes a constant with its value: the script has no free inputs. */
export function compile(
  rules: RuleSet,
  facts: Facts,
  scope: Scope,
  targets: string[],
  opt: CompileOptions = {},
): Compiled {
  const names = new Set<string>();
  const lines: string[] = [];
  const used = new Map<string, RuleRecord>();
  const defs = new Map<string, Def>();
  const tables = new Map<string, Record<string, number>>();
  const factDecl = new Map<string, Term>();
  const strings = new Map<string, number>();
  const active = new Set<string>();
  const missing = new Set<string>();
  const named: Record<string, string> = {};
  /** Declares a constant equal to `val`; in named mode the equation is a named assertion the solver can report. */
  const define = (nm: string, s: Sort, val: string, what: string) => {
    if (opt.named) {
      named[`a_${nm}`] = what;
      lines.push(
        `(declare-const ${nm} ${s})`,
        `(assert (! (= ${nm} ${val}) :named a_${nm}))`,
      );
    } else if (what.startsWith('fact:'))
      lines.push(`(declare-const ${nm} ${s})`, `(assert (= ${nm} ${val}))`);
    else lines.push(`(define-fun ${nm} () ${s} ${val})`);
  };
  const strCode = (v: string): Term => {
    if (!strings.has(v)) strings.set(v, strings.size + 1);
    return {s: 'Int', t: String(strings.get(v))};
  };

  const factTerm = (k: string): Term => {
    const have = factDecl.get(k);
    if (have) return have;
    const v = Object.hasOwn(facts, k) ? facts[k] : undefined;
    if (v === undefined || v === null) {
      missing.add(k);
      return {s: 'Int', t: '0', hole: true};
    }
    const nm = ident('f_', k, names);
    const val: Term =
      typeof v === 'boolean'
        ? {s: 'Bool', t: String(v)}
        : typeof v === 'string'
          ? strCode(v)
          : lit(v);
    define(nm, val.s, val.t, `fact:${k}`);
    const t = {s: val.s, t: nm};
    factDecl.set(k, t);
    return t;
  };

  const tableOf = (id: string, owner: string): Record<string, number> => {
    ensure(id);
    const t = tables.get(id);
    if (!t) throw new SmtUnsupported(owner, `"${id}" is not a table`);
    return t;
  };
  const chain = (t: Record<string, number>, key: string): string => {
    const ks = Object.keys(t).sort((a, b) => Number(a) - Number(b));
    let out = lit(t[ks[ks.length - 1]]).t;
    for (let i = ks.length - 2; i >= 0; i--)
      out = `(ite (= ${key} ${lit(Number(ks[i])).t}) ${lit(t[ks[i]]).t} ${out})`;
    return out;
  };
  const need = (x: Term, s: Sort, owner: string, what: string): string => {
    if (x.hole) return s === 'Bool' ? 'false' : s === 'Real' ? '0.0' : '0';
    if (x.s !== s)
      throw new SmtUnsupported(owner, `${what} must be ${s}, found ${x.s}`);
    return x.t;
  };
  const int = (x: Term, o: string, w: string) => need(x, 'Int', o, w);

  const comp = (e: Expr, o: string): Term => {
    if (typeof e === 'number') return lit(e);
    if (typeof e === 'boolean') return {s: 'Bool', t: String(e)};
    if (typeof e === 'string') return strCode(e);
    if ('fact' in e) return factTerm(e.fact);
    if ('ref' in e) {
      const d = ensure(e.ref);
      if (!d)
        throw new SmtUnsupported(o, `"${e.ref}" is a table used as a value`);
      return {s: d.s, t: d.name, ...(d.hole ? {hole: true as const} : {})};
    }
    if ('field' in e) {
      if (typeof e.field === 'object' && 'ref' in e.field) {
        const t = tableOf(e.field.ref, o);
        if (!(e.key in t))
          throw new SmtUnsupported(o, `table has no entry "${e.key}"`);
        return lit(t[e.key]);
      }
      throw new SmtUnsupported(o, 'a field of something other than a table');
    }
    switch (e.op) {
      case 'add':
      case 'mul': {
        const a = e.args.map(x => int(comp(x, o), o, e.op));
        return {
          s: 'Int',
          t:
            a.length === 1
              ? a[0]
              : `(${e.op === 'add' ? '+' : '*'} ${a.join(' ')})`,
        };
      }
      case 'sub': {
        const a = e.args.map(x => int(comp(x, o), o, 'sub'));
        return {s: 'Int', t: a.length === 1 ? a[0] : `(- ${a.join(' ')})`};
      }
      case 'min':
      case 'max': {
        const a = e.args.map(x => int(comp(x, o), o, e.op));
        return {
          s: 'Int',
          t: a.reduce(
            (x, y) =>
              `(ite (${e.op === 'min' ? '<=' : '>='} ${x} ${y}) ${x} ${y})`,
          ),
        };
      }
      case 'and':
      case 'or': {
        const a = e.args.map(x => need(comp(x, o), 'Bool', o, e.op));
        return {
          s: 'Bool',
          t: a.length === 1 ? a[0] : `(${e.op} ${a.join(' ')})`,
        };
      }
      case 'not':
        return {
          s: 'Bool',
          t: `(not ${need(comp(e.args[0], o), 'Bool', o, 'not')})`,
        };
      case 'eq':
      case 'ne': {
        let [a, b] = [comp(e.args[0], o), comp(e.args[1], o)];
        if (a.hole) a = {s: b.s, t: need(a, b.s, o, e.op)};
        if (b.hole) b = {s: a.s, t: need(b, a.s, o, e.op)};
        if (a.s !== b.s)
          throw new SmtUnsupported(
            o,
            'compares a number with a true/false value',
          );
        return {
          s: 'Bool',
          t: e.op === 'eq' ? `(= ${a.t} ${b.t})` : `(not (= ${a.t} ${b.t}))`,
        };
      }
      case 'lt':
      case 'le':
      case 'gt':
      case 'ge': {
        // Whole numbers (cents, counts) compare as Int; a percent or rate compares as Real. An Int beside a Real is widened with to_real,
        // the same comparison the evaluator makes on JavaScript numbers.
        const a = comp(e.args[0], o),
          b = comp(e.args[1], o);
        const real = a.s === 'Real' || b.s === 'Real';
        const side = (x: Term): string =>
          real
            ? x.s === 'Int' && !x.hole
              ? `(to_real ${x.t})`
              : need(x, 'Real', o, e.op)
            : int(x, o, e.op);
        return {
          s: 'Bool',
          t: `(${{lt: '<', le: '<=', gt: '>', ge: '>='}[e.op]} ${side(a)} ${side(b)})`,
        };
      }
      case 'if': {
        const c = need(comp(e.args[0], o), 'Bool', o, 'if');
        let a = comp(e.args[1], o),
          b = comp(e.args[2], o);
        if (a.hole) a = {s: b.s, t: need(a, b.s, o, 'if')};
        if (b.hole) b = {s: a.s, t: need(b, a.s, o, 'if')};
        if (a.s !== b.s)
          throw new SmtUnsupported(
            o,
            'the two branches of an if have different types',
          );
        return {s: a.s, t: `(ite ${c} ${a.t} ${b.t})`};
      }
      case 'pct': {
        const x = int(comp(e.of, o), o, 'pct amount');
        const r = comp(e.rate, o);
        if (r.s === 'Bool')
          throw new SmtUnsupported(o, 'a rate must be a number');
        const scaled =
          r.s === 'Int' ? `(* ${r.t} 10000)` : `(to_int (* ${r.t} 10000.0))`;
        const step = e.step ?? 1;
        const n = `(* ${x} ${scaled})`;
        const d = 1_000_000 * step;
        const q =
          e.mode === 'floor'
            ? `(div ${n} ${d})`
            : e.mode === 'ceil'
              ? `(- (div (- ${n}) ${d}))`
              : `(ite (>= ${n} 0) (div (+ (* 2 ${n}) ${d}) ${2 * d}) (- (div (+ (* (- 2) ${n}) ${d}) ${2 * d})))`;
        return {s: 'Int', t: `(* ${q} ${step})`};
      }
      case 'lookup': {
        const t = tableOf(e.table, o);
        const k0 = int(comp(e.key, o), o, 'lookup key');
        const k =
          e.clamp === undefined
            ? k0
            : `(ite (> ${k0} ${e.clamp}) ${e.clamp} ${k0})`;
        return {s: 'Int', t: chain(t, k)};
      }
      case 'lookupAddl': {
        const t = tableOf(e.table, o);
        const k = int(comp(e.key, o), o, 'lookup key');
        const add = ensure(e.addl);
        if (!add || add.s !== 'Int')
          throw new SmtUnsupported(o, `"${e.addl}" must be a whole number`);
        const base = t[String(e.from)];
        if (base === undefined)
          throw new SmtUnsupported(o, `table has no entry ${e.from}`);
        return {
          s: 'Int',
          t: `(ite (<= ${k} ${e.from}) ${chain(t, k)} (+ ${lit(base).t} (* (- ${k} ${e.from}) ${add.name})))`,
        };
      }
    }
  };

  /** Writes the rule once and returns its name and type, or null for a table. */
  function ensure(id: string): Def | null {
    const have = defs.get(id);
    if (have) return have;
    if (tables.has(id)) return null;
    if (active.has(id))
      throw new SmtUnsupported(id, 'the rule depends on itself');
    active.add(id);
    try {
      const {rule} = rules.resolve(id, scope);
      used.set(id, rule);
      if (rule.kind === 'parameter') {
        const v = rule.value;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
          tables.set(id, v as Record<string, number>);
          return null;
        }
        const t: Term =
          typeof v === 'number'
            ? lit(v)
            : typeof v === 'boolean'
              ? {s: 'Bool', t: String(v)}
              : typeof v === 'string'
                ? strCode(v)
                : (() => {
                    throw new SmtUnsupported(id, 'a parameter of this type');
                  })();
        const nm = ident('r_', id, names);
        define(nm, t.s, t.t, `rule:${id}`);
        const d = {name: nm, s: t.s};
        defs.set(id, d);
        return d;
      }
      if (!rule.expr) throw new SmtUnsupported(id, 'no expression');
      const t = comp(rule.expr, id);
      const nm = ident('r_', id, names);
      define(nm, t.s, t.t, `rule:${id}`);
      // A rule that is only a missing fact is itself missing, so callers read it as a gap and not as a number.
      const d: Def = {name: nm, s: t.s, ...(t.hole ? {hole: true} : {})};
      defs.set(id, d);
      return d;
    } finally {
      active.delete(id);
    }
  }

  const out: Compiled['targets'] = {};
  for (const t of targets) {
    const d = ensure(t);
    if (!d) throw new SmtUnsupported(t, 'a table cannot be a result');
    out[t] = d;
  }
  const ruleSetHash = createHash('sha256')
    .update(
      JSON.stringify(
        [...used.values()]
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .map(r => ({
            id: r.id,
            jurisdiction: r.jurisdiction,
            effective: r.effective,
            kind: r.kind,
            value: r.value ?? null,
            expr: r.expr ?? null,
          })),
      ),
    )
    .digest('hex');
  const head = [
    `; Rules as of ${scope.rulesInForceOn}${scope.jurisdiction ? `, jurisdiction ${scope.jurisdiction}` : ''}. Rule set SHA-256: ${ruleSetHash}`,
    `; ${used.size} rules used.`,
    ...(strings.size
      ? [
          `; Text values are numbered: ${[...strings].map(([k, v]) => `${v}=${JSON.stringify(k)}`).join(', ')}`,
        ]
      : []),
    '(set-logic ALL)',
  ];
  return {
    head,
    body: lines,
    targets: out,
    codes: strings,
    ruleSetHash,
    rulesUsed: [...used.keys()].sort(),
    missing: [...missing].sort(),
    named,
  };
}
