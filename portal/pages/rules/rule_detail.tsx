// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Side panel listing every version of one rule across jurisdictions and dates, with its source, evidence tier, quote hash status and lint problems.
 * @module pages/rules/rule_detail
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - rule configuration only.
 * Access: Viewing is open; the Propose buttons need param:propose.
 */
import { useApi } from "@/lib/hooks";
import { Banner, Chip, ErrorBox, Loading } from "@/components/app/bits";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { fmtD, has } from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  HASH,
  KIND_WORDS,
  STATUS_WORDS,
  approval,
  UNIT_WORDS,
  place,
  showValue,
  span,
} from "./rule_display";
import { ApprovalChip } from "./approval_chip";
import { personApproval } from "../../../server/rules/provenance";
import type { RuleVersion } from "./rule_display";

function Version({
  v,
  onPropose,
}: {
  v: RuleVersion;
  onPropose?: (mode: "revise" | "new", v: RuleVersion) => void;
}) {
  const h = HASH[v.hash];
  return (
    <section
      className="rounded-md border p-3"
      aria-label={`${place(v)} ${span(v.effective)}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{place(v)}</span>
        <span className="text-sm text-muted-foreground">
          {span(v.effective)}
        </span>
        {v.status !== "active" ? (
          <Chip>{STATUS_WORDS[v.status] ?? v.status}</Chip>
        ) : v.inForce ? (
          <Chip tone="ok">In force</Chip>
        ) : (
          <Chip>Not in force today</Chip>
        )}
        <ApprovalChip approver={v.source.verifiedBy} />
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {approval(v.source.verifiedBy).long}
      </p>

      <dl className="mt-3 grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
        <dt className="text-muted-foreground">
          {v.kind === "parameter" ? "Value" : "Computes"}
        </dt>
        <dd>
          {v.kind === "parameter" ? (
            <span className="mono break-all">{showValue(v.value, v.unit)}</span>
          ) : (
            <details>
              <summary className="cursor-pointer">
                {v.title ? `${v.title}. ` : ""}Show formula code
              </summary>
              <pre
                tabIndex={0}
                role="region"
                aria-label="Formula code"
                className="mono max-h-56 overflow-auto rounded-sm bg-secondary p-2 text-xs"
              >
                {JSON.stringify(v.expr, null, 2)}
              </pre>
            </details>
          )}
        </dd>
        <dt className="text-muted-foreground">Unit</dt>
        <dd>{UNIT_WORDS[v.unit] ?? v.unit}</dd>
        <dt className="text-muted-foreground">Type</dt>
        <dd>{KIND_WORDS[v.kind] ?? v.kind}</dd>
        {(v.inputs?.length ?? 0) > 0 && (
          <>
            <dt className="text-muted-foreground">Reads</dt>
            <dd className="mono break-all text-xs">{v.inputs!.join(", ")}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Citation</dt>
        <dd>
          {v.source.url ? (
            <a
              className="underline"
              href={v.source.url}
              target="_blank"
              rel="noreferrer"
            >
              {v.source.citation}
            </a>
          ) : (
            v.source.citation
          )}
        </dd>
        {v.source.snippet && (
          <>
            <dt className="text-muted-foreground">Quoted</dt>
            <dd>
              <blockquote className="border-l-2 pl-2 text-sm italic">
                {v.source.snippet}
              </blockquote>
              <Chip tone={h.tone} className="mt-1">
                {h.label}
              </Chip>
            </dd>
          </>
        )}
        {v.source.verifiedBy && (
          <>
            <dt className="text-muted-foreground">Checked by</dt>
            <dd>
              {v.source.verifiedBy}
              {v.source.verifiedAt ? `, ${fmtD(v.source.verifiedAt)}` : ""}
            </dd>
          </>
        )}
        {v.courtCase && (
          <>
            <dt className="text-muted-foreground">Court case</dt>
            <dd>
              <a
                className="underline"
                href={v.courtCase.url}
                target="_blank"
                rel="noreferrer"
              >
                {v.courtCase.name}
              </a>
              <p>{v.courtCase.status}</p>
              <p className="text-muted-foreground">
                Last checked {fmtD(v.courtCase.checkedOn)}
              </p>
            </dd>
          </>
        )}
        {v.notes && (
          <>
            <dt className="text-muted-foreground">Notes</dt>
            <dd>{v.notes}</dd>
          </>
        )}
        {v.changedBy && (
          <>
            <dt className="text-muted-foreground">Last change</dt>
            <dd>
              {v.changedBy}
              {v.changedAt ? `, ${fmtD(v.changedAt)}` : ""}
              {v.reason ? `. ${v.reason}` : ""}
            </dd>
          </>
        )}
      </dl>
      {onPropose && (
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => onPropose("revise", v)}
          >
            Propose a change
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onPropose("new", v)}>
            New version from this
          </Button>
        </div>
      )}
      {v.problems.length > 0 && (
        <Banner tone="bad" slim className="mt-3 mb-0">
          <ul
            className="list-disc space-y-0.5 pl-5 text-sm"
            aria-label="Problems with this rule"
          >
            {v.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </Banner>
      )}
    </section>
  );
}

/** All versions of one rule across jurisdictions and dates, in the order the server lists them. */
export function RuleDetail({
  id,
  onClose,
  onPropose,
}: {
  id: string | null;
  onClose: () => void;
  onPropose: (mode: "revise" | "new", v: RuleVersion) => void;
}) {
  const { data, error, loading } = useApi<{ versions: RuleVersion[] }>(
    id ? `/api/rules/${encodeURIComponent(id)}` : null,
  );
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle className="text-xl">
            {data?.versions?.[0]?.title ?? "Rule"}
          </SheetTitle>
          <SheetDescription>
            Every version of this rule. When several apply on a date, the
            nearest jurisdiction wins. A city comes before its parent
            jurisdiction, and any jurisdiction comes before Federal. Within one
            jurisdiction the latest start date wins.
          </SheetDescription>
          {id && (
            <p className="text-sm text-muted-foreground">
              Rule id: <span className="mono break-all">{id}</span>
            </p>
          )}
        </SheetHeader>
        <div className="space-y-3 px-4 pb-6">
          {loading && <Loading />}
          {error && <ErrorBox e={error} />}
          {data &&
            data.versions.some(
              (v) => !personApproval(v.source.verifiedBy) && v.inForce,
            ) && (
              <Banner tone="warn">
                A version in force has no approver recorded. Ask the owner to
                approve it before you rely on it for a finding.
              </Banner>
            )}
          {data?.versions.map((v) => (
            <Version
              key={`${v.jurisdiction}|${v.effective.from}|${v.status}`}
              v={v}
              onPropose={has("param:propose") ? onPropose : undefined}
            />
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
