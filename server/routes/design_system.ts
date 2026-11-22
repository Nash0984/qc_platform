// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {z} from 'zod';
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemSelection,
} from '../../shared/design_systems.js';
import {one} from '../db/client.js';
import {DomainError} from '../domain/errors.js';
import {Policy} from '../policy/permissions.js';
import type {Hub} from './hub.js';

const selection = z.strictObject({id: z.string().max(64)});

export function registerDesignSystemRoutes({app, d, audit, principalOf}: Hub) {
  const {db, cfg} = d;
  const agency = cfg.agencyId;
  const policy = new Policy(cfg);
  app.get(DESIGN_SYSTEMS_PATH, {config: {public: true}}, async request => {
    const row = await one<{design_system_id: string}>(
      db,
      'SELECT design_system_id FROM agency_design_system WHERE agency_id=$1',
      [agency],
    );
    const requested = row?.design_system_id ?? DEFAULT_DESIGN_SYSTEM;
    const installed = isDesignSystemId(requested);
    if (!installed)
      request.log.warn({agency}, 'Saved agency design is not installed');
    return {
      active: installed ? requested : DEFAULT_DESIGN_SYSTEM,
      unavailable: !installed,
    } satisfies DesignSystemSelection;
  });

  app.put(DESIGN_SYSTEMS_PATH, async request => {
    const actor = await principalOf(request);
    if (actor.kind !== 'human' || !policy.has(actor, 'config:admin'))
      throw new DomainError(
        'forbidden',
        'Only an agency administrator can change the design system.',
        403,
      );
    const {id} = selection.parse(request.body);
    if (!isDesignSystemId(id))
      throw new DomainError(
        'design_system_unavailable',
        'That design system is not installed.',
      );
    const notify = await db.transaction(async tx => {
      const updated = await one(
        tx,
        `INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2)
         ON CONFLICT (agency_id) DO UPDATE SET design_system_id = EXCLUDED.design_system_id
         WHERE agency_design_system.design_system_id IS DISTINCT FROM EXCLUDED.design_system_id
         RETURNING agency_id`,
        [agency, id],
      );
      if (!updated) return;
      return audit.appendIn(tx, {
        actorId: actor.id,
        actorRoles: actor.roles,
        action: 'config.design_system',
        resourceType: 'agency',
        resourceId: agency,
        outcome: 'success',
        detail: {designSystem: id},
      });
    });
    notify?.();
    return {active: id, unavailable: false} satisfies DesignSystemSelection;
  });
}
