// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Owns visitor-only case actions using separate records and the actual QC budget engine.
 * @module practice/workspace
 * @remarks Data handled: invented case evidence, visitor notes and cited budget results.
 * Access: agency and verified visitor id on every lookup; no agency-case service is called.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AuthError } from "../auth/service.js";
import { DomainError } from "../domain/errors.js";
import {
  calc,
  decide,
  rulesInForceOnForSampleMonth,
  type Inputs,
} from "../domain/calc.js";
import { loadRuleSet } from "../rules/store.js";
import type { Hub } from "../routes/hub.js";
import { PAGES } from "../domain/page_registry.js";
import {
  PRACTICE_SANDBOX_ROLES,
  PRACTICE_STEPS,
  type PracticeCase,
  type PracticeSandboxRole,
  type PracticeWorkspace,
} from "../../shared/practice.js";
import { PRACTICE_CASES, PRACTICE_CONTENT_VERSION } from "./case_content.js";
import { resetPracticeSandbox, seedPracticeSandbox } from "./sandbox_seed.js";

interface CaseRow {
  id: string;
  content: string;
  review: string;
  version: number;
  ready: boolean;
  calculation: string | null;
}
type Content = Omit<
  PracticeCase,
  "id" | "review" | "version" | "ready" | "calculation"
> & { inputs: Inputs | null };
const view = (r: CaseRow): PracticeCase => {
  const { inputs: _inputs, ...content } = JSON.parse(r.content) as Content;
  return {
    ...content,
    id: r.id,
    review: JSON.parse(r.review) as PracticeCase["review"],
    version: r.version,
    ready: r.ready,
    calculation: r.calculation
      ? (JSON.parse(r.calculation) as PracticeCase["calculation"])
      : null,
  };
};
const versionBody = z.object({ version: z.number().int().positive() }).strict();
const idSchema = z.string().uuid();

