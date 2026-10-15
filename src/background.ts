// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts the background work: the security-log export, and the timers for notifications, reminders, expiries, alerts and training refresher reminders.
 * @module background
 * @remarks
 * Data handled: Sends notifications and alerts that other services have queued; carries no data of its own.
 * Access: none - runs as the system.
 */
import type { FastifyInstance } from "fastify";
import type { TenantConfig } from "./config.js";
import type { Audit } from "./audit/chain.js";
import type { BreakGlassService } from "./auth/breakGlass.js";
import type { AccessSettingsService } from "./domain/accessSettings.js";
import type { NotificationService } from "./domain/notify/service.js";
import type { AlertService } from "./domain/alerts.js";
import type { QaFlagService } from "./domain/qaFlags.js";
import type { TrainingService } from "./domain/training.js";
import type { PreApprovalService } from "./domain/preApproval.js";
import { startSecurityExport } from "./audit/siem.js";

export function startBackground(
  app: FastifyInstance,
  s: {
    cfg: TenantConfig;
    audit: Audit;
    bg: BreakGlassService;
    access: AccessSettingsService;
    notifySvc: NotificationService;
    alertSvc: AlertService;
    qaFlags: QaFlagService;
    trainingSvc?: TrainingService;
    preApproval?: PreApprovalService;
  },
): void {
  const {
    cfg,
    audit,
    bg,
    access,
    notifySvc,
    alertSvc,
    qaFlags,
    trainingSvc,
    preApproval,
  } = s;
  if (process.env.SIEM_URL) {
    const stop = startSecurityExport(audit, {
      url: process.env.SIEM_URL,
      token: process.env.SIEM_TOKEN,
    });
    app.addHook("onClose", async () => {
      stop();
    });
  }
  // Background work runs only when the state has configured notifications, and never in tests unless QCP_SCHEDULER=1.
  if (cfg.notifications && process.env.QCP_SCHEDULER === "1") {
    const safe = (label: string, f: () => Promise<unknown>) => () => {
      f().catch((e) => app.log.error({ err: String(e) }, `${label} failed`));
    };
    const timers = [
      setInterval(
        safe("notifications", () => notifySvc.dispatchDue()),
        60_000,
      ),
      setInterval(
        safe("reminders", () => notifySvc.scheduleReminders()),
        60 * 60_000,
      ),
      setInterval(
        safe("break-glass expiry", () => bg.sweep()),
        60_000,
      ),
      setInterval(
        safe("access changes", () => access.sweep()),
        60_000,
      ),
      setInterval(
        safe("alerts", () => alertSvc.evaluate()),
        15 * 60_000,
      ),
      setInterval(
        safe("flagged-case list", () =>
          qaFlags.generate(new Date().toISOString().slice(0, 10)),
        ),
        60 * 60_000,
      ),
      setInterval(
        safe("extra checks before approval", async () => {
          await preApproval?.generate("system");
        }),
        60 * 60_000,
      ),
      setInterval(
        safe("training refreshers", async () => {
          await trainingSvc?.refresherSweep();
        }),
        60 * 60_000,
      ),
      setInterval(
        safe("alert digests", async () => {
          const h = new Date();
          if (h.getUTCHours() === 12 && h.getUTCMinutes() < 15)
            await alertSvc.sendDigests();
        }),
        15 * 60_000,
      ),
    ];
    app.addHook("onClose", async () => {
      timers.forEach(clearInterval);
    });
  }
}
