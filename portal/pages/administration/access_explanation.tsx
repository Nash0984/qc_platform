// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Explains the configured agency roles and access rules.
 * @module pages/administration/access_explanation
 * @remarks Data handled: signed-in account and agency access information.
 * Access: server-authorized pages; audit verification additionally requires audit:verify.
 */
import {
  Chip,
  Disclosure,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { roleName } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import type { HowItWorks } from "./access_types";

/** The agency's current name in running text. Citation titles ("FNS Handbook 310", "FNS-380") keep the printed name. */
const fna = (t: string) => t.replace(/\bFNS\b(?![- ]?(Handbook|\d))/g, "FNA");

/** Only public sources (regulations, handbooks, federal memos, standards) are shown beside a duty. Design notes and job postings stay in the design docs. */
const PUBLIC =
  /CFR|U\.S\.C|Handbook|\bFN[AS]\b|Public Law|NIST|OMB|Policy Memo|\bFR\b/;

const NOTE = /design choice|\(design\)|^design$|sidecar|graham|spec X-/i;

const publicSource = (s: string) =>
  !NOTE.test(s)
    ? PUBLIC.test(s)
      ? s
      : ""
    : s
        .split(/;\s*|\.\s+(?=[A-Z0-9])/)
        .filter((x) => PUBLIC.test(x) && !NOTE.test(x))
        .join("; ");

export function How() {
  const { data, error, loading } = useApi<HowItWorks>("/api/how-it-works");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const h = data!;
  const name = (k: string) =>
    h.roles[k]?.label && h.roles[k].label !== k
      ? h.roles[k].label
      : roleName(k);
  const conflicts = (k: string) =>
    h.exclusions
      .filter((e) => e.includes(k))
      .map((e: string[]) => name(e[0] === k ? e[1] : e[0]));
  const params = Object.values(h.params);
  const unchecked = params.filter((p) => !p.verified).length;
  return (
    <>
      <PageHead
        title="How it works"
        sub="Who decides what, and the public rule behind each duty. Your agency can rename roles, change duties and change who decides what without a software update. USDA's Food and Nutrition Administration (FNA, formerly FNS) is the Federal agency."
      />
      <Panel title="Decisions a person must make" className="mb-4">
        <Table aria-label="Decisions a person must make">
          <TableHeader>
            <TableRow>
              <TableHead>Decision point</TableHead>
              <TableHead>Decision</TableHead>
              <TableHead>Who decides</TableHead>
              <TableHead>Sign in again first</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {h.gates.map((g) => (
              <TableRow key={g.id}>
                <TableCell>{fna(g.name)}</TableCell>
                <TableCell>{fna(g.decides)}</TableCell>
                <TableCell>{name(g.requiredRole)}</TableCell>
                <TableCell>{g.stepUp ? "Yes" : "No"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className="mt-3 text-sm text-muted-foreground">
          "Sign in again first" means the person confirms with their second
          sign-in step just before deciding.
        </p>
      </Panel>
      <Panel
        title="Jobs one person cannot combine"
        hint="Each role card below also lists the roles that person cannot hold at the same time."
        className="mb-4"
      >
        <ul className="usa-list">
          {h.sod.map((s) => (
            <li key={s.id}>{fna(s.text)}</li>
          ))}
        </ul>
      </Panel>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        {Object.entries(h.roles).map(([k, r]) => (
          <Panel
            key={k}
            title={name(k)}
            actions={
              <div className="flex flex-wrap gap-1">
                {r.kind === "service" && (
                  <Chip tone="warn">System account</Chip>
                )}
                {r.postTransmissionOnly && (
                  <Chip tone="info">After sending to the Federal office</Chip>
                )}
                {r.readOnly && <Chip>View only</Chip>}
              </div>
            }
          >
            {r.postTransmissionOnly && (
              <p className="mb-2 text-sm">
                Sees results only after they are sent to the Federal office.
              </p>
            )}
            <ul className="mb-3 list-disc space-y-1 wrap-break-word pl-5">
              {r.duties.map((d) => (
                <li key={d.text}>
                  {fna(d.text)}
                  {publicSource(d.source) && (
                    <span className="text-sm text-muted-foreground">
                      {" "}
                      ({publicSource(d.source)})
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {conflicts(k).length > 0 && (
              <p className="mb-3 text-sm">
                <b>Cannot also be:</b> {conflicts(k).join(", ")}
              </p>
            )}
            <Disclosure summary="Permission names (for administrators)">
              <div className="flex flex-wrap gap-1">
                {r.permissions.map((p) => (
                  <Chip key={p} className="mono">
                    {p}
                  </Chip>
                ))}
              </div>
            </Disclosure>
          </Panel>
        ))}
      </div>
      <Panel title="Benefit tables and error threshold">
        <p>
          {params.length} rule figures are in force today.{" "}
          {unchecked === 0
            ? "All are checked against their source."
            : `${unchecked} are not yet checked against their source.`}
        </p>
        <p className="mt-2">
          <a className="usa-link" href="#/rules">
            See every figure and its source in Rules and sources
          </a>
        </p>
      </Panel>
    </>
  );
}
