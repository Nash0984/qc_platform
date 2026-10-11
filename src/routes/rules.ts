import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { RuleSet, RuleError, evaluate, lintRule, overlaps, loadRuleRecords, hashSnippet, type RuleRecord } from '../rules/index.js';

export interface RuleRouteDeps { db: Db; need: (req: FastifyRequest) => unknown; today: () => string }

type HashState = 'ok' | 'missing' | 'mismatch' | 'none';
/** Whether the stored hash of the quoted source still matches the quote. 'none' = no quote to protect. */
export function hashState(r: RuleRecord): HashState {
  const { snippet, snippetHash } = r.source;
  if (!snippet) return 'none';
  if (!snippetHash) return 'missing';
  return hashSnippet(snippet) === snippetHash ? 'ok' : 'mismatch';
}

const inForce = (r: RuleRecord, asOf: string) => r.status === 'active' && r.effective.from <= asOf && (!r.effective.to || r.effective.to >= asOf);

export function summarize(records: RuleRecord[], asOf: string) {
  const set = new RuleSet(records);
  const rows = records.map((r) => ({
    id: r.id, title: r.title, layer: r.layer, jurisdiction: r.jurisdiction, office: r.office ?? null, program: r.program, kind: r.kind,
    status: r.status, tier: r.source.tier, unit: r.unit, from: r.effective.from, to: r.effective.to ?? null, citation: r.source.citation,
    inForce: inForce(r, asOf), hash: hashState(r), problems: lintRule(r, set).length,
  }));
  const live = rows.filter((x) => x.inForce);
  const health = {
    asOf, total: rows.length, inForce: live.length,
    byTier: [0, 1, 2, 3].map((t) => ({ tier: t, total: rows.filter((x) => x.tier === t).length, inForce: live.filter((x) => x.tier === t).length })),
    unchecked: live.filter((x) => x.tier >= 2).length,
    lintProblems: rows.reduce((n, x) => n + x.problems, 0),
    overlaps: overlaps(set),
    hashMismatch: rows.filter((x) => x.hash === 'mismatch').length,
    hashMissingChecked: rows.filter((x) => x.hash === 'missing' && x.tier <= 1).length,
  };
  return { rows, health };
}

const asOfSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d, 'Not a real date');
const evalBody = z.object({
  asOf: asOfSchema, state: z.string().length(2).optional(), office: z.string().max(80).optional(),
  facts: z.record(z.string().max(80), z.union([z.number(), z.boolean(), z.string().max(200), z.null()])).refine((f) => Object.keys(f).length <= 100, 'Too many inputs'),
  targets: z.array(z.string().max(120)).min(1).max(20),
});

/** Read-only rules workspace API: list, versions with lint and hash status, and a what-if evaluation with its full trace. */
export function registerRuleRoutes(app: FastifyInstance, d: RuleRouteDeps): void {
  app.get('/api/rules', async (req) => { d.need(req); return summarize(await loadRuleRecords(d.db), d.today()); });

  app.get('/api/rules/:id', async (req, reply) => {
    d.need(req);
    const id = (req.params as { id: string }).id;
    const all = await loadRuleRecords(d.db); const set = new RuleSet(all); const asOf = d.today();
    const versions = set.versions(id).map((r) => ({ ...r, inForce: inForce(r, asOf), hash: hashState(r), problems: lintRule(r, set) }));
    if (!versions.length) return reply.status(404).send({ error: 'no_rule', message: `No rule "${id}"` });
    return { id, versions };
  });

  app.post('/api/rules/evaluate', async (req, reply) => {
    d.need(req);
    const b = evalBody.parse(req.body);
    const set = new RuleSet(await loadRuleRecords(d.db));
    try { return evaluate(set, b.facts, { asOf: b.asOf, state: b.state, office: b.office }, b.targets); }
    catch (e) { if (e instanceof RuleError) return reply.status(422).send({ error: e.code, message: e.message, detail: { ruleId: e.ruleId } }); throw e; }
  });
}
