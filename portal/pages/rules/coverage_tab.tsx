// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the rule records present for each configured program and jurisdiction, including inheritance and source-review status.
 * @module pages/rules/coverage_tab
 * @remarks
 * Data handled: rule coverage counts and configured jurisdiction names only.
 * Access: none - the parent Rules page is gated by sign-in.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Panel,
  Stat,
} from "@/components/app/bits";
import { Field, PickField } from "@/components/app/form";
import { Table } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useApi, useUrlParam } from "@/lib/hooks";
import { has } from "@/lib/api";
import { SourceInventory } from "./source_inventory";

interface CoverageRow {
  program: string;
  jurisdiction: string;
  jurisdictionName: string;
  jurisdictionType: string;
  parents: string[];
  status: "rules_found" | "no_records" | "ambiguous";
  resolvedRules: number;
  directRules: number;
  inheritedRules: number;
  tier0Or1WithLockedQuote: number;
  tier2Or3OrQuoteIssue: number;
  ambiguousRules: number;
}

interface Coverage {
  asOf: string;
  programCount: number;
  jurisdictionCount: number;
  programs: {
    program: string;
    jurisdictionsWithRules: number;
    jurisdictionsWithoutRules: number;
    ambiguousJurisdictions: number;
  }[];
  rows: CoverageRow[];
  islandAreas: {
    source: string;
    baselineCount: number;
    missing: { code: string; name: string }[];
  };
  limitations: {
    programsComeFromStoredRuleRecords: true;
    jurisdictionsComeFromConfiguredTree: true;
    islandAreaReferenceIsNotACompleteUSJurisdictionCatalog: true;
    completenessCertified: false;
  };
}

interface JawnarchCoverageRow {
  program: string;
  jurisdiction: { id: string; name: string; type: string };
  sourceRecords: number;
  distinctSourceVersions: number;
  registryRules: number;
  registryProposalReady: number;
  registryProposalBlocked: number;
  workbookZ3Rows: number;
  workbookZ3ProposalReady: number;
  workbookZ3ProposalBlocked: number;
  ontologyRows: number;
  workbookOntologyRows: number;
  activeRuleVersions: number;
  activeExternalRuleVersions: number;
  externalRulesNotBound: number;
  boundToSnapCase: number;
  boundToProgramReview: number;
  externalRulesBoundToProgramReview: number;
  workflowStatus: string;
}

interface JawnarchCoverage {
  capture: {
    branchCount: number;
    revisionCount: number;
    sourceFileOccurrences: number;
    distinctSourceFileBodies: number;
  };
  families: { id: string; records: number; occurrences: number }[];
  relations: {
    workbookZ3NormalizedApplicabilityMatches: number;
    workbookZ3SameIdAndLogic: number;
    workbookOntologySameRuleBody: number;
  };
  programs: string[];
  unresolvedProgramLabels: string[];
  unmappedSourceRecords: number;
  z3Import: {
    registryRuleVersions: number;
    workbookRuleVersions: number;
    linkedVersionGroups: number;
    uniquePolicyVersions: number;
    proposalReady: number;
    proposalBlocked: number;
  };
  jurisdictionCount: number;
  matrix: JawnarchCoverageRow[];
  outsideQcTree: { id: string; sourceRecords: number }[];
  activeRuleVersions: number;
  installedRuleVersions: number;
  draftRuleVersions: number;
}

const statusText = (status: CoverageRow["status"]) =>
  status === "rules_found"
    ? "Some records resolve"
    : status === "ambiguous"
      ? "Conflicting records"
      : "No records resolve";

