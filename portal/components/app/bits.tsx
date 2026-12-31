// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared display pieces: status chips, due-date chip, page heading, panel, statistic tile, banner, summary box, disclosure, progress bar, and loading, error and empty states.
 * @module components/app/bits
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - shows whatever values the calling page passes in.
 * Access: none - presentation only.
 */
import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { TableLabel } from "@/components/ui/table";
import { S, daysLeft, dueSoonDays, marks, pageTitle } from "@/lib/api";
import { daysText } from "@/lib/terms";

type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const tones: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok border border-ok",
  warn: "bg-warn-soft text-warn border border-warn",
  bad: "bg-bad-soft text-bad border border-bad",
  info: "bg-info-soft text-info border border-info",
  neutral: "bg-secondary text-foreground border border-input",
};
export const Chip = ({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) => (
  <span
    className={cn(
      "usa-tag text-sm font-bold whitespace-nowrap",
      tones[tone],
      className,
    )}
  >
    {children}
  </span>
);
export const DueChip = ({ due, stage }: { due: string; stage: number }) => {
  if (stage >= marks().cleared)
    return <Chip tone="ok">{S.ref?.stages?.[stage] ?? "Cleared"}</Chip>;
  const d = daysLeft(due);
  return (
    <Chip tone={d < 0 ? "bad" : d <= dueSoonDays() ? "warn" : "neutral"}>
      {daysText(d)}
    </Chip>
  );
};

export const PageHead = ({
  title,
  sub,
  actions,
  featured = false,
}: {
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
  featured?: boolean;
}) => {
  // The browser tab names the page with the same words as its heading, so each page has one name.
  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);
  return (
    <header
      className={cn(
        "workspace-page-head mb-5 flex flex-wrap items-end justify-between gap-4",
        featured && "is-featured",
      )}
    >
      <div className="min-w-0 max-w-3xl">
        <h1 className="font-bold">{title}</h1>
        {sub && (
          <p
            className={cn(
              "workspace-page-subtitle mt-1.5 text-base",
              !featured && "text-muted-foreground",
            )}
          >
            {sub}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      )}
    </header>
  );
};

export const Panel = ({
  title,
  hint,
  children,
  className,
  actions,
}: {
  title?: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
  actions?: ReactNode;
}) => (
  <section
    className={cn(
      "workspace-panel min-w-0 rounded-xl border border-border bg-card",
      className,
    )}
  >
    {(!!title || !!hint || !!actions) && (
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
        <div>
          {title && (
            <h2 className="text-lg font-bold tracking-tight">{title}</h2>
          )}
          {hint && (
            <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
          )}
        </div>
        {actions}
      </header>
    )}
    <TableLabel.Provider value={title}>
      <div className="p-4 sm:px-5">{children}</div>
    </TableLabel.Provider>
  </section>
);

const statTop: Record<Tone, string> = {
  ok: "border-t-ok",
  warn: "border-t-warn",
  bad: "border-t-bad",
  info: "border-t-info",
  neutral: "border-t-primary",
};
/** A case that opens when chosen: one button used by the home list, the board and the prevention list so they look and behave the same. `row` is a line in a list; `card` is a box on the board. */
export const CaseRow = ({
  onOpen,
  variant = "row",
  children,
}: {
  onOpen: () => void;
  variant?: "row" | "card";
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onOpen}
    className={cn(
      variant === "card"
        ? "block w-full rounded-md border border-border bg-card p-3 text-left shadow-xs hover:border-primary"
        : "flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-3 text-left hover:bg-accent/50",
    )}
  >
    {children}
  </button>
);
export const Stat = ({
  label,
  value,
  tone,
  note,
}: {
  label: string;
  value: ReactNode;
  tone?: Tone;
  note?: string;
}) => (
  <div
    className={cn(
      "workspace-stat min-w-0 rounded-lg border border-border border-t-4 bg-card px-4 py-3",
      statTop[tone ?? "neutral"],
    )}
  >
    <div className="text-sm font-medium text-muted-foreground">{label}</div>
    <div className="workspace-stat-value mt-1 wrap-break-word text-3xl font-bold">
      {value}
    </div>
    {note && <div className="mt-0.5 text-sm text-muted-foreground">{note}</div>}
  </div>
);

