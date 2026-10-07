import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { daysLeft, DUE_SOON_DAYS } from "@/lib/api";

type Tone = "ok" | "warn" | "bad" | "info" | "neutral";
const tones: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", info: "bg-info-soft text-info", neutral: "bg-secondary text-muted-foreground",
};
export const Chip = ({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) => (
  <span className={cn("inline-flex items-center rounded-sm px-1.5 py-0.5 text-xs font-medium whitespace-nowrap", tones[tone], className)}>{children}</span>
);
export const RiskChip = ({ band }: { band: string }) => <Chip tone={band === "high" ? "bad" : band === "medium" ? "warn" : "ok"}>{band}</Chip>;
export const DueChip = ({ due, stage }: { due: string; stage: number }) => {
  if (stage >= 5) return <Chip tone="ok">Done</Chip>;
  const d = daysLeft(due);
  return <Chip tone={d < 0 ? "bad" : d <= DUE_SOON_DAYS ? "warn" : "neutral"}>{d < 0 ? `${Math.abs(d)} days over` : `${d} days left`}</Chip>;
};

export const PageHead = ({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b pb-4">
    <div className="min-w-0 max-w-3xl">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);

export const Panel = ({ title, hint, children, className, actions }: { title?: string; hint?: ReactNode; children: ReactNode; className?: string; actions?: ReactNode }) => (
  <section className={cn("rounded-md border bg-card", className)}>
    {(title || actions) && (
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div><h3 className="text-sm font-semibold">{title}</h3>{hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}</div>{actions}
      </header>
    )}
    <div className="p-4">{children}</div>
  </section>
);

export const Stat = ({ label, value, tone, note }: { label: string; value: ReactNode; tone?: Tone; note?: string }) => (
  <div className="rounded-md border bg-card px-4 py-3">
    <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
    <div className={cn("serif mt-1 text-3xl", tone && tones[tone].split(" ")[1])}>{value}</div>
    {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
  </div>
);

export const Banner = ({ tone = "info", children }: { tone?: Tone; children: ReactNode }) => (
  <div role={tone === "bad" ? "alert" : undefined} className={cn("mb-4 rounded-md border-l-4 px-3 py-2 text-sm", tone === "warn" ? "border-warn bg-warn-soft" : tone === "bad" ? "border-bad bg-bad-soft" : tone === "ok" ? "border-ok bg-ok-soft" : "border-info bg-info-soft")}>{children}</div>
);

export const Bar = ({ pct, tone = "primary" }: { pct: number; tone?: "primary" | "warn" | "bad" }) => (
  <div className="h-2 w-full overflow-hidden rounded-sm bg-secondary"><div className={cn("h-full", tone === "bad" ? "bg-bad" : tone === "warn" ? "bg-warn" : "bg-primary")} style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
);

export const Loading = () => <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
export const ErrorBox = ({ e }: { e: { status?: number; message: string } }) => (
  <Panel><h2 className="text-lg font-semibold">{e.status === 403 ? "Not permitted" : "Something went wrong"}</h2><p className="text-sm text-muted-foreground">{e.message}</p></Panel>
);
export const Empty = ({ children }: { children: ReactNode }) => <div className="px-2 py-6 text-center text-sm text-muted-foreground">{children}</div>;
