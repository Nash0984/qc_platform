// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Statically reconciles JAWN ontology arrays and workbook rule rows.
 * @module tools/dev/extract_jawnarch_ontology
 * @remarks
 * Data handled: captured public policy source bytes and extracted rule records.
 * Access: explicit local extraction command; writes research outputs, not runtime rules.
 * Reads verified captured bytes only. It does not execute JAWN source or assign
 * policy authority, effective dates, QC approval, or case applicability.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { gunzipSync } from "node:zlib";

const ROOT = process.cwd();
const REGISTER_PATH = "research/rules-mining/jawnarch-branch-capture.json";
const CAPTURE_PATH =
  "research/rules-mining/jawnarch-axioms/source-occurrences.json";
const OUTPUT_ROOT = "research/rules-mining/jawnarch-axioms";
const BASE_RULES =
  "artifacts/jawn-iee/source/engine/policy/ontologies/ontology/baseRules.ts";
const STATE_RULES =
  "artifacts/jawn-iee/source/engine/policy/ontologies/ontology/stateRules.ts";
const STATE_MANIFEST =
  "artifacts/jawn-iee/source/engine/policy/ontologies/ontology/data/state-rules/manifest.json";
const WORKBOOK_CELLS = "governance/workbook/cells.jsonl";
const WORKBOOK_SHEETS = {
  z3: "Rules (Z3 Axioms)",
  ontology: "Ontology Rules (Logic Layer)",
} as const;

