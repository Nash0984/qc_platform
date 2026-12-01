// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Starts the background work, where each timer skips a tick while its last run is still going: the security-log export; staff timers for expiries, access changes, the account watch, alerts, the daily alert summary, the flagged-case list, extra checks before approval and training refreshers; and, only when the agency has set up household notifications, the timers that send them and queue reminders; and, only when the agency turned it on, the catch-up reset of sample data.
 * @module background
 * @remarks
 * Data handled: Sends notifications and alerts that other services have queued; carries no data of its own. The reset timer starts a restore of the invented sample rows in a training or test database.
 * Access: none - runs as the system.
 */
import type {FastifyInstance} from 'fastify';
import type {AgencyConfig} from './config.js';
import type {Audit} from './audit/chain.js';
import type {BreakGlassService} from './auth/break_glass.js';
import type {AccessSettingsService} from './domain/access_settings.js';
import type {NotificationService} from './domain/notify/service.js';
import type {AlertService} from './domain/alerts.js';
import type {QaFlagService} from './domain/qa_flags.js';
import type {TrainingService} from './domain/training.js';
import type {PreApprovalService} from './domain/pre_approval.js';
import type {AccountWatch} from './domain/account_watch.js';
import {
  startSampleResetTimer,
  type SampleResetService,
} from './domain/sample_reset.js';
import {startSecurityExport} from './audit/siem.js';
import {todayYmd} from './domain/deadlines.js';

export function startBackground(
  app: FastifyInstance,
  s: {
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
    documentScans?: () => Promise<unknown>;
    sampleReset?: SampleResetService;
  },
): void {
  const {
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
    documentScans,
    sampleReset,
  } = s;
  if (process.env.SIEM_URL) {
    const stop = startSecurityExport(audit, {
      url: process.env.SIEM_URL,
      token: process.env.SIEM_TOKEN,
      outboundHosts: cfg.outboundHosts,
      onProblem: p => app.log.error(p, 'security event export problem'),
    });
    app.addHook('onClose', async () => {
      stop();
    });
  }
  if (process.env.QCP_SCHEDULER !== '1') return; // never in tests unless asked
  // Each timer skips its tick while its last run is still going, so a run longer than the interval never overlaps itself.
  const safe = (label: string, f: () => Promise<unknown>) => {
    let running = false;
    return () => {
      if (running) return;
      running = true;
      f()
        .catch(e => app.log.error({err: e}, `${label} failed`))
        .finally(() => {
          running = false;
        });
    };
  };
  // Security work runs whether or not the State has set up notifications: break-glass expiry (AC-2(2)), access changes,
  // and the account watch (AC-2(3), AC-2(h), AC-2(j), AC-2(12)). Each is safe to run on several servers at once.
  const security = [
    setInterval(
      safe('break-glass expiry', () => bg.sweep()),
      60_000,
    ),
    setInterval(
      safe('access changes', () => access.sweep()),
      60_000,
    ),
    setInterval(
      safe('document scan recovery', async () => {
        await documentScans?.();
      }),
      30_000,
    ),
    setInterval(
      safe('account watch', async () => {
        await watch?.run();
      }),
      5 * 60_000,
    ),
  ];
  app.addHook('onClose', async () => {
    security.forEach(clearInterval);
  });
  // Staff work runs whether or not the agency has set up household notifications.
  const staff = [
    setInterval(
      safe('alerts', () => alertSvc.evaluate()),
      15 * 60_000,
    ),
    setInterval(
      safe('flagged-case list', () =>
        qaFlags.generate(todayYmd(cfg.accountManagement.workHours.timeZone)),
      ),
      60 * 60_000,
    ),
    setInterval(
      safe('extra checks before approval', async () => {
        await preApproval?.generate('system');
      }),
      60 * 60_000,
    ),
    setInterval(
      safe('training refreshers', async () => {
        await trainingSvc?.refresherSweep();
      }),
      60 * 60_000,
    ),
    setInterval(
      safe('daily alert summary', () =>
        alertSvc.sendSummariesIfDue(new Date(), SUMMARY_CHECK_MINUTES),
      ),
      SUMMARY_CHECK_MINUTES * 60_000,
    ),
  ];
  app.addHook('onClose', async () => {
    staff.forEach(clearInterval);
  });
  // The scheduled reset of sample data runs only when the agency turned it on. It runs once at start, so a sleeping host that wakes after the due hour resets before visitors arrive, and then every five minutes. Servers that overlap take turns on a database lock.
  if (sampleReset && cfg.sampleReset.enabled) {
    staff.push(startSampleResetTimer(sampleReset, safe)); // cleared with the other staff timers
  }
  // Household notifications run only when the agency has set them up (consent, quiet hours, STOP).
  if (cfg.notifications) {
    const household = [
      setInterval(
        safe('household notifications', () => notifySvc.dispatchDue()),
        60_000,
      ),
      setInterval(
        safe('household reminders', () => notifySvc.scheduleReminders()),
        60 * 60_000,
      ),
    ];
    app.addHook('onClose', async () => {
      household.forEach(clearInterval);
    });
  }
}

/** How often the daily alert summary checks the clock; the summary goes out in the check that falls in this many minutes after alerts.dailySummaryTime. */
const SUMMARY_CHECK_MINUTES = 15;
