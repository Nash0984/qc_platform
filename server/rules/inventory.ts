// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Reconciles existing source registers with current runtime rule counts.
 * @module rules/inventory
 * @remarks
 * Data handled: source metadata and requested source-record details. Full inventories
 * stay compact; original source objects are served individually behind config:read.
 * Access: the route requires sign-in; no remote databases are connected here.
 */
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {resolve, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {z} from 'zod';
import type {RuleRecord} from './types.js';
import {
  summarizePortfolioCapture,
  summarizeSqlReconciliation,
  withPortfolioCaptureEvidence,
} from './inventory_portfolio.js';
import {
  captureSupplementalAssets,
  linkInventoryProvenance,
  summarizeWorkbookCapture,
  summarizeHistoricalSchema,
} from './inventory_assets.js';
import {
  buildInventoryGlossary,
  inventoryTermKey,
  type InventoryTermDomain,
} from './inventory_glossary.js';
import {buildSqlDefinitionGroups} from './inventory_sql.js';

export const INVENTORY_SCOPE =
  'The entire U.S. social safety net and tax preparation and filing, across federal, state, DC, territorial, tribal, county, city and other local jurisdictions, including historical policy periods. Discovery is not limited to programs currently installed.';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const digest = (bytes: string | Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');
/** Content hashes are independent of JSON object-key order, never of array order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
const ruleShape = z.object({
  id: z.string(),
  jurisdiction: z.string(),
  program: z.string(),
  kind: z.string(),
  status: z.string(),
  effective: z.object({from: z.string(), to: z.string().optional()}),
  taxYear: z.union([z.string(), z.number().int()]).optional(),
});
const priorRegisterSchema = z.object({
  date: z.string(),
  completion: z.string(),
  sourceFamilies: z.array(
    z.object({
      name: z.string(),
      path: z.string(),
      kind: z.string(),
      content: z.string(),
    }),
  ),
  findings: z.array(z.unknown()),
  decisionEvidence: z.array(z.unknown()),
  unresolved: z.array(z.string()),
});
const nativeRuleShape = z.object({
  id: z.string(),
  jurisdictionCode: z.string(),
  programCode: z.string(),
  ruleType: z.string(),
  effectiveDate: z.string().nullable(),
  expirationDate: z.string().nullable().optional(),
  ownerProduct: z.string(),
  representation: z.string(),
  taxYear: z.union([z.string(), z.number().int()]).optional(),
});
const snapshotRuleShape = z.object({
  rule_key: z.string(),
  record: ruleShape.extend({status: z.string().optional()}),
});
const ontologyRuleShape = z.object({
  ruleId: z.string(),
  program: z.string(),
  jurisdiction: z.string(),
  hasLogic: z.string(),
  hasText: z.string(),
  taxYear: z.union([z.string(), z.number().int()]).optional(),
});
const repositoryCensusSchema = z.object({
  observedAt: z.string(),
  repositories: z.array(
    z.object({
      repository: z.string(),
      revision: z.string().optional(),
      files: z.number().int().optional(),
      recursiveTreeTruncated: z.boolean().optional(),
      status: z.string(),
      inspection: z.string(),
    }),
  ),
});
const driveCensusSchema = z.object({
  observedAt: z.string(),
  pages: z.number().int(),
  count: z.number().int(),
  censusComplete: z.boolean(),
  contentInspection: z.string(),
  types: z.record(z.string(), z.number().int()),
});

export interface ProjectedCapturedRule {
  id: string;
  jurisdiction: string;
  program: string;
  kind: string;
  status: string;
  effective: {from: string | null; to?: string};
  taxYear?: string | number;
  declaredTaxYear: string | number | null;
  sourceDeclaredProduct: string | null;
  representation: string;
}

/** Shape projection preserves native codes; it neither translates nor executes logic. */
export function projectCapturedRule(
  candidate: unknown,
): ProjectedCapturedRule | null {
  const local = ruleShape.safeParse(candidate);
  if (local.success)
    return {
      ...local.data,
      declaredTaxYear: local.data.taxYear ?? null,
      sourceDeclaredProduct: null,
      representation: 'qc_rule_record',
    };
  const native = nativeRuleShape.safeParse(candidate);
  if (!native.success) {
    const snapshot = snapshotRuleShape.safeParse(candidate);
    if (snapshot.success)
      return {
        ...snapshot.data.record,
        status: snapshot.data.record.status ?? 'not_recorded_in_source',
        declaredTaxYear: snapshot.data.record.taxYear ?? null,
        sourceDeclaredProduct: null,
        representation: 'qc_database_snapshot_record',
      };
    const ontology = ontologyRuleShape.safeParse(candidate);
    if (!ontology.success) return null;
    return {
      id: ontology.data.ruleId,
      program: ontology.data.program,
      jurisdiction: ontology.data.jurisdiction,
      kind: 'ontology_predicate',
      effective: {from: null},
      status: 'not_recorded_in_source',
      declaredTaxYear: ontology.data.taxYear ?? null,
      sourceDeclaredProduct: null,
      representation: 'ontology_predicate',
    };
  }
  const r = native.data;
  return {
    id: r.id,
    jurisdiction: r.jurisdictionCode,
    program: r.programCode,
    kind: r.ruleType,
    status: 'not_recorded_in_source',
    effective: {
      from: r.effectiveDate,
      ...(r.expirationDate ? {to: r.expirationDate} : {}),
    },
    sourceDeclaredProduct: r.ownerProduct,
    declaredTaxYear: r.taxYear ?? null,
    representation: r.representation,
  };
}
const inspectionSchema = z.enum([
  'discovered_unread',
  'content_read_partial',
  'content_read_complete',
  'content_reviewed',
  'classified_after_review',
  'unreadable',
]);
const reviewSchema = z.object({
  schemaVersion: z.literal(1),
  reviews: z.array(
    z.object({
      locator: z.string(),
      sha256: z.string().regex(/^[a-f0-9]{64}$/),
      inspection: inspectionSchema,
      classification: z.string(),
      note: z.string(),
    }),
  ),
});
const tableSchema = z.object({
  table_schema: z.string(),
  table_name: z.string(),
  table_type: z.string(),
});
const catalogSchema = z.object({
  schemaVersion: z.literal(1),
  observedAt: z.string().datetime(),
  projects: z.number().int().nonnegative(),
  branches: z.number().int().nonnegative(),
  databases: z.number().int().nonnegative(),
  entries: z.array(
    z.object({
      projectId: z.string(),
      projectName: z.string(),
      branchId: z.string(),
      branchName: z.string(),
      database: z.string(),
      state: z.string(),
      inspection: z.literal('metadata_read'),
      tableCount: z.number().int().nonnegative().nullable(),
      tables: z.array(tableSchema),
      note: z.string(),
    }),
  ),
});

export interface InventorySource {
  id: string;
  locator: string;
  origin: string;
  sha256: string | null;
  inspection: z.infer<typeof inspectionSchema>;
  classification: string;
  recordCount: number | null;
  countsAs: string;
  note: string;
  extraction: 'parsed' | 'bytes_hashed' | 'not_read';
  bytes: number | null;
  reviewFreshness: 'not_reviewed' | 'current' | 'changed_since_review';
}

/** Extract counts only from an actual structured array; never guess from file names. */
export function countStructuredRecords(value: unknown): number | null {
  if (Array.isArray(value)) return value.length;
  if (typeof value !== 'object' || value === null) return null;
  const obj = value as Record<string, unknown>;
  for (const key of [
    'rules',
    'records',
    'objects',
    'entries',
    'sources',
    'files',
  ]) {
    if (Array.isArray(obj[key])) return obj[key].length;
  }
  return null;
}

/**
 * Reuse original locators as identities. Hashing/JSON parsing is mechanical
 * extraction, NOT a claim that an agent reviewed any or all of the content.
 */
export async function collectInventorySources(
  root = ROOT,
  parsedSnapshots?: Map<string, unknown>,
) {
  const sources: InventorySource[] = [];
  // These are existing registers/staging roots, not a policy-scope exclusion
  // list. The rest of the portfolio remains an explicit outstanding census.
  const roots = ['settings', 'research', 'analysis'];
  let reviews: z.infer<typeof reviewSchema>['reviews'] = [];
  try {
    reviews = reviewSchema.parse(
      JSON.parse(
        await readFile(
          resolve(root, 'research/rules-inventory/reviews.json'),
          'utf8',
        ),
      ),
    ).reviews;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  const reviewByPath = new Map(reviews.map(r => [r.locator, r]));
  const seen = new Set<string>();
  async function visit(path: string, origin: string): Promise<void> {
    const full = resolve(root, path);
    let entries;
    try {
      entries = await readdir(full, {withFileTypes: true});
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        sources.push({
          id: digest(path),
          locator: path,
          origin,
          sha256: null,
          inspection: 'unreadable',
          classification: 'unclassified',
          recordCount: null,
          countsAs: 'Unavailable source',
          note: 'Known locator is absent in this checkout; not evidence of missing policy.',
          extraction: 'not_read',
          bytes: null,
          reviewFreshness: 'not_reviewed',
        });
        return;
      }
      if ((e as NodeJS.ErrnoException).code !== 'ENOTDIR') throw e;
      entries = null;
    }
    if (entries) {
      for (const entry of entries.sort((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        // Do not traverse symlinks outside the explicitly enumerated roots.
        if (!entry.isSymbolicLink())
          await visit(`${path}/${entry.name}`, origin);
      }
      return;
    }
    const locator = relative(root, full).replaceAll('\\', '/');
    // These generated views point back to these sources; never ingest them
    // into themselves. The index is exposed separately as portableCorpus.
    if (
      locator === 'research/rules-inventory/portable-corpus-index.json' ||
      locator === 'research/rules-inventory/README.md'
    )
      return;
    if (seen.has(locator)) return;
    seen.add(locator);
    const bytes = await readFile(full);
    const hash = digest(bytes);
    let recordCount: number | null = null;
    let extraction: InventorySource['extraction'] = 'bytes_hashed';
    // Parse by content, not extension. Non-JSON formats remain unreviewed;
    // CSV footers/sentinels are deliberately not counted as capability records.
    try {
      const parsed: unknown = JSON.parse(bytes.toString('utf8'));
      recordCount = countStructuredRecords(parsed);
      parsedSnapshots?.set(locator, parsed);
      extraction = 'parsed';
    } catch {
      // This is a legitimate non-JSON source, not an extraction certification.
    }
    const review = reviewByPath.get(locator);
    const fresh = review?.sha256 === hash;
    sources.push({
      id: digest(locator),
      locator,
      origin,
      sha256: hash,
      inspection: fresh ? review.inspection : 'discovered_unread',
      classification: fresh ? review.classification : 'unclassified',
      recordCount,
      countsAs:
        recordCount === null
          ? 'Source file; no reliable structured-record count extracted'
          : 'Array entries only; may include versions, tests, duplicates or source locators',
      note: fresh
        ? review.note
        : review
          ? 'Content changed since the recorded review; review must be repeated.'
          : 'Mechanically captured only. Full-content reading, semantic review, authority verification and installation are not established.',
      extraction,
      bytes: bytes.length,
      reviewFreshness: review
        ? fresh
          ? 'current'
          : 'changed_since_review'
        : 'not_reviewed',
    });
  }
  for (const path of roots) await visit(path, path);
  return sources.sort((a, b) => a.locator.localeCompare(b.locator));
}

export function summarizeInstalledRecords(records: RuleRecord[]) {
  const programs = new Map<
    string,
    {
      program: string;
      records: number;
      kinds: Record<string, number>;
      statuses: Record<string, number>;
    }
  >();
  for (const record of records) {
    let group = programs.get(record.program);
    if (!group) {
      group = {
        program: record.program,
        records: 0,
        kinds: Object.create(null) as Record<string, number>,
        statuses: Object.create(null) as Record<string, number>,
      };
      programs.set(record.program, group);
    }
    group.records++;
    group.kinds[record.kind] = (group.kinds[record.kind] ?? 0) + 1;
    group.statuses[record.status] = (group.statuses[record.status] ?? 0) + 1;
  }
  const byProgram = [...programs.values()]
    .sort((a, b) => a.program.localeCompare(b.program))
    .map(group => ({
      ...group,
      termKeys: {
        program: inventoryTermKey('program', group.program),
        kinds: Object.fromEntries(
          Object.keys(group.kinds).map(kind => [
            kind,
            inventoryTermKey('kind', kind),
          ]),
        ),
        statuses: Object.fromEntries(
          Object.keys(group.statuses).map(status => [
            status,
            inventoryTermKey('status', status),
          ]),
        ),
      },
    }));
  return {
    totalRecords: records.length,
    byProgram,
  };
}

/** Program is part of identity: similarly named tax and benefit rules must not merge. */
export function inventoryRuleIdentity(record: {
  id: string;
  program: string;
  jurisdiction: string;
  effective: {from: string | null; to?: string};
  declaredTaxYear?: string | number | null;
}) {
  return canonicalJson([
    record.program,
    record.jurisdiction,
    record.id,
    record.effective.from,
    record.effective.to ?? null,
    record.declaredTaxYear ?? null,
  ]);
}

export interface CapturedRuleSourceField {
  path: string;
  key: string;
  termKey: string;
  value: unknown;
}

export interface CapturedRuleSourceDetail {
  occurrenceId: string;
  sourceId: string;
  locator: string;
  sourceSha256: string | null;
  jsonPointer: string;
  capturedValueJsonPointer: string;
  contentSha256: string;
  capturedValueSha256: string;
  capturedValueIsSourceRecord: boolean;
  policyPayloadIsCapturedValue: boolean;
  sourceDocumentMetadata: Record<string, unknown> | null;
  sourceRecord: unknown;
  capturedValue: unknown;
  policyPayload: unknown;
  citationFields: CapturedRuleSourceField[];
  logicFields: CapturedRuleSourceField[];
}

const sourceFields = (
  value: unknown,
  keyPattern: RegExp,
): CapturedRuleSourceField[] => {
  const matches: CapturedRuleSourceField[] = [];
  const stack: {value: unknown; path: string}[] = [{value, path: ''}];
  while (stack.length) {
    const current = stack.pop()!;
    if (Array.isArray(current.value)) {
      for (let index = current.value.length - 1; index >= 0; index--)
        stack.push({
          value: current.value[index],
          path: `${current.path}/${index}`,
        });
    } else if (current.value !== null && typeof current.value === 'object') {
      const entries = Object.entries(current.value as Record<string, unknown>);
      for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index];
        if (!entry) continue;
        const [key, child] = entry;
        const path = `${current.path}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
        if (keyPattern.test(key))
          matches.push({
            path,
            key,
            termKey: inventoryTermKey('field', key),
            value: child,
          });
        stack.push({value: child, path});
      }
    }
  }
  return matches;
};

let capturedSourceDetails = new Map<string, CapturedRuleSourceDetail>();
let capturedSourceDetailsReady = false;

function rememberCapturedSourceDetails(details: CapturedRuleSourceDetail[]) {
  capturedSourceDetails = new Map(
    details.map(detail => [detail.occurrenceId, detail]),
  );
  capturedSourceDetailsReady = true;
}

export function hasCapturedRuleSourceDetails() {
  return capturedSourceDetailsReady;
}

export function getCapturedRuleSourceDetail(occurrenceId: string) {
  return capturedSourceDetails.get(occurrenceId) ?? null;
}

/** Preserve every source occurrence, including identical and conflicting payloads. */
export function captureLocalRuleMetadata(
  sources: InventorySource[],
  installed: RuleRecord[],
  parsedSnapshots: ReadonlyMap<string, unknown>,
) {
  const installedHashes = new Set(installed.map(r => digest(canonicalJson(r))));
  const records: (NonNullable<ReturnType<typeof projectCapturedRule>> & {
    termKeys: {
      program: string;
      jurisdiction: string;
      kind: string;
      status: string;
      representation: string;
      product: string | null;
    };
    identity: string;
    occurrenceId: string;
    contentSha256: string;
    capturedValueSha256: string;
    capturedValueJsonPointer: string;
    sourceId: string;
    locator: string;
    jsonPointer: string;
    matchesInstalledPayload: boolean;
    inspection: InventorySource['inspection'];
    authorityVerified: false;
    interpretation: string;
  })[] = [];
  const sourceDetails: CapturedRuleSourceDetail[] = [];
  const extractionCoverage = [];
  for (const source of sources.filter(s => s.extraction === 'parsed')) {
    // Reuse the exact bytes hashed during collection, never a later file version.
    const value = parsedSnapshots.get(source.locator);
    const envelope =
      value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    const arrayKey = ['rules', 'records'].find(key =>
      Array.isArray(envelope?.[key]),
    );
    const candidates: unknown[] = Array.isArray(value)
      ? value
      : arrayKey
        ? (envelope![arrayKey] as unknown[])
        : [];
    let projectedItems = 0;
    for (const [index, candidate] of candidates.entries()) {
      const wrapper =
        candidate !== null &&
        typeof candidate === 'object' &&
        !Array.isArray(candidate)
          ? (candidate as Record<string, unknown>)
          : null;
      // Native records also carry payload fields. Preserve their envelope
      // rather than mistaking them for reconstructed workbook wrappers.
      const envelopeRule = projectCapturedRule(candidate);
      const hasPayload =
        envelopeRule === null &&
        wrapper !== null &&
        Object.hasOwn(wrapper, 'payload');
      const payload = hasPayload ? wrapper.payload : candidate;
      const rule = envelopeRule ?? projectCapturedRule(payload);
      if (!rule) continue;
      projectedItems++;
      const databaseRow =
        !ruleShape.safeParse(payload).success &&
        !nativeRuleShape.safeParse(payload).success &&
        snapshotRuleShape.safeParse(payload).success;
      const policyPayload = databaseRow
        ? (payload as Record<string, unknown>).record
        : payload;
      const contentSha256 = digest(canonicalJson(policyPayload));
      const capturedValueSha256 = digest(canonicalJson(payload));
      const capturedValueJsonPointer = `${Array.isArray(value) ? '' : `/${arrayKey}`}/${index}${hasPayload ? '/payload' : ''}`;
      const jsonPointer = `${capturedValueJsonPointer}${databaseRow ? '/record' : ''}`;
      const occurrenceId = digest(
        canonicalJson([source.id, source.sha256, jsonPointer, contentSha256]),
      );
      const sourceDeclaredProduct =
        rule.sourceDeclaredProduct ??
        (typeof envelope?.sourcePlatform === 'string'
          ? envelope.sourcePlatform
          : null);
      records.push({
        ...rule,
        termKeys: {
          program: inventoryTermKey('program', rule.program),
          jurisdiction: inventoryTermKey('jurisdiction', rule.jurisdiction),
          kind: inventoryTermKey('kind', rule.kind),
          status: inventoryTermKey('status', rule.status),
          representation: inventoryTermKey(
            'representation',
            rule.representation,
          ),
          product: sourceDeclaredProduct
            ? inventoryTermKey('product', sourceDeclaredProduct)
            : null,
        },
        sourceDeclaredProduct,
        identity: inventoryRuleIdentity(rule),
        occurrenceId,
        contentSha256,
        capturedValueSha256,
        capturedValueJsonPointer,
        sourceId: source.id,
        locator: source.locator,
        jsonPointer,
        matchesInstalledPayload: installedHashes.has(contentSha256),
        inspection: source.inspection,
        authorityVerified: false,
        interpretation:
          'Mechanically extracted rule-shaped record. No legal approval or policy completeness implied.',
      });
      sourceDetails.push({
        occurrenceId,
        sourceId: source.id,
        locator: source.locator,
        sourceSha256: source.sha256,
        jsonPointer,
        capturedValueJsonPointer,
        contentSha256,
        capturedValueSha256,
        capturedValueIsSourceRecord: payload === candidate,
        policyPayloadIsCapturedValue: policyPayload === payload,
        sourceDocumentMetadata:
          envelope && arrayKey
            ? Object.fromEntries(
                Object.entries(envelope).filter(([key]) => key !== arrayKey),
              )
            : null,
        sourceRecord: candidate,
        capturedValue: payload,
        policyPayload,
        citationFields: sourceFields(
          candidate,
          /citat|statute|regulation|authority/i,
        ),
        logicFields: sourceFields(
          candidate,
          /logic|expression|expr|axiom|predicate|condition|constraint|formula|solver|rule.?body/i,
        ),
      });
    }
    if (candidates.length)
      extractionCoverage.push({
        sourceId: source.id,
        locator: source.locator,
        structuredItems: candidates.length,
        projectedItems,
        unmappedItems: candidates.length - projectedItems,
        note: 'Items not projected as rule records remain in their source and may appear as supplemental assets. No scope exclusion is implied.',
      });
  }
  const byIdentity = new Map<string, Set<string>>();
  for (const record of records) {
    if (!byIdentity.has(record.identity))
      byIdentity.set(record.identity, new Set());
    byIdentity.get(record.identity)!.add(record.contentSha256);
  }
  const programs = [...new Set(records.map(r => r.program))]
    .sort()
    .map(program => {
      const group = records.filter(r => r.program === program);
      return {
        program,
        termKey: inventoryTermKey('program', program),
        occurrences: group.length,
        distinctPayloads: new Set(group.map(r => r.contentSha256)).size,
        jurisdictions: new Set(group.map(r => r.jurisdiction)).size,
        undated: group.filter(r => r.effective.from === null).length,
      };
    });
  const glossaryTerms: {domain: InventoryTermDomain; term: string}[] = [];
  for (const record of records) {
    glossaryTerms.push(
      {domain: 'program', term: record.program},
      {domain: 'jurisdiction', term: record.jurisdiction},
      {domain: 'kind', term: record.kind},
      {domain: 'status', term: record.status},
      {domain: 'representation', term: record.representation},
    );
    if (record.sourceDeclaredProduct)
      glossaryTerms.push({
        domain: 'product',
        term: record.sourceDeclaredProduct,
      });
  }
  for (const source of sources) {
    glossaryTerms.push(
      {domain: 'inspection', term: source.inspection},
      {domain: 'classification', term: source.classification},
      {domain: 'extraction', term: source.extraction},
      {domain: 'freshness', term: source.reviewFreshness},
    );
  }
  for (const detail of sourceDetails) {
    for (const field of sourceFields(detail.sourceRecord, /.+/))
      glossaryTerms.push({domain: 'field', term: field.key});
  }
  return {
    records,
    sourceDetails,
    glossary: buildInventoryGlossary(glossaryTerms),
    byProgram: programs,
    extractionCoverage,
    totalOccurrences: records.length,
    distinctPayloads: new Set(records.map(r => r.contentSha256)).size,
    identitiesWithDifferentPayloads: [...byIdentity.entries()]
      .filter(([, hashes]) => hashes.size > 1)
      .map(([identity]) => identity),
    limitation:
      'Different payloads under one identity are review candidates, not automatically legal conflicts. Nonmatching formats remain unreviewed; they are not out of scope.',
  };
}

/** Read-only reconciliation. Installed counts always come from the caller's scoped DB. */
export async function buildRulesInventory(
  records: RuleRecord[],
  root = ROOT,
  options: {
    inspectRuntimeEvidence?: boolean;
    includeSourceDetails?: boolean;
  } = {},
) {
  const parsedSnapshots = new Map<string, unknown>();
  const collected = await collectInventorySources(root, parsedSnapshots);
  const {sources, captures} = linkInventoryProvenance(
    collected,
    parsedSnapshots.get(
      'research/rules-mining/recovered-jawnarch/provenance.json',
    ),
  );
  const externalCatalog = catalogSchema.parse(
    parsedSnapshots.get('research/rules-mining/neon-catalog.json'),
  );
  const priorRegister = priorRegisterSchema.parse(
    parsedSnapshots.get(
      'research/rules-mining/recovered-jawnarch/findings.json',
    ),
  );
  const discovery = {
    github: repositoryCensusSchema.parse(
      parsedSnapshots.get('research/rules-mining/github-census-summary.json'),
    ),
    drive: driveCensusSchema.parse(
      parsedSnapshots.get('research/rules-mining/drive-census-summary.json'),
    ),
  };
  const reviewed = sources.filter(
    s =>
      s.inspection === 'content_reviewed' ||
      s.inspection === 'classified_after_review',
  );
  let portfolioCapture = summarizePortfolioCapture(
    parsedSnapshots.get('research/rules-mining/portfolio-capture-summary.json'),
    sources,
  );
  if (options.inspectRuntimeEvidence) {
    portfolioCapture = await withPortfolioCaptureEvidence(
      portfolioCapture,
      root,
    );
  }
  const captured = captureLocalRuleMetadata(sources, records, parsedSnapshots);
  rememberCapturedSourceDetails(captured.sourceDetails);
  const {
    sourceDetails: _sourceDetails,
    glossary,
    ...capturedInventory
  } = captured;
  const supplemental = captureSupplementalAssets(
    sources,
    parsedSnapshots,
    value => digest(canonicalJson(value)),
    options.includeSourceDetails,
  );
  const sharedGlossary = buildInventoryGlossary([
    ...glossary.flatMap(entry =>
      entry.aliases.map(term => ({domain: entry.domain, term})),
    ),
    ...records.flatMap(record => [
      {domain: 'program' as const, term: record.program},
      {domain: 'jurisdiction' as const, term: record.jurisdiction},
      {domain: 'kind' as const, term: record.kind},
      {domain: 'status' as const, term: record.status},
    ]),
    ...supplemental.fieldNames.map(term => ({domain: 'field' as const, term})),
    ...supplemental.records.flatMap(record => [
      {domain: 'asset_kind' as const, term: record.kind},
      {domain: 'representation' as const, term: record.representation},
      ...(record.programNamespace
        ? [{domain: 'program' as const, term: record.programNamespace}]
        : []),
      ...(record.jurisdiction
        ? [{domain: 'jurisdiction' as const, term: record.jurisdiction}]
        : []),
      ...(record.sourceStatus
        ? [{domain: 'status' as const, term: record.sourceStatus}]
        : []),
      {domain: 'inspection' as const, term: record.inspection},
    ]),
  ]);
  const supplementalWithTermKeys = {
    ...supplemental,
    records: supplemental.records.map(record => ({
      ...record,
      termKeys: {
        kind: inventoryTermKey('asset_kind', record.kind),
        representation: inventoryTermKey(
          'representation',
          record.representation,
        ),
        program: record.programNamespace
          ? inventoryTermKey('program', record.programNamespace)
          : null,
        jurisdiction: record.jurisdiction
          ? inventoryTermKey('jurisdiction', record.jurisdiction)
          : null,
        status: record.sourceStatus
          ? inventoryTermKey('status', record.sourceStatus)
          : null,
        inspection: inventoryTermKey('inspection', record.inspection),
      },
    })),
  };
  const sqlReconciliation = summarizeSqlReconciliation(
    parsedSnapshots.get('research/rules-inventory/sql-reconciliation.json'),
    sources,
  );
  const sqlDefinitionGroups = options.includeSourceDetails
    ? buildSqlDefinitionGroups(sqlReconciliation, parsedSnapshots)
    : undefined;
  let portableCorpus: unknown = null;
  try {
    const index: unknown = JSON.parse(
      await readFile(
        resolve(root, 'research/rules-inventory/portable-corpus-index.json'),
        'utf8',
      ),
    );
    portableCorpus = z
      .object({
        schemaVersion: z.literal(1),
        scope: z.string(),
        productNeutral: z.literal(true),
        evidenceOccurrences: z.number().int().nonnegative(),
        distinctContentNodes: z.number().int().nonnegative(),
        sourceSnapshots: z.number().int().nonnegative(),
        sharedDefinitions: z.number().int().nonnegative(),
        sourceBodyFiles: z.number().int().nonnegative().optional(),
        byEvidenceKind: z.record(z.string(), z.number().int().nonnegative()),
        workbooks: z.array(
          z.object({
            name: z.string(),
            rows: z.number().int().nonnegative(),
            reconstructedBodies: z.number().int().nonnegative(),
          }),
        ),
        ruleCompleteness: z.literal('not_established'),
        uniqueLegalRuleCount: z.null(),
        schemaContract: z.record(z.string(), z.string()),
        singleWriter: z.string().optional(),
        registerConsolidation: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(index);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return {
    schemaVersion: 2 as const,
    registerRole: 'compatibility_projection_not_the_master_corpus' as const,
    authoritativeEntryPoint:
      'research/rules-inventory/portable-corpus-index.json',
    scope: INVENTORY_SCOPE,
    portableCorpus,
    generatedAt: new Date().toISOString(),
    limitations: [
      'Counts describe records or source objects, never unique verified rules or complete U.S. policy coverage.',
      'Local register discovery and external catalogs are not full-content inspection of the portfolio. Unclassified material remains in scope pending review.',
      'Database observations are dated, separate read-only queries, not a synchronized export. Names and visible column catalogs do not establish row contents or completeness.',
      'The attached Replit development database, this application runtime, and sibling Neon databases are distinct sources. Stored environment labels do not determine scope.',
      'No sibling rules are activated by this inventory. Authority, effective periods, conflicts, tests and owner approval remain separate lifecycle steps.',
      'Connector discovery and access observations are recorded separately. Repository tree listings and current revisions do not imply full-content review.',
    ],
    installed: summarizeInstalledRecords(records),
    glossary: sharedGlossary,
    priorRegisters: {
      locator: 'research/rules-mining/recovered-jawnarch/findings.json',
      sourceDate: priorRegister.date,
      completion: priorRegister.completion,
      sourceFamilies: priorRegister.sourceFamilies.map(family => ({
        ...family,
        inspectionOfReferencedSource: 'discovered_unread',
        authority:
          'Historical register claim; verify against exact source content before reuse.',
      })),
      reportedFindings: priorRegister.findings.length,
      reportedDecisionEvidenceEntries: priorRegister.decisionEvidence.length,
      unresolved: priorRegister.unresolved,
    },
    captured: capturedInventory,
    ...(options.includeSourceDetails
      ? {sourceRecords: captured.sourceDetails}
      : {}),
    supplemental: supplementalWithTermKeys,
    sourceCaptures: captures,
    workbookCapture: summarizeWorkbookCapture(
      parsedSnapshots.get(
        'research/rules-mining/recovered-jawnarch/workbook-capture.json',
      ),
    ),
    databaseSchemaCapture: summarizeHistoricalSchema(
      parsedSnapshots.get(
        'research/rules-mining/recovered-jawnarch/database-schema-capture.json',
      ),
      sources,
    ),
    sources,
    discovery,
    externalCatalog,
    portfolioCapture,
    sqlReconciliation,
    ...(options.includeSourceDetails ? {sqlDefinitionGroups} : {}),
    summary: {
      sources: sources.length,
      contentReviewed: reviewed.length,
      contentReadComplete: sources.filter(s =>
        [
          'content_read_complete',
          'content_reviewed',
          'classified_after_review',
        ].includes(s.inspection),
      ).length,
      discoveredUnread: sources.filter(
        s => s.inspection === 'discovered_unread',
      ).length,
    },
  };
}
