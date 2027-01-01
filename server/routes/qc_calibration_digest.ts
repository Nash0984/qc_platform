// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Aggregate FNS-380-1 closed-QC error-cluster calibration digest route.
 * @module routes/qc_calibration_digest
 * @remarks
 * Data handled: Aggregate closed-QC error-cluster counts and optional HMAC-SHA256 attestation; no per-person reviewer metrics.
 * Access: Requires analytics:read:state or second_look:configure and enforces post-transmission scope for post-transmission-only roles.
 */
import { z } from "zod";
import { type Hub } from "./hub.js";
import { AuthError } from "../auth/service.js";
import { DomainError } from "../domain/errors.js";
import {
  generateAgencyQcCalibrationDigest,
  SignedQcCalibrationDigestSchema,
  SignedQcDigestAttestationSchema,
  toSignedQcDigestAttestation,
} from "../domain/qc_calibration_digest.js";

const CalibrationQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  strict: z.enum(["true", "false"]).optional(),
});

export function registerQcCalibrationDigestRoutes(h: Hub): void {
  const { app, d, audit, auth, qc, principalOf } = h;
  // Aggregate FNS-380-1 closed-QC error-cluster digest with optional strict 8-field attestation output.
  app.get(
    "/api/reports/qc-calibration-digest",
    {
      schema: {
        tags: ["reports"],
        operationId: "reports.qcCalibrationDigest",
        summary: "Read the closed-QC error-cluster calibration digest.",
        // Not validated here: Fastify would then reject a malformed month before the
        // permission check below runs, so a denied caller's attempt would skip the audit
        // log. CalibrationQuerySchema.parse below enforces the same shape, after the audit.
        response: {
          200: z.union([
            SignedQcCalibrationDigestSchema,
            SignedQcDigestAttestationSchema,
          ]),
        },
      },
    },
    async (req) => {
      const p = await principalOf(req);
      const allowed =
        p.kind === "human" &&
        (auth.policy.has(p, "analytics:read:state") ||
          auth.policy.has(p, "second_look:configure"));
      if (!allowed) {
        await audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "report.qc_calibration_digest",
          resourceType: "report",
          outcome: "deny",
        });
        throw new AuthError("forbidden", "Not permitted", 403);
      }
      const params = CalibrationQuerySchema.parse(req.query ?? {});
      const signingKey = process.env.QC_CALIBRATION_SIGNING_KEY ?? null;
      const digest = await generateAgencyQcCalibrationDigest(d.db, d.cfg, qc, {
        fromMonth: params.from,
        toMonth: params.to,
        signingKey,
        releasedOnly: auth.policy.postTransmissionOnly(p),
      });
      if (params.strict === "true") {
        const trimmedKey = signingKey?.trim() ?? "";
        if (
          !digest.signed ||
          !digest.window_start ||
          !digest.window_end ||
          !trimmedKey
        ) {
          throw new DomainError(
            "calibration_attestation_unavailable",
            "Cannot create a signed QC digest attestation yet. Finish at least one closed QC review in this date window and set QC_CALIBRATION_SIGNING_KEY.",
            409,
          );
        }
        const attestation = toSignedQcDigestAttestation(digest, trimmedKey);
        await audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action: "report.qc_calibration_digest",
          resourceType: "report",
          outcome: "success",
          detail: {
            strict: true,
            clusters: attestation.clusters.length,
            total_closed_reviews: digest.total_closed_reviews,
            signed: true,
            clusters_sha256: attestation.clusters_sha256,
          },
        });
        return attestation;
      }
      await audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "report.qc_calibration_digest",
        resourceType: "report",
        outcome: "success",
        detail: {
          clusters: digest.clusters.length,
          total_closed_reviews: digest.total_closed_reviews,
          signed: digest.signed,
          clusters_sha256: digest.clusters_sha256,
        },
      });
      return digest;
    },
  );
}
