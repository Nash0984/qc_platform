// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Presents policy source provenance separately from installed runtime rules.
 * @module pages/rules/source_inventory
 * @remarks
 * Data handled: policy metadata only.
 * Access: requires config:read; the API independently enforces that permission.
 */
import {useMemo, useState} from 'react';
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
import {errText, saveFile, saveText} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {SourceInventoryAssets} from './source_inventory_assets';
import {SourceInventoryCaptures} from './source_inventory_captures';
import {
  InventoryTerm,
  SourceInventoryGlossary,
} from './source_inventory_glossary';
import {SourceInventoryRecord} from './source_inventory_record';
import {inventoryGlossaryCsv} from './source_inventory_export';
import type {Inventory} from './source_inventory_types';

const readable = (value: string) =>
  value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const inspectionLabel = (value: string) => {
  if (/unread|not[_ -]?read|not[_ -]?inspected/i.test(value)) return 'Not read';
  if (/partial/i.test(value)) return 'Partially read';
  if (/full|content|complete/i.test(value)) return 'Read full content';
  if (/metadata|catalog/i.test(value)) return 'Read metadata';
  return readable(value);
};
const number = (value: number | null | undefined) =>
  value === null || value === undefined ? 'Unknown' : value.toLocaleString();
const dateTime = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

