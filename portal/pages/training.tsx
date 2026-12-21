// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Error-pattern view: error elements ranked by dollars with the corrective actions that cover each, flagging gaps.
 * @see X-17.5
 * @module pages/training
 * @remarks
 * Data handled: Aggregate error figures and corrective-action titles; the signed-in person's own training certificates (module, score, dates).
 * Access: Any signed-in user can open it as a tab of Training; error figures need analytics:read:state, :office or :unit.
 */
import { S, hasAny, money, fmtD, type Analytics } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import {
  Panel,
  Stat,
  Loading,
  ErrorBox,
  Empty,
  Chip,
  Bar,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableCaption,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Certificate {
  serial: string;
  moduleCode: string;
  moduleTitle: string;
  issuedOn: string;
  expiresOn?: string | null;
  status: string;
  expired?: boolean;
}

/** Error patterns and the training that answers them. Rank is by error dollars, and no trend is shown because results carry no time series yet. */
export default function Training({ go }: { go: (t: string) => void }) {
  const an = useApi<Analytics>(
    hasAny(
      "analytics:read:state",
      "analytics:read:office",
      "analytics:read:unit",
    )
      ? "/api/analytics"
      : null,
  );
  const ca = useApi<
    {
      id: string;
      title: string;
      element?: string | number | null;
      status: string;
    }[]
  >("/api/corrective-actions");
  const certs = useApi<Certificate[]>("/api/training/certificates/mine");
  if (an.loading || ca.loading) return <Loading />;
  if (ca.error) return <ErrorBox e={ca.error} />;
  const elems = an.data
    ? Object.entries(an.data.byElem).sort((x, y) => y[1].dollars - x[1].dollars)
    : [];
  const total = elems.reduce((s, [, v]) => s + v.dollars, 0) || 1;
  const actions = ca.data ?? [];
  const covered = (e: string) =>
    actions.filter((a) => String(a.element ?? "") === e);
  return (
    <>
      <p className="mb-4 max-w-3xl">
        Each error element ranked by dollars found, with the corrective actions
        that cover it. An element with no action has a gap.
      </p>
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="Reviews with errors" value={an.data?.errors ?? "—"} />
        <Stat
          label="Error dollars"
          value={an.data ? money(an.data.errorDollars) : "—"}
        />
        <Stat label="Elements with errors" value={elems.length} />
        <Stat
          label="Elements with no action"
          value={elems.filter(([e]) => !covered(e).length).length}
          tone="warn"
        />
      </div>
      <Panel title="Error patterns" className="mb-4 overflow-x-auto p-0">
        {!an.data ? (
          <Empty>Your role does not include results.</Empty>
        ) : elems.length === 0 ? (
          <Empty>No results have been sent to the Federal office yet.</Empty>
        ) : (
          <Table>
            <TableCaption className="sr-only">
              Error elements ranked by dollars with planned corrective actions
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Element</TableHead>
                <TableHead className="text-right">Findings</TableHead>
                <TableHead>Share of dollars</TableHead>
                <TableHead>Rank by dollars</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {elems.map(([e, v], i) => (
                <TableRow key={e}>
                  <TableCell>
                    {e} {S.ref!.ELNAME[e] ?? ""}
                  </TableCell>
                  <TableCell className="text-right">{v.n}</TableCell>
                  <TableCell className="w-48">
                    <Bar pct={(100 * v.dollars) / total} />
                    <span className="text-xs text-muted-foreground">
                      {money(v.dollars)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <Chip tone={i < 2 ? "bad" : i < 4 ? "warn" : "neutral"}>
                      #{i + 1}
                    </Chip>
                  </TableCell>
                  <TableCell>
                    {covered(e).length ? (
                      <Chip tone="ok">{covered(e).length} planned</Chip>
                    ) : (
                      <Chip tone="warn">No plan</Chip>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Panel
        title="Corrective actions and training"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("/corrective-actions")}
          >
            Manage
          </Button>
        }
      >
        {actions.length === 0 ? (
          <Empty>
            No corrective actions or training are planned yet. Select Manage to
            add one.
          </Empty>
        ) : (
          <ul className="divide-y">
            {actions.map((a) => (
              <li
                key={a.id}
                className="flex justify-between gap-3 py-2 text-sm"
              >
                <span>
                  {a.title}
                  {a.element && (
                    <span className="text-muted-foreground">
                      {" "}
                      · element {a.element}
                    </span>
                  )}
                </span>
                <Chip>
                  {(
                    {
                      draft: "Draft",
                      submitted: "Waiting",
                      approved: "Approved",
                      in_progress: "In progress",
                      closed: "Closed",
                      withdrawn: "Withdrawn",
                    } as Record<string, string>
                  )[a.status] ?? a.status}
                </Chip>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel
        title="My training certificates"
        hint="A pass with a time limit gives a certificate. You get a reminder before it runs out."
        className="mt-4 overflow-x-auto"
      >
        {certs.loading ? (
          <Loading />
        ) : certs.error ? (
          <ErrorBox e={certs.error} />
        ) : !certs.data?.length ? (
          <Empty>You have no training certificates yet.</Empty>
        ) : (
          <Table aria-label="My training certificates">
            <TableHeader>
              <TableRow>
                <TableHead>Module</TableHead>
                <TableHead>Certificate number</TableHead>
                <TableHead>Issued</TableHead>
                <TableHead>Runs out</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {certs.data.map((c) => (
                <TableRow key={c.serial}>
                  <TableHead scope="row">
                    {c.moduleCode} {c.moduleTitle}
                  </TableHead>
                  <TableCell>{c.serial}</TableCell>
                  <TableCell>{c.issuedOn ? fmtD(c.issuedOn) : ""}</TableCell>
                  <TableCell>
                    {c.expiresOn ? fmtD(c.expiresOn) : "Does not run out"}
                  </TableCell>
                  <TableCell>
                    {c.status === "superseded" ? (
                      <>
                        <Chip tone="neutral">Replaced</Chip> A newer one is in
                        use.
                      </>
                    ) : c.expired ? (
                      <>
                        <Chip tone="bad">Ran out</Chip> Take the module again.
                      </>
                    ) : (
                      <Chip tone="ok">Good</Chip>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
