// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the read-only rules workspace: list rules with lint and hash status, versions, state comparison, which rule applies on a date, what-if evaluation with its trace, and the state utility allowance.
 * @module routes/rules
 * @see DE-9.4 (named in this file)
 * @remarks
 * Data handled: Rule records and what-if inputs (household size and yes/no facts) supplied by the caller; the inputs are evaluated and not stored. Protection: none.
 * Access: any signed-in user with a completed sign-in (`need`); no specific permission is checked.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Db } from "../db/client.js";
import {
  RuleSet,
  RuleError,
  evaluate,
  lintRule,
  overlaps,
  loadRuleRecords,
  hashSnippet,
  type RuleRecord,
} from "../rules/index.js";
import { utilityStandard } from "../domain/utility.js";

export interface RuleRouteDeps {
  db: Db;
  need: (req: FastifyRequest) => unknown;
  today: () => string;
}

type HashState = "ok" | "missing" | "mismatch" | "none";
/** Whether the stored hash of the quoted source still matches the quote. 'none' = no quote to protect. */
export function hashState(r: RuleRecord): HashState {
  const { snippet, snippetHash } = r.source;
  if (!snippet) return "none";
  if (!snippetHash) return "missing";
  return hashSnippet(snippet) === snippetHash ? "ok" : "mismatch";
}

const inForce = (r: RuleRecord, rulesInForceOn: string) =>
  r.status === "active" &&
  r.effective.from <= rulesInForceOn &&
  (!r.effective.to || r.effective.to >= rulesInForceOn);

export function summarize(records: RuleRecord[], rulesInForceOn: string) {
  const set = new RuleSet(records);
  const rows = records.map((r) => ({
    id: r.id,
    title: r.title,
    layer: r.layer,
    jurisdiction: r.jurisdiction,
    office: r.office ?? null,
    program: r.program,
    kind: r.kind,
    status: r.status,
    tier: r.source.tier,
    unit: r.unit,
    from: r.effective.from,
    to: r.effective.to ?? null,
    citation: r.source.citation,
    inForce: inForce(r, rulesInForceOn),
    hash: hashState(r),
    problems: lintRule(r, set).length,
  }));
  const live = rows.filter((x) => x.inForce);
  const health = {
    rulesInForceOn,
    total: rows.length,
    inForce: live.length,
    byTier: [0, 1, 2, 3].map((t) => ({
      tier: t,
      total: rows.filter((x) => x.tier === t).length,
      inForce: live.filter((x) => x.tier === t).length,
    })),
    unchecked: live.filter((x) => x.tier >= 2).length,
    lintProblems: rows.reduce((n, x) => n + x.problems, 0),
    overlaps: overlaps(set),
    hashMismatch: rows.filter((x) => x.hash === "mismatch").length,
    hashMissingChecked: rows.filter((x) => x.hash === "missing" && x.tier <= 1)
      .length,
  };
  return { rows, health };
}

const rulesInForceOnSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d,
    "Not a real date",
  );
const evalBody = z.object({
  rulesInForceOn: rulesInForceOnSchema,
  state: z.string().length(2).optional(),
  office: z.string().max(80).optional(),
  facts: z
    .record(
      z.string().max(80),
      z.union([z.number(), z.boolean(), z.string().max(200), z.null()]),
    )
    .refine((f) => Object.keys(f).length <= 100, "Too many inputs"),
  targets: z.array(z.string().max(120)).min(1).max(20),
});

const utilityBody = z.object({
  rulesInForceOn: rulesInForceOnSchema,
  state: z.string().length(2),
  office: z.string().max(80).optional(),
  facts: z.object({
    hh: z.number().int().min(1).max(40),
    ed: z.boolean(),
    heatCool: z.boolean(),
    energyAssistance: z.boolean(),
    otherUtility: z.boolean(),
    phone: z.boolean(),
    region: z
      .string()
      .max(40)
      .regex(/^[a-z0-9_]+$/)
      .optional(),
  }),
});