/** Read-only source and runtime inventory. Counts describe records, never verified unique rules. */
export function SourceInventory() {
  const {data, error, loading, reload} = useApi<Inventory>(
    '/api/rules/inventory',
  );
  const [search, setSearch] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [visibleSources, setVisibleSources] = useState(30);
  const [visibleRecords, setVisibleRecords] = useState(20);
  const needle = search.trim().toLowerCase();
  const sources = useMemo(
    () =>
      (data?.sources ?? []).filter(source =>
        [
          source.id,
          source.locator,
          source.origin,
          source.inspection,
          source.classification,
          source.countsAs,
          source.note,
          source.sha256 ?? '',
          source.extraction,
          source.reviewFreshness,
          source.provenanceFreshness,
          source.upstream?.repository ?? '',
          source.upstream?.revision ?? '',
          source.upstream?.path ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );
  const catalogEntries = useMemo(
    () =>
      (data?.externalCatalog.entries ?? []).filter(entry =>
        [
          entry.projectId,
          entry.projectName,
          entry.branchId,
          entry.branchName,
          entry.database,
          entry.state,
          entry.inspection,
          entry.note,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );
  const capturedRecords = useMemo(
    () =>
      (data?.captured.records ?? []).filter(record =>
        [
          record.id,
          record.program,
          record.jurisdiction,
          record.locator,
          record.kind,
          record.status,
          record.declaredTaxYear ?? 'unknown',
          record.representation,
          record.contentSha256,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );
  const priorFamilies = (data?.priorRegisters.sourceFamilies ?? []).filter(
    family =>
      [family.name, family.path, family.kind, family.content]
        .join(' ')
        .toLowerCase()
        .includes(needle),
  );
  const download = async () => {
    setDownloading(true);
    setDownloadError('');
    try {
      await saveFile('/api/rules/inventory/export', 'rules-inventory.json');
    } catch (e) {
      setDownloadError(errText(e));
    } finally {
      setDownloading(false);
    }
  };

  if (loading)
    return (
      <Panel title="Source inventory">
        <Loading />
      </Panel>
    );
  if (error)
    return (
      <Panel title="Source inventory">
        <ErrorBox e={error} what="section" retry={() => void reload()} />
      </Panel>
    );
  if (!data) return null;

  return (
    <Panel
      title="Source inventory"
      hint={`Read-only inventory · Generated ${dateTime(data.generatedAt)}`}
      actions={
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="usa-button usa-button--outline"
            onClick={() => void download()}
            disabled={downloading}
          >
            {downloading ? 'Preparing JSON…' : 'Download compatibility JSON'}
          </button>
          <button
            type="button"
            className="usa-button usa-button--outline"
            onClick={() =>
              saveText(
                inventoryGlossaryCsv(data.glossary, data.generatedAt),
                'rules-inventory-glossary.csv',
                'text/csv;charset=utf-8',
              )
            }
          >
            Download projection glossary CSV
          </button>
        </div>
      }
    >
      <div className="space-y-5">
        {downloadError && (
          <p role="alert" className="text-sm text-destructive">
            {downloadError}
          </p>
        )}
        <Banner tone="warn">
          <b>
            Inventory is evidence of what was found, not a completeness review.
          </b>{' '}
          Source files, staging material and sibling registers are distinct from
          records installed in this runtime. Record totals can include
          duplicates and do not imply verified unique rules. Missing or unread
          data is unknown—not evidence that no rules exist. Scope includes U.S.
          benefits programs and tax filing across jurisdictions; it is not
          limited to SNAP.
        </Banner>

        <section aria-labelledby="shared-corpus-heading" className="space-y-3">
          <h3 id="shared-corpus-heading" className="text-lg font-bold">
            Shared rules corpus
          </h3>
          {data.portableCorpus ? (
            <>
              <p className="text-sm">
                Recorded master snapshot for reuse across software projects.
                These are evidence counts, not unique legal rules. The tables
                and JSON download below are a compatibility projection, not the
                entire corpus.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Stat
                  label="Evidence entries"
                  value={data.portableCorpus.evidenceOccurrences}
                />
                <Stat
                  label="Source snapshots"
                  value={data.portableCorpus.sourceSnapshots}
                />
                <Stat
                  label="Preserved native files"
                  value={number(data.portableCorpus.sourceBodyFiles)}
                />
              </div>
              <p className="text-sm break-words">
                Master entry point:{' '}
                <code>research/rules-inventory/portable-corpus-index.json</code>
                . Prior registers are source evidence; downloads and application
                tables are derived views. Missing source data is not excluded
                from nationwide scope.
              </p>
            </>
          ) : (
            <p role="status" className="text-sm">
              The shared corpus index is not available. The compatibility
              projection below must not be treated as the whole inventory.
            </p>
          )}
        </section>
        <SourceInventoryCaptures data={data} />
        <SourceInventoryGlossary entries={data.glossary} search={search} />
        <section
          aria-labelledby="inventory-scope-heading"
          className="space-y-3"
        >
          <div>
            <h3 id="inventory-scope-heading" className="text-lg font-bold">
              Scope and interpretation
            </h3>
            <p className="mt-1 text-sm">{data.scope}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Local source files" value={data.summary.sources} />
            <Stat
              label="Content reviewed"
              value={data.summary.contentReviewed}
            />
            <Stat
              label="Content fully read"
              value={data.summary.contentReadComplete}
            />
          </div>
          <p className="text-sm">
            {data.summary.discoveredUnread.toLocaleString()} local source(s)
            remain unread. Counts describe inventory and inspection activity,
            not completeness or unique policy rules.
          </p>
          <details className="rounded border p-3">
            <summary className="cursor-pointer font-semibold">
              Portfolio discovery catalogs
            </summary>
            <p className="mt-2 text-sm">
              Google Drive: {data.discovery.drive.count.toLocaleString()}{' '}
              entries across {data.discovery.drive.pages} result pages, observed{' '}
              {dateTime(data.discovery.drive.observedAt)}.{' '}
              {data.discovery.drive.censusComplete
                ? 'Listing completed'
                : 'Listing incomplete'}
              ; contents remain{' '}
              {readable(data.discovery.drive.contentInspection)}.{' '}
              {number(
                data.discovery.drive.types[
                  'application/vnd.google-apps.spreadsheet'
                ],
              )}{' '}
              native spreadsheet locators; cells, formulas and hidden sheets are
              not thereby inspected.
            </p>
            <p className="mt-2 text-sm">
              GitHub listings observed{' '}
              {dateTime(data.discovery.github.observedAt)}. A complete tree
              listing is not full-content inspection.
            </p>
            <ul className="mt-2 space-y-2 text-sm">
              {data.discovery.github.repositories.map(repository => (
                <li
                  key={repository.repository}
                  className="min-w-0 border-t pt-2"
                >
                  <b>{repository.repository}</b> · {number(repository.files)}{' '}
                  file locators · {readable(repository.inspection)}
                  <p className="break-all font-mono text-xs">
                    {repository.revision ?? 'Revision unresolved'}
                  </p>
                  <p>
                    {repository.recursiveTreeTruncated
                      ? 'Tree listing truncated; more traversal required.'
                      : readable(repository.status)}
                  </p>
                </li>
              ))}
            </ul>
          </details>
          {data.limitations.length > 0 && (
            <div className="border-l-4 border-warn bg-warn-soft p-3">
              <h4 className="font-semibold">Known limitations</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {data.limitations.map((item, index) => (
                  <li key={`${index}-${item}`}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section
          aria-labelledby="installed-runtime-heading"
          className="space-y-3"
        >
          <div className="border-t pt-4">
            <h3 id="installed-runtime-heading" className="text-lg font-bold">
              Installed runtime records
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Only records present in this rules runtime. These are record
              counts, not a count of verified unique rules.
            </p>
          </div>
          <Stat
            label="Installed record total"
            value={data.installed.totalRecords}
            note="Not a unique-rule total"
          />
          {data.installed.byProgram.length ? (
            <ul className="divide-y border-y">
              {data.installed.byProgram.map(item => (
                <li key={item.program} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <h4 className="font-semibold">
                      <InventoryTerm
                        termKey={item.termKeys.program}
                        value={item.program}
                        glossary={data.glossary}
                      />
                    </h4>
                    <span className="font-mono text-sm">
                      {number(item.records)} records
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <h5 className="font-medium">Record kinds</h5>
                      {Object.keys(item.kinds).length ? (
                        <dl className="mt-1 space-y-1">
                          {Object.entries(item.kinds).map(([kind, count]) => (
                            <div
                              key={kind}
                              className="flex justify-between gap-3"
                            >
                              <dt>
                                <InventoryTerm
                                  termKey={item.termKeys.kinds[kind]!}
                                  value={kind}
                                  displayValue={readable(kind)}
                                  glossary={data.glossary}
                                />
                              </dt>
                              <dd className="font-mono">{number(count)}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="text-muted-foreground">
                          No kind breakdown reported.
                        </p>
                      )}
                    </div>
                    <div>
                      <h5 className="font-medium">Statuses</h5>
                      {Object.keys(item.statuses).length ? (
                        <dl className="mt-1 space-y-1">
                          {Object.entries(item.statuses).map(
                            ([status, count]) => (
                              <div
                                key={status}
                                className="flex justify-between gap-3"
                              >
                                <dt>
                                  <InventoryTerm
                                    termKey={item.termKeys.statuses[status]!}
                                    value={status}
                                    displayValue={readable(status)}
                                    glossary={data.glossary}
                                  />
                                </dt>
                                <dd className="font-mono">{number(count)}</dd>
                              </div>
                            ),
                          )}
                        </dl>
                      ) : (
                        <p className="text-muted-foreground">
                          No status breakdown reported.
                        </p>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              No installed runtime record breakdown was reported. This does not
              establish that no governing rules exist.
            </Empty>
          )}
        </section>

        <section aria-labelledby="source-list-heading" className="space-y-3">
          <div className="border-t pt-4">
            <h3 id="source-list-heading" className="text-lg font-bold">
              Discovered source material
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              File, staging, and sibling-register findings are shown separately
              from installed runtime records. Their presence does not mean they
              are installed or fully reviewed.
            </p>
          </div>
          <Field
            label="Search sources and external catalog"
            hint="Search identifiers, names, locations, status, inspection, or notes."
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
          <section
            aria-labelledby="captured-rules-heading"
            className="space-y-3"
          >
            <h4 id="captured-rules-heading" className="font-semibold">
              Source rule records
            </h4>
            <p className="text-sm">
              {data.captured.totalOccurrences.toLocaleString()} local
              occurrences; {data.captured.distinctPayloads.toLocaleString()}{' '}
              distinct payloads;{' '}
              {data.captured.identitiesWithDifferentPayloads.length.toLocaleString()}{' '}
              identities with differing payloads. These are extraction counts,
              not a completeness count. Expand any record to inspect its
              citations, logic, and complete original source object.{' '}
              {data.captured.limitation}
            </p>
            <ul className="space-y-2">
              {capturedRecords.slice(0, visibleRecords).map(record => (
                <SourceInventoryRecord
                  key={record.occurrenceId}
                  record={record}
                  glossary={data.glossary}
                />
              ))}
            </ul>
            {!capturedRecords.length && (
              <Empty>
                No extracted rule-shaped records match. Other source formats may
                contain additional rules.
              </Empty>
            )}
            {capturedRecords.length > visibleRecords && (
              <button
                type="button"
                className="usa-button usa-button--outline"
                onClick={() => setVisibleRecords(n => n + 20)}
              >
                Show more captured records (
                {capturedRecords.length - visibleRecords} remaining)
              </button>
            )}
          </section>
          <SourceInventoryAssets data={data} search={search} />
          <details className="rounded border p-3">
            <summary className="cursor-pointer font-semibold">
              Recovered sibling source families ({priorFamilies.length} match)
            </summary>
            <p className="mt-2 text-sm">
              Earlier register dated {data.priorRegisters.sourceDate}:{' '}
              {data.priorRegisters.completion}{' '}
              {data.priorRegisters.reportedFindings} reported findings and{' '}
              {data.priorRegisters.reportedDecisionEvidenceEntries}{' '}
              decision-evidence entries. Reading the register does not establish
              that its referenced code has been fully inspected or installed
              here.
            </p>
            <ul className="mt-3 space-y-3">
              {priorFamilies.map(family => (
                <li
                  key={family.path + family.name}
                  className="min-w-0 border-t pt-2 text-sm"
                >
                  <h5 className="font-semibold">{family.name}</h5>
                  <p className="break-all">{family.path}</p>
                  <p>
                    {family.kind}: {family.content}
                  </p>
                  <p className="mt-1 text-muted-foreground">
                    {family.authority}
                  </p>
                </li>
              ))}
            </ul>
          </details>
          {sources.length ? (
            <ul className="space-y-3">
              {sources.slice(0, visibleSources).map(source => (
                <li key={source.id} className="min-w-0 border p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="break-all font-semibold">
                        {source.locator}
                      </h4>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {source.id}
                      </p>
                    </div>
                    <Chip tone="info">{readable(source.classification)}</Chip>
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-semibold">Origin</dt>
                      <dd className="break-words">{readable(source.origin)}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Inspection</dt>
                      <dd>{readable(source.inspection)}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Extraction</dt>
                      <dd>{readable(source.extraction)}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Review freshness</dt>
                      <dd>{readable(source.reviewFreshness)}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Upstream hash binding</dt>
                      <dd>{readable(source.provenanceFreshness)}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Record count</dt>
                      <dd>
                        {number(source.recordCount)}
                        {source.recordCount !== null
                          ? ' (not unique rules)'
                          : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Counts as</dt>
                      <dd>{source.countsAs || 'Not specified'}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="font-semibold">SHA-256</dt>
                      <dd className="break-all font-mono text-xs">
                        {source.sha256 ?? 'Not available'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="font-semibold">Note</dt>
                      <dd className="break-words">
                        {source.note || 'No note provided.'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="font-semibold">Captured file size</dt>
                      <dd>{number(source.bytes)} bytes</dd>
                    </div>
                    {source.upstream && (
                      <div className="sm:col-span-2">
                        <dt className="font-semibold">
                          Hash-matched upstream anchor
                        </dt>
                        <dd className="break-all">
                          {source.upstream.repository}@
                          {source.upstream.revision}/{source.upstream.path}
                        </dd>
                      </div>
                    )}
                  </dl>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {needle
                ? 'No sources match this search.'
                : 'No source entries were reported. This does not mean no rules exist.'}
            </Empty>
          )}
          {sources.length > visibleSources && (
            <button
              type="button"
              className="usa-button usa-button--outline"
              onClick={() => setVisibleSources(n => n + 30)}
            >
              Show more sources ({sources.length - visibleSources} remaining)
            </button>
          )}
        </section>

        <section
          aria-labelledby="external-catalog-heading"
          className="space-y-3"
        >
          <div className="border-t pt-4">
            <h3 id="external-catalog-heading" className="text-lg font-bold">
              External database catalog
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Catalog metadata observed{' '}
              {dateTime(data.externalCatalog.observedAt)}. “Read metadata” means
              catalog details were inspected; “read full content” means database
              contents were read. Neither status certifies policy completeness.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Stat label="Projects" value={data.externalCatalog.projects} />
            <Stat label="Branches" value={data.externalCatalog.branches} />
            <Stat label="Databases" value={data.externalCatalog.databases} />
          </div>
          {catalogEntries.length ? (
            <ul className="divide-y border-y">
              {catalogEntries.map((entry, index) => (
                <li
                  key={`${entry.projectId}|${entry.branchId}|${entry.database}|${index}`}
                  className="py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="break-words font-semibold">
                        {entry.projectName} / {entry.branchName}
                      </h4>
                      <p className="break-all font-mono text-xs text-muted-foreground">
                        {entry.projectId} · {entry.branchId} · {entry.database}
                      </p>
                    </div>
                    <Chip
                      tone={
                        /full|content|complete/i.test(entry.inspection)
                          ? 'ok'
                          : 'neutral'
                      }
                    >
                      {inspectionLabel(entry.inspection)}
                    </Chip>
                  </div>
                  <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="inline font-semibold">State: </dt>
                      <dd className="inline">{readable(entry.state)}</dd>
                    </div>
                    <div>
                      <dt className="inline font-semibold">Tables: </dt>
                      <dd className="inline">{number(entry.tableCount)}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="inline font-semibold">Note: </dt>
                      <dd className="inline">
                        {entry.note || 'No note provided.'}
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          ) : (
            <Empty>
              {needle
                ? 'No external catalog entries match this search.'
                : 'No external catalog entries were reported. Their absence here is not evidence that no policy data exists.'}
            </Empty>
          )}
        </section>
      </div>
    </Panel>
  );
}
