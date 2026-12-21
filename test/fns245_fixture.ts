// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Synthetic current FNS-245 answers for workflow and upload tests.
 * @module fns245_fixture
 * @remarks
 * Data handled: synthetic dates and coded findings only.
 * Access: none.
 */
import type { Fns245Report } from "../shared/fns245_fields.js";

export const fns245Identification: Fns245Report = {
  stratum: "01",
  noticeSent: "yes",
  noticeDate: "2025-10-07",
  actionDate: "2025-10-10",
  actionType: "1",
  classification: "1",
};

export const completeFns245: Fns245Report = {
  ...fns245Identification,
  finding: "1",
  recordedReason: "11",
  recordedReasonAccuracy: "1",
  noticeRequirements: "1",
  noticeLanguage: "1",
  noticeClarity: "1",
  noticeReason: "11",
  noticeReasonAccuracy: "11",
  missedInterview: "3",
  requestContact: "3",
  requestVerification: "3",
  periodicReport: "3",
  actionTimeliness: "1",
  noticeTimeliness: "1",
  contact: "01",
  initiatedBy: "04",
  narrative:
    "Synthetic record: the reason on the notice matched the reviewed agency action.",
};
