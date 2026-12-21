// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QC summary: counts of in-progress, awaiting-review, late and cleared cases, flagged cases, error concentration by element, team workload, and the FNA error element list.
 * @module pages/qc_dashboard
 * @see QC Policy Memo 16-02
 * @see FNS-380-1 item 12
 * @remarks
 * Data handled: Household head names and review numbers; aggregate error dollars; reviewer workload counts only.
 * Access: A case read permission to open it. The error section needs analytics:read:state, :office or :unit, and team workload needs coaching:read:unit.
 */
import {
  S,
  has,
  hasAny,
  money,
  fmtD,
  isOpen,
  isLate,
  marks,
  type Analytics,
  type Case,
} from "@/lib/api";
import { useApi } from "@/lib/hooks";
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  DueChip,
  Empty,
  Banner,
  Disclosure,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** QC summary: every number is counted from the cases and results the API returns. */
export default function QcDashboard({ go }: { go: (t: string) => void }) {
  const cs = useApi<Case[]>("/api/cases");
  const an = useApi<Analytics>(
    hasAny(
      "analytics:read:state",
      "analytics:read:office",
      "analytics:read:unit",
    )
      ? "/api/analytics"
      : null,
  );
  const co = useApi<
    {
      id: string;
      name: string;
      cases: number;
      submitted: number;
      returned: number;
    }[]
  >(has("coaching:read:unit") ? "/api/coaching" : null);
  if (cs.loading) return <Loading />;
  if (cs.error) return <ErrorBox e={cs.error} />;
  const all = cs.data ?? [],
    open = all.filter(isOpen);
  const late = open.filter(isLate);
  const pending = open.filter((c) => c.stage === marks().supervisory_review),
    done = all.filter((c) => c.stage >= marks().cleared);
  const flagged = [...new Map([...late].map((c) => [c.id, c])).values()]
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, 8);
  const els = S.ref!.ELEMS.flatMap((g) => g[1]);
  const elems = an.data
    ? Object.entries(an.data.byElem).sort((x, y) => y[1].dollars - x[1].dollars)
    : [];
  return (
    <>
      <PageHead
        featured
        title="QC summary"
        sub="Check review progress, approaching deadlines, and where errors are occurring."
      />
      <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="In progress" value={open.length - pending.length} />
        <Stat
          label="Awaiting review"
          value={pending.length}
          tone={pending.length ? "info" : undefined}
        />
        <Stat
          label={`Past the ${S.ref!.dispositionDays}-day limit`}
          value={late.length}
          tone={late.length ? "bad" : undefined}
        />
        <Stat label="Cleared or sent" value={done.length} tone="ok" />
      </div>
      {late.length === 0 && (
        <Banner tone="ok">No open case is past its limit.</Banner>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Late cases" hint="Past the limit, soonest due first.">
          {flagged.length === 0 ? (
            <Empty>No open case is past its limit.</Empty>
          ) : (
            <ul className="divide-y">
              {flagged.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <a
                      className="usa-link font-bold"
                      href={`#/case/${c.id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        go(`/case/${c.id}`);
                      }}
                    >
                      {c.head}
                    </a>
                    <span className="block text-sm text-muted-foreground">
                      Review {c.reviewNo} · {c.stageName} · due {fmtD(c.due)}
                    </span>
                  </span>
                  <DueChip due={c.due} stage={c.stage} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel
          title="Where errors concentrate"
          hint={
            an.data?.postTransmissionOnly
              ? "Only reviews sent to the Federal office. Dollars are the error amount found."
              : "Dollars are the error amount found."
          }
        >
          {!an.data ? (
            <Empty>Your role does not include results.</Empty>
          ) : elems.length === 0 ? (
            <Empty>No results have been sent to the Federal office yet.</Empty>
          ) : (
            <ul className="space-y-2">
              {elems.slice(0, 6).map(([e, v]) => (
                <li key={e} className="flex justify-between text-sm">
                  <span>
                    {e} {S.ref!.ELNAME[e] ?? ""}
                  </span>
                  <span className="text-muted-foreground">
                    {v.n} · {money(v.dollars)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        {co.data && (
          <Panel
            title="Team workload"
            hint="Assigned, submitted and returned for rework. No reviewer error counts (QC Policy Memo 16-02)."
          >
            <Table aria-label="Team workload">
              <TableHeader>
                <TableRow>
                  <TableHead>Reviewer</TableHead>
                  <TableHead className="text-right">Assigned</TableHead>
                  <TableHead className="text-right">Submitted</TableHead>
                  <TableHead className="text-right">
                    Returned for rework
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {co.data.map((r) => (
                  <TableRow key={r.id}>
                    <TableHead scope="row" className="font-normal">
                      {r.name}
                    </TableHead>
                    <TableCell className="text-right">{r.cases}</TableCell>
                    <TableCell className="text-right">{r.submitted}</TableCell>
                    <TableCell
                      className={
                        r.returned ? "text-right text-warn" : "text-right"
                      }
                    >
                      {r.returned}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        )}
        <Panel
          title="Error elements (FNS-380-1 item 12)"
          hint="The element codes reviewers use on form FNS-380-1, item 12."
        >
          <Disclosure summary={`Show all ${els.length} element codes`}>
            <ul className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {els.map((e) => (
                <li key={e[0]}>
                  <span className="mr-2 text-muted-foreground">{e[0]}</span>
                  {e[1]}
                </li>
              ))}
            </ul>
          </Disclosure>
        </Panel>
      </div>
    </>
  );
}
