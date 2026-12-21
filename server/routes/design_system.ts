// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the agency's chosen design system for everyone, and lets an agency administrator change it to one the deployment profile allows. Each change is saved per agency and written to the audit log.
 * @module routes/design_system
 * @remarks
 * Data handled: none - design system ids only; the audit entry holds the administrator's user id.
 * Access: Reading is public. Changing needs `config:admin` and a human sign-in.
 */
import { z } from "zod";
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemSelection,
} from "../../shared/design_systems.js";
import { one } from "../db/client.js";
import { DomainError } from "../domain/errors.js";
import { Policy } from "../policy/permissions.js";
import type { Hub } from "./hub.js";

const selection = z.strictObject({ id: z.string().max(64) });

export function registerDesignSystemRoutes({
  app,
  d,
  audit,
  principalOf,
}: Hub) {
  const { db, cfg } = d;
  const agency = cfg.agencyId;
  const policy = new Policy(cfg);
  const installedDesigns = () => {
    const allowed = new Set(
      cfg.deploymentProfile?.allowedDesignSystems ?? [DEFAULT_DESIGN_SYSTEM],
    );
    return DESIGN_SYSTEMS.filter((system) => allowed.has(system.id)).map(
      (system) => system.id,
    );
  };
  app.get(
    DESIGN_SYSTEMS_PATH,
    { config: { public: true } },
    async (request) => {
      const row = await one<{ design_system_id: string }>(
        db,
        "SELECT design_system_id FROM agency_design_system WHERE agency_id=$1",
        [agency],
      );
      const requested = row?.design_system_id ?? DEFAULT_DESIGN_SYSTEM;
      const installed = installedDesigns();
      const available =
        isDesignSystemId(requested) && installed.includes(requested);
      if (!available)
        request.log.warn({ agency }, "Saved agency design is not installed");
      return {
        active: available ? requested : DEFAULT_DESIGN_SYSTEM,
        unavailable: !available,
        installed,
      } satisfies DesignSystemSelection;
    },
  );

  app.put(DESIGN_SYSTEMS_PATH, async (request) => {
    const actor = await principalOf(request);
    if (actor.kind !== "human" || !policy.has(actor, "config:admin"))
      throw new DomainError(
        "forbidden",
        "Only an agency administrator can change the design system.",
        403,
      );
    const { id } = selection.parse(request.body);
    if (!isDesignSystemId(id) || !installedDesigns().includes(id))
      throw new DomainError(
        "design_system_unavailable",
        "That design system is not installed.",
      );
    const notify = await db.transaction(async (tx) => {
      const updated = await one(
        tx,
        `INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2)
         ON CONFLICT (agency_id) DO UPDATE SET design_system_id = EXCLUDED.design_system_id
         WHERE agency_design_system.design_system_id <> EXCLUDED.design_system_id
         RETURNING agency_id`,
        [agency, id],
      );
      if (!updated) return;
      return audit.appendIn(tx, {
        actorId: actor.id,
        actorRoles: actor.roles,
        action: "config.design_system",
        resourceType: "agency",
        resourceId: agency,
        outcome: "success",
        detail: { designSystem: id },
      });
    });
    notify?.();
    return {
      active: id,
      unavailable: false,
      installed: installedDesigns(),
    } satisfies DesignSystemSelection;
  });
}
