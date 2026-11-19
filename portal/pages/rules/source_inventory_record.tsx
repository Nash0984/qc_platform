// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Displays a captured rule's original fields, citations and logic on demand.
 * @module pages/rules/source_inventory_record
 * @remarks
 * Data handled: captured policy records and source provenance, rendered as text.
 * Access: the source-detail API independently requires sign-in and config:read.
 */
import {useState} from 'react';
import {api, errText} from '@/lib/api';
import type {
  CapturedRecord,
  CapturedRuleSourceDetail,
  CapturedRuleSourceField,
  InventoryGlossaryEntry,
} from './source_inventory_types';
import {InventoryTerm} from './source_inventory_glossary';

const pretty = (value: unknown) =>
  JSON.stringify(value, null, 2) ?? String(value);
const readableTerm = (value: string) =>
  value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();

function SourceFieldList({
  title,
  emptyText,
  fields,
  glossary,
}: {
  title: string;
  emptyText: string;
  fields: CapturedRuleSourceField[];
  glossary: InventoryGlossaryEntry[];
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <h6 className="font-semibold">{title}</h6>
      {fields.length ? (
        <dl className="mt-2 space-y-3">
          {fields.map((field, index) => (
            <div
              key={`${field.path}-${index}`}
              className="min-w-0 rounded border p-2"
            >
              <dt className="break-all font-mono text-xs">
                {field.path}{' '}
                <span className="font-sans">
                  (
                  <InventoryTerm
                    termKey={field.termKey}
                    value={field.key}
                    glossary={glossary}
                  />
                  )
                </span>
              </dt>
              <dd>
                <pre className="mt-1 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">
                  {pretty(field.value)}
                </pre>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{emptyText}</p>
      )}
    </section>
  );
}

function SourceJson({title, value}: {title: string; value: unknown}) {
  return (
    <details className="min-w-0 rounded border p-3">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <pre
        role="region"
        tabIndex={0}
        aria-label={title}
        className="mt-2 max-h-96 max-w-full overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-xs"
      >
        {pretty(value)}
      </pre>
    </details>
  );
}

export function SourceInventoryRecord({
  record,
  glossary,
}: {
  record: CapturedRecord;
  glossary: InventoryGlossaryEntry[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<CapturedRuleSourceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const panelId = `source-record-${record.occurrenceId}`;

  const toggleDetails = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (detail || loading) return;
    setLoading(true);
    setError('');
    try {
      const result = await api<CapturedRuleSourceDetail>(
        'GET',
        `/api/rules/inventory/records/${encodeURIComponent(record.occurrenceId)}`,
      );
      setDetail(result);
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setLoading(false);
    }
  };

  return (
    <li className="min-w-0 rounded border p-3 text-sm">
      <h5 className="break-all font-semibold">{record.id}</h5>
      <p className="flex flex-wrap items-center gap-1">
        <InventoryTerm
          termKey={record.termKeys.program}
          value={record.program}
          glossary={glossary}
        />
        ·{' '}
        <InventoryTerm
          termKey={record.termKeys.jurisdiction}
          value={record.jurisdiction}
          glossary={glossary}
        />
        ·{' '}
        <InventoryTerm
          termKey={record.termKeys.kind}
          value={record.kind}
          displayValue={readableTerm(record.kind)}
          glossary={glossary}
        />
        ·{' '}
        <InventoryTerm
          termKey={record.termKeys.status}
          value={record.status}
          glossary={glossary}
        />
      </p>
      <p className="flex flex-wrap items-center gap-1">
        Representation:{' '}
        <InventoryTerm
          termKey={record.termKeys.representation}
          value={record.representation}
          displayValue={readableTerm(record.representation)}
          glossary={glossary}
        />
        . Source-declared product:{' '}
        {record.sourceDeclaredProduct && record.termKeys.product ? (
          <InventoryTerm
            termKey={record.termKeys.product}
            value={record.sourceDeclaredProduct}
            glossary={glossary}
          />
        ) : (
          'not specified'
        )}
        .
      </p>
      <p>
        Canonical program family: {record.canonicalProgram} (
        {record.mappingStatus}; {record.mappingBasis}). Original source program
        label remains {record.program}.
      </p>
      <p>
        Tax year declared in source:{' '}
        {record.declaredTaxYear ?? 'Unknown / not recorded'}
      </p>
      <p>
        Effective {record.effective.from ?? 'date not recorded'} through{' '}
        {record.effective.to ?? 'open ended'}
      </p>
      <p className="break-all">
        {record.locator}#{record.jsonPointer}
      </p>
      <p>
        {record.matchesInstalledPayload
          ? 'Exact payload also present in this runtime'
          : 'No exact payload match in this runtime'}
        . Inspection: {record.inspection}.
      </p>
      <p className="break-all font-mono text-xs">
        Payload SHA-256: {record.contentSha256}
      </p>
      <p className="text-muted-foreground">
        Citation and logic fields are shown from the original source when
        expanded. The complete source record remains available even when its
        field names differ.
      </p>
      <button
        type="button"
        className="usa-button usa-button--outline mt-3 min-h-11"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => void toggleDetails()}
        disabled={loading}
      >
        {loading
          ? 'Loading source record…'
          : expanded
            ? 'Hide full source record'
            : error
              ? 'Retry source record'
              : 'Show citation, logic, and full record'}
      </button>
      <section
        id={panelId}
        aria-label={`Full source details for ${record.id}`}
        hidden={!expanded}
        className="mt-4 min-w-0 space-y-4 border-t pt-4"
      >
        {expanded && (
          <>
            {loading && (
              <p role="status" className="text-muted-foreground">
                Loading the original source record…
              </p>
            )}
            {error && (
              <p role="alert" className="break-words text-destructive">
                {error}
              </p>
            )}
            {detail && (
              <>
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  <SourceFieldList
                    title="Source citations and authority"
                    fields={detail.citationFields}
                    glossary={glossary}
                    emptyText="No separately named citation or authority field was found. Check the complete source record below; a source may express its citation in another field or in prose."
                  />
                  <SourceFieldList
                    title="Source logic and expressions"
                    fields={detail.logicFields}
                    glossary={glossary}
                    emptyText="No separately named logic field was found. Check the complete source record below; logic may use another representation or field name."
                  />
                </div>
                <dl className="grid min-w-0 grid-cols-1 gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold">
                      Source locator and pointer
                    </dt>
                    <dd className="break-all">
                      {detail.locator}#{detail.jsonPointer}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Captured value pointer</dt>
                    <dd className="break-all">
                      {detail.capturedValueJsonPointer}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Source file SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.sourceSha256 ?? 'Not recorded'}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Captured value SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.capturedValueSha256}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Policy payload SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.contentSha256}
                    </dd>
                  </div>
                </dl>
                {detail.sourceDocumentMetadata && (
                  <SourceJson
                    title="Source file context and attribution"
                    value={detail.sourceDocumentMetadata}
                  />
                )}
                <SourceJson
                  title="Complete original source record"
                  value={detail.sourceRecord}
                />
                {!detail.capturedValueIsSourceRecord && (
                  <SourceJson
                    title="Exact value at the captured source pointer"
                    value={detail.capturedValue}
                  />
                )}
                {!detail.policyPayloadIsCapturedValue && (
                  <SourceJson
                    title="Policy record inside the source wrapper"
                    value={detail.policyPayload}
                  />
                )}
              </>
            )}
          </>
        )}
      </section>
    </li>
  );
}
