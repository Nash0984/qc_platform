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
  h.app.get('/api/policy-package', async req => {
    await owner(req);
    return policyPackagePreview(h.d.db);
  });
  h.app.post('/api/policy-package/import', async req => {
    const p = await owner(req);
    const body = z
      .object({digest: z.string().regex(/^[a-f0-9]{64}$/)})
      .strict()
      .parse(req.body);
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
  });
}
