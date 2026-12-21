// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets agency administrators change only the presentation and optional product modules allowed by the deployment profile.
 * @module routes/white_label
 * @remarks
 * Data handled: public agency labels and contact details only (names, return address, help phone and email); no case or personal data. Each change is audited with the administrator's user id.
 * Access: `config:admin` and a human sign-in to read or change.
 */
import { DomainError } from "../domain/errors.js";
import { Policy } from "../policy/permissions.js";
import { WhiteLabelService } from "../domain/white_label.js";
import type { Hub } from "./hub.js";

const PATH = "/api/config/white-label";

export function registerWhiteLabelRoutes({ app, d, audit, principalOf }: Hub) {
  const service = new WhiteLabelService(d.db, d.cfg, audit);
  const policy = new Policy(d.cfg);
  const requireAdmin = async (request: Parameters<typeof principalOf>[0]) => {
    const actor = await principalOf(request);
    if (actor.kind !== "human" || !policy.has(actor, "config:admin"))
      throw new DomainError(
        "forbidden",
        "Only an agency administrator can change white-label settings.",
        403,
      );
    return actor;
  };

  app.get(PATH, async (request) => {
    await requireAdmin(request);
    return {
      branding: await service.branding(),
      modules: await service.modules(),
    };
  });

  app.put(`${PATH}/branding`, async (request) => {
    const actor = await requireAdmin(request);
    return service.updateBranding(actor, request.body);
  });

  app.put(`${PATH}/modules`, async (request) => {
    const actor = await requireAdmin(request);
    return service.updateModules(actor, request.body);
  });
}
