// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exposes staff-only Medicaid and CHIP renewal review and published-policy coverage endpoints.
 * @module routes/renewal_review
 * @remarks
 * Data handled: submitted household member facts, income, procedural dates, results and review audit metadata; responses are not cacheable.
 * Access: a signed-in human with `iee:read`; rules and audit records are bound to the configured agency.
 */
import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  renewalCoverageQuery,
  renewalReviewInput,
} from "../../contracts/renewal_review.js";
import type { Audit } from "../audit/chain.js";
import type { AgencyConfig } from "../config.js";
import type { Db } from "../db/client.js";
import { DomainError } from "../domain/errors.js";
import { reviewRenewalSolved } from "../iee/renewal_review.js";
import { renewalPolicyCoverage } from "../iee/renewal_policy_coverage.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { currentJurisdictions } from "../rules/jurisdictions.js";
import { loadRuleSet } from "../rules/store.js";

export function registerRenewalReviewRoutes(
  app: FastifyInstance,
  deps: {
    db: Db;
    config: AgencyConfig;
    audit: Audit;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const policy = new Policy(deps.config);
  const requireReviewer = async (req: FastifyRequest) => {
    const p = await deps.principalOf(req);
    if (p.kind === "human" && policy.has(p, "iee:read")) return p;
    await deps.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.renewal_review",
      resourceType: "renewal_review",
      outcome: "deny",
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to check renewal records.",
      403,
    );
  };

  app.get("/api/iee/renewal-review/jurisdictions", async (req, reply) => {
    await requireReviewer(req);
    reply.header("Cache-Control", "no-store");
    return currentJurisdictions()
      .all()
      .map(({ id, name }) => ({ id, name }));
  });

  app.get("/api/iee/renewal-review/coverage", async (req, reply) => {
    await requireReviewer(req);
    const parsed = renewalCoverageQuery.safeParse(req.query);
    if (!parsed.success)
      throw new DomainError(
        "bad_renewal_scope",
        "Choose a registered jurisdiction and valid review date.",
        422,
      );
    reply.header("Cache-Control", "no-store");
    return renewalPolicyCoverage(
      await loadRuleSet(deps.db),
      parsed.data.jurisdiction,
      parsed.data.on,
    );
  });

  app.post(
    "/api/iee/renewal-review",
    { bodyLimit: 64 * 1024 },
    async (req, reply) => {
      const p = await requireReviewer(req);
      const parsed = renewalReviewInput.safeParse(req.body);
      if (!parsed.success) {
        const fields = [
          ...new Set(
            parsed.error.issues.map((issue) =>
              issue.path.length ? issue.path.join(".") : "renewal evidence",
            ),
          ),
        ];
        throw new DomainError(
          "bad_renewal_evidence",
          `Check the values or dates for: ${fields.join(", ")}.`,
          422,
        );
      }
      const reviewId = randomUUID();
      try {
        const { result, proofs } = await reviewRenewalSolved(
          await loadRuleSet(deps.db),
          parsed.data,
          deps.config.solverTimeoutMs,
        );
        // The evidence values and results are not retained or sent to any other service.
        await deps.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "iee.renewal_review",
          resourceType: "renewal_review",
          resourceId: reviewId,
          outcome: "success",
          detail: {
            memberCount: result.members.length,
            solverChecks: proofs.length,
          },
        });
        reply.header("Cache-Control", "no-store");
        return { reviewId, ...result };
      } catch (error) {
        if (error instanceof DomainError) throw error;
        req.log.error(
          { reviewId, err: error },
          "Renewal review could not complete",
        );
        throw new DomainError(
          "renewal_review_unavailable",
          "The renewal check could not run. No case was changed.",
          503,
        );
      }
    },
  );
}