/** Read-only rules workspace API: list, versions with lint and hash status, and a what-if evaluation with its full trace. */
export function registerRuleRoutes(
  app: FastifyInstance,
  d: RuleRouteDeps,
): void {
  app.get("/api/rules", async (req) => {
    d.need(req);
    return summarize(await loadRuleRecords(d.db), d.today());
  });

  // DE-9.4: the State's rules beside the Federal rules they stand in for.
  app.get("/api/rules/state-comparison", async (req, reply) => {
    d.need(req);
    const qs = req.query as {
      state?: string;
      office?: string;
      rulesInForceOn?: string;
    };
    if (!/^[A-Z]{2}$/.test(qs.state ?? ""))
      return reply
        .status(400)
        .send({ error: "bad_state", message: "Give a 2-letter State code" });
    const rulesInForceOn = qs.rulesInForceOn ?? d.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rulesInForceOn))
      return reply.status(400).send({
        error: "bad_date",
        message: "rulesInForceOn must be YYYY-MM-DD",
      });
    return {
      state: qs.state,
      rulesInForceOn,
      rules: new RuleSet(await loadRuleRecords(d.db)).compare({
        rulesInForceOn,
        state: qs.state,
        office: qs.office,
      }),
    };
  });
  // Which version applies to a state (and office) on a date, and the lower-layer versions it overrides (DE-9.4).
  app.get("/api/rules/:id/resolved", async (req, reply) => {
    d.need(req);
    const id = (req.params as { id: string }).id;
    const qs = req.query as {
      state?: string;
      office?: string;
      rulesInForceOn?: string;
    };
    const set = new RuleSet(await loadRuleRecords(d.db));
    try {
      const { rule, overrides } = set.resolve(id, {
        rulesInForceOn: qs.rulesInForceOn ?? d.today(),
        state: qs.state,
        office: qs.office,
      });
      return {
        applies: {
          layer: rule.layer,
          jurisdiction: rule.jurisdiction,
          office: rule.office ?? null,
          effectiveFrom: rule.effective.from,
          rule,
        },
        overrides: overrides.map((o) => ({
          layer: o.layer,
          jurisdiction: o.jurisdiction,
          effectiveFrom: o.effective.from,
          rule: o,
        })),
      };
    } catch (e: any) {
      return reply
        .status(404)
        .send({ error: e.code ?? "no_rule", message: e.message });
    }
  });
  // A rule's versions, each marked in force or not on rulesInForceOn (YYYY-MM-DD, default today), so a check of a past or future date gives a fixed answer.
  app.get("/api/rules/:id", async (req, reply) => {
    d.need(req);
    const id = (req.params as { id: string }).id;
    const qs = req.query as { rulesInForceOn?: string };
    if (
      qs.rulesInForceOn !== undefined &&
      !/^\d{4}-\d{2}-\d{2}$/.test(qs.rulesInForceOn)
    )
      return reply.status(400).send({
        error: "bad_date",
        message: "Enter rulesInForceOn as a date: YYYY-MM-DD.",
      });
    const all = await loadRuleRecords(d.db);
    const set = new RuleSet(all);
    const rulesInForceOn = qs.rulesInForceOn ?? d.today();
    const versions = set.versions(id).map((r) => ({
      ...r,
      inForce: inForce(r, rulesInForceOn),
      hash: hashState(r),
      problems: lintRule(r, set),
    }));
    if (!versions.length)
      return reply
        .status(404)
        .send({ error: "no_rule", message: `No rule "${id}"` });
    return { id, versions };
  });

  app.post("/api/rules/evaluate", async (req, reply) => {
    d.need(req);
    const b = evalBody.parse(req.body);
    const set = new RuleSet(await loadRuleRecords(d.db));
    try {
      return evaluate(
        set,
        b.facts,
        { rulesInForceOn: b.rulesInForceOn, state: b.state, office: b.office },
        b.targets,
      );
    } catch (e) {
      if (e instanceof RuleError)
        return reply.status(422).send({
          error: e.code,
          message: e.message,
          detail: { ruleId: e.ruleId },
        });
      throw e;
    }
  });

  // The State's standard utility allowance for a household on a date, with the rule that gave it. Says plainly when no State rule is in force.
  app.post("/api/rules/utility-standard", async (req, reply) => {
    d.need(req);
    const b = utilityBody.parse(req.body);
    const set = new RuleSet(await loadRuleRecords(d.db));
    try {
      return utilityStandard(b.facts, {
        rules: set,
        scope: {
          rulesInForceOn: b.rulesInForceOn,
          state: b.state,
          office: b.office,
        },
      });
    } catch (e) {
      if (e instanceof RuleError)
        return reply.status(422).send({
          error: e.code,
          message: e.message,
          detail: { ruleId: e.ruleId },
        });
      throw e;
    }
  });
}