export function registerPracticeWorkspace(h: Hub) {
  const { app, d, audit, need } = h;
  const visitor = (req: Parameters<typeof need>[0]) => {
    const s = need(req);
    if (!s.principal.practice)
      throw new AuthError(
        "practice_account_required",
        "Use a verified visitor account for private practice.",
        403,
      );
    return s.userId;
  };
  const workspace = async (userId: string): Promise<PracticeWorkspace> => {
    const account = (
      await d.db.query<{
        tour_step: number;
        tour_status: PracticeWorkspace["tour"]["status"];
        active_role: PracticeSandboxRole;
        sandbox_seeded_at: Date | null;
      }>(
        "SELECT tour_step,tour_status,active_role,sandbox_seeded_at FROM practice_accounts WHERE agency_id=$1 AND user_id=$2",
        [d.cfg.agencyId, userId],
      )
    ).rows[0];
    if (!account)
      throw new AuthError(
        "practice_account_required",
        "Practice account not found.",
        403,
      );
    const rows = await d.db.query<CaseRow>(
      "SELECT * FROM practice_cases WHERE agency_id=$1 AND user_id=$2 ORDER BY template_id",
      [d.cfg.agencyId, userId],
    );
    return {
      tour: { step: account.tour_step, status: account.tour_status },
      activeRole: account.active_role,
      sandboxSeeded: !!account.sandbox_seeded_at,
      cases: rows.rows.map(view),
      steps: PRACTICE_STEPS,
      components: PAGES.filter((p) => p.group).map((p) => ({
        name: p.label,
        purpose: `${p.group} workflow`,
        access:
          "Available inside your isolated practice sandbox using non-real example data; real agency records and external actions remain blocked.",
      })),
    };
  };
  app.get("/api/practice", async (req) => workspace(visitor(req)));
  app.put("/api/practice/role", async (req) => {
    const userId = visitor(req);
    const body = z
      .object({ role: z.enum(PRACTICE_SANDBOX_ROLES) })
      .strict()
      .parse(req.body);
    const notify = await d.db.transaction(async (tx) => {
      await tx.query(
        "UPDATE practice_accounts SET active_role=$3 WHERE agency_id=$1 AND user_id=$2",
        [d.cfg.agencyId, userId, body.role],
      );
      return audit.appendIn(tx, {
        actorId: userId,
        action: "practice.role_switch",
        outcome: "success",
        detail: { activeRole: body.role },
      });
    });
    notify();
    return workspace(userId);
  });
  app.post("/api/practice/start", async (req) => {
    const userId = visitor(req);
    let activeRole: PracticeSandboxRole = "qc_reviewer";
    let sandboxEpoch = 1;
    const notify = await d.db.transaction(async (tx) => {
      const row = (
        await tx.query<{
          active_role: PracticeSandboxRole;
          sandbox_epoch: number;
        }>(
          "SELECT active_role, sandbox_epoch FROM practice_accounts WHERE agency_id=$1 AND user_id=$2 FOR UPDATE",
          [d.cfg.agencyId, userId],
        )
      ).rows[0];
      if (row) {
        activeRole = row.active_role;
        sandboxEpoch = Math.max(1, Number(row.sandbox_epoch) || 1);
      }
      for (const content of PRACTICE_CASES)
        await tx.query(
          "INSERT INTO practice_cases (id,agency_id,user_id,template_id,content) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (agency_id,user_id,template_id) DO NOTHING",
          [
            randomUUID(),
            d.cfg.agencyId,
            userId,
            content.templateId,
            JSON.stringify(content),
          ],
        );
      await tx.query(
        "UPDATE practice_accounts SET content_version=$3,tour_status=CASE WHEN tour_status='new' THEN 'active' ELSE tour_status END WHERE agency_id=$1 AND user_id=$2",
        [d.cfg.agencyId, userId, PRACTICE_CONTENT_VERSION],
      );
      return audit.appendIn(tx, {
        actorId: userId,
        action: "practice.start",
        outcome: "success",
        detail: { contentVersion: PRACTICE_CONTENT_VERSION },
      });
    });
    notify();
    await seedPracticeSandbox(
      d.db,
      d.cfg,
      audit,
      userId,
      activeRole,
      sandboxEpoch,
    );
    return workspace(userId);
  });
  app.post("/api/practice/reset", async (req) => {
    const userId = visitor(req);
    let activeRole: PracticeSandboxRole = "qc_reviewer";
    const notify = await d.db.transaction(async (tx) => {
      const row = (
        await tx.query<{ active_role: PracticeSandboxRole }>(
          "SELECT active_role FROM practice_accounts WHERE agency_id=$1 AND user_id=$2 FOR UPDATE",
          [d.cfg.agencyId, userId],
        )
      ).rows[0];
      if (row) activeRole = row.active_role;
      await tx.query(
        "DELETE FROM practice_cases WHERE agency_id=$1 AND user_id=$2",
        [d.cfg.agencyId, userId],
      );
      for (const content of PRACTICE_CASES)
        await tx.query(
          "INSERT INTO practice_cases (id,agency_id,user_id,template_id,content) VALUES ($1,$2,$3,$4,$5)",
          [
            randomUUID(),
            d.cfg.agencyId,
            userId,
            content.templateId,
            JSON.stringify(content),
          ],
        );
      await tx.query(
        "UPDATE practice_accounts SET content_version=$3,tour_step=0,tour_status='active' WHERE agency_id=$1 AND user_id=$2",
        [d.cfg.agencyId, userId, PRACTICE_CONTENT_VERSION],
      );
      return audit.appendIn(tx, {
        actorId: userId,
        action: "practice.reset",
        outcome: "success",
        detail: { contentVersion: PRACTICE_CONTENT_VERSION },
      });
    });
    notify();
    await resetPracticeSandbox(d.db, d.cfg, audit, userId, activeRole);
    return workspace(userId);
  });
  app.put("/api/practice/tour", async (req) => {
    const userId = visitor(req);
    const body = z
      .object({
        step: z
          .number()
          .int()
          .min(0)
          .max(PRACTICE_STEPS.length - 1),
        status: z.enum(["active", "skipped", "complete"]),
      })
      .strict()
      .parse(req.body);
    await d.db.query(
      "UPDATE practice_accounts SET tour_step=$3,tour_status=$4 WHERE agency_id=$1 AND user_id=$2",
      [d.cfg.agencyId, userId, body.step, body.status],
    );
    return workspace(userId);
  });
  const load = async (userId: string, raw: unknown, version: number) => {
    const id = idSchema.parse(raw);
    const row = (
      await d.db.query<CaseRow>(
        "SELECT * FROM practice_cases WHERE agency_id=$1 AND user_id=$2 AND id=$3",
        [d.cfg.agencyId, userId, id],
      )
    ).rows[0];
    if (!row)
      throw new DomainError("not_found", "Practice case not found.", 404);
    if (row.version !== version) throw conflict();
    return row;
  };
  const save = async (
    userId: string,
    row: CaseRow,
    review: PracticeCase["review"],
    calculation: PracticeCase["calculation"],
    ready: boolean,
    action: string,
  ) => {
    const notifyAndRow = await d.db.transaction(async (tx) => {
      const updated = await tx.query<CaseRow>(
        "UPDATE practice_cases SET review=$5,calculation=$6,ready=$7,version=version+1 WHERE agency_id=$1 AND user_id=$2 AND id=$3 AND version=$4 RETURNING *",
        [
          d.cfg.agencyId,
          userId,
          row.id,
          row.version,
          JSON.stringify(review),
          calculation ? JSON.stringify(calculation) : null,
          ready,
        ],
      );
      if (!updated.rows.length) throw conflict();
      const notify = await audit.appendIn(tx, {
        actorId: userId,
        action,
        outcome: "success",
        resourceType: "practice_case",
        resourceId: row.id,
        detail: { version: row.version + 1 },
      });
      return { notify, row: updated.rows[0] };
    });
    notifyAndRow.notify();
    return view(notifyAndRow.row);
  };
  app.patch("/api/practice/cases/:id", async (req) => {
    const userId = visitor(req);
    const body = z
      .object({
        version: z.number().int().positive(),
        note: z.string().trim().max(5000),
        nextAction: z.string().trim().max(2000),
        evidenceReviewed: z.boolean(),
      })
      .strict()
      .parse(req.body);
    const row = await load(
      userId,
      (req.params as { id: string }).id,
      body.version,
    );
    const { version: _version, ...review } = body;
    return save(
      userId,
      row,
      review,
      view(row).calculation,
      false,
      "practice.review",
    );
  });
  app.post(
    "/api/practice/cases/:id/calculate",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req) => {
      const userId = visitor(req);
      const body = versionBody.parse(req.body);
      const row = await load(
        userId,
        (req.params as { id: string }).id,
        body.version,
      );
      const content = JSON.parse(row.content) as Content;
      if (!content.inputs)
        throw new DomainError(
          "practice_evidence_missing",
          "Residency evidence is missing. Request evidence; no eligibility result is inferred.",
          422,
        );
      const rules = await loadRuleSet(d.db);
      const scope = {
        rulesInForceOn: rulesInForceOnForSampleMonth(content.sampleMonth),
        jurisdiction: d.cfg.brand.jurisdictionId,
      };
      const computed = await decide(
        { rules, scope, solverTimeoutMs: d.cfg.solverTimeoutMs },
        (ctx) => calc(content.inputs!, ctx),
      );
      const used = [...new Set(computed.result.trace.map((t) => t.id))].map(
        (id) => {
          const r = rules.resolve(id, scope).rule;
          return { id, title: r.title, citation: r.source.citation };
        },
      );
      const calculation = {
        allotmentCents: computed.result.allot,
        reason: computed.result.reason,
        scope:
          "Reported budget only. Non-financial eligibility and corrected monthly earnings are not established.",
        rules: used,
        proofCount: computed.proofs.length,
      };
      return save(
        userId,
        row,
        view(row).review,
        calculation,
        false,
        "practice.calculate",
      );
    },
  );
  app.post("/api/practice/cases/:id/ready", async (req) => {
    const userId = visitor(req);
    const body = versionBody.parse(req.body);
    const row = await load(
      userId,
      (req.params as { id: string }).id,
      body.version,
    );
    const item = view(row);
    if (
      !item.review.evidenceReviewed ||
      !item.review.note ||
      !item.review.nextAction
    )
      throw new DomainError(
        "practice_review_incomplete",
        "Review the evidence and save your review note and next action before preparing the handoff.",
        422,
      );
    if ((JSON.parse(row.content) as Content).inputs && !item.calculation)
      throw new DomainError(
        "practice_calculation_missing",
        "Run and inspect the reported-budget calculation before preparing the handoff.",
        422,
      );
    return save(
      userId,
      row,
      item.review,
      item.calculation,
      true,
      "practice.ready",
    );
  });
}
const conflict = () =>
  new DomainError(
    "version_conflict",
    "This practice case changed in another tab. Reload your work before saving again.",
    409,
  );
