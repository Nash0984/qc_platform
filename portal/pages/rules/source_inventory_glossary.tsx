// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Displays the shared glossary and inline definitions for source terms.
 * @module pages/rules/source_inventory_glossary
 * @remarks
 * Data handled: policy terminology, source labels and common term keys.
 * Access: rendered within the permission-gated source inventory.
 */
import type {InventoryGlossaryEntry} from './source_inventory_types';

function TermDefinition({
  termKey,
  value,
  displayValue,
  glossary,
}: {
  termKey: string;
  value: string;
  displayValue?: string;
  glossary: InventoryGlossaryEntry[];
}) {
  const entry = glossary.find(item => item.key === termKey);
  return (
    <details className="inline-block max-w-full align-middle">
      <summary
        className="cursor-pointer break-words underline decoration-dotted underline-offset-2"
        aria-label={`Definition for ${value}`}
      >
        {displayValue ?? value}
      </summary>
      <div className="mt-1 max-w-xl rounded border bg-background p-2 text-sm shadow-sm">
        <p>
          {entry?.definition ?? 'No glossary entry is available for this term.'}
        </p>
        {entry && (
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
            Shared key: {entry.key}
          </p>
        )}
      </div>
    </details>
  );
}

export function InventoryTerm({
  termKey,
  value,
  displayValue,
  glossary,
}: {
  termKey: string;
  value: string;
  displayValue?: string;
  glossary: InventoryGlossaryEntry[];
}) {
  return (
    <TermDefinition
      termKey={termKey}
      value={value}
      displayValue={displayValue}
      glossary={glossary}
    />
  );
}

export function InventorySourceTerm({
  domain,
  value,
  displayValue,
  glossary,
}: {
  domain: InventoryGlossaryEntry['domain'];
  value: string;
  displayValue?: string;
  glossary: InventoryGlossaryEntry[];
}) {
  const entry = glossary.find(
    item => item.domain === domain && item.aliases.includes(value),
  );
  return entry ? (
    <InventoryTerm
      termKey={entry.key}
      value={value}
      displayValue={displayValue}
      glossary={glossary}
    />
  ) : (
    <span>{displayValue ?? value}</span>
  );
}

export function SourceInventoryGlossary({
  entries,
  search,
}: {
  entries: InventoryGlossaryEntry[];
  search: string;
}) {
  const needle = search.trim().toLocaleLowerCase();
  const visible = entries.filter(entry =>
    [entry.term, entry.domain, entry.key, entry.definition, ...entry.aliases]
      .join(' ')
      .toLocaleLowerCase()
      .includes(needle),
  );

  return (
    <section aria-labelledby="source-inventory-glossary-heading">
      <details className="rounded border p-3">
        <summary
          id="source-inventory-glossary-heading"
          className="cursor-pointer font-semibold"
        >
          Shared glossary ({visible.length.toLocaleString()} of{' '}
          {entries.length.toLocaleString()} terms)
        </summary>
        <p className="mt-2 text-sm text-muted-foreground">
          Each term has one stable shared key and one plain-language
          explanation. Source-coded labels are preserved; where a full meaning
          has not been verified, the definition says so rather than guessing.
        </p>
        {visible.length ? (
          <dl className="mt-3 grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            {visible.map(entry => (
              <div key={entry.key} className="min-w-0 rounded border p-3">
                <dt className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="break-words">{entry.term}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs font-normal">
                    {entry.domain.replaceAll('_', ' ')}
                  </span>
                </dt>
                <dd className="mt-1 text-sm">{entry.definition}</dd>
                {entry.aliases.length > 1 && (
                  <dd className="mt-1 break-words text-xs text-muted-foreground">
                    Source spellings: {entry.aliases.join(', ')}
                  </dd>
                )}
                <dd className="mt-2 break-all font-mono text-xs text-muted-foreground">
                  {entry.key}
                </dd>
                <dd className="mt-1 text-xs text-muted-foreground">
                  {entry.definitionBasis === 'curated_common_vocabulary'
                    ? 'Shared inventory definition'
                    : 'Source label preserved; expanded meaning not verified'}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            No glossary terms match the current search.
          </p>
        )}
      </details>
    </section>
  );
}
