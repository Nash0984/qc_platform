// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reconciles saved compressed-source populations with earlier extraction evidence.
 * @module tools/dev/reconcile_compressed_sources
 * @remarks
 * Data handled: saved policy/source objects and aggregate accounting; no mailbox or credential access.
 * Access: local captures only. Parses TypeScript syntax without evaluating any source expression.
 */
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { log } from "node:console";
import { readFile, writeFile, realpath, stat, rename } from "node:fs/promises";
import path from "node:path";
import { createInterface } from "node:readline";
import process from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const CORPUS = path.join(ROOT, "generated-artifacts/portable-rules-corpus");
const OUTPUT = path.join(
  ROOT,
  "research/rules-inventory/compressed-source-reconciliation.json",
);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const canonical = (value) =>
  JSON.stringify(
    value === undefined
      ? null
      : value && typeof value === "object"
        ? Array.isArray(value)
          ? value.map((v) => JSON.parse(canonical(v)))
          : Object.fromEntries(
              Object.keys(value)
                .sort((a, b) => a.localeCompare(b))
                .map((k) => [k, JSON.parse(canonical(value[k]))]),
            )
        : value,
  );
const increment = (counts, key, n = 1) => {
  counts[key] = (counts[key] ?? 0) + n;
};
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function decodeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw Error(
      "A captured JSON record is invalid; its contents were not logged.",
    );
  }
}

async function* jsonLines(filename) {
  const input = createReadStream(filename);
  const reader = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of reader) if (line.trim()) yield decodeJson(line);
  } finally {
    reader.close();
    input.destroy();
  }
}

export function classifyRow(row) {
  if (!object(row)) return "other_record";
  if (
    typeof row.path === "string" &&
    typeof row.kind === "string" &&
    Number.isSafeInteger(row.bytes) &&
    row.bytes >= 0 &&
    Object.keys(row)
      .sort((a, b) => a.localeCompare(b))
      .join() === "bytes,kind,path"
  ) {
    return "path_metadata";
  }
  if (
    Object.keys(row)
      .sort((a, b) => a.localeCompare(b))
      .join() === "data,type" &&
    typeof row.type === "string" &&
    object(row.data) &&
    ["begin", "end", "match", "context", "summary"].includes(row.type)
  )
    return "search_log_event";
  if (
    object(row.source) &&
    object(row.record) &&
    "rule_key" in row.record &&
    object(row.record.record)
  )
    return "stored_rule_row";
  return "other_record";
}

