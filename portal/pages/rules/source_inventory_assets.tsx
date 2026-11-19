// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Searchable, paginated views for captured and upstream source assets.
 * @module pages/rules/source_inventory_assets
 * @remarks
 * Data handled: extracted identifiers, hashes, source provenance, and workbook structure; no policy content is executed or approved.
 * Access: receives data from the protected Rules inventory endpoint.
 */
import {useMemo, useState} from 'react';
import {Chip, Empty} from '@/components/app/bits';
import {HistoricalDatabaseSchema} from './source_inventory_database_schema';
import {InventoryTerm} from './source_inventory_glossary';
import {SourceInventoryAssetDetail} from './source_inventory_asset_detail';
import type {Inventory, SourceCapture} from './source_inventory_types';

const readable = (value: string) =>
  value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const count = (value: number | null | undefined) =>
  value === null || value === undefined ? 'Unknown' : value.toLocaleString();
const dateOrUnknown = (value: string | null | undefined) =>
  value === null || value === undefined || value.trim() === ''
    ? 'Unknown'
    : value;

function repositoryUrl(capture: SourceCapture): string | null {
  const repositoryParts = capture.repository.split('/');
  if (
    repositoryParts.length !== 2 ||
    repositoryParts.some(
      part => !/^[a-zA-Z0-9_.-]+$/.test(part) || part === '.' || part === '..',
    ) ||
    !/^[a-f0-9]{40}$/.test(capture.revision) ||
    !capture.path ||
    capture.path.split('/').some(part => !part || part === '.' || part === '..')
  )
    return null;
  const repo = repositoryParts.map(encodeURIComponent).join('/');
  const revision = encodeURIComponent(capture.revision);
  const path = capture.path.split('/').map(encodeURIComponent).join('/');
  return `https://github.com/${repo}/blob/${revision}/${path}`;
}

function PageControls({
  label,
  page,
  pageSize,
  total,
  onPage,
}: {
  label: string;
  page: number;
  pageSize: number;
  total: number;
  onPage: (next: number) => void;
}) {
  if (!total) return null;
  const pages = Math.ceil(total / pageSize);
  const first = page * pageSize + 1;
  const last = Math.min(total, first + pageSize - 1);
  return (
    <nav
      aria-label={`${label} pages`}
      className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"
    >
      <p aria-live="polite">
        Showing {first}–{last} of {total.toLocaleString()}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="usa-button usa-button--outline"
          disabled={page === 0}
          onClick={() => onPage(Math.max(0, page - 1))}
        >
          Previous
        </button>
        <button
          type="button"
          className="usa-button usa-button--outline"
          disabled={page + 1 >= pages}
          onClick={() => onPage(Math.min(pages - 1, page + 1))}
        >
          Next
        </button>
      </div>
    </nav>
  );
}

function paged<T>(items: T[], page: number, pageSize: number): T[] {
  return items.slice(page * pageSize, (page + 1) * pageSize);
}

export function SourceInventoryAssets({
  data,
  search,
}: {
  data: Inventory;
  search: string;
}) {
  const needle = search.trim().toLowerCase();
  return (
    <SourceInventoryAssetsContent key={needle} data={data} needle={needle} />
  );
}

