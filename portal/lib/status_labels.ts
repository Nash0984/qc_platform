// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The plain name of each corrective action plan status and each Federal upload file status, in the order a plan or file moves through them, read by the corrective action plans page, the Federal upload file page and the director start page.
 * @module lib/status_labels
 * @remarks
 * Data handled: none - words only.
 * Access: none - display text.
 */

/** Plan statuses in the order a plan moves through them. The server's PLAN_STATUSES holds the same keys; test/director_start.test.ts checks they match. */
export const PLAN_STATUS_ORDER = [
  'draft',
  'submitted',
  'approved',
  'in_progress',
  'closed',
  'withdrawn',
] as const;

/** The plan statuses that still need work. A plan in any other status is closed or withdrawn. */
export const OPEN_PLAN_STATUSES: readonly string[] = [
  'draft',
  'submitted',
  'approved',
  'in_progress',
];

export const PLAN_STATUS: Record<string, string> = {
  draft: 'Draft',
  submitted: 'Waiting for approval',
  approved: 'Approved',
  in_progress: 'In progress',
  closed: 'Closed',
  withdrawn: 'Withdrawn',
};

/** Federal upload file statuses. The file is never sent by the app, so no label says it was. */
export const UPLOAD_STATUS: Record<string, string> = {
  drafted: 'Waiting for approval',
  approved: 'Approved · not recorded as sent',
  released: 'Recorded as sent',
  withdrawn: 'Withdrawn because a case in it was reopened',
};