const alertKind: Record<Tone, string> = {
  ok: "success",
  warn: "warning",
  bad: "error",
  info: "info",
  neutral: "info",
};
/** U.S. Web Design System alert. Errors are announced at once; the others are read in their place. `heading` adds a bold title line; `actions` adds buttons under the text; `slim` is the one-line form with a smaller icon; `className` sets the spacing around it (the default is a 1rem gap below). */
export const Banner = ({
  tone = "info",
  heading,
  slim,
  className,
  actions,
  children,
}: {
  tone?: Tone;
  heading?: string;
  slim?: boolean;
  className?: string;
  /** Buttons or links shown under the text. */
  actions?: ReactNode;
  children: ReactNode;
}) => (
  <div
    role={tone === "bad" ? "alert" : undefined}
    className={cn(
      "usa-alert mb-4",
      `usa-alert--${alertKind[tone]}`,
      slim && "usa-alert--slim",
      className,
    )}
  >
    <div className="usa-alert__body">
      {heading && <h2 className="usa-alert__heading">{heading}</h2>}
      <div className="usa-alert__text">{children}</div>
      {actions}
    </div>
  </div>
);

/** U.S. Web Design System summary box: a short, standing note that stays visible, for rules a reader must keep in mind (for example "advice only"). Use a Banner for events, a SummaryBox for rules. */
export const SummaryBox = ({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) => (
  <section aria-label={title} className={cn("usa-summary-box mb-4", className)}>
    <div className="usa-summary-box__body">
      <h2 className="usa-summary-box__heading">{title}</h2>
      <div className="usa-summary-box__text">{children}</div>
    </div>
  </section>
);

/** A native details element in the U.S. Web Design System accordion look. Keyboard and screen reader support come from the browser, so no script is needed. The summary is at least 44px tall. */
export const Disclosure = ({
  summary,
  children,
  className,
}: {
  summary: string;
  children: ReactNode;
  className?: string;
}) => (
  <details className={cn("group border-t border-border", className)}>
    <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-base font-bold text-primary underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
      <span
        aria-hidden
        className="inline-block transition-transform group-open:rotate-90"
      >
        ▸
      </span>
      {summary}
    </summary>
    <div className="pb-3 pl-5">{children}</div>
  </details>
);

export const Bar = ({
  pct,
  tone = "primary",
}: {
  pct: number;
  tone?: "primary" | "warn" | "bad";
}) => (
  <div className="h-2 w-full overflow-hidden rounded-sm bg-secondary">
    <div
      className={cn(
        "h-full",
        tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-primary",
      )}
      style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
    />
  </div>
);

export const Loading = () => (
  <div role="status" aria-label="Loading content" className="space-y-4 p-6">
    <div className="h-7 w-56 animate-pulse rounded bg-muted" />
    <div className="h-4 w-80 max-w-full animate-pulse rounded bg-muted" />
    <div className="grid gap-4 pt-2 sm:grid-cols-2 lg:grid-cols-3">
      <div className="h-28 animate-pulse rounded-lg border border-border bg-card" />
      <div className="h-28 animate-pulse rounded-lg border border-border bg-card" />
      <div className="h-28 animate-pulse rounded-lg border border-border bg-card" />
    </div>
    <span className="sr-only">Loading</span>
  </div>
);
export const ErrorBox = ({
  e,
  what = "page",
  retry,
}: {
  e: { status?: number; message: string };
  /** The part that failed: "page" for a whole screen, "section" for one panel. */
  what?: "page" | "section";
  /** Loads the part again. Without it, Try again reloads the page. */
  retry?: () => void;
}) => (
  <Banner
    tone="bad"
    className="mb-0"
    heading={
      e.status === 403
        ? `You do not have access to this ${what}`
        : `This ${what} did not load`
    }
    actions={
      e.status !== 403 && (
        <Button
          type="button"
          variant="outline"
          className="mt-2"
          onClick={() => (retry ? retry() : location.reload())}
        >
          Try again
        </Button>
      )
    }
  >
    {e.message}
    {e.status === 403
      ? " Ask a supervisor if you need access."
      : " Select Try again. If it keeps happening, tell your supervisor."}
  </Banner>
);
export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="px-2 py-6 text-center text-muted-foreground">{children}</div>
);
