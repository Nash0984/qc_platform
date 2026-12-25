// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Reconciles existing source registers with current runtime rule counts.
 * @module rules/inventory
 * @remarks
 * Data handled: source metadata and requested source-record details, read from the source files one at a time. Full inventories
 * stay compact; original source objects are served individually behind config:read.
 * Access: the route requires sign-in; no remote databases are connected here.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type {
  RuleRecord,
  RuleSourceCopy,
  RuleSourceOccurrence,
} from "./types.js";
import {
  summarizePortfolioCapture,
  summarizeSqlReconciliation,
  withPortfolioCaptureEvidence,
} from "./inventory_portfolio.js";
import {
  captureSupplementalAssets,
  linkInventoryProvenance,
  summarizeWorkbookCapture,
  summarizeHistoricalSchema,
} from "./inventory_assets.js";
import {
  buildInventoryGlossary,
  inventoryTermKey,
  type InventoryTermDomain,
} from "./inventory_glossary.js";
import { buildSqlDefinitionGroups } from "./inventory_sql.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export const INVENTORY_SCOPE =
  "The entire U.S. social safety net and tax preparation and filing, across federal, state, DC, territorial, tribal, county, city and other local jurisdictions, including historical policy periods. Discovery is not limited to programs currently installed.";
const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const digest = (bytes: string | Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");
const sharedNames = new Map<string, string>();

/**
 * One copy of each branch name, commit id, path and hash. The source records repeat the same few names many thousand times,
 * and JSON.parse makes a new string each time.
 */
export function sharedName(name: string): string {
  const known = sharedNames.get(name);
  if (known !== undefined) return known;
  sharedNames.set(name, name);
  return name;
}

/** Below this size a file is read as one text. */
const WHOLE_TEXT_BYTES = 1_000_000;

/** The index just past the JSON value that starts at `at`. Checks nesting and quotes only; JSON.parse checks the rest. */
function jsonValueEnd(bytes: Buffer, at: number): number {
  let depth = 0;
  for (let i = at; i < bytes.length; i++) {
    const c = bytes[i];
    if (c === 0x22) {
      do i++;
      while (
        i < bytes.length &&
        bytes[i] !== 0x22 &&
        (bytes[i] !== 0x5c || ++i)
      );
      if (depth === 0) return i + 1;
    } else if (c === 0x7b || c === 0x5b) depth++;
    else if (c === 0x7d || c === 0x5d) {
      if (depth === 0) return i;
      if (--depth === 0) return i + 1;
    } else if (depth === 0 && (c === 0x2c || c <= 0x20)) return i;
  }
  return bytes.length;
}

/**
 * JSON.parse for a file's bytes, one member and one array item at a time when the file is large. The result is the same.
 * As one text, a 25 MB file with any character outside Latin-1 takes 50 MB more while it is read. Several such reads stopped a server with 512 MB.
 * Throws a SyntaxError when the bytes are not JSON.
 */
export function parseJsonBytes(bytes: Buffer): unknown {
  const skip = (at: number) => {
    // The four characters JSON allows between values: space, tab, new line and carriage return.
    while (
      bytes[at] === 0x20 ||
      bytes[at] === 0x0a ||
      bytes[at] === 0x0d ||
      bytes[at] === 0x09
    )
      at++;
    return at;
  };
  const read = (
    at: number,
    nested: boolean,
  ): { value: unknown; end: number } => {
    const open = bytes[at];
    if (!nested || (open !== 0x7b && open !== 0x5b)) {
      const end = jsonValueEnd(bytes, at);
      return { value: JSON.parse(bytes.toString("utf8", at, end)), end };
    }
    const isArray = open === 0x5b;
    const close = isArray ? 0x5d : 0x7d;
    const items: unknown[] = [];
    const members: [string, unknown][] = [];
    let i = skip(at + 1);
    while (bytes[i] !== close) {
      if (items.length + members.length) {
        if (bytes[i] !== 0x2c) throw new SyntaxError("Expected a comma");
        i = skip(i + 1);
      }
      let key = "";
      if (!isArray) {
        const end = jsonValueEnd(bytes, i);
        const parsed: unknown = JSON.parse(bytes.toString("utf8", i, end));
        i = skip(end);
        if (typeof parsed !== "string" || bytes[i] !== 0x3a)
          throw new SyntaxError("Expected a member name and a colon");
        key = parsed;
        i = skip(i + 1);
      }
      // Members of the outer object are read item by item. Anything deeper is one text.
      const item = read(i, !isArray);
      if (isArray) items.push(item.value);
      else members.push([key, item.value]);
      i = skip(item.end);
    }
    return { value: isArray ? items : Object.fromEntries(members), end: i + 1 };
  };
  const start = skip(0);
  if (
    bytes.length < WHOLE_TEXT_BYTES ||
    (bytes[start] !== 0x7b && bytes[start] !== 0x5b)
  )
    // The first bytes are enough to refuse a large file that is not JSON, such as a PDF.
    return JSON.parse(
      bytes.toString("utf8", 0, bytes[start] === 0x25 ? 16 : bytes.length),
    );
  const { value, end } = read(start, true);
  if (skip(end) !== bytes.length)
    throw new SyntaxError("Unexpected text after the JSON value");
  return value;
}

/** Content hashes are independent of JSON object-key order, never of array order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
const ruleShape = z.object({
  id: z.string(),
  jurisdiction: z.string(),
  program: z.string(),
  kind: z.string(),
  status: z.string(),
  effective: z.object({ from: z.string(), to: z.string().optional() }),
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
  ownerProduct: z.string().optional(),
  representation: z.string().optional(),
  taxYear: z.union([z.string(), z.number().int()]).optional(),
});
const snapshotRuleShape = z.object({
  rule_key: z.string(),
  record: ruleShape.extend({ status: z.string().optional() }),
});
const ontologyRuleShape = z.object({
  ruleId: z.string(),
  program: z.string(),
  jurisdiction: z.string(),
  hasLogic: z.string().nullable().optional(),
  hasText: z.string().nullable().optional(),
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
  effective: { from: string | null; to?: string };
  taxYear?: string | number;
  declaredTaxYear: string | number | null;
  sourceDeclaredProduct: string | null;
  representation: string;
}

export interface CanonicalProgramMapping {
  canonicalProgram: string;
  mappingStatus: "mapped" | "unresolved";
  mappingBasis: string;
}

const PROGRAM_ALIASES: Record<string, string> = {
  snap: "SNAP",
  sna: "SNAP",
  snap_qc: "SNAP",
  snap_quality_control: "SNAP",
  supplemental_nutrition_assistance_program: "SNAP",
  food_stamps: "SNAP",
  medicaid: "Medicaid",
  medical_assistance: "Medicaid",
  medassist: "Medicaid",
  chip: "CHIP",
  children_health_insurance_program: "CHIP",
  tanf: "TANF",
  temporary_assistance_for_needy_families: "TANF",
  ssi: "SSI",
  supplemental_security_income: "SSI",
  wic: "WIC",
  liheap: "LIHEAP",
  low_income_home_energy_assistance_program: "LIHEAP",
  ohep: "LIHEAP",
  ccdf: "Child care assistance (CCDF)",
  ccap: "Child care assistance (CCDF)",
  child_care: "Child care assistance (CCDF)",
  child_care_assistance: "Child care assistance (CCDF)",
  sebt: "Summer EBT",
  summer_ebt: "Summer EBT",
  nslp: "National School Lunch Program",
  school_meals: "National School Lunch Program",
  lifeline: "Lifeline",
  section8: "Section 8 Housing Choice Voucher",
  section_8: "Section 8 Housing Choice Voucher",
  eitc: "Earned Income Tax Credit",
  earned_income_tax_credit: "Earned Income Tax Credit",
  ctc: "Child Tax Credit",
  child_tax_credit: "Child Tax Credit",
  aotc: "American Opportunity Tax Credit",
  aoc: "American Opportunity Tax Credit",
  education_credit: "Tax Credits",
  tax_credits: "Tax Credits",
  llc: "Lifetime Learning Credit",
  lifetime_learning_credit: "Lifetime Learning Credit",
  cdcc: "Child and Dependent Care Credit",
  dependent_care: "Child and Dependent Care Credit",
  savers_credit: "Saver’s Credit",
  cross_enrollment: "Cross-program enrollment",
  cross_program_enrollment: "Cross-program enrollment",
  vita: "Volunteer Income Tax Assistance",
};
const JURISDICTION_PREFIXES = new Set([
  "ak",
  "al",
  "ar",
  "as",
  "az",
  "ca",
  "co",
  "ct",
  "dc",
  "de",
  "fl",
  "ga",
  "gu",
  "hi",
  "ia",
  "id",
  "il",
  "in",
  "ks",
  "ky",
  "la",
  "ma",
  "md",
  "me",
  "mi",
  "mn",
  "mo",
  "mp",
  "ms",
  "mt",
  "nc",
  "nd",
  "ne",
  "nh",
  "nj",
  "nm",
  "nv",
  "ny",
  "nyc",
  "oh",
  "ok",
  "or",
  "pa",
  "phl",
  "pr",
  "ri",
  "sc",
  "sd",
  "tn",
  "tx",
  "ut",
  "va",
  "vi",
  "vt",
  "wa",
  "wi",
  "wv",
  "wy",
  "chi",
  "cook",
]);
const canonicalKey = (value: string) =>
  value.trim().toLowerCase().replace(/[ -]+/g, "_").replace(/_+/g, "_");

/**
 * Conservative family aliasing for source labels. The original label stays on
 * every record; unknown values remain unresolved rather than being guessed.
 */
export function canonicalProgramOf(raw: string): CanonicalProgramMapping {
  const key = canonicalKey(raw);
  const explicitLocal: Record<string, string> = {
    cook_disability_exemption: "Cook County disability exemption",
    cook_homeowner_exemption: "Cook County homeowner exemption",
    cook_senior_exemption: "Cook County senior exemption",
    cook_senior_freeze: "Cook County senior freeze",
    chi_citykey: "Chicago CityKey",
    chi_emergency_aid: "Chicago emergency aid",
    chi_ubr: "Chicago Utility Billing Relief",
    phl_bsrp: "Philadelphia Basic Systems Repair Program",
    phl_city_id: "Philadelphia City ID",
    phl_homestead: "Philadelphia Homestead Exemption",
    phl_loop: "Philadelphia Longtime Owner Occupants Program",
    phl_splash: "Philadelphia SPLASH utility assistance",
    phl_tax_freeze: "Philadelphia property tax freeze",
    phl_uesf: "Philadelphia Utility Emergency Services Fund",
    phl_wage_tax_refund: "Philadelphia wage tax refund",
  };
  if (explicitLocal[key])
    return {
      canonicalProgram: explicitLocal[key],
      mappingStatus: "mapped",
      mappingBasis: "explicit local-program label",
    };
  if (key === "md_liheap")
    return {
      canonicalProgram: "LIHEAP",
      mappingStatus: "mapped",
      mappingBasis: "explicit Maryland energy-assistance alias",
    };
  if (key === "md_ohep")
    return {
      canonicalProgram: "Maryland Office of Home Energy Programs",
      mappingStatus: "mapped",
      mappingBasis: "explicit Maryland program label",
    };
  if (key.startsWith("cross_enrollment_"))
    return {
      canonicalProgram: "Cross-program enrollment",
      mappingStatus: "mapped",
      mappingBasis: "explicit cross-program alias",
    };
  const taxPrefix = key.startsWith("tax_") ? key.slice(4) : key;
  const exact = PROGRAM_ALIASES[key] ?? PROGRAM_ALIASES[taxPrefix];
  if (exact)
    return {
      canonicalProgram: exact,
      mappingStatus: "mapped",
      mappingBasis: PROGRAM_ALIASES[key] ? "exact alias" : "tax-code alias",
    };
  const split = /^([a-z]{2,4})_(.+)$/.exec(key);
  if (split && JURISDICTION_PREFIXES.has(split[1])) {
    const family = PROGRAM_ALIASES[split[2]];
    if (family)
      return {
        canonicalProgram: family,
        mappingStatus: "mapped",
        mappingBasis: `jurisdiction-prefixed alias (${split[1]})`,
      };
  }
  const suffix = /^(.+)_([a-z]{2,4})$/.exec(key);
  if (suffix && JURISDICTION_PREFIXES.has(suffix[2])) {
    const family = PROGRAM_ALIASES[suffix[1]];
    if (family)
      return {
        canonicalProgram: family,
        mappingStatus: "mapped",
        mappingBasis: `jurisdiction-suffixed alias (${suffix[2]})`,
      };
  }
  return {
    canonicalProgram: `Unresolved program label: ${raw}`,
    mappingStatus: "unresolved",
    mappingBasis: "no approved alias mapping",
  };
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
      representation: "qc_rule_record",
    };
  const native = nativeRuleShape.safeParse(candidate);
  if (!native.success) {
    const snapshot = snapshotRuleShape.safeParse(candidate);
    if (snapshot.success)
      return {
        ...snapshot.data.record,
        status: snapshot.data.record.status ?? "not_recorded_in_source",
        declaredTaxYear: snapshot.data.record.taxYear ?? null,
        sourceDeclaredProduct: null,
        representation: "qc_database_snapshot_record",
      };
    const ontology = ontologyRuleShape.safeParse(candidate);
    if (!ontology.success) return null;
    return {
      id: ontology.data.ruleId,
      program: ontology.data.program,
      jurisdiction: ontology.data.jurisdiction,
      kind: "ontology_predicate",
      effective: { from: null },
      status: "not_recorded_in_source",
      declaredTaxYear: ontology.data.taxYear ?? null,
      sourceDeclaredProduct: null,
      representation: "ontology_predicate",
    };
  }
  const r = native.data;
  return {
    id: r.id,
    jurisdiction: r.jurisdictionCode,
    program: r.programCode,
    kind: r.ruleType,
    status: "not_recorded_in_source",
    effective: {
      from: r.effectiveDate,
      ...(r.expirationDate ? { to: r.expirationDate } : {}),
    },
    sourceDeclaredProduct: r.ownerProduct ?? null,
    declaredTaxYear: r.taxYear ?? null,
    representation: r.representation ?? "source_native_rule",
  };
}
const inspectionSchema = z.enum([
  "discovered_unread",
  "content_read_partial",
  "content_read_complete",
  "content_reviewed",
  "classified_after_review",
  "unreadable",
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
      inspection: z.literal("metadata_read"),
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
  extraction: "parsed" | "bytes_hashed" | "not_read";
  bytes: number | null;
  reviewFreshness: "not_reviewed" | "current" | "changed_since_review";
}

/** Extract counts only from an actual structured array; never guess from file names. */
export function countStructuredRecords(value: unknown): number | null {
  if (Array.isArray(value)) return value.length;
  if (typeof value !== "object" || value === null) return null;
  const obj = value as Record<string, unknown>;
  for (const key of [
    "rules",
    "records",
    "objects",
    "entries",
    "sources",
    "files",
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
  const roots = ["settings", "research", "analysis"];
  let reviews: z.infer<typeof reviewSchema>["reviews"] = [];
  try {
    reviews = reviewSchema.parse(
      JSON.parse(
        await readFile(
          resolve(root, "research/rules-inventory/reviews.json"),
          "utf8",
        ),
      ),
    ).reviews;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const reviewByPath = new Map(reviews.map((r) => [r.locator, r]));
  const seen = new Set<string>();
  async function visit(path: string, origin: string): Promise<void> {
    const full = resolve(root, path);
    let entries;
    try {
      entries = await readdir(full, { withFileTypes: true });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") {
        sources.push({
          id: digest(path),
          locator: path,
          origin,
          sha256: null,
          inspection: "unreadable",
          classification: "unclassified",
          recordCount: null,
          countsAs: "Unavailable source",
          note: "Known locator is absent in this checkout; not evidence of missing policy.",
          extraction: "not_read",
          bytes: null,
          reviewFreshness: "not_reviewed",
        });
        return;
      }
      if ((e as NodeJS.ErrnoException).code !== "ENOTDIR") throw e;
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
    const locator = relative(root, full).replaceAll("\\", "/");
    // These generated views point back to these sources; never ingest them
    // into themselves. The index is exposed separately as portableCorpus.
    if (
      locator === "research/rules-inventory/portable-corpus-index.json" ||
      locator === "research/rules-inventory/README.md"
    )
      return;
    if (seen.has(locator)) return;
    seen.add(locator);
    const bytes = await readFile(full);
    const hash = digest(bytes);
    let recordCount: number | null = null;
    let extraction: InventorySource["extraction"] = "bytes_hashed";
    // Parse by content, not extension. Non-JSON formats remain unreviewed;
    // CSV footers/sentinels are deliberately not counted as capability records.
    try {
      const parsed: unknown = parseJsonBytes(bytes);
      recordCount = countStructuredRecords(parsed);
      parsedSnapshots?.set(locator, parsed);
      extraction = "parsed";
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
      inspection: fresh ? review.inspection : "discovered_unread",
      classification: fresh ? review.classification : "unclassified",
      recordCount,
      countsAs:
        recordCount === null
          ? "Source file; no reliable structured-record count extracted"
          : "Array entries only; may include versions, tests, duplicates or source locators",
      note: fresh
        ? review.note
        : review
          ? "Content changed since the recorded review; review must be repeated."
          : "Mechanically captured only. Full-content reading, semantic review, authority verification and installation are not established.",
      extraction,
      bytes: bytes.length,
      reviewFreshness: review
        ? fresh
          ? "current"
          : "changed_since_review"
        : "not_reviewed",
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
    .map((group) => ({
      ...group,
      termKeys: {
        program: inventoryTermKey("program", group.program),
        kinds: Object.fromEntries(
          Object.keys(group.kinds).map((kind) => [
            kind,
            inventoryTermKey("kind", kind),
          ]),
        ),
        statuses: Object.fromEntries(
          Object.keys(group.statuses).map((status) => [
            status,
            inventoryTermKey("status", status),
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
  effective: { from: string | null; to?: string };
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
  policyVersionSha256?: string;
  capturedValueSha256: string;
  capturedValueIsSourceRecord: boolean;
  policyPayloadIsCapturedValue: boolean;
  sourceDocumentMetadata: Record<string, unknown> | null;
  captureSourceRecordSha256?: string;
  sourcePayloadSha256?: string;
  sourceOccurrences?: RuleSourceOccurrence[];
  sourceRecordCopies?: RuleSourceCopy[];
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
  const stack: { value: unknown; path: string }[] = [{ value, path: "" }];
  while (stack.length) {
    const current = stack.pop()!;
    if (Array.isArray(current.value)) {
      for (let index = current.value.length - 1; index >= 0; index--)
        stack.push({
          value: current.value[index],
          path: `${current.path}/${index}`,
        });
    } else if (current.value !== null && typeof current.value === "object") {
      const entries = Object.entries(current.value as Record<string, unknown>);
      for (let index = entries.length - 1; index >= 0; index--) {
        const entry = entries[index];
        if (!entry) continue;
        const [key, child] = entry;
        const path = `${current.path}/${key.replaceAll("~", "~0").replaceAll("/", "~1")}`;
        if (keyPattern.test(key))
          matches.push({
            path,
            key,
            termKey: inventoryTermKey("field", key),
            value: child,
          });
        stack.push({ value: child, path });
      }
    }
  }
  return matches;
};

/** Which source file holds each captured record. The records hold about 90 MB of source text, so only their files are kept. */
let capturedSources:
  | {
      root: string;
      sourceOf: Map<string, { source: InventorySource; index: number }>;
    }
  | undefined;

export function hasCapturedRuleSourceDetails() {
  return capturedSources !== undefined;
}

/** Reads one captured record from its source file. Null when the record is unknown or its file has changed since the inventory was built. */
export function getCapturedRuleSourceDetail(
  occurrenceId: string,
): CapturedRuleSourceDetail | null {
  const found = capturedSources?.sourceOf.get(occurrenceId);
  if (!capturedSources || !found) return null;
  const { source, index } = found;
  const snapshots = snapshotReader(capturedSources.root, [source]);
  return (
    captureLocalRuleMetadata(
      [source],
      [],
      snapshots,
      true,
      index,
    ).sourceDetails.find((detail) => detail.occurrenceId === occurrenceId) ??
    null
  );
}

/**
 * Parses a collected source file each time it is asked for and keeps nothing, so one file at a time is in memory.
 * All of them together took more than 500 MB and stopped a server with 512 MB.
 * A file whose bytes no longer match the collected hash is left out, because a later version is a different source.
 */
function snapshotReader(
  root: string,
  sources: InventorySource[],
): Pick<ReadonlyMap<string, unknown>, "get"> {
  const parsed = new Map(
    sources
      .filter((source) => source.extraction === "parsed")
      .map((source) => [source.locator, source.sha256]),
  );
  return {
    get(locator) {
      if (!parsed.has(locator)) return undefined;
      const bytes = readFileSync(resolve(root, locator));
      return digest(bytes) === parsed.get(locator)
        ? parseJsonBytes(bytes)
        : undefined;
    },
  };
}

/** Preserve every source occurrence, including identical and conflicting payloads. */
export function captureLocalRuleMetadata(
  sources: InventorySource[],
  installed: RuleRecord[],
  parsedSnapshots: Pick<ReadonlyMap<string, unknown>, "get">,
  keepSourceDetails = true,
  /** Read only the record at this place in its file. */
  onlyIndex?: number,
) {
  const installedHashes = new Set(
    installed.map((r) => digest(canonicalJson(r))),
  );
  const records: (NonNullable<ReturnType<typeof projectCapturedRule>> &
    CanonicalProgramMapping & {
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
      inspection: InventorySource["inspection"];
      authorityVerified: false;
      interpretation: string;
    })[] = [];
  const sourceDetails: CapturedRuleSourceDetail[] = [];
  const fieldNames = new Set<string>();
  const extractionCoverage = [];
  for (const source of sources.filter((s) => s.extraction === "parsed")) {
    // The bytes hashed during collection, never a later file version.
    const value = parsedSnapshots.get(source.locator);
    const envelope =
      value !== null && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
    const arrayKey = ["rules", "records"].find((key) =>
      Array.isArray(envelope?.[key]),
    );
    const candidates: unknown[] = Array.isArray(value)
      ? value
      : arrayKey
        ? (envelope![arrayKey] as unknown[])
        : [];
    let projectedItems = 0;
    for (const [index, candidate] of candidates.entries()) {
      if (onlyIndex !== undefined && index !== onlyIndex) continue;
      const wrapper =
        candidate !== null &&
        typeof candidate === "object" &&
        !Array.isArray(candidate)
          ? (candidate as Record<string, unknown>)
          : null;
      // Native records also carry payload fields. Preserve their envelope
      // rather than mistaking them for reconstructed workbook wrappers.
      const envelopeRule = projectCapturedRule(candidate);
      const hasPayload =
        envelopeRule === null &&
        wrapper !== null &&
        Object.hasOwn(wrapper, "payload");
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
      const capturedValueJsonPointer = `${Array.isArray(value) ? "" : `/${arrayKey}`}/${index}${hasPayload ? "/payload" : ""}`;
      const jsonPointer = `${capturedValueJsonPointer}${databaseRow ? "/record" : ""}`;
      const occurrenceId = digest(
        canonicalJson([source.id, source.sha256, jsonPointer, contentSha256]),
      );
      const sourceDeclaredProduct =
        rule.sourceDeclaredProduct ??
        (typeof envelope?.sourcePlatform === "string"
          ? envelope.sourcePlatform
          : null);
      records.push({
        ...rule,
        ...canonicalProgramOf(rule.program),
        termKeys: {
          program: inventoryTermKey("program", rule.program),
          jurisdiction: inventoryTermKey("jurisdiction", rule.jurisdiction),
          kind: inventoryTermKey("kind", rule.kind),
          status: inventoryTermKey("status", rule.status),
          representation: inventoryTermKey(
            "representation",
            rule.representation,
          ),
          product: sourceDeclaredProduct
            ? inventoryTermKey("product", sourceDeclaredProduct)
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
          "Mechanically extracted rule-shaped record. No legal approval or policy completeness implied.",
      });
      for (const field of sourceFields(candidate, /.+/))
        fieldNames.add(field.key);
      if (!keepSourceDetails) continue;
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
        note: "Items not projected as rule records remain in their source and may appear as supplemental assets. No scope exclusion is implied.",
      });
  }
  const byIdentity = new Map<string, Set<string>>();
  for (const record of records) {
    if (!byIdentity.has(record.identity))
      byIdentity.set(record.identity, new Set());
    byIdentity.get(record.identity)!.add(record.contentSha256);
  }
  const programs = [...new Set(records.map((r) => r.program))]
    .sort(comparePaths)
    .map((program) => {
      const group = records.filter((r) => r.program === program);
      return {
        program,
        termKey: inventoryTermKey("program", program),
        occurrences: group.length,
        distinctPayloads: new Set(group.map((r) => r.contentSha256)).size,
        jurisdictions: new Set(group.map((r) => r.jurisdiction)).size,
        undated: group.filter((r) => r.effective.from === null).length,
      };
    });
  const canonicalPrograms = new Map<
    string,
    {
      canonicalProgram: string;
      mappingStatus: "mapped" | "unresolved";
      occurrences: number;
      distinctPayloads: Set<string>;
      rawAliases: Set<string>;
      jurisdictions: Set<string>;
      effectivePeriods: Set<string>;
      taxYears: Set<string>;
      ruleShapes: Map<string, number>;
      installedRecords: number;
      installedRuleIds: Set<string>;
      installedRuleShapes: Map<string, number>;
      installedStatuses: Map<string, number>;
      exactInstalledPayloadMatches: number;
    }
  >();
  for (const record of records) {
    let group = canonicalPrograms.get(record.canonicalProgram);
    if (!group) {
      group = {
        canonicalProgram: record.canonicalProgram,
        mappingStatus: record.mappingStatus,
        occurrences: 0,
        distinctPayloads: new Set(),
        rawAliases: new Set(),
        jurisdictions: new Set(),
        effectivePeriods: new Set(),
        taxYears: new Set(),
        ruleShapes: new Map(),
        installedRecords: 0,
        installedRuleIds: new Set(),
        installedRuleShapes: new Map(),
        installedStatuses: new Map(),
        exactInstalledPayloadMatches: 0,
      };
      canonicalPrograms.set(record.canonicalProgram, group);
    }
    group.occurrences++;
    group.distinctPayloads.add(record.contentSha256);
    group.rawAliases.add(record.program);
    group.jurisdictions.add(record.jurisdiction);
    group.effectivePeriods.add(
      record.effective.from || record.effective.to
        ? `${record.effective.from ?? "unknown"}..${record.effective.to ?? "open"}`
        : "undated",
    );
    if (record.declaredTaxYear !== null)
      group.taxYears.add(String(record.declaredTaxYear));
    group.ruleShapes.set(
      record.kind,
      (group.ruleShapes.get(record.kind) ?? 0) + 1,
    );
    if (record.matchesInstalledPayload) group.exactInstalledPayloadMatches++;
  }
  for (const record of installed) {
    const mapping = canonicalProgramOf(record.program);
    let group = canonicalPrograms.get(mapping.canonicalProgram);
    if (!group) {
      group = {
        canonicalProgram: mapping.canonicalProgram,
        mappingStatus: mapping.mappingStatus,
        occurrences: 0,
        distinctPayloads: new Set(),
        rawAliases: new Set(),
        jurisdictions: new Set(),
        effectivePeriods: new Set(),
        taxYears: new Set(),
        ruleShapes: new Map(),
        installedRecords: 0,
        installedRuleIds: new Set(),
        installedRuleShapes: new Map(),
        installedStatuses: new Map(),
        exactInstalledPayloadMatches: 0,
      };
      canonicalPrograms.set(mapping.canonicalProgram, group);
    }
    group.rawAliases.add(record.program);
    group.jurisdictions.add(record.jurisdiction);
    group.effectivePeriods.add(
      record.effective.from || record.effective.to
        ? `${record.effective.from ?? "unknown"}..${record.effective.to ?? "open"}`
        : "undated",
    );
    group.installedRecords++;
    group.installedRuleIds.add(record.id);
    group.installedRuleShapes.set(
      record.kind,
      (group.installedRuleShapes.get(record.kind) ?? 0) + 1,
    );
    group.installedStatuses.set(
      record.status,
      (group.installedStatuses.get(record.status) ?? 0) + 1,
    );
  }
  const canonicalByProgram = [...canonicalPrograms.values()]
    .sort((a, b) => a.canonicalProgram.localeCompare(b.canonicalProgram))
    .map((group) => ({
      canonicalProgram: group.canonicalProgram,
      mappingStatus: group.mappingStatus,
      occurrences: group.occurrences,
      distinctPayloads: group.distinctPayloads.size,
      rawAliases: [...group.rawAliases].sort(comparePaths),
      jurisdictions: [...group.jurisdictions].sort(comparePaths),
      effectivePeriods: [...group.effectivePeriods].sort(comparePaths),
      taxYears: [...group.taxYears].sort(comparePaths),
      ruleShapes: Object.fromEntries(
        [...group.ruleShapes.entries()].sort(([a], [b]) => a.localeCompare(b)),
      ),
      installedRecords: group.installedRecords,
      installedRuleIds: [...group.installedRuleIds].sort(comparePaths),
      installedRuleShapes: Object.fromEntries(
        [...group.installedRuleShapes.entries()].sort(([a], [b]) =>
          a.localeCompare(b),
        ),
      ),
      installedStatuses: Object.fromEntries(
        [...group.installedStatuses.entries()].sort(([a], [b]) =>
          a.localeCompare(b),
        ),
      ),
      exactInstalledPayloadMatches: group.exactInstalledPayloadMatches,
      runtimeSupportStatus: "not_assessed" as const,
      exercisedTestTraceStatus: "not_linked" as const,
      substantiveBodyStatus: "not_semantically_deduplicated" as const,
    }));
  const glossaryTerms: { domain: InventoryTermDomain; term: string }[] = [];
  for (const record of records) {
    glossaryTerms.push(
      { domain: "program", term: record.program },
      { domain: "jurisdiction", term: record.jurisdiction },
      { domain: "kind", term: record.kind },
      { domain: "status", term: record.status },
      { domain: "representation", term: record.representation },
    );
    if (record.sourceDeclaredProduct)
      glossaryTerms.push({
        domain: "product",
        term: record.sourceDeclaredProduct,
      });
  }
  for (const source of sources) {
    glossaryTerms.push(
      { domain: "inspection", term: source.inspection },
      { domain: "classification", term: source.classification },
      { domain: "extraction", term: source.extraction },
      { domain: "freshness", term: source.reviewFreshness },
    );
  }
  for (const term of fieldNames) glossaryTerms.push({ domain: "field", term });
  return {
    records,
    sourceDetails,
    glossary: buildInventoryGlossary(glossaryTerms),
    byProgram: programs,
    canonicalByProgram,
    extractionCoverage,
    totalOccurrences: records.length,
    distinctPayloads: new Set(records.map((r) => r.contentSha256)).size,
    identitiesWithDifferentPayloads: [...byIdentity.entries()]
      .filter(([, hashes]) => hashes.size > 1)
      .map(([identity]) => identity),
    limitation:
      "Different payloads under one identity are review candidates, not automatically legal conflicts. Nonmatching formats remain unreviewed; they are not out of scope.",
  };
}

let lastInventoryBuild: Promise<unknown> = Promise.resolve();

/** Read-only reconciliation. Installed counts always come from the caller's scoped DB. Builds run one at a time, because each one reads about 90 MB of source files. */
export function buildRulesInventory(
  ...request: Parameters<typeof buildInventoryNow>
): ReturnType<typeof buildInventoryNow> {
  const build = lastInventoryBuild.then(() => buildInventoryNow(...request));
  lastInventoryBuild = build.catch(() => undefined);
  return build;
}

async function buildInventoryNow(
  records: RuleRecord[],
  root = ROOT,
  options: {
    inspectRuntimeEvidence?: boolean;
    includeSourceDetails?: boolean;
  } = {},
) {
  const collected = await collectInventorySources(root);
  const parsedSnapshots = snapshotReader(root, collected);
  const { sources, captures } = linkInventoryProvenance(
    collected,
    parsedSnapshots.get(
      "research/rules-mining/recovered-jawnarch/provenance.json",
    ),
  );
  const externalCatalog = catalogSchema.parse(
    parsedSnapshots.get("research/rules-mining/neon-catalog.json"),
  );
  const priorRegister = priorRegisterSchema.parse(
    parsedSnapshots.get(
      "research/rules-mining/recovered-jawnarch/findings.json",
    ),
  );
  const discovery = {
    github: repositoryCensusSchema.parse(
      parsedSnapshots.get("research/rules-mining/github-census-summary.json"),
    ),
    drive: driveCensusSchema.parse(
      parsedSnapshots.get("research/rules-mining/drive-census-summary.json"),
    ),
  };
  const reviewed = sources.filter(
    (s) =>
      s.inspection === "content_reviewed" ||
      s.inspection === "classified_after_review",
  );
  let portfolioCapture = summarizePortfolioCapture(
    parsedSnapshots.get("research/rules-mining/portfolio-capture-summary.json"),
    sources,
  );
  if (options.inspectRuntimeEvidence) {
    portfolioCapture = await withPortfolioCaptureEvidence(
      portfolioCapture,
      root,
    );
  }
  const captured = captureLocalRuleMetadata(
    sources,
    records,
    parsedSnapshots,
    options.includeSourceDetails ?? false,
  );
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  capturedSources = {
    root,
    sourceOf: new Map(
      captured.records.map((record) => [
        record.occurrenceId,
        {
          source: sourceById.get(record.sourceId)!,
          // "/rules/12/payload" or "/12": the first number is the record's place.
          index: Number(/\/(\d+)/.exec(record.capturedValueJsonPointer)![1]),
        },
      ]),
    ),
  };
  const {
    sourceDetails: _sourceDetails,
    glossary,
    ...capturedInventory
  } = captured;
  const supplemental = captureSupplementalAssets(
    sources,
    parsedSnapshots,
    (value) => digest(canonicalJson(value)),
    options.includeSourceDetails,
  );
  const sharedGlossary = buildInventoryGlossary([
    ...glossary.flatMap((entry) =>
      entry.aliases.map((term) => ({ domain: entry.domain, term })),
    ),
    ...records.flatMap((record) => [
      { domain: "program" as const, term: record.program },
      { domain: "jurisdiction" as const, term: record.jurisdiction },
      { domain: "kind" as const, term: record.kind },
      { domain: "status" as const, term: record.status },
    ]),
    ...supplemental.fieldNames.map((term) => ({
      domain: "field" as const,
      term,
    })),
    ...supplemental.records.flatMap((record) => [
      { domain: "asset_kind" as const, term: record.kind },
      { domain: "representation" as const, term: record.representation },
      ...(record.programNamespace
        ? [{ domain: "program" as const, term: record.programNamespace }]
        : []),
      ...(record.jurisdiction
        ? [{ domain: "jurisdiction" as const, term: record.jurisdiction }]
        : []),
      ...(record.sourceStatus
        ? [{ domain: "status" as const, term: record.sourceStatus }]
        : []),
      { domain: "inspection" as const, term: record.inspection },
    ]),
  ]);
  const supplementalWithTermKeys = {
    ...supplemental,
    records: supplemental.records.map((record) => ({
      ...record,
      termKeys: {
        kind: inventoryTermKey("asset_kind", record.kind),
        representation: inventoryTermKey(
          "representation",
          record.representation,
        ),
        program: record.programNamespace
          ? inventoryTermKey("program", record.programNamespace)
          : null,
        jurisdiction: record.jurisdiction
          ? inventoryTermKey("jurisdiction", record.jurisdiction)
          : null,
        status: record.sourceStatus
          ? inventoryTermKey("status", record.sourceStatus)
          : null,
        inspection: inventoryTermKey("inspection", record.inspection),
      },
    })),
  };
  const sqlReconciliation = summarizeSqlReconciliation(
    parsedSnapshots.get("research/rules-inventory/sql-reconciliation.json"),
    sources,
  );
  const sqlDefinitionGroups = options.includeSourceDetails
    ? buildSqlDefinitionGroups(sqlReconciliation, parsedSnapshots)
    : undefined;
  let portableCorpus: unknown = null;
  try {
    const index: unknown = JSON.parse(
      await readFile(
        resolve(root, "research/rules-inventory/portable-corpus-index.json"),
        "utf8",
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
        ruleCompleteness: z.literal("not_established"),
        uniqueLegalRuleCount: z.null(),
        schemaContract: z.record(z.string(), z.string()),
        singleWriter: z.string().optional(),
        registerConsolidation: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(index);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  return {
    schemaVersion: 2 as const,
    authoritativeEntryPoint:
      "research/rules-inventory/portable-corpus-index.json",
    scope: INVENTORY_SCOPE,
    portableCorpus,
    generatedAt: new Date().toISOString(),
    limitations: [
      "Counts describe records or source objects, never unique verified rules or complete U.S. policy coverage.",
      "Local register discovery and external catalogs are not full-content inspection of the portfolio. Unclassified material remains in scope pending review.",
      "Database observations are dated, separate read-only queries, not a synchronized export. Names and visible column catalogs do not establish row contents or completeness.",
      "The attached Replit development database, this application runtime, and sibling Neon databases are distinct sources. Stored environment labels do not determine scope.",
      "No sibling rules are activated by this inventory. Authority, effective periods, conflicts, tests and owner approval remain separate lifecycle steps.",
      "Connector discovery and access observations are recorded separately. Repository tree listings and current revisions do not imply full-content review.",
    ],
    installed: summarizeInstalledRecords(records),
    glossary: sharedGlossary,
    priorRegisters: {
      locator: "research/rules-mining/recovered-jawnarch/findings.json",
      sourceDate: priorRegister.date,
      completion: priorRegister.completion,
      sourceFamilies: priorRegister.sourceFamilies.map((family) => ({
        ...family,
        inspectionOfReferencedSource: "discovered_unread",
        authority:
          "Historical register claim; verify against exact source content before reuse.",
      })),
      reportedFindings: priorRegister.findings.length,
      reportedDecisionEvidenceEntries: priorRegister.decisionEvidence.length,
      unresolved: priorRegister.unresolved,
    },
    captured: capturedInventory,
    ...(options.includeSourceDetails
      ? { sourceRecords: captured.sourceDetails }
      : {}),
    supplemental: supplementalWithTermKeys,
    sourceCaptures: captures,
    workbookCapture: summarizeWorkbookCapture(
      parsedSnapshots.get(
        "research/rules-mining/recovered-jawnarch/workbook-capture.json",
      ),
    ),
    databaseSchemaCapture: summarizeHistoricalSchema(
      parsedSnapshots.get(
        "research/rules-mining/recovered-jawnarch/database-schema-capture.json",
      ),
      sources,
    ),
    sources,
    discovery,
    externalCatalog,
    portfolioCapture,
    sqlReconciliation,
    ...(options.includeSourceDetails ? { sqlDefinitionGroups } : {}),
    summary: {
      sources: sources.length,
      contentReviewed: reviewed.length,
      contentReadComplete: sources.filter((s) =>
        [
          "content_read_complete",
          "content_reviewed",
          "classified_after_review",
        ].includes(s.inspection),
      ).length,
      discoveredUnread: sources.filter(
        (s) => s.inspection === "discovered_unread",
      ).length,
    },
  };
}
