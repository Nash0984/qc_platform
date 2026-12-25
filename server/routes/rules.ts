// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the read-only rules workspace: list rules with lint and hash status, versions, comparison with the rules above a jurisdiction, which rule applies on a date, what-if evaluation with its trace, and the state utility allowance.
 * @module routes/rules
 * @see DE-9.4 (named in this file)
 * @remarks
 * Data handled: rule records and transient what-if inputs. Full captured source records are returned only by the inventory detail route.
 * Access: signed-in rules access; source inventory routes additionally enforce `config:read`.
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
  currentJurisdictions,
} from "../rules/index.js";
import { solve } from "../rules/solve.js";
import { approverOf } from "../rules/sources.js";
import { summarizeRuleCoverage } from "../rules/coverage.js";
import {
  buildRulesInventory,
  getCapturedRuleSourceDetail,
  hasCapturedRuleSourceDetails,
} from "../rules/inventory.js";
import {
  CapturedZ3RuleError,
  compileCapturedZ3Rule,
  inspectCapturedZ3Rule,
  prepareCapturedZ3RuleProposal,
} from "../rules/captured_z3.js";
import { utilityStandard } from "../domain/utility.js";
import { inventoryExportStream } from "../rules/inventory_export.js";
import { getCapturedInventoryAssetDetail } from "../rules/inventory_asset_detail.js";
import { jawnarchAllZ3Axioms } from "../rules/jawnarch_all_z3.js";
import { buildJawnarchCoverage } from "../rules/jawnarch_coverage.js";
import {
  taxRuleCorrectionBundle,
  type TaxCorrectionScope,
} from "../rules/tax_rule_corrections.js";