function literal(expression) {
  if (
    ts.isStringLiteral(expression) ||
    ts.isNoSubstitutionTemplateLiteral(expression)
  )
    return expression.text;
  if (ts.isNumericLiteral(expression)) return Number(expression.text);
  if (expression.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (expression.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (expression.kind === ts.SyntaxKind.NullKeyword) return null;
  return undefined;
}

export function inspectObject(sourceText) {
  const file = ts.createSourceFile(
    "capture.ts",
    `const capture = (${sourceText});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  if (file.parseDiagnostics.length)
    return { state: "syntax_unresolved", fields: [], literals: {} };
  let node = file.statements[0]?.declarationList?.declarations[0]?.initializer;
  while (
    node &&
    (ts.isParenthesizedExpression(node) ||
      ts.isAsExpression(node) ||
      ts.isSatisfiesExpression(node))
  )
    node = node.expression;
  if (!node || !ts.isObjectLiteralExpression(node))
    return { state: "not_an_object_literal", fields: [], literals: {} };
  const fields = [];
  const literals = {};
  for (const property of node.properties) {
    if (!property.name) continue;
    const name =
      ts.isIdentifier(property.name) ||
      ts.isStringLiteral(property.name) ||
      ts.isNumericLiteral(property.name)
        ? property.name.text
        : undefined;
    if (!name) continue;
    fields.push(name);
    if (ts.isPropertyAssignment(property)) {
      const value = literal(property.initializer);
      if (value !== undefined) literals[name] = value;
    }
  }
  return { state: "parsed_without_execution", fields, literals };
}

function withoutStatus(value) {
  return Object.fromEntries(
    Object.entries(value).filter(([key]) => key !== "status"),
  );
}

async function main(check) {
  const selected = new Map();
  const sheetRows = new Map();
  for await (const e of jsonLines(path.join(CORPUS, "evidence.jsonl"))) {
    if (e.kind === "repository_source_body") {
      const aliases = selected.get(e.contentId) ?? [];
      aliases.push(e.sourcePointer);
      selected.set(e.contentId, aliases);
    } else if (
      e.kind === "workbook_row" &&
      e.originalMetadata?.sheet === "Rule-shaped objects"
    ) {
      sheetRows.set(e.contentId, e);
    }
  }
  const datasets = [];
  const earlierLocations = new Set();
  const earlierRepresentations = {};
  for await (const n of jsonLines(path.join(CORPUS, "contents.jsonl"))) {
    if (
      selected.has(n.id) &&
      n.value?.compression === "gzip" &&
      n.value.bodyFile
    ) {
      datasets.push({ ...n.value, aliases: selected.get(n.id) });
    }
    if (sheetRows.has(n.id)) {
      const cells = Object.fromEntries(
        n.value.cells.map((c) => {
          let end = c.cell.length;
          while (end > 0 && c.cell[end - 1] >= "0" && c.cell[end - 1] <= "9")
            end--;
          return [c.cell.slice(0, end), c.value];
        }),
      );
      earlierLocations.add(canonical([String(cells.A), String(cells.B)]));
      increment(earlierRepresentations, String(cells.C));
    }
  }
  datasets.sort((a, b) => a.bodyFile.localeCompare(b.bodyFile));
  const inventory = decodeJson(
    await readFile(
      path.join(ROOT, "generated-artifacts/rules-inventory.json"),
      "utf8",
    ),
  );
  const known = new Map();
  for (const candidate of inventory.sourceRecords) {
    const row = candidate.sourceRecord;
    if (!object(row) || !("rule_key" in row) || !object(row.record)) continue;
    const key = canonical([row.id, row.rule_key]);
    const previous = known.get(key) ?? [];
    previous.push({
      payload: row.record,
      statusExcluded:
        candidate.sourceDocumentMetadata?.sourceRecordStatusFieldsExcluded ===
        true,
    });
    known.set(key, previous);
  }
  const counts = {};
  const uniquePaths = new Set();
  const matchFiles = new Set();
  const matchLocations = new Set();
  const ruleKeys = new Set();
  const matchedRuleKeys = new Set();
  const objectBodyHashes = new Set();
  const objectLocations = new Set();
  const literalSolverBodies = new Set();
  const typescript = {
    objects: 0,
    parseStates: {},
    actualFieldOccurrences: {},
    priorLocationMatches: 0,
    distinctExactSourceBodies: 0,
    distinctSourceLocations: 0,
    literalProgramLabels: {},
    literalJurisdictionLabels: {},
    nonemptyLiteralSolverBodies: 0,
    distinctExactLiteralSolverBodies: 0,
  };
  const details = [];
  const usedNative = new Set();
  for (const dataset of datasets) {
    if (usedNative.has(dataset.expandedByteSha256)) continue;
    usedNative.add(dataset.expandedByteSha256);
    if (!/^source-bodies\/[a-f0-9]{64}\.[a-z0-9]+$/.test(dataset.bodyFile))
      throw Error("Unsafe native body reference.");
    const filename = await realpath(path.join(CORPUS, dataset.bodyFile));
    const nativeRoot = await realpath(path.join(CORPUS, "source-bodies"));
    if (!filename.startsWith(nativeRoot + path.sep))
      throw Error("Native body escaped its content directory.");
    if ((await stat(filename)).size > 512 * 1024 * 1024)
      throw Error("Native source exceeds the bounded decoder limit.");
    const bytes = await readFile(filename);
    if (
      hash(bytes) !== dataset.expandedByteSha256 ||
      bytes.length !== dataset.expandedBytes
    )
      throw Error("Native source identity changed.");
    const detail = {
      sourceAliases: [...new Set(dataset.aliases)].sort((a, b) =>
        a.localeCompare(b),
      ),
      nativeBody: dataset.bodyFile,
      sha256: dataset.expandedByteSha256,
      originalCompressedSha256: dataset.compressedByteSha256,
      bytes: bytes.length,
      classes: {},
      searchEventTypes: {},
      tableRecordCounts: {},
    };
    if (dataset.format === "application/x-ndjson") {
      for await (const row of jsonLines(filename)) {
        const kind = classifyRow(row);
        increment(detail.classes, kind);
        increment(counts, kind);
        if (kind === "path_metadata") uniquePaths.add(hash(row.path));
        if (kind === "stored_rule_row") {
          const key = canonical([row.record.id, row.record.rule_key]);
          ruleKeys.add(key);
          const matches = known.get(key) ?? [];
          const exact = matches.some(
            (previous) =>
              canonical(previous.payload) === canonical(row.record.record),
          );
          const statusOnly = matches.some(
            (previous) =>
              previous.statusExcluded &&
              canonical(withoutStatus(previous.payload)) ===
                canonical(withoutStatus(row.record.record)),
          );
          increment(
            counts,
            exact
              ? "existingRulePayloadExact"
              : statusOnly
                ? "existingRulePayloadExceptExcludedStatus"
                : "unmatchedRulePayloadRows",
          );
          if (exact || statusOnly) matchedRuleKeys.add(key);
        }
        if (kind === "search_log_event") {
          increment(detail.searchEventTypes, row.type);
          increment(counts, `searchEvent:${row.type}`);
          if (row.type === "match" || row.type === "context") {
            const location = row.data.path?.text;
            if (typeof location === "string") matchFiles.add(location);
            if (row.type === "match") {
              increment(
                counts,
                "keywordSubmatchOccurrences",
                row.data.submatches?.length ?? 0,
              );
              const lines = row.data.lines;
              if (object(lines))
                matchLocations.add(
                  hash(
                    canonical([
                      location,
                      row.data.line_number,
                      row.data.absolute_offset,
                      lines,
                    ]),
                  ),
                );
            }
          }
        }
      }
    } else if (dataset.format === "application/json") {
      const data = decodeJson(bytes.toString("utf8"));
      if (Array.isArray(data)) {
        for (const row of data)
          increment(
            detail.tableRecordCounts,
            String(row.source?.table ?? "unspecified"),
          );
        detail.arrayRecords = data.length;
      } else if (object(data)) {
        detail.rootFields = Object.keys(data).sort((a, b) =>
          a.localeCompare(b),
        );
        if (Array.isArray(data.databases))
          detail.databaseDescriptors = data.databases.length;
        if (Array.isArray(data.files))
          detail.sourceFileDescriptors = data.files.length;
        if (Array.isArray(data.objects)) {
          detail.sourceObjectCandidates = data.objects.length;
          for (const item of data.objects) {
            if (typeof item.sourceText !== "string")
              throw Error("Object candidate has no complete captured source.");
            const parsed = inspectObject(item.sourceText);
            typescript.objects++;
            increment(typescript.parseStates, parsed.state);
            for (const field of new Set(parsed.fields))
              increment(typescript.actualFieldOccurrences, field);
            objectBodyHashes.add(hash(item.sourceText));
            objectLocations.add(
              canonical([item.path, item.lineStart, item.lineEnd]),
            );
            if (
              earlierLocations.has(
                canonical([item.path, String(item.lineStart)]),
              )
            )
              typescript.priorLocationMatches++;
            if (typeof parsed.literals.programCode === "string")
              increment(
                typescript.literalProgramLabels,
                parsed.literals.programCode,
              );
            if (typeof parsed.literals.jurisdictionCode === "string")
              increment(
                typescript.literalJurisdictionLabels,
                parsed.literals.jurisdictionCode,
              );
            if (
              typeof parsed.literals.z3Logic === "string" &&
              parsed.literals.z3Logic.trim()
            ) {
              typescript.nonemptyLiteralSolverBodies++;
              literalSolverBodies.add(hash(parsed.literals.z3Logic));
            }
          }
        }
      }
    }
    details.push(detail);
  }
  typescript.distinctExactSourceBodies = objectBodyHashes.size;
  typescript.distinctSourceLocations = objectLocations.size;
  typescript.distinctExactLiteralSolverBodies = literalSolverBodies.size;
  const prior = decodeJson(
    await readFile(
      path.join(
        ROOT,
        "research/rules-mining/recovered-jawnarch/processing-manifest.json",
      ),
      "utf8",
    ),
  );
  const result = {
    schemaVersion: 1,
    role: "reconciliation_evidence_inside_the_existing_master_not_a_separate_rules_register",
    scope:
      "Recovered compressed captures only; not a portfolio-wide rule count. QC rule rows are one source collection.",
    sourceValuesChanged: false,
    sourceCodeExecuted: false,
    method: {
      typescriptParserVersion: ts.version,
      duplicateBasis:
        "Exact bytes and exact saved locations; no fuzzy merging.",
    },
    counts,
    totalJsonlRows: [
      "path_metadata",
      "stored_rule_row",
      "search_log_event",
      "other_record",
    ].reduce((total, kind) => total + (counts[kind] ?? 0), 0),
    distinctPathValuesAcrossMetadataLists: uniquePaths.size,
    distinctMatchedSourcePaths: matchFiles.size,
    distinctMatchLocationAndLinePayloads: matchLocations.size,
    storedRuleRowIdentities: ruleKeys.size,
    storedRuleIdentitiesMatchedToExistingProjection: matchedRuleKeys.size,
    ruleRecordIdentitiesUnmatchedByThisOverlapCheck:
      ruleKeys.size - matchedRuleKeys.size,
    priorWorkReused: {
      previouslyReportedCompressedRecords:
        prior.statistics.all_compressed_records_parsed,
      currentPathAndSearchEventRows:
        (counts.path_metadata ?? 0) + (counts.search_log_event ?? 0),
      previousCompressedRecordAccountingMatches:
        prior.statistics.all_compressed_records_parsed ===
        (counts.path_metadata ?? 0) + (counts.search_log_event ?? 0),
      priorShapeLocations: sheetRows.size,
      priorRepresentationCounts: earlierRepresentations,
      previousStructuredPayloads: prior.statistics.JAWN_structured_payloads,
      previousExternalParameterAndTestDocuments:
        prior.statistics.external_parameter_test_documents,
    },
    typescript,
    datasets: details,
    definitions: {
      path_metadata:
        "File/path/format observations; neither rule bodies nor a count of unique rules.",
      search_log_event:
        "Search output, including matching lines, begin/end events and statistics. Keyword matches are not individual rules.",
      stored_rule_row:
        "A stored rule-table record. Overlap with previously captured records is checked before counting additions.",
      existingRulePayloadExceptExcludedStatus:
        "Every parsed policy payload value matches after removing only the source-status field explicitly excluded by the earlier capture; original status remains preserved in the native source.",
      typescript:
        "Object literals parsed as syntax without executing source. Fields and location overlaps are verified; candidate objects are not automatically distinct active rules.",
    },
    limitations: [
      "Do not add these overlapping measures to the overall portfolio rule count.",
      "Unknown additional rule bodies inside search excerpts require source-backed extraction; this audit does not call them zero.",
      "Matching an earlier source location is not proof of identical source bytes or jurisdiction completeness.",
      "Literal program/jurisdiction labels include aliases and examples; their presence does not establish program or jurisdiction completeness.",
      "A literal z3Logic string is preserved solver text, not proof that the solver has executed or the policy has been legally validated.",
      "Database descriptors, workflow controls, provenance records and source-file descriptors remain separately preserved.",
    ],
  };
  const output = JSON.stringify(result, null, 2) + "\n";
  if (check) {
    if ((await readFile(OUTPUT, "utf8")) !== output)
      throw Error("Compressed-source reconciliation is stale.");
  } else {
    await writeFile(OUTPUT + ".tmp", output);
    await rename(OUTPUT + ".tmp", OUTPUT);
  }
  log(
    JSON.stringify({
      counts,
      typescriptObjects: typescript.objects,
      parserStates: typescript.parseStates,
      matchedExistingRuleIdentities: matchedRuleKeys.size,
      priorAccountingMatches:
        result.priorWorkReused.previousCompressedRecordAccountingMatches,
      uniqueMatchedPaths: matchFiles.size,
    }),
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await main(process.argv.includes("--check"));
}
