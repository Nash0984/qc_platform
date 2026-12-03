// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the rule records present for each configured program and jurisdiction, including inheritance and source-review status.
 * @module pages/rules/coverage_tab
 * @remarks
 * Data handled: rule coverage counts and configured jurisdiction names only.
 * Access: none - the parent Rules page is gated by sign-in.
 */
import {useEffect, useMemo, useState} from 'react';
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Panel,
  Stat,
} from '@/components/app/bits';
import {Field} from '@/components/app/form';
import {Input} from '@/components/ui/input';
import {useApi, useUrlParam} from '@/lib/hooks';
import {has} from '@/lib/api';
import {SourceInventory} from './source_inventory';

interface CoverageRow {
  program: string;
  jurisdiction: string;
  jurisdictionName: string;
  jurisdictionType: string;
  parents: string[];
  status: 'rules_found' | 'no_records' | 'ambiguous';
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
    missing: {code: string; name: string}[];
  };
  limitations: {
    programsComeFromStoredRuleRecords: true;
    jurisdictionsComeFromConfiguredTree: true;
    islandAreaReferenceIsNotACompleteUSJurisdictionCatalog: true;
    completenessCertified: false;
  };
}

const statusText = (status: CoverageRow['status']) =>
  status === 'rules_found'
    ? 'Some records resolve'
    : status === 'ambiguous'
      ? 'Conflicting records'
      : 'No records resolve';

/** A read-only rule-footprint view. It never changes eligibility or QC decisions. */
export function CoverageTab() {
  const [asOf, setAsOf] = useState('');
  const [program, setProgram] = useState('');
  const [search, setSearch] = useState('');
  const {data, error, loading} = useApi<Coverage>(
    `/api/rules/coverage${asOf ? `?asOf=${encodeURIComponent(asOf)}` : ''}`,
  );
  const focusSources = useUrlParam('section') === 'sources';
  useEffect(() => {
    if (!focusSources || !data || error) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('rule-source-inventory');
      target?.scrollIntoView({block: 'start'});
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [data, error, focusSources]);
  const selectedProgram = useMemo(() => {
    if (!data?.programs.length) return '';
    return data.programs.some(x => x.program === program)
      ? program
      : data.programs[0].program;
  }, [data, program]);
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.rows ?? [])
      .filter(r => r.program === selectedProgram)
      .filter(
        r =>
          !needle ||
          r.jurisdictionName.toLowerCase().includes(needle) ||
          r.jurisdiction.toLowerCase().includes(needle) ||
          r.jurisdictionType.toLowerCase().includes(needle),
      )
      .sort((a, b) => a.jurisdictionName.localeCompare(b.jurisdictionName));
  }, [data, selectedProgram, search]);

  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;
  const summary = data.programs.find(x => x.program === selectedProgram);
  const asOfText = asOf || data.asOf;

  return (
    <div className="space-y-4">
      <Banner tone="warn">
        <b>
          This is a rule-record inventory, not a completeness certification.
        </b>{' '}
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
          tone={summary?.jurisdictionsWithoutRules ? 'warn' : 'ok'}
        />
      </div>
      {has('config:read') && (
        <section
          id="rule-source-inventory"
          tabIndex={-1}
          aria-label="Staff source inventory"
        >
          <SourceInventory />
        </section>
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
            {data.islandAreas.missing.map(area => (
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
          <Field label="Program" className="w-64">
            {attrs => (
              <select
                {...attrs}
                className="usa-select"
                value={selectedProgram}
                onChange={event => setProgram(event.target.value)}
              >
                {data.programs.map(item => (
                  <option key={item.program} value={item.program}>
                    {item.program}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field
            label="As-of date"
            hint="Leave blank to use today."
            className="w-48"
          >
            {attrs => (
              <Input
                {...attrs}
                type="date"
                value={asOf}
                onChange={event => setAsOf(event.target.value)}
              />
            )}
          </Field>
          <Field
            label="Find a jurisdiction"
            hint="Search by name, code or type."
            className="w-64"
          >
            {attrs => (
              <Input
                {...attrs}
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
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
            {rows.map(row => (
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
                      row.status === 'ambiguous'
                        ? 'bad'
                        : row.status === 'no_records'
                          ? 'warn'
                          : 'info'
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
