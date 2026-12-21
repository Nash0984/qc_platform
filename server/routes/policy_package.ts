// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Owner preview and explicit import of the delivered policy package.
 * @module routes/policy_package
 * @remarks Data handled: public policy metadata and the authenticated owner's audit identity.
 * Access: full software-owner session; the standard session, MFA and CSRF gates remain in place.
 */
import { z } from "zod";
import type { Hub } from "./hub.js";
import { DomainError } from "../domain/errors.js";
import {
  deliveredPolicyPackage,
  installPolicyPackage,
  policyPackagePreview,
} from "../domain/policy_package.js";
import { loadJurisdictionTree } from "../rules/store.js";
import { useJurisdictions } from "../rules/jurisdictions.js";
import { jawnarchPolicyPackage } from "../rules/jawnarch_policy_package.js";
import type { FastifyRequest } from "fastify";

export function registerPolicyPackageRoutes(h: Hub): void {
  const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
  const request = z.object({ digest: fingerprint }).strict();
  const previewResponse = z.object({
    digest: fingerprint,
    total: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative(),
    conflicts: z.array(z.string()),
    active: z.number().int().nonnegative().optional(),
    draft: z.number().int().nonnegative().optional(),
    unresolved: z.number().int().nonnegative().optional(),
    sourceVersionsResolved: z.number().int().nonnegative().optional(),
    reusedEducationRules: z.number().int().nonnegative().optional(),
  });
  const capturedAccounting = z.object({
    active: z.number().int().nonnegative(),
    draft: z.number().int().nonnegative(),
    unresolved: z.array(z.unknown()),
    resolvedSourceVersions: z.number().int().nonnegative(),
    reusedEducationRules: z.number().int().nonnegative(),
  });
  const failure = z.object({
    error: z.string(),
    message: z.string(),
    detail: z.unknown().optional(),
  });
  const owner = async (req: FastifyRequest) => {
    const p = await h.principalOf(req);
    if (!h.auth.policy.isSoftwareOwner(p))
      throw new DomainError(
        "forbidden",
        "Only the software owner may import a delivered policy package.",
        403,
      );
    return p;
  };
  const packages = [
    {
      path: "/api/policy-package",
      operation: "policyPackage",
      summary: "delivered policy package",
      source: "delivered" as const,
      build: deliveredPolicyPackage,
    },
    {
      path: "/api/captured-policy-package",
      operation: "capturedPolicyPackage",
      summary: "captured rules package",
      source: "captured_corpus" as const,
      build: jawnarchPolicyPackage,
    },
  ];
  for (const descriptor of packages) {
    h.app.get(
      descriptor.path,
      {
        schema: {
          tags: ["rules"],
          security: [{ session: [] }],
          operationId: `${descriptor.operation}.preview`,
          summary: `Preview the ${descriptor.summary} as the software owner`,
          response: { 200: previewResponse, 422: failure },
        },
      },
      async (req) => {
        await owner(req);
        const pkg = descriptor.build();
        const preview = await policyPackagePreview(h.d.db, pkg);
        if (descriptor.source !== "captured_corpus") return preview;
        const accounting = capturedAccounting.parse(
          "accounting" in pkg ? pkg.accounting : undefined,
        );
        return {
          ...preview,
          active: accounting.active,
          draft: accounting.draft,
          unresolved: accounting.unresolved.length,
          sourceVersionsResolved: accounting.resolvedSourceVersions,
          reusedEducationRules: accounting.reusedEducationRules,
        };
      },
    );
    h.app.post(
      `${descriptor.path}/import`,
      {
        config: { openapiBody: request },
        schema: {
          tags: ["rules"],
          security: [{ session: [], csrf: [] }],
          operationId: `${descriptor.operation}.import`,
          summary: `Explicitly import the ${descriptor.summary} without overwriting agency rules`,
          response: {
            200: z.object({
              inserted: z.number().int().nonnegative(),
              digest: fingerprint,
            }),
            409: failure,
            422: failure,
          },
        },
      },
      async (req) => {
        const p = await owner(req);
        const body = request.parse(req.body);
        const pkg = descriptor.build();
        const result = await h.d.db.transaction((tx) =>
          installPolicyPackage(
            tx,
            h.audit,
            { actorId: p.id, actorRoles: p.roles },
            body.digest,
            "owner",
            pkg,
            descriptor.source,
          ),
        );
        result.notify();
        useJurisdictions(await loadJurisdictionTree(h.d.db));
        await h.qc.reload(h.d.db);
        return { inserted: result.inserted, digest: result.digest };
      },
    );
  }
}
