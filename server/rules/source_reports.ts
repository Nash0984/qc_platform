// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Serves the reports built from the rule source files: the rules inventory, its export, source coverage and the captured rules package.
 * @module rules/source_reports
 * @remarks
 * Data handled: public policy source records, their hashes and rule metadata. No personal data.
 * Access: internal; each route checks sign-in and permissions before it asks for a report.
 * Building the reports reads about 90 MB of source files and keeps the server busy for seconds, or a minute on a small one.
 * The container image therefore builds them once (`npm run build:source-reports`), and each request adds only what depends on the database.
 * Without a stored folder every report is built from the source files on request, so an edited file shows at once in development.
 */
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { PassThrough, type Readable } from "node:stream";
import { finished, pipeline } from "node:stream/promises";
import { constants, createZstdCompress, createZstdDecompress } from "node:zlib";
import type { Db } from "../db/client.js";
import {
  packageContents,
  type PackageContents,
} from "../domain/policy_package.js";
import { getCapturedInventoryAssetDetail } from "./inventory_asset_detail.js";
import {
  buildRulesInventory,
  capturedRecordIndex,
  forgetCapturedSources,
  hasCapturedRuleSourceDetails,
  inventoryDocument,
  readSourceInventory,
  summarizeInstalledRecords,
  useCapturedSources,
  type InventorySource,
} from "./inventory.js";
import {
  fillSlots,
  inventoryExportStream,
  Slot,
  writeWithSlots,
  type SlotPlace,
} from "./inventory_export.js";
import {
  addInstalledPrograms,
  distinctTerms,
  glossaryWithInstalled,
  type GlossaryTerm,
  type ProgramGroup,
} from "./inventory_installed.js";
import {
  buildJawnarchCoverage,
  loadSourceCoverage,
  type SourceCoverage,
} from "./jawnarch_coverage.js";
import { serializedCapture, useStoredCapture } from "./jawnarch_all_z3.js";
import { jawnarchPolicyPackage } from "./jawnarch_policy_package.js";
import {
  currentJurisdictions,
  deliveredJurisdictions,
  JurisdictionTree,
  matchesDelivered,
  useJurisdictions,
} from "./jurisdictions.js";
import { loadRuleHashes, loadRuleOutlines, loadRuleRecords } from "./store.js";
import type { RuleRecord } from "./types.js";

interface CapturedPackageReport extends PackageContents {
  accounting: Omit<
    ReturnType<typeof jawnarchPolicyPackage>["accounting"],
    "unresolved"
  > & { unresolved: number };
}

/** The small part of the stored reports. It stays in memory after the first use. */
interface StoredIndex {
  inventorySlots: SlotPlace[];
  exportSlots: SlotPlace[];
  programs: ProgramGroup[];
  glossaryTerms: { captured: GlossaryTerm[]; supplemental: GlossaryTerm[] };
  sources: InventorySource[];
  /** Each captured record: occurrence, payload hash, program, source and its place in the source file. */
  records: [
    occurrenceId: string,
    contentSha256: string,
    canonicalProgram: string,
    sourceId: string,
    index: number,
  ][];
  assets: [occurrenceId: string, sourceId: string][];
  coverage: {
    delivered: SourceCoverage;
    /** For a database that holds no jurisdiction yet, as in a new deployment. */
    empty: SourceCoverage;
  };
  capturedPackage: CapturedPackageReport;
}

const INDEX_FILE = "index.json";
const INVENTORY_FILE = "rules-inventory.json";
/** The export is about 730 MB of text that repeats itself, so it is compressed. */
const EXPORT_FILE = "rules-inventory-export.json.zst";
const EXPORT_WINDOW_LOG = 23;
/** The prepared captured rules, in the format of `v8.serialize`. */
const CAPTURED_RULES_FILE = "captured-rules.v8";
const MATCHES = "matches:";

let folder: string | undefined;
let index: Promise<StoredIndex> | undefined;