function SourceInventoryAssetsContent({
  data,
  needle,
}: {
  data: Inventory;
  needle: string;
}) {
  const [programPage, setProgramPage] = useState(0);
  const [canonicalPage, setCanonicalPage] = useState(0);
  const [supplementPage, setSupplementPage] = useState(0);
  const [supplementKind, setSupplementKind] = useState('all');
  const [workbookPage, setWorkbookPage] = useState(0);
  const [capturePage, setCapturePage] = useState(0);

  const programs = useMemo(
    () =>
      data.captured.byProgram.filter(item =>
        [
          item.program,
          item.occurrences,
          item.distinctPayloads,
          item.jurisdictions,
          item.undated,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );
  const canonicalPrograms = useMemo(
    () =>
      data.captured.canonicalByProgram.filter(item =>
        [
          item.canonicalProgram,
          item.mappingStatus,
          item.occurrences,
          item.distinctPayloads,
          item.rawAliases.join(' '),
          item.jurisdictions.join(' '),
          item.effectivePeriods.join(' '),
          item.taxYears.join(' '),
          Object.keys(item.ruleShapes).join(' '),
          item.installedRecords,
          item.exactInstalledPayloadMatches,
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );
  const supplemental = useMemo(
    () =>
      data.supplemental.records.filter(
        item =>
          (supplementKind === 'all' || item.kind === supplementKind) &&
          [
            item.kind,
            item.name,
            item.representation,
            item.programNamespace ?? '',
            item.jurisdiction ?? '',
            item.effectiveFrom ?? '',
            item.effectiveTo ?? '',
            item.sourceStatus ?? '',
            item.sourceDatabase ?? '',
            item.sourceId,
            item.locator,
            item.jsonPointer,
            item.contentSha256,
            item.inspection,
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle),
      ),
    [data, needle, supplementKind],
  );
  const workbookSheets = useMemo(
    () =>
      (data.workbookCapture?.workbooks ?? [])
        .flatMap(workbook => workbook.sheets.map(sheet => ({workbook, sheet})))
        .filter(({workbook, sheet}) =>
          [
            workbook.name,
            workbook.sha256,
            workbook.gridSha256,
            workbook.inspection,
            sheet.name,
            sheet.state,
            sheet.dataRows,
            sheet.cells,
            sheet.formulaCells,
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle),
        ),
    [data, needle],
  );
  const captures = useMemo(
    () =>
      data.sourceCaptures.filter(capture =>
        [
          capture.locator,
          capture.repository,
          capture.revision,
          capture.path,
          capture.blobSha,
          capture.sha256,
          capture.bytes ?? '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      ),
    [data, needle],
  );

  const pageSize = 20;
  const programRows = paged(programs, programPage, pageSize);
  const canonicalRows = paged(canonicalPrograms, canonicalPage, pageSize);
  const supplementRows = paged(supplemental, supplementPage, pageSize);
  const workbookRows = paged(workbookSheets, workbookPage, pageSize);
  const captureRows = paged(captures, capturePage, pageSize);

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="canonical-programs-heading"
        className="space-y-3 border-t pt-4"
      >
        <div>
          <h3 id="canonical-programs-heading" className="text-lg font-bold">
            Reconciled program-family coverage
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Conservative aliases group obvious jurisdiction-prefixed labels;
            original source labels remain attached to every occurrence.
            Unresolved labels stay visible. Payload hashes are not a count of
            unique legal rules, and an exact match to an installed record does
            not prove it is active or exercised by tests.
          </p>
        </div>
        {canonicalRows.length ? (
          <ul className="divide-y border-y">
            {canonicalRows.map(item => (
              <li key={item.canonicalProgram} className="space-y-2 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="font-semibold">{item.canonicalProgram}</h4>
                  <Chip
                    tone={item.mappingStatus === 'mapped' ? 'ok' : 'warn'}
                  >
                    {item.mappingStatus === 'mapped'
                      ? 'Alias mapped'
                      : 'Unresolved'}
                  </Chip>
                </div>
                <p className="text-sm">
                  {count(item.occurrences)} source occurrences ·{' '}
                  {count(item.distinctPayloads)} distinct record payload hashes
                  · {count(item.installedRecords)} installed runtime records ·{' '}
                  {count(item.exactInstalledPayloadMatches)} exact payload
                  matches
                </p>
                <p className="text-sm">
                  {count(item.jurisdictions.length)} jurisdiction labels ·{' '}
                  {count(item.effectivePeriods.length)} effective-period labels
                  · {count(item.taxYears.length)} tax-year labels ·{' '}
                  {count(Object.keys(item.ruleShapes).length)} source shapes
                </p>
                <details className="text-sm">
                  <summary className="cursor-pointer">
                    View retained aliases and shape counts
                  </summary>
                  <p className="mt-2 break-words">
                    Original labels: {item.rawAliases.join(', ') || 'none'}
                  </p>
                  <p className="mt-1 break-words">
                    Source shapes:{' '}
                    {Object.entries(item.ruleShapes)
                      .map(([shape, total]) => `${shape} (${count(total)})`)
                      .join(', ') || 'none'}
                  </p>
                  <p className="mt-1 break-words">
                    Installed shapes:{' '}
                    {Object.entries(item.installedRuleShapes)
                      .map(([shape, total]) => `${shape} (${count(total)})`)
                      .join(', ') || 'none'}
                  </p>
                  <p className="mt-1 break-words">
                    Installed record IDs:{' '}
                    {item.installedRuleIds.join(', ') || 'none'}
                  </p>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {needle
              ? 'No canonical program families match this search.'
              : 'No canonical program-family summary was reported.'}
          </Empty>
        )}
        <PageControls
          label="Canonical program families"
          page={canonicalPage}
          pageSize={pageSize}
          total={canonicalPrograms.length}
          onPage={setCanonicalPage}
        />
      </section>
      <section
        aria-labelledby="captured-programs-heading"
        className="space-y-3 border-t pt-4"
      >
        <div>
          <h3 id="captured-programs-heading" className="text-lg font-bold">
            Captured records by source program code
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Original source labels remain visible here. See the separate
            reconciled family view above for conservative aliases and unresolved
            mappings; alias grouping does not verify policy applicability.
          </p>
        </div>
        {programRows.length ? (
          <ul className="divide-y border-y">
            {programRows.map(item => (
              <li
                key={item.program}
                className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[minmax(10rem,1fr)_repeat(4,minmax(6rem,auto))] sm:items-center"
              >
                <h4 className="break-all font-mono font-semibold">
                  <InventoryTerm
                    termKey={item.termKey}
                    value={item.program}
                    glossary={data.glossary}
                  />
                </h4>
                <p className="text-sm">
                  <span className="font-semibold">
                    {count(item.occurrences)}
                  </span>{' '}
                  occurrences
                </p>
                <p className="text-sm">
                  <span className="font-semibold">
                    {count(item.distinctPayloads)}
                  </span>{' '}
                  distinct payloads
                </p>
                <p className="text-sm">
                  <span className="font-semibold">
                    {count(item.jurisdictions)}
                  </span>{' '}
                  jurisdiction codes
                </p>
                <p className="text-sm">
                  <span className="font-semibold">{count(item.undated)}</span>{' '}
                  with no effective start date
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {needle
              ? 'No captured program codes match this search.'
              : 'No captured program-code summary was reported.'}
          </Empty>
        )}
        <PageControls
          label="Captured program codes"
          page={programPage}
          pageSize={pageSize}
          total={programs.length}
          onPage={setProgramPage}
        />
      </section>

      <section
        aria-labelledby="supplemental-heading"
        className="space-y-3 border-t pt-4"
      >
        <div>
          <h3 id="supplemental-heading" className="text-lg font-bold">
            Supplemental database and decision assets
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Definitions, parameter-value metadata, and decision-graph nodes are
            separate source assets—not additional installed or approved rules.
            Source statuses are preserved verbatim and never mean current
            approval. {data.supplemental.limitation}
          </p>
          <p className="mt-2 text-sm font-medium">
            {count(data.supplemental.totalOccurrences)} extracted occurrences
            {Object.keys(data.supplemental.byKind).length > 0 && (
              <>
                {' '}
                ·{' '}
                {Object.entries(data.supplemental.byKind)
                  .map(([kind, total]) => `${readable(kind)}: ${count(total)}`)
                  .join(' · ')}
              </>
            )}
          </p>
        </div>
        <label
          className="block space-y-1 text-sm font-medium"
          htmlFor="supplement-kind"
        >
          <span>Supplemental asset type</span>
          <select
            id="supplement-kind"
            value={supplementKind}
            className="block min-h-11 w-full rounded border bg-background px-3 py-2 text-base sm:max-w-sm"
            onChange={event => {
              setSupplementKind(event.target.value);
              setSupplementPage(0);
            }}
          >
            <option value="all">All asset types</option>
            {Object.keys(data.supplemental.byKind)
              .sort()
              .map(kind => (
                <option key={kind} value={kind}>
                  {readable(kind)}
                </option>
              ))}
          </select>
        </label>
        {supplementRows.length ? (
          <ul className="space-y-3">
            {supplementRows.map(item => (
              <li
                key={item.occurrenceId}
                className="min-w-0 rounded border p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="break-words font-semibold">{item.name}</h4>
                    <p className="text-sm text-muted-foreground">
                      <InventoryTerm
                        termKey={item.termKeys.kind}
                        value={item.kind}
                        displayValue={readable(item.kind)}
                        glossary={data.glossary}
                      />{' '}
                      ·{' '}
                      <InventoryTerm
                        termKey={item.termKeys.representation}
                        value={item.representation}
                        displayValue={readable(item.representation)}
                        glossary={data.glossary}
                      />
                    </p>
                  </div>
                  <Chip tone="neutral">Source metadata · not approval</Chip>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold">Source program namespace</dt>
                    <dd className="break-all font-mono">
                      {item.programNamespace ? (
                        <InventoryTerm
                          termKey={item.termKeys.program!}
                          value={item.programNamespace}
                          glossary={data.glossary}
                        />
                      ) : (
                        'Unknown'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Jurisdiction code</dt>
                    <dd>
                      {item.jurisdiction ? (
                        <InventoryTerm
                          termKey={item.termKeys.jurisdiction!}
                          value={item.jurisdiction}
                          glossary={data.glossary}
                        />
                      ) : (
                        'Unknown'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Source status</dt>
                    <dd>
                      {item.sourceStatus ? (
                        <InventoryTerm
                          termKey={item.termKeys.status!}
                          value={item.sourceStatus}
                          glossary={data.glossary}
                        />
                      ) : (
                        'Unknown'
                      )}{' '}
                      — not current approval
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Source database</dt>
                    <dd className="break-words">
                      {item.sourceDatabase ?? 'Unknown'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Effective period</dt>
                    <dd>
                      {dateOrUnknown(item.effectiveFrom)} through{' '}
                      {dateOrUnknown(item.effectiveTo)}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Extraction inspection</dt>
                    <dd>
                      <InventoryTerm
                        termKey={item.termKeys.inspection}
                        value={item.inspection}
                        glossary={data.glossary}
                      />
                      ; does not certify full inspection
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-semibold">Source anchor</dt>
                    <dd className="break-all">
                      {item.locator}#{item.jsonPointer}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="font-semibold">Payload SHA-256</dt>
                    <dd className="break-all font-mono text-xs">
                      {item.contentSha256}
                    </dd>
                  </div>
                </dl>
                <SourceInventoryAssetDetail occurrenceId={item.occurrenceId} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {needle
              ? 'No supplemental assets match this search.'
              : 'No supplemental asset occurrences were extracted; absence does not establish absence of policy data.'}
          </Empty>
        )}
        <PageControls
          label="Supplemental assets"
          page={supplementPage}
          pageSize={pageSize}
          total={supplemental.length}
          onPage={setSupplementPage}
        />
      </section>

      <section
        aria-labelledby="workbooks-heading"
        className="space-y-3 border-t pt-4"
      >
        <div>
          <h3 id="workbooks-heading" className="text-lg font-bold">
            Workbook extraction
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {data.workbookCapture?.limitation ??
              'No workbook capture was reported.'}{' '}
            Structural extraction counts do not establish semantic review, full
            inspection, policy authority, or installed status.
          </p>
        </div>
        {workbookRows.length ? (
          <ul className="space-y-3">
            {workbookRows.map(({workbook, sheet}, index) => (
              <li
                key={`${workbook.sha256}:${sheet.name}:${index}`}
                className="min-w-0 rounded border p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="break-words font-semibold">
                      {workbook.name} / {sheet.name}
                    </h4>
                    <p className="text-sm">
                      Sheet state: {readable(sheet.state)} · Workbook capture:{' '}
                      {readable(workbook.inspection)}
                    </p>
                  </div>
                  <Chip tone="neutral">Extraction metadata only</Chip>
                </div>
                <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="font-semibold">Data rows</dt>
                    <dd>{count(sheet.dataRows)}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Cells</dt>
                    <dd>{count(sheet.cells)}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Formula cells</dt>
                    <dd>{count(sheet.formulaCells)}</dd>
                  </div>
                </dl>
                <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold">Workbook SHA-256</dt>
                    <dd className="break-all font-mono">{workbook.sha256}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Extracted grid SHA-256</dt>
                    <dd className="break-all font-mono">
                      {workbook.gridSha256}
                    </dd>
                  </div>
                </dl>
                <p className="mt-2 text-sm text-muted-foreground">
                  Extraction metrics describe workbook structure only. No
                  semantic review or content completeness is implied.
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <Empty>
            {needle
              ? 'No workbook sheets match this search.'
              : 'No workbook sheets were captured.'}
          </Empty>
        )}
        <PageControls
          label="Workbook sheets"
          page={workbookPage}
          pageSize={pageSize}
          total={workbookSheets.length}
          onPage={setWorkbookPage}
        />
      </section>

      <HistoricalDatabaseSchema data={data} search={needle} />

      <section
        aria-labelledby="upstream-captures-heading"
        className="space-y-3 border-t pt-4"
      >
        <div>
          <h3 id="upstream-captures-heading" className="text-lg font-bold">
            Upstream repository captures
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Repository, revision, and path identify a captured upstream anchor.
            Links are offered only when the capture SHA-256 matches the
            inventoried source SHA-256. A matching hash binds these bytes to
            that anchor; it does not establish full inspection, semantic
            correctness, or policy authority.
          </p>
        </div>
        {captureRows.length ? (
          <ul className="space-y-3">
            {captureRows.map((capture, index) => {
              const source = data.sources.find(
                item => item.locator === capture.locator,
              );
              const hashBound =
                !!source?.upstream && source.sha256 === capture.sha256;
              const url = repositoryUrl(capture);
              return (
                <li
                  key={`${capture.locator}|${capture.revision}|${index}`}
                  className="min-w-0 rounded border p-3 sm:p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h4 className="break-all font-semibold">
                      {capture.locator}
                    </h4>
                    <Chip tone={hashBound ? 'ok' : 'warn'}>
                      {hashBound
                        ? 'Hash-bound to inventoried source'
                        : 'Hash match not confirmed'}
                    </Chip>
                  </div>
                  <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="font-semibold">Repository</dt>
                      <dd className="break-all">{capture.repository}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Revision</dt>
                      <dd className="break-all font-mono">
                        {capture.revision}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Repository path</dt>
                      <dd className="break-all">{capture.path}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Blob object ID</dt>
                      <dd className="break-all font-mono">{capture.blobSha}</dd>
                    </div>
                    <div>
                      <dt className="font-semibold">
                        Captured content SHA-256
                      </dt>
                      <dd className="break-all font-mono text-xs">
                        {capture.sha256}
                      </dd>
                    </div>
                    <div>
                      <dt className="font-semibold">Captured bytes</dt>
                      <dd>{count(capture.bytes)}</dd>
                    </div>
                  </dl>
                  {url ? (
                    <a
                      className="mt-3 inline-block min-h-11 break-all text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open recorded source snapshot on GitHub (opens in a new
                      tab)
                    </a>
                  ) : (
                    <p className="mt-3 text-sm">
                      No external link: the stored repository locator is
                      invalid.
                    </p>
                  )}
                  <p className="mt-2 text-sm text-muted-foreground">
                    {hashBound
                      ? 'The local source hash matches this capture.'
                      : source
                        ? 'The local source differs from this historical capture.'
                        : 'This original is outside the local application-source scan; its stored capture is not a current local-byte verification.'}
                  </p>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty>
            {needle
              ? 'No repository captures match this search.'
              : 'No upstream repository captures were reported.'}
          </Empty>
        )}
        <PageControls
          label="Upstream repository captures"
          page={capturePage}
          pageSize={pageSize}
          total={captures.length}
          onPage={setCapturePage}
        />
      </section>
    </div>
  );
}
