// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Plain-language names for audit log actions and a short plain summary of an entry's detail, for display only. The stored entries are never changed.
 * @module pages/audit_labels
 * @remarks
 * Data handled: Reads the detail of an audit entry (counts, reasons, review numbers) to build a short summary. Stores nothing.
 * Access: none - pure computation.
 */

/** Plain names for the actions people meet most often. Anything not listed falls back to the code's words. */
const ACTIONS: Record<string, string> = {
  'audit.verify': 'Checked the audit log',
  'auth.login': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.password': 'Entered password',
  'auth.password.rehash': 'Password storage updated',
  'auth.mfa': 'Confirmed second sign-in step',
  'auth.mfa.enroll': 'Set up an authenticator app',
  'auth.mfa.reset': "Reset another person's sign-in",
  'auth.mfa.stepup': 'Confirmed identity again',
  'auth.mfa.login': 'Confirmed second sign-in step',
  'auth.recheck': 'Hourly sign-in check',
  'auth.federated': 'Signed in through the agency',
  'auth.backchannel_logout': 'Signed out by the agency',
  'apikey.create': 'Made a new API key',
  'apikey.revoke': 'Turned off an API key',
  'user.create': 'Created an account',
  'user.change': 'Changed an account',
  'user.update': 'Updated an account',
  'user.roles': 'Changed roles',
  'role_grant.request': 'Asked for a privileged role',
  'role_grant.decide': 'Decided a privileged role request',
  'user.roles.withheld': 'Role change held back',
  'user.disable': 'Turned off an account',
  'user.enable': 'Turned on an account',
  'user.provision': 'Account added by the agency',
  'user.identity_link': 'Linked an agency sign-in',
  'user.inactivity_warning': 'Warned about an unused account',
  'access_review.open': 'Opened an account review',
  'access_review.decide': 'Decided on an account review',
  'access_review.complete': 'Finished an account review',
  'access.propose': 'Proposed an access change',
  'access.activate': 'Started an access change',
  'access.withdraw': 'Withdrew an access change',
  'breakglass.request': 'Asked for emergency access',
  'breakglass.approve': 'Approved emergency access',
  'breakglass.use': 'Used emergency access',
  'breakglass.close': 'Ended emergency access',
  'breakglass.expire': 'Emergency access ran out',
  'breakglass.provision': 'Set up the emergency account',
  'breakglass.enable': 'Turned on the emergency account',
  'breakglass.list': 'Viewed emergency access',
  'security.notice': 'Security notice sent',
  'security.notice.acknowledge': 'Read a security notice',
  'case.list': 'Viewed case list',
  'case.read': 'Opened a case',
  'case.board': 'Viewed case board',
  'case.intake': 'Added a case',
  'case.assign': 'Assigned a case',
  'case.update': 'Updated a case',
  'case.advance': 'Moved a case to the next stage',
  'case.move_stage': 'Moved a case to another stage',
  'case.clearance': 'Cleared a case',
  'case.file.print': 'Printed a case file',
  'tasks.list': 'Viewed task list',
  'analytics.read': 'Viewed analysis',
  'findings.read': 'Viewed findings',
  'rule.propose': 'Proposed a rule change',
  'rule.change.approve': 'Approved a rule change',
  'rule.change.reject': 'Turned down a rule change',
  'rule.change.withdraw': 'Withdrew a rule change',
  'transmittal.draft': 'Drafted a transmittal',
  'transmittal.approve': 'Approved a transmittal',
  'letter.draft': 'Drafted a letter',
  'notify.send': 'Sent a notice',
};

/** "case.intake_qa" becomes "Case intake QA". */
const words = (code: string) => {
  const t = code
    .split(/[._]/)
    .map(w =>
      ['qa', 'qc', 'iee', 'api', 'csv'].includes(w) ? w.toUpperCase() : w,
    )
    .join(' ');
  return t ? t[0].toUpperCase() + t.slice(1) : code;
};

export const actionName = (code: string): string =>
  ACTIONS[code] ?? words(code);

/** One short plain line from an entry's detail, or "" when there is nothing a reader needs. The full detail stays available to auditors. */
export function detailLine(detail: unknown): string {
  let parsed: unknown = detail;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return '';
    }
  }
  if (!parsed || typeof parsed !== 'object') return '';
  const d = parsed as {
    reviewNo?: unknown;
    count?: unknown;
    method?: unknown;
    checked?: unknown;
    reason?: unknown;
    why?: unknown;
  };
  const out: string[] = [];
  if (typeof d.reviewNo === 'string') out.push(`Review ${d.reviewNo}`);
  if (typeof d.count === 'number')
    out.push(d.count === 1 ? '1 item' : `${d.count} items`);
  if (d.method === 'totp') out.push('Authenticator app');
  if (typeof d.checked === 'number') out.push(`${d.checked} entries checked`);
  if (typeof d.reason === 'string' && d.reason.length <= 120)
    out.push(d.reason);
  if (typeof d.why === 'string' && d.why.length <= 120)
    out.push(d.why[0].toUpperCase() + d.why.slice(1));
  return out.join('. ');
}
