// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Owner preview and explicit import of the delivered policy package.
 * @module routes/policy_package
 * @remarks Data handled: public policy metadata and the authenticated owner's audit identity.
 * Access: full software-owner session; the standard session, MFA and CSRF gates remain in place.
 */
import {z} from 'zod';
import type {Hub} from './hub.js';
import {DomainError} from '../domain/errors.js';
import {
  installPolicyPackage,
  policyPackagePreview,
} from '../domain/policy_package.js';
import {loadJurisdictionTree} from '../rules/store.js';
import {useJurisdictions} from '../rules/jurisdictions.js';
import type {FastifyRequest} from 'fastify';

export function registerPolicyPackageRoutes(h: Hub): void {
  const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
  const request = z.object({digest: fingerprint}).strict();
  const failure = z.object({
    error: z.string(),
    message: z.string(),
    detail: z.unknown().optional(),
  });
  const owner = async (req: FastifyRequest) => {
    const p = await h.principalOf(req);
    if (!h.auth.policy.isSoftwareOwner(p))
      throw new DomainError(
        'forbidden',
        'Only the software owner may import a delivered policy package.',
        403,
      );
    return p;
  };
  h.app.get(
    '/api/policy-package',
    {
      schema: {
        tags: ['rules'],
        security: [{session: []}],
        operationId: 'policyPackage.preview',
        summary: 'Preview the delivered policy package as the software owner',
        response: {
          200: z.object({
            digest: fingerprint,
            total: z.number().int().nonnegative(),
            missing: z.number().int().nonnegative(),
            conflicts: z.array(z.string()),
          }),
          422: failure,
        },
      },
    },
    async req => {
      await owner(req);
      return policyPackagePreview(h.d.db);
    },
  );
  h.app.post(
    '/api/policy-package/import',
    {
      config: {openapiBody: request},
      schema: {
        tags: ['rules'],
        security: [{session: [], csrf: []}],
        operationId: 'policyPackage.import',
        summary:
          'Explicitly import missing delivered policy records without overwriting agency rules',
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
    async req => {
      const p = await owner(req);
      const body = request.parse(req.body);
      const result = await h.d.db.transaction(tx =>
        installPolicyPackage(
          tx,
          h.audit,
          {actorId: p.id, actorRoles: p.roles},
          body.digest,
          'owner',
        ),
      );
      result.notify();
      useJurisdictions(await loadJurisdictionTree(h.d.db));
      await h.qc.reload(h.d.db);
      return {inserted: result.inserted, digest: result.digest};
    },
  );
}
