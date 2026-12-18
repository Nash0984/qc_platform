// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Compact utility bar for practice visitors: shows sandbox isolation, simulated role switcher, and sandbox reset.
 * @module components/app/practice_banner
 * @remarks Data handled: simulated practice role choice only; no real agency data.
 * Access: renders only for server-verified practice sessions.
 */
import {useState} from 'react';
import {api, canOpen, errText, loadMe, S} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {toast} from 'sonner';
import {
  PRACTICE_ROLE_LABELS,
  PRACTICE_SANDBOX_ROLES,
  type PracticeSandboxRole,
  type PracticeWorkspace,
} from '../../../shared/practice.js';

export function PracticeSandboxBanner({
  route,
  go,
}: {
  route: string;
  go: (to: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!S.me?.practice) return null;

  const activeRole: PracticeSandboxRole = S.me.practiceRole ?? 'qc_reviewer';
  const roles = S.me.practiceRoles ?? [...PRACTICE_SANDBOX_ROLES];

  async function switchRole(nextRole: PracticeSandboxRole) {
    if (busy || nextRole === activeRole) return;
    setBusy(true);
    try {
      await api<PracticeWorkspace>('PUT', '/api/practice/role', {
        role: nextRole,
      });
      await loadMe();
      window.dispatchEvent(new Event('qc:notes'));
      const seg = route.replace(/^\//, '').split('/')[0] ?? '';
      if (seg && !canOpen(seg)) go('/');
      else go(route || '/');
      toast.success(
        `Switched role perspective to ${PRACTICE_ROLE_LABELS[nextRole]}.`,
      );
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function resetSandbox() {
    if (busy) return;
    setBusy(true);
    try {
      await api<PracticeWorkspace>('POST', '/api/practice/reset', {});
      await loadMe();
      window.dispatchEvent(new Event('qc:notes'));
      toast.success('Practice agency reset to fresh example cases.');
      go(route || '/');
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      role="region"
      aria-label="Practice sandbox"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          Practice agency
        </span>
        <span className="text-muted-foreground">
          Isolated sandbox data · External filings and outbound sends are blocked
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor="practice-role-select"
          className="text-xs font-semibold text-muted-foreground"
        >
          Role
        </label>
        <select
          id="practice-role-select"
          aria-label="Simulated role perspective"
          disabled={busy}
          value={activeRole}
          onChange={e => void switchRole(e.target.value as PracticeSandboxRole)}
          className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
        >
          {roles.map(role => (
            <option key={role} value={role}>
              {PRACTICE_ROLE_LABELS[role]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => void resetSandbox()}
        >
          Reset sandbox
        </Button>
      </div>
    </section>
  );
}
