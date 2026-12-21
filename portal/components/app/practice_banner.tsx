// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Compact utility bar for practice visitors: shows sandbox isolation, simulated role switcher, and sandbox reset.
 * @module components/app/practice_banner
 * @remarks Data handled: simulated practice role choice only; no real agency data.
 * Access: renders only for server-verified practice sessions.
 */
import { useState } from "react";
import { api, canOpen, errText, loadMe, S } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PickField } from "@/components/app/form";
import { toast } from "sonner";
import {
  PRACTICE_ROLE_LABELS,
  PRACTICE_SANDBOX_ROLES,
  type PracticeSandboxRole,
  type PracticeWorkspace,
} from "../../../shared/practice.js";

export function PracticeSandboxBanner({
  route,
  go,
}: {
  route: string;
  go: (to: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  if (!S.me?.practice) return null;

  const activeRole: PracticeSandboxRole = S.me.practiceRole ?? "qc_reviewer";
  const roles = S.me.practiceRoles ?? [...PRACTICE_SANDBOX_ROLES];

  async function switchRole(nextRole: PracticeSandboxRole) {
    if (busy || nextRole === activeRole) return;
    setBusy(true);
    try {
      await api<PracticeWorkspace>("PUT", "/api/practice/role", {
        role: nextRole,
      });
      await loadMe();
      window.dispatchEvent(new Event("qc:notes"));
      const seg = route.replace(/^\//, "").split("/")[0] ?? "";
      if (seg && !canOpen(seg)) go("/");
      else go(route || "/");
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
      await api<PracticeWorkspace>("POST", "/api/practice/reset", {});
      toast.success("Practice agency reset to fresh example cases.");
      window.location.reload();
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Practice sandbox"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
          Practice agency
        </span>
        <span className="text-muted-foreground">
          Isolated sandbox data · External filings and outbound sends are
          blocked
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PickField
          id="practice-role-select"
          label="Simulated role perspective"
          className="w-48"
          placeholder={null}
          disabled={busy}
          value={activeRole}
          onChange={(v) => void switchRole(v as PracticeSandboxRole)}
          options={roles.map((role) => ({
            value: role,
            label: PRACTICE_ROLE_LABELS[role],
          }))}
        />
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
