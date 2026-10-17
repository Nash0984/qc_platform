// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns the rules a result depends on, plus the facts of one case, into an SMT-LIB 2 script that an outside solver can check. The script re-derives the result from the rules and states that the claimed value is wrong; the answer `unsat` proves the claim. It carries a hash of the exact rules used.
 * @module rules/smt
 * @see X-10.3
 * @remarks
 * Data handled: household facts passed in by the caller become constants in the script text; nothing is stored here. Callers that save or send a script handle it as case data.
 * Access: none - pure computation.
 */
import { createHash } from "node:crypto";
import { evaluate } from "./evaluate.js";
import type { RuleSet } from "./ruleset.js";
import type { Expr, Facts, RuleRecord, Scope } from "./types.js";

export class SmtUnsupported extends Error {
  constructor(
    public ruleId: string,
    why: string,
  ) {
    super(`Rule "${ruleId}" cannot be written for the solver: ${why}`);
    this.name = "SmtUnsupported";
  }
}
type Sort = "Int" | "Bool" | "Real";
interface Term {
  s: Sort;
  t: string;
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
  const s: Sort = Number.isInteger(n) ? "Int" : "Real";
  return { s, t: n < 0 ? `(- ${t})` : t };
};
const ident = (prefix: string, s: string, taken: Set<string>): string => {
  let n = prefix + s.replace(/[^A-Za-z0-9_]/g, "_");
  while (taken.has(n)) n += "_";
  taken.add(n);
  return n;
};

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
    if (typeof v !== "number" && typeof v !== "boolean")
      throw new SmtUnsupported(
        t,
        "only numbers and true/false results can be proved",
      );
    claimed[t] = v;
  }

  const names = new Set<string>();
  const lines: string[] = [];
  const used = new Map<string, RuleRecord>();
  const defs = new Map<string, { name: string; s: Sort }>();
  const tables = new Map<string, Record<string, number>>();
  const factDecl = new Map<string, Term>();
  const strings = new Map<string, number>();
  const active = new Set<string>();
  const strCode = (v: string): Term => {
    if (!strings.has(v)) strings.set(v, strings.size + 1);
    return { s: "Int", t: String(strings.get(v)) };
  };

  const factTerm = (k: string, owner: string): Term => {
    const have = factDecl.get(k);
    if (have) return have;
    const v = facts[k];
    if (v === undefined || v === null)
      throw new SmtUnsupported(owner, `input "${k}" has no value`);
    const nm = ident("f_", k, names);
    const val: Term =
      typeof v === "boolean"
        ? { s: "Bool", t: String(v) }
        : typeof v === "string"
          ? strCode(v)
          : lit(v);
    lines.push(`(declare-const ${nm} ${val.s})`, `(assert (= ${nm} ${val.t}))`);
    const t = { s: val.s, t: nm };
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
    let out = lit(t[ks[ks.length - 1]!]!).t;
    for (let i = ks.length - 2; i >= 0; i--)
      out = `(ite (= ${key} ${lit(Number(ks[i])).t}) ${lit(t[ks[i]!]!).t} ${out})`;
    return out;
  };
  const need = (x: Term, s: Sort, owner: string, what: string): string => {
    if (x.s !== s)
      throw new SmtUnsupported(owner, `${what} must be ${s}, found ${x.s}`);
    return x.t;
  };
  const int = (x: Term, o: string, w: string) => need(x, "Int", o, w);

  const comp = (e: Expr, o: string): Term => {
    if (typeof e === "number") return lit(e);
    if (typeof e === "boolean") return { s: "Bool", t: String(e) };
    if (typeof e === "string") return strCode(e);
    if ("fact" in e) return factTerm(e.fact, o);
    if ("ref" in e) {
      const d = ensure(e.ref);
      if (!d)
        throw new SmtUnsupported(o, `"${e.ref}" is a table used as a value`);
      return { s: d.s, t: d.name };
    }
    if ("field" in e) {
      if (typeof e.field === "object" && "ref" in e.field) {
        const t = tableOf(e.field.ref, o);
        if (!(e.key in t))
          throw new SmtUnsupported(o, `table has no entry "${e.key}"`);
        return lit(t[e.key]!);
      }
      throw new SmtUnsupported(o, "a field of something other than a table");
    }
    switch (e.op) {
      case "add":
      case "mul": {
        const a = e.args.map((x) => int(comp(x, o), o, e.op));
        return {
          s: "Int",
          t:
            a.length === 1
              ? a[0]!
              : `(${e.op === "add" ? "+" : "*"} ${a.join(" ")})`,
        };
      }
      case "sub": {
        const a = e.args.map((x) => int(comp(x, o), o, "sub"));
        return { s: "Int", t: a.length === 1 ? a[0]! : `(- ${a.join(" ")})` };
      }
      case "min":
      case "max": {
        const a = e.args.map((x) => int(comp(x, o), o, e.op));
        return {
          s: "Int",
          t: a.reduce(
            (x, y) =>
              `(ite (${e.op === "min" ? "<=" : ">="} ${x} ${y}) ${x} ${y})`,
          ),
        };
      }
      case "and":
      case "or": {
        const a = e.args.map((x) => need(comp(x, o), "Bool", o, e.op));
        return {
          s: "Bool",
          t: a.length === 1 ? a[0]! : `(${e.op} ${a.join(" ")})`,
        };
      }
      case "not":
        return {
          s: "Bool",
          t: `(not ${need(comp(e.args[0], o), "Bool", o, "not")})`,
        };
      case "eq":
      case "ne": {
        const [a, b] = [comp(e.args[0], o), comp(e.args[1], o)];
        if (a.s !== b.s)
          throw new SmtUnsupported(
            o,
            "compares a number with a true/false value",
          );
        return {
          s: "Bool",
          t: e.op === "eq" ? `(= ${a.t} ${b.t})` : `(not (= ${a.t} ${b.t}))`,
        };
      }
      case "lt":
      case "le":
      case "gt":
      case "ge":
        return {
          s: "Bool",
          t: `(${{ lt: "<", le: "<=", gt: ">", ge: ">=" }[e.op]} ${int(comp(e.args[0], o), o, e.op)} ${int(comp(e.args[1], o), o, e.op)})`,
        };
      case "if": {
        const c = need(comp(e.args[0], o), "Bool", o, "if");
        const a = comp(e.args[1], o),
          b = comp(e.args[2], o);
        if (a.s !== b.s)
          throw new SmtUnsupported(
            o,
            "the two branches of an if have different types",
          );
        return { s: a.s, t: `(ite ${c} ${a.t} ${b.t})` };
      }
      case "pct": {
        const x = int(comp(e.of, o), o, "pct amount");
        const r = comp(e.rate, o);
        if (r.s === "Bool")
          throw new SmtUnsupported(o, "a rate must be a number");
        const scaled =
          r.s === "Int" ? `(* ${r.t} 10000)` : `(to_int (* ${r.t} 10000.0))`;
        const step = e.step ?? 1;
        const n = `(* ${x} ${scaled})`;
        const d = 1_000_000 * step;
        const q =
          e.mode === "floor"
            ? `(div ${n} ${d})`
            : e.mode === "ceil"
              ? `(- (div (- ${n}) ${d}))`
              : `(ite (>= ${n} 0) (div (+ (* 2 ${n}) ${d}) ${2 * d}) (- (div (+ (* (- 2) ${n}) ${d}) ${2 * d})))`;
        return { s: "Int", t: `(* ${q} ${step})` };
      }
      case "lookup": {
        const t = tableOf(e.table, o);
        const k0 = int(comp(e.key, o), o, "lookup key");
        const k =
          e.clamp === undefined
            ? k0
            : `(ite (> ${k0} ${e.clamp}) ${e.clamp} ${k0})`;
        return { s: "Int", t: chain(t, k) };
      }
      case "lookupAddl": {
        const t = tableOf(e.table, o);
        const k = int(comp(e.key, o), o, "lookup key");
        const add = ensure(e.addl);
        if (!add || add.s !== "Int")
          throw new SmtUnsupported(o, `"${e.addl}" must be a whole number`);
        const base = t[String(e.from)];
        if (base === undefined)
          throw new SmtUnsupported(o, `table has no entry ${e.from}`);
        return {
          s: "Int",
          t: `(ite (<= ${k} ${e.from}) ${chain(t, k)} (+ ${lit(base).t} (* (- ${k} ${e.from}) ${add.name})))`,
        };
      }
    }
  };

  /** Writes the rule once and returns its name and type, or null for a table. */
  function ensure(id: string): { name: string; s: Sort } | null {
    const have = defs.get(id);
    if (have) return have;
    if (tables.has(id)) return null;
    if (active.has(id))
      throw new SmtUnsupported(id, "the rule depends on itself");
    active.add(id);
    try {
      const { rule } = rules.resolve(id, scope);
      used.set(id, rule);
      if (rule.kind === "parameter") {
        const v = rule.value;
        if (v !== null && typeof v === "object" && !Array.isArray(v)) {
          tables.set(id, v as Record<string, number>);
          return null;
        }
        const t: Term =
          typeof v === "number"
            ? lit(v)
            : typeof v === "boolean"
              ? { s: "Bool", t: String(v) }
              : typeof v === "string"
                ? strCode(v)
                : (() => {
                    throw new SmtUnsupported(id, "a parameter of this type");
                  })();
        const nm = ident("r_", id, names);
        lines.push(`(define-fun ${nm} () ${t.s} ${t.t})`);
        const d = { name: nm, s: t.s };
        defs.set(id, d);
        return d;
      }
      if (!rule.expr) throw new SmtUnsupported(id, "no expression");
      const t = comp(rule.expr, id);
      const nm = ident("r_", id, names);
      lines.push(`(define-fun ${nm} () ${t.s} ${t.t})`);
      const d = { name: nm, s: t.s };
      defs.set(id, d);
      return d;
    } finally {
      active.delete(id);
    }
  }

  const goals = targets.map((t) => {
    const d = ensure(t);
    if (!d) throw new SmtUnsupported(t, "a table cannot be a result");
    const c = claimed[t]!;
    return `(= ${d.name} ${typeof c === "boolean" ? String(c) : lit(c).t})`;
  });
  const ruleSetHash = createHash("sha256")
    .update(
      JSON.stringify(
        [...used.values()]
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .map((r) => ({
            id: r.id,
            layer: r.layer,
            jurisdiction: r.jurisdiction,
            effective: r.effective,
            kind: r.kind,
            value: r.value ?? null,
            expr: r.expr ?? null,
          })),
      ),
    )
    .digest("hex");
  const head = [
    `; Proof script. Rules as of ${scope.rulesInForceOn}${scope.state ? `, State ${scope.state}` : ""}. Rule set SHA-256: ${ruleSetHash}`,
    `; ${used.size} rules used. Expected answer: unsat (the claimed result cannot be wrong).`,
    ...(strings.size
      ? [
          `; Text values are numbered: ${[...strings].map(([k, v]) => `${v}=${JSON.stringify(k)}`).join(", ")}`,
        ]
      : []),
    "(set-logic ALL)",
  ];
  const smt = [
    ...head,
    ...lines,
    `(assert (not (and ${goals.join(" ")})))`,
    "(check-sat)",
    "",
  ].join("\n");
  return { smt, ruleSetHash, claimed, rulesUsed: [...used.keys()].sort() };
}
