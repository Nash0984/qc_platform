// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The public sample sign-ins of the sandbox and their one shared password. The sample case loader makes these accounts, and the sign-in page lists them when the agency setting auth.showSampleSignIns is on, so a visitor can sign in without reading the documentation.
 * @module domain/sample_sign_ins
 * @see docs/TRAINING_ENVIRONMENT.md, "Public sandbox with sample cases"
 * @remarks
 * Data handled: four invented email addresses at example.invalid, their role ids and display names, and the public demo password. No real person or case.
 * Access: read by the sample case loader and by the public settings route GET /api/config/public; the route sends the list only when the setting is on, and the settings check refuses the setting in production and unless auth.localSignIn is "demo".
 */

/**
 * The one demo password. It is public: docs/TRAINING_ENVIRONMENT.md prints it, the sign-in page can show it, and every visitor of the sandbox uses it.
 * It guards invented data only. The sandbox refuses to load in production, so this password never protects a real case.
 */
export const DEMO_PASSWORD = 'Open-Sandbox-Visitor-2026';

/** The sign-ins that the public may use. Each holds one role from the training agency's policy (settings/policy/base.json, with policy_staff narrowed to read only in settings/agencies/training/policy.json); none can change settings, users, the audit log or permissions. Keep the manager first and the director second: the loader finds them by position. */
export const DEMO_SIGN_INS = [
  {
    email: 'qc_supervisor@example.invalid',
    name: 'Demo QC manager',
    roles: ['qc_supervisor'],
  },
  {
    email: 'qc_director@example.invalid',
    name: 'Demo QC director',
    roles: ['qc_director'],
  },
  {
    email: 'qc_reviewer@example.invalid',
    name: 'Demo QC reviewer',
    roles: ['qc_reviewer'],
  },
  {
    email: 'policy_staff@example.invalid',
    name: 'Demo policy staff',
    roles: ['policy_staff'],
  },
] as const;

/** What the sign-in page shows: each email with its role id (the page names the role with the agency's vocabulary), and the shared password. */
export function sampleSignInList() {
  return {
    password: DEMO_PASSWORD,
    accounts: DEMO_SIGN_INS.map(s => ({email: s.email, role: s.roles[0]})),
  };
}
