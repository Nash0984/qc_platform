// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Owner workflow entry points for the Home page.
 * @module components/app/owner_workspace
 * @remarks
 * Data handled: pending privileged-role and access-change counts only.
 * Access: rendered in the software-owner workspace; navigation does not grant permissions, and approval rules remain server-enforced.
 */
import {
  Activity,
  ArrowRight,
  KeyRound,
  LockKeyhole,
  ShieldAlert,
} from "lucide-react";
import { Banner, Chip } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { soloApprovalLabel } from "@/lib/solo_approval";

export interface OwnerWorkspaceProps {
  soloApproval: boolean;
  /** The environment the agency runs in (`production`, `training` or test); the training environment is the hosted demonstration. */
  environment?: string;
  status: "loading" | "ready" | "error";
  pendingRoleRequests?: number;
  pendingAccessChanges?: number;
  onNavigate: (path: string) => void;
}

export function OwnerWorkspace({
  soloApproval,
  environment,
  status,
  pendingRoleRequests,
  pendingAccessChanges,
  onNavigate,
}: OwnerWorkspaceProps) {
  const approval = soloApprovalLabel(soloApproval, environment);
  const statusMessage =
    status === "loading"
      ? "Checking pending owner work…"
      : status === "error"
        ? "Pending work could not be checked. Counts are not available."
        : (pendingRoleRequests ?? 0) + (pendingAccessChanges ?? 0) === 0
          ? "No privileged-role requests or access changes are pending."
          : soloApproval
            ? "Pending owner work needs attention."
            : "Pending work is available to review. Independent approval applies where required.";

  const countLabel = (count: number | undefined, label: string) => {
    if (status === "loading") return "Checking";
    if (status === "error") return "Not checked";
    const value = count ?? 0;
    return `${value} ${label}${value === 1 ? "" : "s"}`;
  };

  const entries = [
    {
      path: "/security-notices",
      title: "Privileged roles and security notices",
      description:
        "Review privileged-role requests and security notices that need owner attention.",
      count: countLabel(pendingRoleRequests, "request"),
      icon: ShieldAlert,
    },
    {
      path: "/access",
      title: "Access changes and approvals",
      description: "Review access changes and the approvals required for them.",
      count: countLabel(pendingAccessChanges, "change"),
      icon: KeyRound,
    },
    {
      path: "/ops",
      title: "System health",
      description:
        "Check the platform’s operational status and current health information.",
      count: null,
      icon: Activity,
    },
    {
      path: "/account",
      title: "Owner sign-in security",
      description:
        "Review the security settings for your owner account and sign-in.",
      count: null,
      icon: LockKeyhole,
    },
  ];

  return (
    <section
      aria-labelledby="owner-workspace-title"
      className="mb-6 border-2 border-border bg-card"
    >
      <header className="border-b-2 border-border px-4 py-4 sm:px-5">
        <p className="mb-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Software owner
        </p>
        <h2 id="owner-workspace-title" className="text-2xl font-bold">
          Owner workspace
        </h2>
        <p className="mb-0 mt-1 max-w-3xl text-sm text-muted-foreground">
          Continue platform oversight and account-security work from one place.
        </p>
      </header>

      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(17rem,0.72fr)]">
        <div className="min-w-0">
          <Banner
            tone={
              status === "error"
                ? "bad"
                : status === "ready" &&
                    (pendingRoleRequests ?? 0) + (pendingAccessChanges ?? 0) ===
                      0
                  ? "ok"
                  : status === "loading"
                    ? "info"
                    : "warn"
            }
            role={status === "error" ? "alert" : "status"}
            aria-live={status === "error" ? "assertive" : "polite"}
          >
            {statusMessage}
          </Banner>

          <ul className="grid list-none gap-3 p-0 sm:grid-cols-2">
            {entries.map(({ path, title, description, count, icon: Icon }) => (
              <li key={path} className="min-w-0">
                <Button
                  type="button"
                  variant="plain"
                  size="none"
                  onClick={() => onNavigate(path)}
                  className="group flex min-h-full w-full flex-col border-2 border-border bg-background p-4 text-left transition-colors hover:border-primary hover:bg-accent/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  aria-label={`${title}${count ? `, ${count}` : ""}`}
                >
                  <span className="mb-4 flex w-full items-center justify-between gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center border border-border bg-secondary text-primary">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    {count && (
                      <Chip
                        tone={
                          status === "ready" &&
                          ((path === "/security-notices"
                            ? pendingRoleRequests
                            : pendingAccessChanges) ?? 0) > 0
                            ? "warn"
                            : "neutral"
                        }
                      >
                        {count}
                      </Chip>
                    )}
                  </span>
                  <span className="text-lg font-bold text-foreground">
                    {title}
                  </span>
                  <span className="mb-4 mt-1 flex-1 text-sm text-muted-foreground">
                    {description}
                  </span>
                  <span className="inline-flex min-h-11 items-center gap-2 font-bold text-primary underline-offset-2 group-hover:underline">
                    Open
                    <ArrowRight size={16} aria-hidden="true" />
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        </div>

        <aside
          aria-labelledby="owner-approval-mode"
          className="border-l-4 border-primary bg-secondary px-4 py-4 sm:px-5"
        >
          <p className="mb-1 text-sm font-bold uppercase tracking-wide text-muted-foreground">
            Approval mode
          </p>
          <h3 id="owner-approval-mode" className="text-lg font-bold">
            {approval.heading}
          </h3>
          <p className="mb-0 mt-2 text-sm leading-6 text-foreground">
            {approval.body}
          </p>
        </aside>
      </div>
    </section>
  );
}