/** A read-only rule-footprint view. It never changes eligibility or QC decisions. */
export function CoverageTab() {
  const [asOf, setAsOf] = useState("");
  const [program, setProgram] = useState("");
  const [search, setSearch] = useState("");
  const [sourceProgram, setSourceProgram] = useState("");
  const { data, error, loading } = useApi<Coverage>(
    `/api/rules/coverage${asOf ? `?asOf=${encodeURIComponent(asOf)}` : ""}`,
  );
  const {
    data: sourceCoverage,
    error: sourceCoverageError,
    loading: sourceCoverageLoading,
  } = useApi<JawnarchCoverage>(
    has("config:read") ? "/api/rules/source-coverage" : null,
  );
  const focusSources = useUrlParam("section") === "sources";
  useEffect(() => {
    if (!focusSources || !data || error) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById("rule-source-inventory");
      target?.scrollIntoView({ block: "start" });
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [data, error, focusSources]);
  const selectedProgram = useMemo(() => {
    if (!data?.programs.length) return "";
    return data.programs.some((x) => x.program === program)
      ? program
      : data.programs[0].program;
  }, [data, program]);
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.rows ?? [])
      .filter((r) => r.program === selectedProgram)
      .filter(
        (r) =>
          !needle ||
          r.jurisdictionName.toLowerCase().includes(needle) ||
          r.jurisdiction.toLowerCase().includes(needle) ||
          r.jurisdictionType.toLowerCase().includes(needle),
      )
      .sort((a, b) => a.jurisdictionName.localeCompare(b.jurisdictionName));
  }, [data, selectedProgram, search]);
  const selectedSourceProgram = useMemo(() => {
    if (!sourceCoverage?.programs.length) return "";
    if (sourceCoverage.programs.includes(sourceProgram)) return sourceProgram;
    return (
      sourceCoverage.programs.find((value) => value === "SNAP") ??
      sourceCoverage.programs[0]
    );
  }, [sourceCoverage, sourceProgram]);
  const sourceRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (sourceCoverage?.matrix ?? [])
      .filter((row) => row.program === selectedSourceProgram)
      .filter(
        (row) =>
          !needle ||
          row.jurisdiction.name.toLowerCase().includes(needle) ||
          row.jurisdiction.id.toLowerCase().includes(needle) ||
          row.jurisdiction.type.toLowerCase().includes(needle),
      )
      .sort((a, b) => a.jurisdiction.name.localeCompare(b.jurisdiction.name));
  }, [search, selectedSourceProgram, sourceCoverage]);

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;
  const summary = data.programs.find((x) => x.program === selectedProgram);
  const asOfText = asOf || data.asOf;

  return (
    <div className="space-y-4">
      <Banner tone="warn">
        <b>
          This is a rule-record inventory, not a completeness certification.
        </b>{" "}
        It shows records the current hierarchy resolver can find, including
        inherited federal rules. It does not confirm the program is offered in
        each jurisdiction or that local requirements are complete. The program
        list comes from programs already represented in this database, and the
        jurisdiction list comes from this agency’s configured tree. Neither list
        is the complete U.S. program or jurisdiction universe. A human must
        decide eligibility. Evidence tiers and quote hashes show source
        traceability only; they do not establish legal approval or complete
        policy coverage.
      </Banner>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
        <Stat label="Programs represented in rules" value={data.programCount} />
        <Stat label="Configured jurisdictions" value={data.jurisdictionCount} />
        <Stat
          label="Jurisdictions with any resolvable records"
          value={summary?.jurisdictionsWithRules ?? 0}
        />
        <Stat
          label="Jurisdictions with no resolvable records"
          value={summary?.jurisdictionsWithoutRules ?? 0}
          tone={summary?.jurisdictionsWithoutRules ? "warn" : "ok"}
        />
      </div>
      {has("config:read") && (
        <section
          id="rule-source-inventory"
          tabIndex={-1}
          aria-label="Staff source inventory"
        >
          <SourceInventory />
        </section>
      )}
      {has("config:read") && (
        <Panel
          title="Imported rule coverage"
          hint="Source presence, import readiness, activation, and case execution are shown separately."
        >
          {sourceCoverageLoading ? (
            <Loading />
          ) : sourceCoverageError ? (
            <ErrorBox e={sourceCoverageError} />
          ) : !sourceCoverage ? null : (
            <div className="space-y-4">
              <p className="text-sm">
                The captured source set covers{" "}
                {sourceCoverage.capture.branchCount} branches and{" "}
                {sourceCoverage.capture.revisionCount} revisions. It contains{" "}
                {sourceCoverage.capture.sourceFileOccurrences} source-file
                occurrences across{" "}
                {sourceCoverage.capture.distinctSourceFileBodies} distinct file
                bodies. These counts describe captured material, not active
                policy.
              </p>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-3">
                <Stat
                  label="Unique Z3 rule versions"
                  value={sourceCoverage.z3Import.uniquePolicyVersions}
                />
                <Stat
                  label="Ready for governed proposal"
                  value={sourceCoverage.z3Import.proposalReady}
                />
                <Stat
                  label="Blocked from proposal"
                  value={sourceCoverage.z3Import.proposalBlocked}
                  tone={sourceCoverage.z3Import.proposalBlocked ? "warn" : "ok"}
                />
                <Stat
                  label="Active imported rule versions"
                  value={sourceCoverage.activeRuleVersions}
                  tone={sourceCoverage.activeRuleVersions ? "info" : "warn"}
                />
              </div>
              <p className="text-sm">
                {sourceCoverage.installedRuleVersions} source versions are
                installed in this database, including{" "}
                {sourceCoverage.draftRuleVersions} drafts awaiting resolution.
                Available program rule reviews use reviewer-verified facts;
                availability does not mean a case has already been checked.
              </p>
              <p className="text-sm text-muted-foreground">
                {sourceCoverage.z3Import.registryRuleVersions} registry and{" "}
                {sourceCoverage.z3Import.workbookRuleVersions} workbook Z3
                versions are reconciled;{" "}
                {sourceCoverage.z3Import.linkedVersionGroups} matching versions
                share one proposal identity while retaining both source copies.
                Matching IDs or logic alone do not merge distinct versions.
              </p>
              <div className="overflow-x-auto">
                <Table
                  aria-label="Captured source families"
                  className="w-full border-collapse text-left text-sm"
                >
                  <caption className="sr-only">
                    Captured JAWN source families and their record counts
                  </caption>
                  <thead>
                    <tr className="border-b">
                      <th scope="col" className="px-2 py-2">
                        Source family
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Records
                      </th>
                      <th scope="col" className="px-2 py-2">
                        Occurrences
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sourceCoverage.families.map((family) => (
                      <tr key={family.id} className="border-b">
                        <th scope="row" className="px-2 py-2 font-medium">
                          {family.id.replaceAll("_", " ")}
                        </th>
                        <td className="px-2 py-2">{family.records}</td>
                        <td className="px-2 py-2">{family.occurrences}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Captured source program" className="w-full">
                  {(attrs) => (
                    <Select
                      value={selectedSourceProgram}
                      onValueChange={setSourceProgram}
                    >
                      <SelectTrigger {...attrs}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sourceCoverage.programs.map((item) => (
                          <SelectItem key={item} value={item}>
                            {item}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </Field>
                <p className="self-end text-sm text-muted-foreground">
                  Every row is a jurisdiction in this QC tree. Zero source rows
                  means no rule was found in these captures; it does not mean
                  the program has no policy there.
                </p>
              </div>
              {sourceRows.length ? (
                <div className="overflow-x-auto">
                  <Table
                    aria-label="Captured policy execution status"
                    className="w-full border-collapse text-left text-sm"
                  >
                    <caption className="sr-only">
                      Captured JAWN policy and execution status for{" "}
                      {selectedSourceProgram}
                    </caption>
                    <thead>
                      <tr className="border-b">
                        <th scope="col" className="px-2 py-2">
                          Jurisdiction
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Registry Z3
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Workbook Z3
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Ontology
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Active here
                        </th>
                        <th scope="col" className="px-2 py-2">
                          IRS rules
                        </th>
                        <th scope="col" className="px-2 py-2">
                          Case binding
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sourceRows.map((row) => (
                        <tr
                          key={`${row.program}|${row.jurisdiction.id}`}
                          className="border-b align-top"
                        >
                          <th scope="row" className="px-2 py-2 font-medium">
                            {row.jurisdiction.name}
                            <span className="block font-normal text-muted-foreground">
                              {row.jurisdiction.id} · {row.jurisdiction.type}
                            </span>
                          </th>
                          <td className="px-2 py-2">
                            {row.registryRules} found ·{" "}
                            {row.registryProposalReady} ready ·{" "}
                            {row.registryProposalBlocked} blocked
                          </td>
                          <td className="px-2 py-2">
                            {row.workbookZ3Rows} found ·{" "}
                            {row.workbookZ3ProposalReady} ready ·{" "}
                            {row.workbookZ3ProposalBlocked} blocked
                          </td>
                          <td className="px-2 py-2">
                            {row.ontologyRows} ontology ·{" "}
                            {row.workbookOntologyRows} workbook
                          </td>
                          <td className="px-2 py-2">
                            {row.activeRuleVersions}
                          </td>
                          <td className="px-2 py-2">
                            {row.activeExternalRuleVersions} active ·{" "}
                            {row.externalRulesBoundToProgramReview} review-bound
                            {" · "}
                            {row.externalRulesNotBound} not bound
                          </td>
                          <td className="px-2 py-2">
                            {row.workflowStatus.replaceAll("_", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                </div>
              ) : (
                <Empty>No jurisdictions match this program and search.</Empty>
              )}
              <p className="text-sm">
                Ontology records remain visible but are not treated as
                executable Z3 rules. Unsupported expressions, missing dates, and
                unmapped program labels stay blocked; source labels do not
                establish authority or applicability.
              </p>
              {sourceCoverage.outsideQcTree.length > 0 && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 font-medium">
                    Captured jurisdictions outside this QC tree (
                    {sourceCoverage.outsideQcTree.length})
                  </summary>
                  <ul className="list-disc pl-6 text-sm">
                    {sourceCoverage.outsideQcTree.map((item) => (
                      <li key={item.id}>
                        {item.id}: {item.sourceRecords} captured records
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-sm text-muted-foreground">
                    These source jurisdictions are not silently mapped to a
                    state or added to the hierarchy.
                  </p>
                </details>
              )}
              {sourceCoverage.unresolvedProgramLabels.length > 0 && (
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 font-medium">
                    Unresolved source program labels (
                    {sourceCoverage.unresolvedProgramLabels.length})
                  </summary>
                  <ul className="columns-1 list-disc pl-6 text-sm sm:columns-2">
                    {sourceCoverage.unresolvedProgramLabels.map((item) => (
                      <li key={item} className="break-words">
                        {item}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {sourceCoverage.unmappedSourceRecords > 0 && (
                <p className="text-sm text-destructive">
                  {sourceCoverage.unmappedSourceRecords} source records have no
                  program label at all and remain outside the program matrix.
                </p>
              )}
            </div>
          )}
        </Panel>
      )}
      <Panel
        title={`U.S. Census Island Areas (${data.islandAreas.missing.length} missing from tree)`}
      >
        <p className="text-sm">
          The Census lists five U.S. Island Areas. The following are not in this
          agency’s configured jurisdiction tree:
        </p>
        {data.islandAreas.missing.length ? (
          <ul className="mt-2 list-disc pl-6">
            {data.islandAreas.missing.map((area) => (
              <li key={area.code}>
                {area.name} ({area.code})
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2">All five reference areas are in the tree.</p>
        )}
        <p className="mt-2 text-sm">
          These are reference gaps only. They are not added to the rules
          resolver until program applicability and inheritance are verified.
          This Census baseline does not enumerate tribal, county, city, or all
          other local jurisdictions.
        </p>
        <a
          className="mt-2 inline-block text-sm underline"
          href={data.islandAreas.source}
          target="_blank"
          rel="noopener noreferrer"
        >
          U.S. Census Bureau: Island Areas
        </a>
      </Panel>
      <Panel
        title="Program and jurisdiction footprint"
        hint={`Rule records that resolve on ${asOfText}. Inherited rules are counted separately from rules issued by the jurisdiction itself.`}
      >
        <div className="mb-4 flex flex-wrap items-end gap-4">
          <PickField
            label="Program"
            className="w-full sm:w-64"
            value={selectedProgram}
            onChange={setProgram}
            placeholder={null}
            options={data.programs.map((item) => ({
              value: item.program,
              label: item.program,
            }))}
          />
          <Field
            label="As-of date"
            hint="Leave blank to use today."
            className="w-full sm:w-48"
          >
            {(attrs) => (
              <Input
                {...attrs}
                type="date"
                value={asOf}
                onChange={(event) => setAsOf(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Find a jurisdiction"
            hint="Search by name, code or type."
            className="w-full sm:w-64"
          >
            {(attrs) => (
              <Input
                {...attrs}
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            )}
          </Field>
        </div>
        {!selectedProgram ? (
          <Empty>
            No program has rule records in this database yet. This does not mean
            there is no governing policy.
          </Empty>
        ) : !rows.length ? (
          <Empty>No configured jurisdictions match this search.</Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row) => (
              <li
                key={`${row.program}|${row.jurisdiction}`}
                className="min-w-0 rounded-md border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold">{row.jurisdictionName}</h3>
                    <p className="text-sm text-muted-foreground">
                      {row.jurisdiction} · {row.jurisdictionType}
                    </p>
                  </div>
                  <Chip
                    tone={
                      row.status === "ambiguous"
                        ? "bad"
                        : row.status === "no_records"
                          ? "warn"
                          : "info"
                    }
                  >
                    {statusText(row.status)}
                  </Chip>
                </div>
                <dl className="mt-3 space-y-1 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt>Resolved rule records</dt>
                    <dd>{row.resolvedRules}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Issued here</dt>
                    <dd>{row.directRules}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Inherited from parent</dt>
                    <dd>{row.inheritedRules}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Tier 0–1 with intact quote</dt>
                    <dd>{row.tier0Or1WithLockedQuote}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt>Tier 2–3 or quote issue</dt>
                    <dd>{row.tier2Or3OrQuoteIssue}</dd>
                  </div>
                  {row.ambiguousRules > 0 && (
                    <div className="flex justify-between gap-3 text-destructive">
                      <dt>Cannot resolve uniquely</dt>
                      <dd>{row.ambiguousRules}</dd>
                    </div>
                  )}
                </dl>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