/** Start-up calls this with the folder the image holds. Undefined means every report is built on request. */
export function useSourceReports(stored: string | undefined): void {
  folder = stored;
  index = undefined;
  forgetCapturedSources();
  useStoredCapture(stored && join(stored, CAPTURED_RULES_FILE));
}

async function storedIndex(): Promise<StoredIndex | null> {
  if (!folder) return null;
  index ??= readFile(join(folder, INDEX_FILE), "utf8").then(
    (text) => JSON.parse(text) as StoredIndex,
  );
  return index;
}

function capturedPackageReport(): CapturedPackageReport {
  const pkg = jawnarchPolicyPackage();
  return {
    ...packageContents(pkg),
    accounting: {
      ...pkg.accounting,
      unresolved: pkg.accounting.unresolved.length,
    },
  };
}

/** Builds every report and writes it to a folder. */
export async function writeSourceReports(target: string): Promise<void> {
  await mkdir(target, { recursive: true });
  const slotsOf = async (
    source: Awaited<ReturnType<typeof readSourceInventory>>,
    file: NodeJS.WritableStream & { destroyed?: boolean },
  ) => {
    const slots = await writeWithSlots(
      inventoryDocument(source, {
        generatedAt: new Slot("generatedAt"),
        installed: new Slot("installed"),
        glossary: new Slot("glossary"),
        canonicalByProgram: new Slot("canonicalByProgram"),
        matchesInstalledPayload: (sha256) => new Slot(MATCHES + sha256),
      }),
      (text) =>
        new Promise((written, failed) =>
          file.write(text, (error) => (error ? failed(error) : written(null))),
        ),
    );
    file.end();
    return slots;
  };

  const source = await readSourceInventory(undefined, {
    inspectRuntimeEvidence: true,
  });
  const inventoryFile = createWriteStream(join(target, INVENTORY_FILE));
  const [inventorySlots] = await Promise.all([
    slotsOf(source, inventoryFile),
    finished(inventoryFile),
  ]);

  const exportText = new PassThrough();
  const [exportSlots] = await Promise.all([
    slotsOf(
      await readSourceInventory(undefined, {
        inspectRuntimeEvidence: true,
        includeSourceDetails: true,
      }),
      exportText,
    ),
    pipeline(
      exportText,
      createZstdCompress({
        params: { [constants.ZSTD_c_windowLog]: EXPORT_WINDOW_LOG },
      }),
      createWriteStream(join(target, EXPORT_FILE)),
    ),
  ]);

  const used = new Set([
    ...source.captured.records.map((record) => record.sourceId),
    ...source.supplemental.records.map((record) => record.sourceId),
  ]);
  const withTree = <T>(tree: JurisdictionTree, build: () => T): T => {
    const before = currentJurisdictions();
    useJurisdictions(tree);
    try {
      return build();
    } finally {
      useJurisdictions(before);
    }
  };
  const stored: StoredIndex = {
    inventorySlots,
    exportSlots,
    programs: source.captured.canonicalByProgram,
    glossaryTerms: {
      captured: distinctTerms(source.glossaryTerms.captured),
      supplemental: source.glossaryTerms.supplemental,
    },
    sources: source.sources.filter((item) => used.has(item.id)),
    records: source.captured.records.map((record) => [
      record.occurrenceId,
      record.contentSha256,
      record.canonicalProgram,
      record.sourceId,
      capturedRecordIndex(record.capturedValueJsonPointer),
    ]),
    assets: source.supplemental.records.map((record) => [
      record.occurrenceId,
      record.sourceId,
    ]),
    coverage: {
      delivered: withTree(deliveredJurisdictions(), loadSourceCoverage),
      empty: withTree(new JurisdictionTree([]), loadSourceCoverage),
    },
    capturedPackage: capturedPackageReport(),
  };
  await writeFile(
    join(target, CAPTURED_RULES_FILE),
    withTree(deliveredJurisdictions(), serializedCapture),
  );
  await writeFile(join(target, INDEX_FILE), JSON.stringify(stored));
}

