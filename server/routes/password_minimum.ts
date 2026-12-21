// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Routes for the minimum password length: a public read for the length in force, and an owner-only read and save.
 * @module routes/password_minimum
 * @remarks
 * Data handled: one whole number (6 to 64), who saved it and when; no password or personal data. Each save is audited with the old value, the new value and the account.
 * Access: `GET /api/auth/password-rules` is public, because the sign-up and password screens show the length before anyone is signed in. The owner read and save need a human sign-in that holds `software:own` (the software owner); anyone else gets 403 and the refusal is logged.
 */
import { z } from "zod";
import { AuthError } from "../auth/service.js";
import {
  PASSWORD_MINIMUM_CEILING,
  PASSWORD_MINIMUM_FLOOR,
  passwordMinimumState,
  savePasswordMinimum,
} from "../auth/password_minimum.js";
import type { Hub } from "./hub.js";

const State = z.object({
  minLength: z.number().int(),
  default: z.number().int(),
  floor: z.number().int(),
  ceiling: z.number().int(),
  source: z.enum(["default", "saved"]),
  updatedBy: z.string().nullable(),
  updatedAt: z.string().nullable(),
});

export function registerPasswordMinimumRoutes(h: Hub): void {
  const { app, d, audit, principalOf } = h;
  const state = () =>
    passwordMinimumState(d.db, d.cfg.agencyId, d.cfg.auth.password.minLength);

  app.get(
    "/api/auth/password-rules",
    {
      config: { public: true },
      schema: {
        operationId: "auth.passwordRules",
        summary: "The password rules in force, for the hints on password forms",
        response: {
          200: z.object({
            minLength: z.number().int(),
            denyCommon: z.boolean(),
          }),
        },
      },
    },
    async () => ({
      minLength: (await state()).minLength,
      denyCommon: d.cfg.auth.password.denyCommon,
    }),
  );

  /** The signed-in human, who must hold software:own; a refusal is logged. */
  const owner = async (req: Parameters<typeof principalOf>[0]) => {
    const p = await principalOf(req);
    if (p.kind === "human" && h.auth.policy.has(p, "software:own")) return p;
    await audit.append({
      actorId: p.id,
      action: "config.password_minimum_length",
      outcome: "deny",
    });
    throw new AuthError(
      "forbidden",
      "Only the platform owner can see or change the minimum password length.",
      403,
    );
  };

  app.get(
    "/api/admin/password-minimum-length",
    {
      schema: {
        operationId: "admin.passwordMinimumLength",
        summary: "The minimum password length, its range and who saved it",
        response: { 200: State },
      },
    },
    async (req) => {
      await owner(req);
      return state();
    },
  );

  app.put(
    "/api/admin/password-minimum-length",
    {
      schema: {
        operationId: "admin.savePasswordMinimumLength",
        summary: `Save the minimum password length (${PASSWORD_MINIMUM_FLOOR} to ${PASSWORD_MINIMUM_CEILING}); it applies to new or changed passwords only`,
        // Checked in savePasswordMinimum so a bad value gets a plain message, not a schema error.
        body: z.object({ minLength: z.unknown() }),
        response: { 200: State },
      },
    },
    async (req) => {
      const actor = await owner(req);
      const { minLength } = req.body as { minLength: unknown };
      try {
        await savePasswordMinimum(
          d.db,
          audit,
          d.cfg.agencyId,
          actor,
          minLength,
          d.cfg.auth.password.minLength,
        );
      } catch (e) {
        if (e instanceof z.ZodError)
          throw new AuthError(
            "bad_value",
            e.issues[0]?.message ?? "Enter a whole number from 6 to 64",
            400,
          );
        throw e;
      }
      return state();
    },
  );
}
