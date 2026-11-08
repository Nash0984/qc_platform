// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Code lists (FNS-380-1 and FNS-245), the 7 CFR 275.12(d)(2) variance exclusions with their questions, the 7 CFR 275.13(c)(2) SAVE questions and the 7 CFR 275.13(e)(1) reasons a negative review is not complete, the plain "how it works" summary of roles (with whether each is privileged, accountManagement.privilegedRoles), and the human-review gates.
 * @module routes/reference
 * @remarks
 * Data handled: Settings and code lists only; no case or personal data.
 * Access: a signed-in session; no extra permission.
 */
import {type Hub} from './hub.js';
import {todayYmd} from '../domain/deadlines.js';
import {CITES} from '../domain/citations.js';
import {
  CAUSE,
  DISC,
  DISP,
  NEGATIVE_DISP,
  FNS245,
  ELEMS,
  ELNAME,
  ELNAT,
  FIND,
  NAT,
  OCC,
} from '../domain/codes.js';
import {
  NOT_COMPLETE_REASONS,
  SAVE_EXCLUSION_QUESTIONS,
} from '../domain/negative_review.js';

export function registerReferenceRoutes(h: Hub): void {
  const {app, d, qc, need} = h;
  // ---------- reference data ----------
  app.get('/api/reference', async () => ({
    ELEMS,
    ELNAME,
    ELNAT,
    NAT,
    CAUSE,
    DISC,
    OCC,
    FIND,
    DISP,
    NEGATIVE_DISP,
    FNS245,
    stages: d.cfg.workflow.stages,
    dispositionDays: qc.dispositionDays(
      todayYmd(d.cfg.accountManagement.workHours.timeZone).slice(0, 7),
    ),
    dueSoonDays: d.cfg.workflow.dueSoonDays,
    processingDays: qc.processingDays(
      todayYmd(d.cfg.accountManagement.workHours.timeZone),
    ),
    figures: qc.figureCounts(
      todayYmd(d.cfg.accountManagement.workHours.timeZone),
    ),
    cites: CITES,
    EXCLUSIONS: qc.exclusionList(
      todayYmd(d.cfg.accountManagement.workHours.timeZone),
    ),
    SAVE_EXCLUSION: SAVE_EXCLUSION_QUESTIONS,
    NOT_COMPLETE_REASONS,
  }));

  app.get('/api/how-it-works', async req => {
    need(req);
    return {
      vocabulary: d.cfg.vocabulary,
      roles: Object.fromEntries(
        Object.entries(d.cfg.roles).map(([k, r]) => [
          k,
          {
            kind: r.kind,
            label: d.cfg.vocabulary[k] ?? k,
            permissions: r.permissions,
            duties: r.duties,
            postTransmissionOnly: !!r.postTransmissionOnly,
            readOnly: !!r.readOnly,
            // A privileged role given by hand waits for the role of gate HG-14, so the accounts page says so before it is sent.
            privileged: d.cfg.accountManagement.privilegedRoles.includes(k),
          },
        ]),
      ),
      gates: d.cfg.humanGates,
      sod: d.cfg.separationOfDuties,
      exclusions: d.cfg.roleExclusions,
      auth: {
        mfa: d.cfg.auth.mfa,
        session: d.cfg.auth.session,
        lockout: d.cfg.auth.lockout,
        passwordMin: d.cfg.auth.password.minLength,
      },
      workflow: d.cfg.workflow,
      params: qc.parametersInForce(
        todayYmd(d.cfg.accountManagement.workHours.timeZone),
      ),
    };
  });
  app.get('/api/gates', async () => ({
    gates: d.cfg.humanGates,
    sod: d.cfg.separationOfDuties,
  }));
}