/** The rules inventory as JSON text, or its export with every source record. */
export async function rulesInventoryReport(
  db: Pick<Db, "query">,
  options: { includeSourceDetails: boolean },
): Promise<Readable> {
  const stored = await storedIndex();
  if (!stored)
    return inventoryExportStream(
      await buildRulesInventory(await loadRuleRecords(db), undefined, {
        inspectRuntimeEvidence: true,
        ...options,
      }),
    );
  const installed = await loadRuleOutlines(db);
  const hashes = new Set((await loadRuleHashes(db)).values());
  const texts: Record<string, string> = {
    generatedAt: JSON.stringify(new Date().toISOString()),
    installed: JSON.stringify(summarizeInstalledRecords(installed)),
    glossary: JSON.stringify(
      glossaryWithInstalled(stored.glossaryTerms, installed),
    ),
    canonicalByProgram: JSON.stringify(
      addInstalledPrograms(
        stored.programs,
        stored.records.map(([, contentSha256, canonicalProgram]) => ({
          contentSha256,
          canonicalProgram,
        })),
        installed,
        hashes,
      ),
    ),
  };
  const textOf = (name: string) =>
    name.startsWith(MATCHES)
      ? String(hashes.has(name.slice(MATCHES.length)))
      : texts[name];
  return options.includeSourceDetails
    ? fillSlots(
        () => openExport(join(folder!, EXPORT_FILE)),
        stored.exportSlots,
        textOf,
      )
    : fillSlots(
        () => createReadStream(join(folder!, INVENTORY_FILE)),
        stored.inventorySlots,
        textOf,
      );
}

function openExport(file: string): AsyncIterable<Buffer> {
  const text = createZstdDecompress({
    chunkSize: 256 * 1024,
    params: { [constants.ZSTD_d_windowLogMax]: EXPORT_WINDOW_LOG },
  });
  // A failure in either stream destroys `text`, which ends the report that reads it.
  pipeline(createReadStream(file), text).catch(() => undefined);
  return text;
}

/** Makes sure single source records can be read by their occurrence id. */
export async function ensureCapturedSources(
  db: Pick<Db, "query">,
): Promise<void> {
  if (hasCapturedRuleSourceDetails()) return;
  const stored = await storedIndex();
  if (!stored) {
    await buildRulesInventory(await loadRuleRecords(db));
    return;
  }
  const sources = new Map(stored.sources.map((item) => [item.id, item]));
  useCapturedSources(
    undefined,
    stored.records.map(([occurrenceId, , , sourceId, place]) => [
      occurrenceId,
      { source: sources.get(sourceId)!, index: place },
    ]),
  );
}

/** One captured source asset with its context. The stored list names the one file to read. */
export async function sourceAssetReport(occurrenceId: string) {
  const stored = await storedIndex();
  if (!stored) return getCapturedInventoryAssetDetail(occurrenceId);
  const sourceId = stored.assets.find(([id]) => id === occurrenceId)?.[1];
  return sourceId
    ? getCapturedInventoryAssetDetail(
        occurrenceId,
        undefined,
        stored.sources.filter((item) => item.id === sourceId),
      )
    : null;
}

export async function sourceCoverageReport(
  installed: RuleRecord[],
  tree: JurisdictionTree,
) {
  const stored = (await storedIndex())?.coverage;
  if (stored && !tree.all().length)
    return buildJawnarchCoverage(installed, tree, stored.empty);
  if (
    stored &&
    matchesDelivered(tree, Object.keys(stored.delivered.jurisdictions))
  )
    return buildJawnarchCoverage(installed, tree, stored.delivered);
  return buildJawnarchCoverage(installed, tree);
}

export async function capturedPackagePreviewReport() {
  return (await storedIndex())?.capturedPackage ?? capturedPackageReport();
}
