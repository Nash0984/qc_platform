// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The public sample sign-ins of the sandbox and their one shared password. The sample case loader makes these accounts, and the sign-in page lists them when the agency setting auth.showSampleSignIns is on, so a visitor can sign in without reading the documentation. It also holds the one check that decides whether a sample sign-in may skip the second factor (auth.sampleSignInsSkipSecondFactor), and the test that tells a refusal message a session did skip.
 * @module domain/sample_sign_ins
 * @see docs/TRAINING_ENVIRONMENT.md, "Public sandbox with sample cases"
 * @remarks
 * Data handled: four invented email addresses at example.invalid, their role ids and display names, and the public demo password. The skip check reads an account's email, role ids, kind and sign-in source, and stores nothing. No real person or case.
 * Access: read by the sample case loader, by the public settings route GET /api/config/public and by the password sign-in in auth/service; the route sends the list only when the setting is on, and the settings check refuses the setting in production and unless auth.localSignIn is "demo". The skip check needs no permission; it is pure computation on the facts the sign-in passes in.
 */
import type {AgencyConfig} from '../config.js';

/**
 * The one demo password. It is public: docs/TRAINING_ENVIRONMENT.md prints it, the sign-in page can show it, and every visitor of the sandbox uses it.
 * It guards invented data only. The sandbox refuses to load in production, so this password never protects a real case.
 */
export const DEMO_PASSWORD = 'Open-Sandbox-Visitor-2026';

/**
 * One public sample sign-in. skipsSecondFactor is required on every entry, so a new sample sign-in cannot skip the passkey by accident: whoever adds one must choose.
 * It says only that the entry MAY skip when auth.sampleSignInsSkipSecondFactor is on; sampleSecondFactorSkip still checks every other condition.
 */
interface SampleSignIn {
  email: string;
  name: string;
  roles: readonly string[];
  skipsSecondFactor: boolean;
}

/** The sign-ins that the public may use. Each holds one role from the training agency's policy (settings/policy/base.json, with policy_staff narrowed to read only in settings/agencies/training/policy.json); none can change users, the audit log or permissions. The QC supervisor and QC reviewer can change some sandbox data that other visitors see; docs/TRAINING_ENVIRONMENT.md lists it. Keep the supervisor first and the director second: the loader finds them by position. The owner decided on 2026-12-01 that the director keeps the passkey rule (skipsSecondFactor false), so a visitor cannot use that sign-in while the skip is on. */
export const DEMO_SIGN_INS = [
  {
    email: 'qc_supervisor@example.invalid',
    name: 'Demo QC supervisor',
    roles: ['qc_supervisor'],
    skipsSecondFactor: true,
  },
  {
    email: 'qc_director@example.invalid',
    name: 'Demo QC director',
    roles: ['qc_director'],
    skipsSecondFactor: false,
  },
  {
    email: 'qc_reviewer@example.invalid',
    name: 'Demo QC reviewer',
    roles: ['qc_reviewer'],
    skipsSecondFactor: true,
  },
  {
    email: 'policy_staff@example.invalid',
    name: 'Demo policy staff',
    roles: ['policy_staff'],
    skipsSecondFactor: true,
  },
] as const satisfies readonly SampleSignIn[];

/** The parts of the agency settings the skip check reads. */
type SkipSettings = Pick<
  AgencyConfig,
  'environment' | 'agencyId' | 'auth' | 'breakGlass' | 'accountManagement'
>;

/** What the sign-in knows about the account that just gave the right password. */
export interface SkipAccount {
  agencyId: string;
  email: string;
  roles: readonly string[];
  kind: 'human' | 'service';
  /** Whether the account holds a platform password (a person from an identity provider holds none). */
  hasPassword: boolean;
  provisionedBy: 'admin' | 'sign_in' | 'scim' | 'seed';
  idpIssuer: string | null;
  idpSubject: string | null;
  scimExternalId: string | null;
}

/** The answer: skip is true with the reason the audit entry keeps, or false with the first condition that failed. */
export type SkipDecision =
  {skip: true; reason: string} | {skip: false; why: string};

