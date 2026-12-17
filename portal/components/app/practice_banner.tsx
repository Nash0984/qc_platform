// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Persistent banner for practice visitors showing sandbox isolation, simulated role switcher, and reset controls.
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
  const seeded = !!S.me.practiceSandboxSeeded;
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
        `Switched practice perspective to ${PRACTICE_ROLE_LABELS[nextRole]}.`,
      );
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function seedOrReset() {
    if (busy) return;
    setBusy(true);
    try {
      const endpoint = seeded ? '/api/practice/reset' : '/api/practice/start';
      await api<PracticeWorkspace>('POST', endpoint, {});
      await loadMe();
      window.dispatchEvent(new Event('qc:notes'));
      toast.success(
        seeded
          ? 'Practice sandbox reset to fresh example cases.'
          : 'Loaded isolated example cases into your practice sandbox.',
      );
      go(route || '/cases');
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
      className="mb-5 rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
              Practice sandbox
            </span>
            <span className="font-medium text-foreground">
              Isolated practice data only — real agency records and external
              filings, notices, and emails are blocked.
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="practice-role-select"
            className="text-xs font-semibold text-muted-foreground"
          >
            Perspective
          </label>
          <select
            id="practice-role-select"
            aria-label="Simulated role perspective"
            disabled={busy}
            value={activeRole}
            onChange={e => void switchRole(e.target.value as PracticeSandboxRole)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-sm text-foreground"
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
            onClick={() => void seedOrReset()}
          >
            {seeded ? 'Reset sandbox' : 'Load example cases'}
          </Button>
          {route !== '/practice' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => go('/practice')}
            >
              Practice guide
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