export interface RuleRouteDeps {
  db: Db;
  need: (req: FastifyRequest) => unknown;
  needInventory: (req: FastifyRequest) => Promise<TaxCorrectionScope>;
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
    jurisdiction: r.jurisdiction,
    program: r.program,
    kind: r.kind,
    status: r.status,
    tier: r.source.tier,
    approvedBy: approverOf(r.source),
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
    noApprover: live.filter((x) => !x.approvedBy).length,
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
const coverageQuerySchema = z
  .object({ asOf: rulesInForceOnSchema.optional() })
  .strict();
const capturedRuleDetailParams = z.object({
  occurrenceId: z.string().regex(/^[a-f0-9]{64}$/),
});
const capturedRuleSourceFieldSchema = z.object({
  path: z.string(),
  key: z.string(),
  termKey: z.string(),
  value: z.unknown(),
});
const capturedRuleDetailError = z.object({
  error: z.string(),
  message: z.string(),
});
const capturedRuleDetailResponse = z.object({
  occurrenceId: z.string(),
  sourceId: z.string(),
  locator: z.string(),
  sourceSha256: z.string().nullable(),
  jsonPointer: z.string(),
  capturedValueJsonPointer: z.string(),
  contentSha256: z.string(),
  capturedValueSha256: z.string(),
  capturedValueIsSourceRecord: z.boolean(),
  policyPayloadIsCapturedValue: z.boolean(),
  sourceDocumentMetadata: z.record(z.string(), z.unknown()).nullable(),
  sourceRecord: z.unknown(),
  capturedValue: z.unknown(),
  policyPayload: z.unknown(),
  citationFields: z.array(capturedRuleSourceFieldSchema),
  logicFields: z.array(capturedRuleSourceFieldSchema),
});
const evalBody = z.object({
  rulesInForceOn: rulesInForceOnSchema,
  jurisdiction: z.string().max(40).optional(),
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
  jurisdiction: z.string().max(40),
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

/** Read-only rules workspace API, including individually requested source records for inventory reviewers. */
export function registerRuleRoutes(
  app: FastifyInstance,
  d: RuleRouteDeps,
): void {
  app.get("/api/rules", async (req) => {
    d.need(req);
    return summarize(await loadRuleRecords(d.db), d.today());
  });

  app.get("/api/rules/inventory", async (req, reply) => {
    d.need(req);
    await d.needInventory(req);
    const inventory = await buildRulesInventory(
      await loadRuleRecords(d.db),
      undefined,
      { inspectRuntimeEvidence: true },
    );
    // About 20 MB of JSON, sent in parts so the whole text is never in memory.
    return reply
      .type("application/json; charset=utf-8")
      .send(inventoryExportStream(inventory));
  });

  app.get("/api/rules/inventory/export", async (req, reply) => {
    d.need(req);
    await d.needInventory(req);
    reply.header("Cache-Control", "private, no-store");
    reply.header(
      "Content-Disposition",
      'attachment; filename="rules-inventory.json"',
    );
    const inventory = await buildRulesInventory(
      await loadRuleRecords(d.db),
      undefined,
      {
        inspectRuntimeEvidence: true,
        includeSourceDetails: true,
      },
    );
    return reply
      .type("application/json")
      .send(inventoryExportStream(inventory));
  });

  app.get(
    "/api/rules/inventory/assets/:occurrenceId",
    {
      schema: {
        params: capturedRuleDetailParams,
        response: {
          200: z.object({
            asset: z.record(z.string(), z.unknown()),
            sourceRecord: z.unknown().nullable(),
            sourceDocumentMetadata: z.record(z.string(), z.unknown()),
            fieldDefinitions: z.array(
              z.object({
                key: z.string(),
                domain: z.string(),
                term: z.string(),
                aliases: z.array(z.string()),
                definition: z.string(),
                definitionBasis: z.string(),
              }),
            ),
            limitation: z.string(),
          }),
          400: capturedRuleDetailError,
          404: capturedRuleDetailError,
        },
      },
    },
    async (req, reply) => {
      reply.header("Cache-Control", "private, no-store");
      d.need(req);
      await d.needInventory(req);
      const params = capturedRuleDetailParams.safeParse(req.params);
      if (!params.success)
        return reply.status(400).send({
          error: "invalid_occurrence_id",
          message: "Use a 64-character source occurrence identifier.",
        });
      const detail = await getCapturedInventoryAssetDetail(
        params.data.occurrenceId,
      );
      if (!detail)
        return reply.status(404).send({
          error: "not_found",
          message:
            "Captured source asset not found. Refresh the inventory if its source changed.",
        });
      return detail;
    },
  );

  app.get(
    "/api/rules/inventory/records/:occurrenceId",
    {
      schema: {
        params: capturedRuleDetailParams,
        response: {
          200: capturedRuleDetailResponse,
          400: capturedRuleDetailError,
          404: capturedRuleDetailError,
        },
      },
    },
    async (req, reply) => {
      reply.header("Cache-Control", "private, no-store");
      d.need(req);
      await d.needInventory(req);
      const params = capturedRuleDetailParams.safeParse(req.params);
      if (!params.success)
        return reply.status(400).send({
          error: "invalid_occurrence_id",
          message: "Use a 64-character source occurrence identifier.",
        });
      if (!hasCapturedRuleSourceDetails())
        await buildRulesInventory(await loadRuleRecords(d.db));
      const detail = getCapturedRuleSourceDetail(params.data.occurrenceId);
      if (!detail)
        return reply.status(404).send({
          error: "not_found",
          message: "Captured source record not found.",
        });
      return detail;
    },
  );

  app.get(
    "/api/rules/inventory/records/:occurrenceId/test-info",
    async (req, reply) => {
      reply.header("Cache-Control", "private, no-store");
      d.need(req);
      await d.needInventory(req);
      const params = capturedRuleDetailParams.safeParse(req.params);
      if (!params.success)
        return reply.status(400).send({
          testable: false,
          reason: "Use a 64-character source occurrence identifier.",
        });
      if (!hasCapturedRuleSourceDetails())
        await buildRulesInventory(await loadRuleRecords(d.db));
      const detail = getCapturedRuleSourceDetail(params.data.occurrenceId);
      if (!detail)
        return reply.status(404).send({
          testable: false,
          reason: "Captured source record not found.",
        });
      try {
        const rule = inspectCapturedZ3Rule(detail);
        return {
          testable: true,
          rule,
          proposal: prepareCapturedZ3RuleProposal(detail),
        };
      } catch (error) {
        if (!(error instanceof CapturedZ3RuleError)) throw error;
        return { testable: false, reason: error.message };
      }
    },
  );

  app.get("/api/rules/captured-sources/axioms", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    d.need(req);
    await d.needInventory(req);
    const query = z
      .object({
        program: z.string().trim().min(1).max(80).optional(),
        jurisdiction: z.string().trim().min(1).max(40).optional(),
        offset: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(100).default(100),
      })
      .strict()
      .safeParse(req.query);
    if (!query.success)
      return reply.status(400).send({
        error: "invalid_source_filter",
        message: "Choose a valid program, jurisdiction, and page range.",
      });

    const captured = jawnarchAllZ3Axioms();
    const programOptions = [
      ...new Set(
        captured.rules
          .map((rule) => rule.canonicalProgram ?? rule.program)
          .filter((value): value is string => !!value),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const jurisdictionOptions = [
      ...new Set(
        captured.rules.flatMap((rule) =>
          rule.proposal.available
            ? [rule.canonicalJurisdiction ?? rule.jurisdiction].filter(
                (value): value is string => !!value,
              )
            : rule.jurisdiction
              ? [rule.jurisdiction]
              : [],
        ),
      ),
    ].sort((a, b) => a.localeCompare(b));
    const filtered = captured.rules.filter((rule) => {
      const programs = [rule.program, rule.canonicalProgram];
      const jurisdictions = [rule.jurisdiction, rule.canonicalJurisdiction];
      if (rule.proposal.available) {
        programs.push(rule.proposal.record.program);
        jurisdictions.push(rule.proposal.record.jurisdiction);
      }
      return (
        (!query.data.program ||
          programs.some(
            (value) =>
              value?.toLowerCase() === query.data.program?.toLowerCase(),
          )) &&
        (!query.data.jurisdiction ||
          jurisdictions.some(
            (value) =>
              value?.toLowerCase() === query.data.jurisdiction?.toLowerCase(),
          ))
      );
    });
    const page = filtered.slice(
      query.data.offset,
      query.data.offset + query.data.limit,
    );
    return {
      source: "Nash0984/jawnarch",
      capture: {
        branchCount: captured.branchCount,
        revisionCount: captured.revisionCount,
        totalRules: captured.rules.length,
        registryRuleVersions: captured.registryRuleVersions,
        workbookRuleVersions: captured.workbookRuleVersions,
        linkedVersionGroups: captured.linkedVersionGroups,
      },
      programOptions,
      jurisdictionOptions,
      totalMatching: filtered.length,
      offset: query.data.offset,
      limit: query.data.limit,
      nextOffset:
        query.data.offset + page.length < filtered.length
          ? query.data.offset + page.length
          : null,
      entries: page.map((rule) => ({
        captureId: rule.captureId,
        sourceKey: rule.sourceKey,
        ruleId: rule.ruleId,
        program: rule.program,
        canonicalProgram: rule.canonicalProgram,
        jurisdiction: rule.jurisdiction,
        canonicalJurisdiction: rule.canonicalJurisdiction,
        title: rule.title,
        contentSha256: rule.contentSha256,
        versionSha256: rule.versionSha256,
        sourceOccurrenceCount: rule.sourceOccurrenceCount,
        sourceFamily: rule.sourceFamily,
        sourcePayloadSha256: rule.sourcePayloadSha256,
        captureSourceRecordSha256: rule.captureSourceRecordSha256,
        sourceOccurrences: rule.sourceOccurrences,
        sourceRecordJson: rule.sourceRecordJson,
        sourceRecordCopies: rule.sourceRecordCopies,
        proposal: rule.proposal,
      })),
    };
  });

  app.get("/api/rules/inventory/tax-corrections", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    d.need(req);
    const scope = await d.needInventory(req);
    return {
      rules: taxRuleCorrectionBundle(jawnarchAllZ3Axioms().rules, scope),
      limitation:
        "This list stays within the rules your account can propose for its jurisdiction. Loading creates proposals only; it does not install rules or decide official eligibility.",
    };
  });

  app.get("/api/rules/source-coverage", async (req, reply) => {
    reply.header("Cache-Control", "private, no-store");
    d.need(req);
    await d.needInventory(req);
    const rules = await loadRuleRecords(d.db);
    return buildJawnarchCoverage(rules, currentJurisdictions());
  });

  app.post(
    "/api/rules/inventory/records/:occurrenceId/test",
    async (req, reply) => {
      reply.header("Cache-Control", "private, no-store");
      d.need(req);
      await d.needInventory(req);
      const params = capturedRuleDetailParams.safeParse(req.params);
      if (!params.success)
        return reply.status(400).send({
          error: "invalid_occurrence_id",
          message: "Use a 64-character source occurrence identifier.",
        });
      const body = z
        .object({
          rulesInForceOn: z.iso.date(),
          facts: z
            .record(
              z.string().regex(/^[A-Za-z_][A-Za-z0-9_.-]{0,159}$/),
              z.union([z.number().refine(Number.isSafeInteger), z.boolean()]),
            )
            .refine((facts) => Object.keys(facts).length <= 40),
        })
        .strict()
        .safeParse(req.body);
      if (!body.success)
        return reply.status(400).send({
          error: "invalid_test_input",
          message:
            "Provide a valid test date and up to 40 whole-number or true/false facts.",
        });
      if (!hasCapturedRuleSourceDetails())
        await buildRulesInventory(await loadRuleRecords(d.db));
      const detail = getCapturedRuleSourceDetail(params.data.occurrenceId);
      if (!detail)
        return reply.status(404).send({
          error: "not_found",
          message: "Captured source record not found.",
        });
      try {
        const compiled = compileCapturedZ3Rule(
          detail,
          body.data.rulesInForceOn,
        );
        const expected = compiled.inputTypes;
        const supplied = body.data.facts;
        const missing = Object.keys(expected).filter(
          (key) => !Object.hasOwn(supplied, key),
        );
        const extra = Object.keys(supplied).filter(
          (key) => !Object.hasOwn(expected, key),
        );
        const wrongType = Object.entries(expected)
          .filter(([key, type]) => {
            const value = supplied[key];
            return (
              value !== undefined &&
              (type === "number"
                ? typeof value !== "number"
                : typeof value !== "boolean")
            );
          })
          .map(([key]) => key);
        if (missing.length || extra.length || wrongType.length)
          return reply.status(400).send({
            error: "facts_do_not_match_rule",
            message:
              "Enter exactly the facts and types shown for this captured rule.",
            missing,
            extra,
            wrongType,
          });

        const scope = {
          rulesInForceOn: body.data.rulesInForceOn,
          jurisdiction: compiled.jurisdiction,
        };
        const rules = new RuleSet([compiled.rule]);
        const evaluated = evaluate(rules, supplied, scope, [compiled.ruleId]);
        const symbolic = await solve(
          rules,
          supplied,
          scope,
          [compiled.ruleId],
          { timeoutMs: 2_000 },
        );
        const stepValue = evaluated.values[compiled.ruleId];
        const solverValue = symbolic.values[compiled.ruleId];
        if (stepValue !== solverValue) {
          req.log.error(
            {
              occurrenceId: detail.occurrenceId,
              ruleId: compiled.ruleId,
              stepValue,
              solverValue,
            },
            "Captured source rule evaluators disagreed",
          );
          return reply.status(500).send({
            error: "engine_mismatch",
            message:
              "The rule engines disagreed. No test result is shown; report this issue.",
          });
        }
        return {
          testOnly: true,
          installed: false,
          testDate: body.data.rulesInForceOn,
          testDateBasis: compiled.testDateBasis,
          result: stepValue,
          agreement: "expression_evaluator_and_z3",
          ruleId: compiled.ruleId,
          program: compiled.program,
          jurisdiction: compiled.jurisdiction,
          citation: compiled.citation,
          trace: evaluated.trace,
          proof: {
            ruleSetHash: symbolic.ruleSetHash,
            scriptSha256: symbolic.scriptSha256,
            rulesUsed: symbolic.rulesUsed,
          },
          evidence: {
            sourceId: compiled.sourceId,
            locator: compiled.locator,
            jsonPointer: compiled.jsonPointer,
            contentSha256: compiled.contentSha256,
            sourceEffectiveFrom: compiled.sourceEffectiveFrom,
            sourceEffectiveTo: compiled.sourceEffectiveTo,
          },
          limitation: compiled.sourceEffectiveFrom
            ? "This runs the captured expression only. It does not establish complete program eligibility, legal currency, evidence sufficiency, or an official agency decision."
            : "The source did not record an effective date. The selected date is only a test input; it does not establish legal applicability. This runs the captured expression only and is not an official decision.",
        };
      } catch (error) {
        if (error instanceof CapturedZ3RuleError)
          return reply.status(422).send({
            error: "source_rule_not_testable",
            message: error.message,
          });
        if (error instanceof RuleError)
          return reply.status(422).send({
            error: error.code,
            message:
              error.code === "missing_fact" || error.code === "no_rule"
                ? error.message
                : "The captured source rule could not be evaluated.",
          });
        throw error;
      }
    },
  );

  // A visible inventory of stored rules by configured jurisdiction. This
  // reports records, not a certification that all policy requirements exist.
  app.get(
    "/api/rules/coverage",
    { schema: { querystring: coverageQuerySchema } },
    async (req, reply) => {
      d.need(req);
      const query = coverageQuerySchema.safeParse(req.query);
      if (!query.success)
        return reply.status(400).send({
          error: "bad_date",
          message: "Use an optional asOf date in YYYY-MM-DD format.",
        });
      return summarizeRuleCoverage(
        await loadRuleRecords(d.db),
        currentJurisdictions(),
        query.data.asOf ?? d.today(),
      );
    },
  );

  // DE-9.4: the State's rules beside the Federal rules they stand in for.
  app.get("/api/rules/jurisdiction-comparison", async (req, reply) => {
    d.need(req);
    const qs = req.query as {
      jurisdiction?: string;
      rulesInForceOn?: string;
    };
    if (!qs.jurisdiction || !currentJurisdictions().has(qs.jurisdiction))
      return reply.status(400).send({
        error: "bad_jurisdiction",
        message: "Give a jurisdiction id from the jurisdiction list",
      });
    const rulesInForceOn = qs.rulesInForceOn ?? d.today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rulesInForceOn))
      return reply.status(400).send({
        error: "bad_date",
        message: "rulesInForceOn must be YYYY-MM-DD",
      });
    return {
      jurisdiction: qs.jurisdiction,
      rulesInForceOn,
      rules: new RuleSet(await loadRuleRecords(d.db)).compare({
        rulesInForceOn,
        jurisdiction: qs.jurisdiction,
      }),
    };
  });
  // Which version applies to a jurisdiction on a date, and the versions from farther up the tree that it overrides (DE-9.4).
  app.get("/api/rules/:id/resolved", async (req, reply) => {
    d.need(req);
    const id = (req.params as { id: string }).id;
    const qs = req.query as {
      jurisdiction?: string;
      rulesInForceOn?: string;
    };
    const set = new RuleSet(await loadRuleRecords(d.db));
    try {
      const { rule, overrides } = set.resolve(id, {
        rulesInForceOn: qs.rulesInForceOn ?? d.today(),
        jurisdiction: qs.jurisdiction,
      });
      return {
        applies: {
          jurisdiction: rule.jurisdiction,
          effectiveFrom: rule.effective.from,
          rule,
        },
        overrides: overrides.map((o) => ({
          jurisdiction: o.jurisdiction,
          effectiveFrom: o.effective.from,
          rule: o,
        })),
      };
    } catch (e) {
      const err = e as { code?: string; message: string };
      return reply
        .status(404)
        .send({ error: err.code ?? "no_rule", message: err.message });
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
        { rulesInForceOn: b.rulesInForceOn, jurisdiction: b.jurisdiction },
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
          jurisdiction: b.jurisdiction,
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
