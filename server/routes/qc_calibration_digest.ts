// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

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
import { generateAgencyQcCalibrationDigest } from "../domain/qc_calibration_digest.js";

export function registerQcCalibrationDigestRoutes(h: Hub): void {
  const { app, d, audit, auth, qc, principalOf } = h;
  // Aggregate FNS-380-1 closed-QC error-cluster digest (optional HMAC-SHA256 attestation for downstream intake calibration).
  app.get("/api/reports/qc-calibration-digest", async (req) => {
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
    const params = z
      .object({
        from: z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .optional(),
      })
      .parse(req.query ?? {});
    const digest = await generateAgencyQcCalibrationDigest(d.db, d.cfg, qc, {
      fromMonth: params.from,
      toMonth: params.to,
      releasedOnly: auth.policy.postTransmissionOnly(p),
    });
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "report.qc_calibration_digest",
      resourceType: "report",
      outcome: "success",
      detail: {
        clusters: digest.clusters.length,
        totalClosedReviews: digest.totalClosedReviews,
        signed: digest.signed,
        clustersSha256: digest.clustersSha256,
      },
    });
    return digest;
  });
}