/**
 * The first deployment setting that keeps the skip closed, or null when all four hold: the setting is on, the environment is training, sign-in is demo and the sample list is shown. Both checks below read it, so they cannot drift apart; validateInvariants in config.ts refuses the same combinations at start-up.
 */
function settingsRefusal(cfg: SkipSettings): string | null {
  if (!cfg.auth.sampleSignInsSkipSecondFactor) return 'setting is off';
  if (cfg.environment !== 'training') return 'not a training deployment';
  if (cfg.auth.localSignIn !== 'demo') return 'sign-in is not demo';
  if (!cfg.auth.showSampleSignIns) return 'sample sign-ins are not listed';
  return null;
}

/** Whether the account holds exactly the listed roles, no more and no fewer. */
function holdsOnly(held: readonly string[], listed: readonly string[]) {
  const h = new Set(held);
  const l = new Set(listed);
  return h.size === l.size && [...h].every(r => l.has(r));
}

/**
 * Whether a signed-in session is a public sample sign-in that skipped the second step. Only the refusal message reads it, to tell the visitor plainly that a real agency account is needed. It grants nothing: access still follows the session's assurance level and second-factor time.
 */
export function isSkippedSampleSession(
  cfg: SkipSettings,
  s: {email: string; roles: readonly string[]; mfaAt: Date | null},
): boolean {
  if (s.mfaAt) return false;
  if (settingsRefusal(cfg)) return false;
  const sample = DEMO_SIGN_INS.find(e => e.email === s.email);
  return !!sample?.skipsSecondFactor && holdsOnly(s.roles, sample.roles);
}

/**
 * Whether this account may reach a full session without a second factor. This is the only place that decides it, and it checks the settings again at sign-in, so a settings file that skipped validation still cannot open the skip outside a training deployment.
 * Every condition must hold: the setting is on; the environment is training; the email is exactly one of DEMO_SIGN_INS and that entry has skipsSecondFactor true (the QC director does not); the account holds only the roles listed for that email; it is a human platform-password account of this agency; and it is not the break-glass account, an identity provider or SCIM account, or a holder of a privileged role.
 * The caller asks only for an account with no second factor, so an account that already has one keeps the normal second step.
 */
export function sampleSecondFactorSkip(
  cfg: SkipSettings,
  a: SkipAccount,
): SkipDecision {
  const no = (why: string): SkipDecision => ({skip: false, why});
  const refused = settingsRefusal(cfg);
  if (refused) return no(refused);
  if (a.agencyId !== cfg.agencyId) return no('account is not in this agency');
  if (a.kind !== 'human') return no('service account');
  if (!a.hasPassword) return no('no platform password');
  if (a.provisionedBy === 'scim' || a.provisionedBy === 'sign_in')
    return no('account comes from an identity provider');
  if (a.idpIssuer || a.idpSubject || a.scimExternalId)
    return no('account is linked to an identity provider');
  const bg = cfg.breakGlass?.email.toLowerCase();
  if (bg && a.email.toLowerCase() === bg) return no('break-glass account');
  const sample = DEMO_SIGN_INS.find(s => s.email === a.email);
  if (!sample) return no('not a public sample sign-in');
  if (!sample.skipsSecondFactor)
    return no('this sample sign-in keeps the passkey rule');
  if (!holdsOnly(a.roles, sample.roles))
    return no('roles differ from the sample list');
  const privileged = cfg.accountManagement.privilegedRoles;
  if (a.roles.some(r => privileged.includes(r))) return no('privileged role');
  return {
    skip: true,
    reason:
      'public sample sign-in; second factor skipped by auth.sampleSignInsSkipSecondFactor',
  };
}

/**
 * What the sign-in page shows: each email with its role id (the page names the role with the agency's vocabulary), and the shared password.
 * When the passkey skip is on, a sign-in that keeps the passkey rule (the QC director) is left out, because a visitor cannot finish signing in with it.
 */
export function sampleSignInList(cfg: SkipSettings) {
  const skipOn = settingsRefusal(cfg) === null;
  const listed = DEMO_SIGN_INS.filter(s => !skipOn || s.skipsSecondFactor);
  return {
    password: DEMO_PASSWORD,
    accounts: listed.map(s => ({email: s.email, role: s.roles[0]})),
  };
}