const sha256 = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(",")}}`;
  return JSON.stringify(value) ?? "null";
};

interface BranchRegister {
  repository: string;
  complete: boolean;
  branches: { name: string; revision: string }[];
  revisions: { revision: string; manifest: string; manifestSha256: string }[];
}

interface SourceOccurrence {
  branches?: string[];
  revision?: string;
  revisions?: string[];
  path?: string;
  sha256: string;
  bytes?: number;
  body: string;
  bodyEncoding?: "identity" | "gzip";
}

interface SourceCapture {
  repository: string;
  completeBranchTipSnapshot: boolean;
  occurrences: SourceOccurrence[];
}

interface RuleSourceOccurrence {
  repository: string;
  sourceId: string;
  sourcePath: string;
  sourceBodySha256: string;
  sourcePointer: string | { sheet: string; row: number };
  branches: string[];
  revisions: string[];
  recordSha256: string;
}

const bodyCache = new Map<string, Buffer>();
const occurrenceByRevisionPath = new Map<string, SourceOccurrence>();
const branchNamesByRevision = new Map<string, string[]>();

async function readBody(occurrence: SourceOccurrence): Promise<Buffer> {
  const cached = bodyCache.get(occurrence.sha256);
  if (cached) return cached;
  const stored = await readFile(
    path.resolve(ROOT, OUTPUT_ROOT, occurrence.body),
  );
  const body = occurrence.bodyEncoding === "gzip" ? gunzipSync(stored) : stored;
  if (sha256(body) !== occurrence.sha256)
    throw new Error(
      `Captured source body hash mismatch: ${occurrence.path ?? occurrence.body}`,
    );
  bodyCache.set(occurrence.sha256, body);
  return body;
}

function findSource(revision: string, requestedPath: string) {
  return occurrenceByRevisionPath.get(`${revision}:${requestedPath}`);
}

function unwrap(expression: ts.Expression): ts.Expression {
  while (
    ts.isAsExpression(expression) ||
    ts.isSatisfiesExpression(expression) ||
    ts.isParenthesizedExpression(expression) ||
    ts.isNonNullExpression(expression)
  )
    expression = expression.expression;
  return expression;
}

function parseTypeScript(
  sourcePath: string,
  body: Buffer,
): {
  source: ts.SourceFile;
  variables: Map<string, ts.Expression>;
  imports: Map<string, { modulePath: string; importedName: string }>;
} {
  const source = ts.createSourceFile(
    sourcePath,
    body.toString("utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const diagnostics = (
    source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }
  ).parseDiagnostics;
  if (diagnostics.length)
    throw new Error(`Captured TypeScript has parse errors: ${sourcePath}`);
  const variables = new Map<string, ts.Expression>();
  const imports = new Map<
    string,
    { modulePath: string; importedName: string }
  >();
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.initializer)
          variables.set(declaration.name.text, declaration.initializer);
      }
    } else if (
      ts.isImportDeclaration(statement) &&
      ts.isStringLiteral(statement.moduleSpecifier) &&
      statement.importClause &&
      !statement.importClause.isTypeOnly &&
      statement.importClause.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const specifier of statement.importClause.namedBindings.elements) {
        imports.set(specifier.name.text, {
          modulePath: statement.moduleSpecifier.text,
          importedName: specifier.propertyName?.text ?? specifier.name.text,
        });
      }
    }
  }
  return { source, variables, imports };
}

async function resolveStaticImports(
  revision: string,
  sourcePath: string,
  variables: Map<string, ts.Expression>,
  imports: Map<string, { modulePath: string; importedName: string }>,
  visited: string[] = [],
): Promise<void> {
  if (visited.includes(sourcePath))
    throw new Error(`Cyclic static module import: ${sourcePath}`);
  for (const [localName, binding] of imports) {
    if (variables.has(localName)) continue;
    const joined = path.posix.normalize(
      path.posix.join(path.posix.dirname(sourcePath), binding.modulePath),
    );
    if (
      !joined.startsWith("artifacts/jawn-iee/") ||
      joined.split("/").includes("..")
    )
      throw new Error(
        `Static import escapes the captured product source: ${binding.modulePath}`,
      );
    const candidates = [
      joined,
      `${joined}.ts`,
      `${joined}.tsx`,
      `${joined}.js`,
      `${joined}/index.ts`,
    ];
    const selected = candidates.find((candidate) =>
      findSource(revision, candidate),
    );
    if (!selected)
      throw new Error(`Captured imported module is unavailable: ${joined}`);
    const occurrence = findSource(revision, selected)!;
    const parsed = parseTypeScript(selected, await readBody(occurrence));
    await resolveStaticImports(
      revision,
      selected,
      parsed.variables,
      parsed.imports,
      [...visited, sourcePath],
    );
    const imported = parsed.variables.get(binding.importedName);
    if (!imported)
      throw new Error(
        `Imported static value is unavailable: ${binding.importedName} from ${selected}`,
      );
    variables.set(localName, imported);
    for (const [name, expression] of parsed.variables)
      if (!variables.has(name)) variables.set(name, expression);
  }
}

function evaluateStatic(
  expression: ts.Expression,
  variables: Map<string, ts.Expression>,
  stack: string[] = [],
): unknown {
  const node = unwrap(expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  if (ts.isNumericLiteral(node)) {
    const value = Number(node.text);
    if (!Number.isFinite(value))
      throw new Error(`Non-finite numeric literal: ${node.text}`);
    return value;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node)) {
    if (stack.includes(node.text))
      throw new Error(`Cyclic static value reference: ${node.text}`);
    const value = variables.get(node.text);
    if (!value)
      throw new Error(`Unresolved static value reference: ${node.text}`);
    return evaluateStatic(value, variables, [...stack, node.text]);
  }
  if (ts.isTemplateExpression(node)) {
    let result = node.head.text;
    for (const span of node.templateSpans) {
      const value = evaluateStatic(span.expression, variables, stack);
      if (
        value === null ||
        (typeof value !== "string" && typeof value !== "number")
      )
        throw new Error("Template interpolation is not a static scalar.");
      result += String(value) + span.literal.text;
    }
    return result;
  }
  if (ts.isPrefixUnaryExpression(node)) {
    if (
      node.operator !== ts.SyntaxKind.PlusToken &&
      node.operator !== ts.SyntaxKind.MinusToken
    )
      throw new Error("Only numeric unary operators are supported.");
    const value = evaluateStatic(node.operand, variables, stack);
    if (typeof value !== "number")
      throw new Error("Unary operators require a numeric literal.");
    return node.operator === ts.SyntaxKind.MinusToken ? -value : value;
  }
  if (ts.isBinaryExpression(node)) {
    if (node.operatorToken.kind !== ts.SyntaxKind.PlusToken)
      throw new Error("Only static string or numeric addition is supported.");
    const left = evaluateStatic(node.left, variables, stack);
    const right = evaluateStatic(node.right, variables, stack);
    if (typeof left === "number" && typeof right === "number")
      return left + right;
    if (typeof left === "string" || typeof right === "string")
      return String(left) + String(right);
    throw new Error("Static addition requires text or numbers.");
  }
  if (ts.isArrayLiteralExpression(node)) {
    const result: unknown[] = [];
    for (const element of node.elements) {
      if (ts.isSpreadElement(element)) {
        const spread = evaluateStatic(element.expression, variables, stack);
        if (!Array.isArray(spread))
          throw new Error("Static array spread did not resolve to an array.");
        result.push(...(spread as unknown[]));
      } else {
        result.push(evaluateStatic(element, variables, stack));
      }
    }
    return result;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result: Record<string, unknown> = {};
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) {
        const spread = evaluateStatic(property.expression, variables, stack);
        if (!spread || typeof spread !== "object" || Array.isArray(spread))
          throw new Error("Static object spread did not resolve to a record.");
        Object.assign(result, spread);
        continue;
      }
      if (ts.isShorthandPropertyAssignment(property)) {
        result[property.name.text] = evaluateStatic(
          property.name,
          variables,
          stack,
        );
        continue;
      }
      if (!ts.isPropertyAssignment(property))
        throw new Error("Methods and accessors are not data records.");
      const name = property.name;
      if (
        !ts.isIdentifier(name) &&
        !ts.isStringLiteral(name) &&
        !ts.isNumericLiteral(name)
      )
        throw new Error("Computed property names are not static data.");
      result[name.text] = evaluateStatic(
        property.initializer,
        variables,
        stack,
      );
    }
    return result;
  }
  if (ts.isPropertyAccessExpression(node)) {
    const object = evaluateStatic(node.expression, variables, stack);
    if (
      object &&
      typeof object === "object" &&
      !Array.isArray(object) &&
      Object.hasOwn(object, node.name.text)
    )
      return (object as Record<string, unknown>)[node.name.text];
    throw new Error(`Static object field is unavailable: ${node.name.text}`);
  }
  if (ts.isElementAccessExpression(node)) {
    const object = evaluateStatic(node.expression, variables, stack);
    const index = node.argumentExpression
      ? evaluateStatic(node.argumentExpression, variables, stack)
      : undefined;
    if (
      Array.isArray(object) &&
      typeof index === "number" &&
      Number.isInteger(index) &&
      index >= 0 &&
      index < object.length
    )
      return object[index];
    if (
      object &&
      typeof object === "object" &&
      !Array.isArray(object) &&
      typeof index === "string" &&
      Object.hasOwn(object, index)
    )
      return (object as Record<string, unknown>)[index];
    throw new Error("Static element lookup is outside a captured literal.");
  }
  throw new Error(
    `Unsupported source expression ${ts.SyntaxKind[node.kind]}: ${node.getText().slice(0, 120)}`,
  );
}

function getSpreadNames(expression: ts.Expression, label: string): string[] {
  const node = unwrap(expression);
  if (!ts.isArrayLiteralExpression(node))
    throw new Error(`${label} is not a literal array.`);
  return node.elements.map((element) => {
    if (!ts.isSpreadElement(element) || !ts.isIdentifier(element.expression))
      throw new Error(`${label} contains a non-static family reference.`);
    return element.expression.text;
  });
}

function groupOccurrences(
  existing: RuleSourceOccurrence[],
  occurrence: RuleSourceOccurrence,
): RuleSourceOccurrence[] {
  const key = stable([
    occurrence.sourcePath,
    occurrence.sourceId,
    occurrence.sourceBodySha256,
    occurrence.sourcePointer,
    occurrence.recordSha256,
  ]);
  const found = existing.find(
    (item) =>
      stable([
        item.sourcePath,
        item.sourceId,
        item.sourceBodySha256,
        item.sourcePointer,
        item.recordSha256,
      ]) === key,
  );
  if (!found) return [...existing, occurrence];
  found.branches = [
    ...new Set([...found.branches, ...occurrence.branches]),
  ].sort((a, b) => a.localeCompare(b));
  found.revisions = [
    ...new Set([...found.revisions, ...occurrence.revisions]),
  ].sort((a, b) => a.localeCompare(b));
  return existing;
}

function addRuleRecord(
  groups: Map<
    string,
    {
      sourceKey: string;
      sourceId: string;
      sourcePath: string;
      sourceDigest: string;
      payload: Record<string, unknown>;
      sourceOccurrences: RuleSourceOccurrence[];
    }
  >,
  input: {
    sourceId: string;
    sourcePath: string;
    sourceBodySha256: string;
    sourcePointer: string;
    revision: string;
    payload: Record<string, unknown>;
  },
) {
  const recordSha256 = sha256(stable(input.payload));
  const id = input.payload.ruleId ?? input.payload.id;
  const sourceKey = `${input.sourceId}:${typeof id === "string" ? id : "unidentified"}:${recordSha256}`;
  const group = groups.get(recordSha256) ?? {
    sourceKey,
    sourceId: input.sourceId,
    sourcePath: input.sourcePath,
    sourceDigest: `sha256:${recordSha256}`,
    payload: input.payload,
    sourceOccurrences: [],
  };
  group.sourceOccurrences = groupOccurrences(group.sourceOccurrences, {
    repository: "Nash0984/jawnarch",
    sourceId: input.sourceId,
    sourcePath: input.sourcePath,
    sourceBodySha256: input.sourceBodySha256,
    sourcePointer: input.sourcePointer,
    branches: branchNamesByRevision.get(input.revision) ?? [],
    revisions: [input.revision],
    recordSha256,
  });
  groups.set(recordSha256, group);
}

function sourceRowsFromWorkbook(
  cells: Record<string, unknown>[],
  sheetName: string,
) {
  const selected = cells.filter((cell) => cell.sheet === sheetName);
  const rows = new Map<number, Map<number, Record<string, unknown>>>();
  for (const cell of selected) {
    const row = Number(cell.row);
    const column = Number(cell.column);
    if (
      !Number.isInteger(row) ||
      row < 1 ||
      !Number.isInteger(column) ||
      column < 1
    )
      throw new Error(`Invalid workbook cell coordinate in ${sheetName}`);
    const values = rows.get(row) ?? new Map<number, Record<string, unknown>>();
    if (values.has(column))
      throw new Error(
        `Repeated workbook cell in ${sheetName}: row ${row}, column ${column}`,
      );
    values.set(column, cell);
    rows.set(row, values);
  }
  const headerRow = rows.get(1);
  if (!headerRow)
    throw new Error(`Workbook sheet has no header row: ${sheetName}`);
  const maxColumn = Math.max(...headerRow.keys());
  const headers = Array.from(
    { length: maxColumn },
    (_, index) => headerRow.get(index + 1)?.raw_value,
  );
  const headerNames = headers.filter(
    (value): value is string =>
      typeof value === "string" && value.trim().length > 0,
  );
  if (new Set(headerNames).size !== headerNames.length)
    throw new Error(`Workbook has repeated column names: ${sheetName}`);
  const result: {
    row: number;
    payload: Record<string, unknown>;
    sourceCells: Record<string, unknown>[];
  }[] = [];
  for (const [rowNumber, rowCells] of [...rows.entries()].sort(
    ([a], [b]) => a - b,
  )) {
    if (rowNumber === 1) continue;
    const sourceCells = [...rowCells.values()].sort(
      (left, right) => Number(left.column) - Number(right.column),
    );
    if (!sourceCells.length) continue;
    const payload: Record<string, unknown> = {};
    for (const cell of sourceCells) {
      const header = headers[Number(cell.column) - 1];
      if (typeof header !== "string" || !header.trim()) continue;
      payload[header] =
        cell.raw_value !== undefined
          ? cell.raw_value
          : (cell.cached_value ?? null);
    }
    result.push({ row: rowNumber, payload, sourceCells });
  }
  return result;
}

function normalizedWorkbookZ3Payload(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  return {
    ...(typeof raw.axiom_id === "string" ? { id: raw.axiom_id } : {}),
    ...(typeof raw.jurisdiction === "string"
      ? { jurisdictionCode: raw.jurisdiction }
      : {}),
    ...(typeof raw.program_code === "string"
      ? { programCode: raw.program_code }
      : {}),
    ...(typeof raw.rule_type === "string" ? { ruleType: raw.rule_type } : {}),
    effectiveDate: null,
    expirationDate: null,
    ...(typeof raw.rule_name === "string" ? { ruleName: raw.rule_name } : {}),
    ...(typeof raw.description === "string"
      ? { description: raw.description }
      : {}),
    ...(typeof raw.eligibility_domain === "string"
      ? { eligibilityDomain: raw.eligibility_domain }
      : {}),
    ...(typeof raw.statutory_citation === "string"
      ? { statutoryCitation: raw.statutory_citation }
      : {}),
    ...(typeof raw.z3_logic === "string" ? { z3Logic: raw.z3_logic } : {}),
    sourcePayload: raw,
  };
}

async function main() {
  const register = JSON.parse(
    await readFile(path.resolve(ROOT, REGISTER_PATH), "utf8"),
  ) as BranchRegister;
  const capture = JSON.parse(
    await readFile(path.resolve(ROOT, CAPTURE_PATH), "utf8"),
  ) as SourceCapture;
  if (
    !register.complete ||
    register.repository !== "Nash0984/jawnarch" ||
    capture.repository !== register.repository ||
    !capture.completeBranchTipSnapshot
  )
    throw new Error("A complete matching JAWN source capture is required.");
  for (const branch of register.branches) {
    const names = branchNamesByRevision.get(branch.revision) ?? [];
    names.push(branch.name);
    branchNamesByRevision.set(branch.revision, names);
  }
  for (const names of branchNamesByRevision.values())
    names.sort((a, b) => a.localeCompare(b));
  for (const occurrence of capture.occurrences) {
    if (!occurrence.path) continue;
    const revisions =
      occurrence.revisions ??
      (occurrence.revision ? [occurrence.revision] : []);
    for (const revision of revisions)
      occurrenceByRevisionPath.set(
        `${revision}:${occurrence.path}`,
        occurrence,
      );
  }

  const ontologyGroups = new Map<
    string,
    {
      sourceKey: string;
      sourceId: string;
      sourcePath: string;
      sourceDigest: string;
      payload: Record<string, unknown>;
      sourceOccurrences: RuleSourceOccurrence[];
    }
  >();
  const sourceCoverage: Record<string, unknown>[] = [];
  const revisions = [
    ...new Set(register.branches.map((branch) => branch.revision)),
  ].sort((a, b) => a.localeCompare(b));
  for (const revision of revisions) {
    const coverage: Record<string, unknown> = {
      revision,
      branches: branchNamesByRevision.get(revision) ?? [],
      federal: "not_present",
      state: "not_present",
      issues: [],
    };
    const baseOccurrence = findSource(revision, BASE_RULES);
    if (baseOccurrence) {
      try {
        const body = await readBody(baseOccurrence);
        const { variables, imports } = parseTypeScript(BASE_RULES, body);
        await resolveStaticImports(revision, BASE_RULES, variables, imports);
        const allRulesExpression = variables.get("ALL_FEDERAL_RULES");
        if (!allRulesExpression)
          throw new Error("ALL_FEDERAL_RULES is missing from baseRules.ts");
        const familyNames = getSpreadNames(
          allRulesExpression,
          "ALL_FEDERAL_RULES",
        );
        if (new Set(familyNames).size !== familyNames.length)
          throw new Error("ALL_FEDERAL_RULES repeats a family array.");
        const combined = evaluateStatic(allRulesExpression, variables);
        const rows: {
          family: string;
          index: number;
          payload: Record<string, unknown>;
        }[] = [];
        for (const family of familyNames) {
          const expression = variables.get(family);
          if (!expression)
            throw new Error(`Federal family is not defined: ${family}`);
          const values = evaluateStatic(expression, variables);
          if (
            !Array.isArray(values) ||
            values.some(
              (value) =>
                !value || typeof value !== "object" || Array.isArray(value),
            )
          )
            throw new Error(
              `Federal family is not an array of records: ${family}`,
            );
          values.forEach((value, index) => {
            rows.push({
              family,
              index,
              payload: value as Record<string, unknown>,
            });
          });
        }
        if (stable(combined) !== stable(rows.map((row) => row.payload)))
          throw new Error(
            "Federal families do not reconcile to ALL_FEDERAL_RULES.",
          );
        for (const row of rows) {
          addRuleRecord(ontologyGroups, {
            sourceId: `jawn_iee.ontology.${row.family}`,
            sourcePath: BASE_RULES,
            sourceBodySha256: baseOccurrence.sha256,
            sourcePointer: `${row.family}/${row.index}`,
            revision,
            payload: row.payload,
          });
        }
        coverage.federal = "extracted";
        coverage.federalFamilyCount = familyNames.length;
        coverage.federalRuleCount = rows.length;
        coverage.federalSourceBodySha256 = baseOccurrence.sha256;
      } catch (error) {
        coverage.federal = "unresolved";
        (coverage.issues as string[]).push(
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    const stateOccurrence = findSource(revision, STATE_RULES);
    const manifestOccurrence = findSource(revision, STATE_MANIFEST);
    if (stateOccurrence || manifestOccurrence) {
      try {
        if (!stateOccurrence || !manifestOccurrence)
          throw new Error(
            "stateRules.ts or its data manifest is not captured.",
          );
        const stateBody = await readBody(stateOccurrence);
        const { source, variables } = parseTypeScript(STATE_RULES, stateBody);
        const loadNames = new Set<string>();
        const visit = (node: ts.Node) => {
          if (
            ts.isCallExpression(node) &&
            ts.isIdentifier(node.expression) &&
            node.expression.text === "load" &&
            node.arguments.length === 1 &&
            ts.isStringLiteral(node.arguments[0])
          )
            loadNames.add(node.arguments[0].text);
          ts.forEachChild(node, visit);
        };
        visit(source);
        const allStateExpression = variables.get("ALL_STATE_RULES");
        if (!allStateExpression)
          throw new Error("ALL_STATE_RULES is missing from stateRules.ts");
        const stateExports = getSpreadNames(
          allStateExpression,
          "ALL_STATE_RULES",
        );
        if (new Set(stateExports).size !== stateExports.length)
          throw new Error("ALL_STATE_RULES repeats a state family.");
        const exportLoads = new Set(stateExports);
        if (
          loadNames.size !== exportLoads.size ||
          [...loadNames].some((name) => !exportLoads.has(name))
        )
          throw new Error("Loaded state families differ from ALL_STATE_RULES.");

        const manifestBytes = await readBody(manifestOccurrence);
        const manifest = JSON.parse(manifestBytes.toString("utf8")) as {
          files?: Record<string, { sha256: string; count: number }>;
        };
        if (!manifest.files || typeof manifest.files !== "object")
          throw new Error("State rule manifest has no files map.");
        const manifestNames = Object.keys(manifest.files).sort((a, b) =>
          a.localeCompare(b),
        );
        const manifestFamilyNames = manifestNames.map((name) =>
          name.replace(/\.json$/, ""),
        );
        if (
          manifestFamilyNames.length !== loadNames.size ||
          manifestFamilyNames.some((name) => !loadNames.has(name))
        )
          throw new Error(
            "State-rule manifest differs from the static loader.",
          );

        let stateRuleCount = 0;
        for (const fileName of manifestNames) {
          const sourcePath = `${STATE_RULES.slice(0, STATE_RULES.lastIndexOf("/") + 1)}data/state-rules/${fileName}`;
          const dataOccurrence = findSource(revision, sourcePath);
          if (!dataOccurrence)
            throw new Error(`State rule body is missing: ${sourcePath}`);
          const dataBytes = await readBody(dataOccurrence);
          const expected = manifest.files[fileName];
          if (sha256(dataBytes) !== expected.sha256)
            throw new Error(
              `State rule body hash differs from manifest: ${fileName}`,
            );
          const rows = JSON.parse(dataBytes.toString("utf8")) as unknown;
          if (
            !Array.isArray(rows) ||
            rows.length !== expected.count ||
            rows.some(
              (value) =>
                !value || typeof value !== "object" || Array.isArray(value),
            )
          )
            throw new Error(
              `State rule count or record shape differs: ${fileName}`,
            );
          rows.forEach((payload, index) => {
            addRuleRecord(ontologyGroups, {
              sourceId: `jawn_iee.ontology.${fileName.replace(/\.json$/, "")}`,
              sourcePath,
              sourceBodySha256: dataOccurrence.sha256,
              sourcePointer: `/${index}`,
              revision,
              payload: payload as Record<string, unknown>,
            });
          });
          stateRuleCount += rows.length;
        }
        coverage.state = "extracted";
        coverage.stateFamilyCount = manifestNames.length;
        coverage.stateRuleCount = stateRuleCount;
        coverage.stateSourceBodySha256 = stateOccurrence.sha256;
        coverage.stateManifestBodySha256 = manifestOccurrence.sha256;
      } catch (error) {
        coverage.state = "unresolved";
        (coverage.issues as string[]).push(
          error instanceof Error ? error.message : String(error),
        );
      }
    }
    sourceCoverage.push(coverage);
  }

  const ontologyRules = [...ontologyGroups.values()]
    .sort((left, right) => left.sourceDigest.localeCompare(right.sourceDigest))
    .map((rule) => ({
      ...rule,
      sourceOccurrences: rule.sourceOccurrences.sort(
        (left, right) =>
          left.sourcePath.localeCompare(right.sourcePath) ||
          stable(left.sourcePointer).localeCompare(stable(right.sourcePointer)),
      ),
    }));
  const ontologyOutput = {
    schemaVersion: 1,
    sourceRepository: register.repository,
    branchCapture: REGISTER_PATH,
    sourceCapture: CAPTURE_PATH,
    branchCount: register.branches.length,
    revisionCount: revisions.length,
    sourceCoverage,
    extractedUniqueRuleBodies: ontologyRules.length,
    sourceRuleOccurrences: [...ontologyGroups.values()].reduce(
      (total, rule) =>
        total +
        rule.sourceOccurrences.reduce(
          (count, occurrence) => count + occurrence.revisions.length,
          0,
        ),
      0,
    ),
    rules: ontologyRules,
    note: "Captured ontology data only; each rule body is retained with source-file hashes and branch revisions. No rule is installed or activated by this export.",
  };
  await writeFile(
    path.resolve(ROOT, OUTPUT_ROOT, "ontology-rules.json"),
    `${JSON.stringify(ontologyOutput, null, 2)}\n`,
  );

  const workbookOccurrences = capture.occurrences.filter(
    (occurrence) => occurrence.path === WORKBOOK_CELLS,
  );
  if (!workbookOccurrences.length)
    throw new Error("Captured workbook cell source is unavailable.");
  const expectedRevisions = new Set(revisions);
  const observedRevisions = new Set(
    workbookOccurrences.flatMap((occurrence) => occurrence.revisions ?? []),
  );
  const missingWorkbookRevisions = [...expectedRevisions]
    .filter((revision) => !observedRevisions.has(revision))
    .sort((a, b) => a.localeCompare(b));
  const workbookReports: Record<string, unknown>[] = [];
  for (const workbookOccurrence of workbookOccurrences) {
    const workbookBytes = await readBody(workbookOccurrence);
    const workbookCells = workbookBytes
      .toString("utf8")
      .split("\n")
      .filter(Boolean)
      .map((line, index) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          throw new Error(`Invalid workbook cell JSON at line ${index + 1}`);
        }
      });
    for (const [kind, sheetName] of Object.entries(WORKBOOK_SHEETS)) {
      const rows = sourceRowsFromWorkbook(workbookCells, sheetName);
      const sourceId = `jawn_iee.workbook.${kind}`;
      const records = rows.map(({ row, payload: raw, sourceCells }) => {
        const payload = kind === "z3" ? normalizedWorkbookZ3Payload(raw) : raw;
        const recordSha256 = sha256(stable(raw));
        const sourceIdentity = raw.axiom_id ?? raw.ruleId ?? row;
        if (
          typeof sourceIdentity !== "string" &&
          typeof sourceIdentity !== "number"
        )
          throw new Error(
            `Invalid rule identifier in ${sheetName} at row ${row}`,
          );
        return {
          sourceKey: `${sourceId}:${sourceIdentity}:${recordSha256}`,
          sourceId,
          sourcePath: WORKBOOK_CELLS,
          sourceDigest: `sha256:${recordSha256}`,
          sourceOccurrences: [
            {
              repository: register.repository,
              sourceId,
              sourcePath: WORKBOOK_CELLS,
              sourceBodySha256: workbookOccurrence.sha256,
              sourcePointer: { sheet: sheetName, row },
              branches: workbookOccurrence.branches ?? [],
              revisions:
                workbookOccurrence.revisions ??
                (workbookOccurrence.revision
                  ? [workbookOccurrence.revision]
                  : []),
              recordSha256,
            },
          ],
          sourceCells,
          payload,
          sourcePayload: raw,
        };
      });
      const fileName = `workbook-${kind}-axioms-${workbookOccurrence.sha256.slice(0, 12)}.json`;
      const output = {
        schemaVersion: 1,
        sourceRepository: register.repository,
        branchCapture: REGISTER_PATH,
        sourceCapture: CAPTURE_PATH,
        sourcePath: WORKBOOK_CELLS,
        sourceBodySha256: workbookOccurrence.sha256,
        branches: workbookOccurrence.branches ?? [],
        revisions:
          workbookOccurrence.revisions ??
          (workbookOccurrence.revision ? [workbookOccurrence.revision] : []),
        missingWorkbookRevisions,
        sheet: sheetName,
        rowCount: records.length,
        rules: records,
        note: "Workbook extraction preserves cell data and row locators. Workbook labels do not establish source authority, current legal effect, or installation.",
      };
      await writeFile(
        path.resolve(ROOT, OUTPUT_ROOT, fileName),
        `${JSON.stringify(output, null, 2)}\n`,
      );
      workbookReports.push({
        sheet: sheetName,
        sourceBodySha256: workbookOccurrence.sha256,
        branchCount: workbookOccurrence.branches?.length ?? 0,
        revisionCount: workbookOccurrence.revisions?.length ?? 0,
        missingWorkbookRevisions,
        rowCount: records.length,
        output: fileName,
      });
    }
  }

  console.log(
    JSON.stringify({
      sourceCoverage: {
        revisions: sourceCoverage.length,
        federalExtracted: sourceCoverage.filter(
          (row) => row.federal === "extracted",
        ).length,
        federalUnresolved: sourceCoverage.filter(
          (row) => row.federal === "unresolved",
        ).length,
        stateExtracted: sourceCoverage.filter(
          (row) => row.state === "extracted",
        ).length,
        stateUnresolved: sourceCoverage.filter(
          (row) => row.state === "unresolved",
        ).length,
      },
      ontologyRuleBodies: ontologyRules.length,
      workbook: workbookReports,
    }),
  );
}

await main();
