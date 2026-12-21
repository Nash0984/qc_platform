// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts the background work, where each timer skips a tick while its last run is still going or another server holds the job: the security-log export; staff timers for expiries, access changes, the account watch, alerts, the daily alert summary, the flagged-case list, the model monitoring check, extra checks before approval and training refreshers; and, only when the agency has set up household notifications, the timers that send them and queue reminders.
 * @module background
 * @remarks
 * Data handled: Sends notifications and alerts that other services have queued; carries no data of its own beyond job lease rows.
 * Access: none - runs as the system.
 */
import type { FastifyInstance } from "fastify";
import type { AgencyConfig } from "./config.js";
import type { Audit } from "./audit/chain.js";
import type { BreakGlassService } from "./auth/break_glass.js";
import type { AccessSettingsService } from "./domain/access_settings.js";
import type { NotificationService } from "./domain/notify/service.js";
import type { AlertService } from "./domain/alerts.js";
import type { QaFlagService } from "./domain/qa_flags.js";
import type { TrainingService } from "./domain/training.js";
import type { PreApprovalService } from "./domain/pre_approval.js";
import type { AccountWatch } from "./domain/account_watch.js";
import type { AiGovernanceService } from "./domain/ai_governance.js";
import type { ModelMonitoringService } from "./domain/model_monitoring.js";
import type { Queryable } from "./db/client.js";
import { leasedTicks } from "./jobs/lease.js";
import { startSecurityExport } from "./audit/siem.js";
import { todayYmd } from "./domain/deadlines.js";

export function startBackground(
  app: FastifyInstance,
  s: {
    db: Queryable;
    cfg: AgencyConfig;
    audit: Audit;
    watch?: AccountWatch;
    bg: BreakGlassService;
    access: AccessSettingsService;
    notifySvc: NotificationService;
    alertSvc: AlertService;
    qaFlags: QaFlagService;
    trainingSvc?: TrainingService;
    preApproval?: PreApprovalService;
    aiGovernance?: AiGovernanceService;
    modelMonitoring?: ModelMonitoringService;
    documentScans?: () => Promise<unknown>;
  },
): void {
  const {
    db,
    cfg,
    audit,
    watch,
    bg,
    access,
    notifySvc,
    alertSvc,
    qaFlags,
    trainingSvc,
    preApproval,
    aiGovernance,
    modelMonitoring,
    documentScans,
  } = s;
  if (process.env.SIEM_URL) {
    const stop = startSecurityExport(audit, {
      url: process.env.SIEM_URL,
      token: process.env.SIEM_TOKEN,
      outboundHosts: cfg.outboundHosts,
      checkpointMs: cfg.background.intervalSeconds.auditCheckpoint * 1000,
      onProblem: (p) => app.log.error(p, "security event export problem"),
    });
    app.addHook("onClose", async () => {
      stop();
    });
  }
  if (process.env.QCP_SCHEDULER !== "1") return; // never in tests unless asked
  // Each timer skips its tick while its last run is still going, and while another server holds the job (a short lease in the database), so a job never overlaps itself on one server or on several.
  const { intervalSeconds: every, leaseSeconds } = cfg.background;
  const lease = leasedTicks(db, cfg.agencyId, leaseSeconds, (message, err) =>
    app.log.error({ err }, message),
  );
  const safe = (job: string, run: () => Promise<unknown>) => {
    const tick = lease(job, run);
    return () => void tick();
  };
  const ms = (seconds: number) => seconds * 1000;
  // Security work runs whether or not the State has set up notifications: break-glass expiry (AC-2(2)), access changes,
  // and the account watch (AC-2(3), AC-2(h), AC-2(j), AC-2(12)). Each is safe to run on several servers at once.
  const security = [
    setInterval(
      safe("break-glass expiry", () => bg.sweep()),
      ms(every.breakGlassExpiry),
    ),
    setInterval(
      safe("access changes", () => access.sweep()),
      ms(every.accessChanges),
    ),
    setInterval(
      safe("document scan recovery", async () => {
        await documentScans?.();
      }),
      ms(every.documentScanRecovery),
    ),
    setInterval(
      safe("account watch", async () => {
        await watch?.run();
      }),
      ms(every.accountWatch),
    ),
  ];
  app.addHook("onClose", async () => {
    for (const timer of security) clearInterval(timer);
  });
  // Staff work runs whether or not the agency has set up household notifications.
  const staff = [
    setInterval(
      safe("alerts", () => alertSvc.evaluate()),
      ms(every.alerts),
    ),
    setInterval(
      safe("flagged-case list", () =>
        qaFlags.generate(todayYmd(cfg.accountManagement.workHours.timeZone)),
      ),
      ms(every.flaggedCases),
    ),
    setInterval(
      safe("AI governance due reviews", async () => {
        await aiGovernance?.sweepDue(
          todayYmd(cfg.accountManagement.workHours.timeZone),
        );
      }),
      ms(every.aiGovernanceReviews),
    ),
    setInterval(
      safe("model monitoring", async () => {
        await modelMonitoring?.runScheduled();
      }),
      ms(every.modelMonitoring),
    ),
    setInterval(
      safe("extra checks before approval", async () => {
        await preApproval?.generate("system");
      }),
      ms(every.extraChecks),
    ),
    setInterval(
      safe("training refreshers", async () => {
        await trainingSvc?.refresherSweep();
      }),
      ms(every.trainingRefreshers),
    ),
    setInterval(
      safe("daily alert summary", () =>
        alertSvc.sendSummariesIfDue(new Date(), SUMMARY_CHECK_MINUTES),
      ),
      SUMMARY_CHECK_MINUTES * 60_000,
    ),
  ];
  app.addHook("onClose", async () => {
    for (const timer of staff) clearInterval(timer);
  });
  // Household notifications run only when the agency has set them up (consent, quiet hours, STOP).
  if (cfg.notifications) {
    const household = [
      setInterval(
        safe("household notifications", () => notifySvc.dispatchDue()),
        ms(every.householdNotifications),
      ),
      setInterval(
        safe("household reminders", () => notifySvc.scheduleReminders()),
        ms(every.householdReminders),
      ),
    ];
    app.addHook("onClose", async () => {
      for (const timer of household) clearInterval(timer);
    });
  }
}

/** How often the daily alert summary checks the clock; the summary goes out in the check that falls in this many minutes after alerts.dailySummaryTime. */
const SUMMARY_CHECK_MINUTES = 15;
