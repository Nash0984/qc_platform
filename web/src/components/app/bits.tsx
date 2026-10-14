// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared display pieces: status chips, due-date chip, page heading, panel, statistic tile, banner, progress bar, and loading, error and empty states.
 * @module components/app/bits
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - shows whatever values the calling page passes in.
 * Access: none - presentation only.
 */
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TableLabel } from "@/components/ui/table";
import { daysLeft, DUE_SOON_DAYS, marks } from "@/lib/api";

type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const tones: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok border border-ok", warn: "bg-warn-soft text-warn border border-warn", bad: "bg-bad-soft text-bad border border-bad", info: "bg-info-soft text-info border border-info", neutral: "bg-secondary text-foreground border border-input",
};
export const Chip = ({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("usa-tag text-sm font-bold whitespace-nowrap", tones[tone], className)}>{children}</span>
);
export const DueChip = ({ due, stage }: { due: string; stage: number }) => {
  if (stage >= marks().cleared) return <Chip tone="ok">Done</Chip>;
  const d = daysLeft(due);
  return <Chip tone={d < 0 ? "bad" : d <= DUE_SOON_DAYS ? "warn" : "neutral"}>{d < 0 ? `${Math.abs(d)} days late` : `${d} days left`}</Chip>;
};

export const PageHead = ({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b pb-4">
    <div className="min-w-0 max-w-3xl">
      <h1 className="text-3xl font-bold">{title}</h1>
      {sub && <p className="mt-1 text-base text-muted-foreground">{sub}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Panel = ({ title, hint, children, className, actions }: { title?: string; hint?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode }) => (
  <section className={cn("border-2 border-border bg-card", className)}>
    {(title || actions) && (
      <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-border px-4 py-3">
        <div><h2 className="text-xl font-bold">{title}</h2>{hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}</div>{actions}
      </header>
    )}
    <TableLabel.Provider value={title}><div className="p-4">{children}</div></TableLabel.Provider>
  </section>
);

const statTop: Record<Tone, string> = { ok: "border-ok", warn: "border-warn", bad: "border-bad", info: "border-info", neutral: "border-primary" };
export const Stat = ({ label, value, tone, note }: { label: string; value: ReactNode; tone?: Tone; note?: string }) => (
  <div className={cn("min-w-0 border-t-4 bg-secondary px-4 py-3", statTop[tone ?? "neutral"])}>
    <div className="text-sm text-muted-foreground">{label}</div>
    <div className="mt-1 break-words text-3xl font-bold">{value}</div>
    {note && <div className="mt-0.5 text-sm text-muted-foreground">{note}</div>}
  </div>
);

const alertKind: Record<Tone, string> = { ok: "success", warn: "warning", bad: "error", info: "info", neutral: "info" };
/** U.S. Web Design System alert. Errors are announced at once; the others are read in their place. */
export const Banner = ({ tone = "info", children }: { tone?: Tone; children: ReactNode }) => (
  <div role={tone === "bad" ? "alert" : undefined} className={cn("usa-alert mb-4", `usa-alert--${alertKind[tone]}`)}><div className="usa-alert__body"><div className="usa-alert__text">{children}</div></div></div>
);

export const Bar = ({ pct, tone = "primary" }: { pct: number; tone?: "primary" | "warn" | "bad" }) => (
  <div className="h-2 w-full overflow-hidden rounded-sm bg-secondary"><div className={cn("h-full", tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-primary")} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
);

export const Loading = () => <div role="status" className="p-6 text-base text-muted-foreground">Loading…</div>;
export const ErrorBox = ({ e }: { e: { status?: number; message: string } }) => (
  <div role="alert" className="usa-alert usa-alert--error"><div className="usa-alert__body"><h1 className="usa-alert__heading">{e.status === 403 ? "You do not have access to this page" : "This page did not load"}</h1><p className="usa-alert__text">{e.message}{e.status === 403 ? " Ask a supervisor if you need access." : " Try again. If it keeps happening, tell your supervisor."}</p></div></div>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="px-2 py-6 text-center text-base text-muted-foreground">{children}</div>;
