// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Statically reads registered JAWN rules-as-code values without executing source code.
 * @module tools/dev/extract_jawnarch_rules
 * @remarks
 * Data handled: saved public policy-source bodies and their immutable provenance.
 * Access: local developer command; all expressions outside the explicit literal subset fail visibly.
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { gunzipSync } from "node:zlib";

const ROOT = process.cwd();
const REGISTER_PATH = "research/rules-mining/jawnarch-branch-capture.json";
const SOURCE_PATH =
  "research/rules-mining/jawnarch-axioms/source-occurrences.json";
const OUTPUT_PATH = "research/rules-mining/jawnarch-axioms/registry-rules.json";
const REGISTRY =
  "artifacts/jawn-iee/source/api/db/authority/rulesAsCodeSourceRegistry.ts";
const SOURCE_ROOT = "artifacts/jawn-iee/";
const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
      .join(",")}}`;
  return JSON.stringify(value);
};

interface SourceOccurrence {
  branches?: string[];
  revision?: string;
  revisions?: string[];
  path?: string;
  sha256: string;
  body: string;
  bodyEncoding?: "identity" | "gzip";
}

interface SourceCapture {
  repository: string;
  occurrences: SourceOccurrence[];
}

interface BranchRegister {
  repository: string;
  complete: boolean;
  branches: { name: string; revision: string }[];
}

interface ParsedFile {
  path: string;
  source: ts.SourceFile;
  variables: Map<string, ts.Expression>;
  imports: Map<string, { path: string; name: string }>;
  reexports: Map<string, { path: string; name: string }>;
}

interface FamilyOccurrence {
  sourceId: string;
  sourcePath: string;
  exportName: string;
  ownerProduct: "jawn_iee";
  representation: "z3";
  defaultJurisdictionCode?: string;
  defaultProgramCode?: string;
  revision: string;
  branches: string[];
  sourceBodySha256: string;
  recordCount?: number;
  status: "extracted" | "unresolved";
  reason?: string;
  sourceExpression?: string;
}

interface RuleOccurrence {
  sourceKey: string;
  sourceId: string;
  sourcePath: string;
  exportName: string;
  revision: string;
  branches: string[];
  sourceBodySha256: string;
  sourceRegistryBodySha256: string;
  sourceNormalization: {
    helper: string;
    labelField: string;
    labelValue: unknown;
    declaredDigest: string;
  } | null;
  recordSha256: string;
}

const bodyCache = new Map<string, Buffer>();
const fileCache = new Map<string, ParsedFile>();
const sourceBodies = new Map<string, SourceOccurrence[]>();
let totalLiteralBytes = 0;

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

function modulePath(fromPath: string, requested: string): string {
  const joined = path.posix.normalize(
    path.posix.join(path.posix.dirname(fromPath), requested),
  );
  if (!joined.startsWith(SOURCE_ROOT) || joined.split("/").includes(".."))
    throw new Error(`Import escapes the captured product source: ${requested}`);
  return joined;
}

async function readBody(occurrence: SourceOccurrence): Promise<Buffer> {
  const existing = bodyCache.get(occurrence.sha256);
  if (existing) return existing;
  const stored = await readFile(
    path.resolve(
      ROOT,
      "research/rules-mining/jawnarch-axioms",
      occurrence.body,
    ),
  );
  const bytes =
    occurrence.bodyEncoding === "gzip" ? gunzipSync(stored) : stored;
  if (sha256(bytes) !== occurrence.sha256)
    throw new Error(
      `Saved source body failed its SHA-256 check: ${occurrence.body}`,
    );
  totalLiteralBytes += bytes.length;
  if (totalLiteralBytes > 100_000_000)
    throw new Error("Static source input exceeds the 100 MB safety limit.");
  bodyCache.set(occurrence.sha256, bytes);
  return bytes;
}

async function loadFile(
  revision: string,
  requestedPath: string,
): Promise<ParsedFile> {
  const candidates = [
    requestedPath,
    `${requestedPath}.ts`,
    `${requestedPath}.tsx`,
    `${requestedPath}.js`,
    `${requestedPath}/index.ts`,
  ];
  let occurrence: SourceOccurrence | undefined;
  let selectedPath = "";
  for (const candidate of candidates) {
    occurrence = sourceBodies.get(`${revision}:${candidate}`)?.[0];
    if (occurrence) {
      selectedPath = candidate;
      break;
    }
  }
  if (!occurrence)
    throw new Error(
      `Captured module is unavailable at this revision: ${requestedPath}`,
    );
  const key = `${revision}:${selectedPath}`;
  const cached = fileCache.get(key);
  if (cached) return cached;
  const text = (await readBody(occurrence)).toString("utf8");
  const source = ts.createSourceFile(
    selectedPath,
    text,
    ts.ScriptTarget.Latest,
    true,
  );
  const diagnostics = (
    source as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }
  ).parseDiagnostics;
  if (diagnostics.length)
    throw new Error(
      `Source module has TypeScript syntax errors: ${selectedPath}`,
    );
  const parsed: ParsedFile = {
    path: selectedPath,
    source,
    variables: new Map(),
    imports: new Map(),
    reexports: new Map(),
  };
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name) && declaration.initializer)
          parsed.variables.set(declaration.name.text, declaration.initializer);
    } else if (
      ts.isImportDeclaration(statement) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings) &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const importedPath = modulePath(
        parsed.path,
        statement.moduleSpecifier.text,
      );
      for (const specifier of statement.importClause.namedBindings.elements)
        parsed.imports.set(specifier.name.text, {
          path: importedPath,
          name: specifier.propertyName?.text ?? specifier.name.text,
        });
    } else if (
      ts.isExportDeclaration(statement) &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause) &&
      statement.moduleSpecifier &&
      ts.isStringLiteral(statement.moduleSpecifier)
    ) {
      const exportedPath = modulePath(
        parsed.path,
        statement.moduleSpecifier.text,
      );
      for (const specifier of statement.exportClause.elements)
        parsed.reexports.set(specifier.name.text, {
          path: exportedPath,
          name: specifier.propertyName?.text ?? specifier.name.text,
        });
    }
  }
  fileCache.set(key, parsed);
  return parsed;
}

async function resolveName(
  file: ParsedFile,
  name: string,
  revision: string,
  stack: string[],
): Promise<unknown> {
  const key = `${revision}:${file.path}:${name}`;
  if (stack.includes(key))
    throw new Error(`Cyclic static value reference: ${key}`);
  const nextStack = [...stack, key];
  const local = file.variables.get(name);
  if (local) return evaluate(local, file, revision, nextStack);
  const imported = file.imports.get(name) ?? file.reexports.get(name);
  if (imported) {
    const module = await loadFile(revision, imported.path);
    return resolveName(module, imported.name, revision, nextStack);
  }
  throw new Error(`Unresolved static value "${name}" in ${file.path}`);
}

async function evaluate(
  expression: ts.Expression,
  file: ParsedFile,
  revision: string,
  stack: string[],
): Promise<unknown> {
  const node = unwrap(expression);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return node.text;
  if (ts.isNumericLiteral(node)) {
    const value = Number(node.text.replaceAll("_", ""));
    if (!Number.isFinite(value)) throw new Error("Non-finite numeric literal");
    return value;
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isPrefixUnaryExpression(node)) {
    const value = await evaluate(node.operand, file, revision, stack);
    if (typeof value !== "number")
      throw new Error("Unary operator is not numeric");
    if (node.operator === ts.SyntaxKind.MinusToken) return -value;
    if (node.operator === ts.SyntaxKind.PlusToken) return value;
    throw new Error(
      `Unsupported unary operator ${ts.SyntaxKind[node.operator]}`,
    );
  }
  if (ts.isIdentifier(node))
    return resolveName(file, node.text, revision, stack);
  if (ts.isArrayLiteralExpression(node)) {
    const values: unknown[] = [];
    for (const item of node.elements) {
      if (ts.isSpreadElement(item)) {
        const spread = await evaluate(item.expression, file, revision, stack);
        if (!Array.isArray(spread))
          throw new Error("Array spread is not a static array");
        values.push(...(spread as unknown[]));
      } else values.push(await evaluate(item, file, revision, stack));
    }
    return values;
  }
  if (ts.isObjectLiteralExpression(node)) {
    const result: Record<string, unknown> = {};
    for (const property of node.properties) {
      if (ts.isSpreadAssignment(property)) {
        const spread = await evaluate(
          property.expression,
          file,
          revision,
          stack,
        );
        if (!spread || typeof spread !== "object" || Array.isArray(spread))
          throw new Error("Object spread is not a static record");
        Object.assign(result, spread);
      } else if (ts.isPropertyAssignment(property)) {
        const name = property.name;
        if (
          !ts.isIdentifier(name) &&
          !ts.isStringLiteral(name) &&
          !ts.isNumericLiteral(name)
        )
          throw new Error("Computed object keys are unsupported");
        result[name.text] = await evaluate(
          property.initializer,
          file,
          revision,
          stack,
        );
      } else if (ts.isShorthandPropertyAssignment(property)) {
        result[property.name.text] = await resolveName(
          file,
          property.name.text,
          revision,
          stack,
        );
      } else throw new Error("Object methods and accessors are unsupported");
    }
    return result;
  }
  if (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    const left = await evaluate(node.left, file, revision, stack);
    const right = await evaluate(node.right, file, revision, stack);
    if (typeof left === "string" || typeof right === "string")
      return String(left) + String(right);
    if (typeof left === "number" && typeof right === "number")
      return left + right;
    throw new Error("Static addition requires two numbers or string values");
  }
  if (ts.isTemplateExpression(node)) {
    let value = node.head.text;
    for (const span of node.templateSpans) {
      const expressionValue = await evaluate(
        span.expression,
        file,
        revision,
        stack,
      );
      if (
        expressionValue === null ||
        (typeof expressionValue !== "string" &&
          typeof expressionValue !== "number")
      )
        throw new Error("Template interpolation is not a static scalar");
      value += String(expressionValue) + span.literal.text;
    }
    return value;
  }
  if (
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "Date"
  ) {
    if (node.arguments?.length !== 1)
      throw new Error("Date must have one literal argument");
    const value = await evaluate(node.arguments[0], file, revision, stack);
    if (typeof value !== "string")
      throw new Error("Date argument is not a string");
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()))
      throw new Error("Invalid source date");
    return date.toISOString();
  }
  if (
    ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "Set"
  ) {
    if (node.arguments?.length !== 1)
      throw new Error("A static Set must contain one literal array");
    const values = await evaluate(node.arguments[0], file, revision, stack);
    if (
      !Array.isArray(values) ||
      values.some((value) => typeof value !== "string")
    )
      throw new Error("A static Set may contain only string identifiers");
    return new Set(values);
  }
  if (ts.isPropertyAccessExpression(node)) {
    const receiver = await evaluate(node.expression, file, revision, stack);
    if (
      receiver &&
      typeof receiver === "object" &&
      !Array.isArray(receiver) &&
      Object.hasOwn(receiver, node.name.text)
    )
      return (receiver as Record<string, unknown>)[node.name.text];
    throw new Error(
      `Unsupported static property access ${node.getText(file.source)}`,
    );
  }
  if (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression)
  ) {
    const method = node.expression.name.text;
    if (method === "filter") {
      if (node.arguments.length !== 1 || !ts.isArrowFunction(node.arguments[0]))
        throw new Error("Static filter requires one approved arrow expression");
      const callback = node.arguments[0];
      if (
        callback.parameters.length !== 1 ||
        !ts.isIdentifier(callback.parameters[0].name) ||
        !ts.isCallExpression(callback.body) ||
        !ts.isPropertyAccessExpression(callback.body.expression) ||
        callback.body.expression.name.text !== "has" ||
        !ts.isIdentifier(callback.body.expression.expression) ||
        !ts.isPropertyAccessExpression(callback.body.arguments[0]) ||
        !ts.isIdentifier(callback.body.arguments[0].expression) ||
        callback.body.arguments[0].expression.text !==
          callback.parameters[0].name.text
      )
        throw new Error(
          "Static filter callback is outside the approved set-membership form",
        );
      const values = await evaluate(
        node.expression.expression,
        file,
        revision,
        stack,
      );
      const allowed = await resolveName(
        file,
        callback.body.expression.expression.text,
        revision,
        stack,
      );
      const property = callback.body.arguments[0].name.text;
      if (
        !Array.isArray(values) ||
        !(allowed instanceof Set) ||
        values.some(
          (item) =>
            !item ||
            typeof item !== "object" ||
            Array.isArray(item) ||
            typeof (item as Record<string, unknown>)[property] !== "string",
        )
      )
        throw new Error("Static filter values or set are not data records");
      return values.filter((item) =>
        allowed.has((item as Record<string, string>)[property]),
      );
    }
    if (method === "map") {
      if (
        node.arguments.length !== 1 ||
        !ts.isArrowFunction(node.arguments[0]) ||
        node.arguments[0].parameters.length !== 1 ||
        !ts.isObjectBindingPattern(node.arguments[0].parameters[0].name) ||
        !ts.isIdentifier(node.arguments[0].body)
      )
        throw new Error(
          "Static map callback is outside the approved omission form",
        );
      const callback = node.arguments[0];
      const exclusions: string[] = [];
      let restName: string | null = null;
      const pattern = callback.parameters[0].name;
      if (!ts.isObjectBindingPattern(pattern))
        throw new Error("Static map callback must destructure a source record");
      for (const binding of pattern.elements) {
        if (binding.initializer || binding.dotDotDotToken) {
          if (
            binding.dotDotDotToken &&
            ts.isIdentifier(binding.name) &&
            restName === null
          ) {
            restName = binding.name.text;
            continue;
          }
          if (binding.initializer || binding.dotDotDotToken)
            throw new Error("Static map pattern has an unsupported binding");
        }
        const key = binding.propertyName ?? binding.name;
        if (!ts.isIdentifier(key) && !ts.isStringLiteral(key))
          throw new Error("Static map pattern has a computed field");
        exclusions.push(key.text);
      }
      if (
        !restName ||
        !ts.isIdentifier(callback.body) ||
        callback.body.text !== restName
      )
        throw new Error("Static map must return its remaining source record");
      const values = await evaluate(
        node.expression.expression,
        file,
        revision,
        stack,
      );
      if (
        !Array.isArray(values) ||
        values.some(
          (item) => !item || typeof item !== "object" || Array.isArray(item),
        )
      )
        throw new Error("Static map values are not source records");
      return values.map((item) =>
        Object.fromEntries(
          Object.entries(item as Record<string, unknown>).filter(
            ([key]) => !exclusions.includes(key),
          ),
        ),
      );
    }
    if (method !== "join" || node.arguments.length > 1)
      throw new Error(
        `Unsupported data transformation ${node.getText(file.source).slice(0, 120)}`,
      );
    const receiver = await evaluate(
      node.expression.expression,
      file,
      revision,
      stack,
    );
    if (
      !Array.isArray(receiver) ||
      receiver.some((item) => typeof item !== "string")
    )
      throw new Error("Only a literal string array may use join");
    const separator = node.arguments.length
      ? await evaluate(node.arguments[0], file, revision, stack)
      : ",";
    if (typeof separator !== "string")
      throw new Error("Join separator is not text");
    return receiver.join(separator);
  }
  throw new Error(
    `Unsupported source expression ${ts.SyntaxKind[node.kind]}: ${node.getText(file.source).slice(0, 120)}`,
  );
}

function stringValue(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`${name} is not a non-empty string`);
  return value.trim();
}

function sourceDate(value: unknown, name: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string")
    throw new Error(`${name} is not a static date`);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error(`${name} is invalid`);
  return date.toISOString().slice(0, 10);
}

async function sourceNormalizationLabel(
  registry: ParsedFile,
  revision: string,
): Promise<{
  helper: string;
  labelField: string;
  labelValue: unknown;
} | null> {
  const helper = registry.source.statements.find(
    (statement): statement is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(statement) &&
      statement.name?.text === "normalizeRecord",
  );
  const normalizedRecords = registry.variables.get(
    "RULES_AS_CODE_SOURCE_RECORDS",
  );
  if (!helper?.body || !normalizedRecords) return null;
  let usedBySourceRecords = false;
  const inspectUse = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "normalizeRecord"
    )
      usedBySourceRecords = true;
    ts.forEachChild(node, inspectUse);
  };
  inspectUse(normalizedRecords);
  if (!usedBySourceRecords) return null;

  const payloadExpressions: ts.ObjectLiteralExpression[] = [];
  const inspectPayload = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "payload" &&
      node.initializer &&
      ts.isObjectLiteralExpression(unwrap(node.initializer))
    )
      payloadExpressions.push(
        unwrap(node.initializer) as ts.ObjectLiteralExpression,
      );
    ts.forEachChild(node, inspectPayload);
  };
  inspectPayload(helper.body);
  const payloadExpression = payloadExpressions[0];
  if (!payloadExpression) return null;
  const label = payloadExpression.properties.find(
    (property) =>
      ts.isPropertyAssignment(property) &&
      (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
      property.name.text === "ownerApprovedTier",
  );
  if (!label || !ts.isPropertyAssignment(label)) return null;
  const labelValue = await evaluate(label.initializer, registry, revision, []);
  if (
    labelValue === null ||
    (typeof labelValue !== "string" &&
      typeof labelValue !== "number" &&
      typeof labelValue !== "boolean")
  )
    return null;
  return {
    helper: "normalizeRecord",
    labelField: "ownerApprovedTier",
    labelValue,
  };
}

async function extractRevision(
  revision: string,
  branches: string[],
): Promise<{
  families: FamilyOccurrence[];
  records: { record: Record<string, unknown>; occurrence: RuleOccurrence }[];
}> {
  const families: FamilyOccurrence[] = [];
  const records: {
    record: Record<string, unknown>;
    occurrence: RuleOccurrence;
  }[] = [];
  let registry: ParsedFile;
  try {
    registry = await loadFile(revision, REGISTRY);
  } catch (error) {
    return {
      families: [
        {
          sourceId: "rulesAsCodeSourceRegistry",
          sourcePath: REGISTRY,
          exportName: "RULES_AS_CODE_SOURCE_FAMILIES",
          ownerProduct: "jawn_iee",
          representation: "z3",
          revision,
          branches,
          sourceBodySha256: "",
          status: "unresolved",
          reason: error instanceof Error ? error.message : String(error),
        },
      ],
      records,
    };
  }
  const initializer = registry.variables.get("RULES_AS_CODE_SOURCE_FAMILIES");
  if (!initializer)
    throw new Error(`Source registry has no family list at ${revision}`);
  const array = unwrap(initializer);
  if (!ts.isArrayLiteralExpression(array))
    throw new Error(`Source family list is not a literal array at ${revision}`);
  const registryBody = sourceBodies.get(`${revision}:${REGISTRY}`)?.[0];
  if (!registryBody)
    throw new Error(`Registry body provenance is missing at ${revision}`);
  const normalizationLabel = await sourceNormalizationLabel(registry, revision);
  for (const expression of array.elements) {
    if (
      !ts.isCallExpression(expression) ||
      !ts.isIdentifier(expression.expression) ||
      expression.expression.text !== "source"
    ) {
      families.push({
        sourceId: "unresolved-source-family",
        sourcePath: REGISTRY,
        exportName: "RULES_AS_CODE_SOURCE_FAMILIES",
        ownerProduct: "jawn_iee",
        representation: "z3",
        revision,
        branches,
        sourceBodySha256: registryBody.sha256,
        status: "unresolved",
        reason:
          "The registry contains a family entry that is not a direct source() declaration.",
        sourceExpression: expression.getText(registry.source).slice(0, 1000),
      });
      continue;
    }
    const args = expression.arguments;
    let sourceId = "unresolved-source-id";
    let sourcePath = REGISTRY;
    let exportName = "unresolved-export";
    try {
      sourceId = stringValue(
        await evaluate(args[0], registry, revision, []),
        "sourceId",
      );
      sourcePath = stringValue(
        await evaluate(args[1], registry, revision, []),
        "sourcePath",
      );
      exportName = stringValue(
        await evaluate(args[2], registry, revision, []),
        "exportName",
      );
      const rawRecords = await evaluate(args[3], registry, revision, []);
      const defaults =
        args[4] === undefined
          ? {}
          : await evaluate(args[4], registry, revision, []);
      if (!Array.isArray(rawRecords))
        throw new Error("Registered records are not a static array");
      if (!defaults || typeof defaults !== "object" || Array.isArray(defaults))
        throw new Error("Source defaults are not a static object");
      const defaultRecord = defaults as Record<string, unknown>;
      const family: FamilyOccurrence = {
        sourceId,
        sourcePath,
        exportName,
        ownerProduct: "jawn_iee",
        representation: "z3",
        ...(typeof defaultRecord.defaultJurisdictionCode === "string"
          ? { defaultJurisdictionCode: defaultRecord.defaultJurisdictionCode }
          : {}),
        ...(typeof defaultRecord.defaultProgramCode === "string"
          ? { defaultProgramCode: defaultRecord.defaultProgramCode }
          : {}),
        revision,
        branches,
        sourceBodySha256: registryBody.sha256,
        recordCount: rawRecords.length,
        status: "extracted",
      };
      families.push(family);
      const sourceModulePath = `${SOURCE_ROOT}${sourcePath}`;
      const sourceBody = sourceBodies.get(
        `${revision}:${sourceModulePath}`,
      )?.[0];
      if (!sourceBody)
        throw new Error(
          `Source data body is not captured: ${sourceModulePath}`,
        );
      for (const item of rawRecords) {
        if (!item || typeof item !== "object" || Array.isArray(item))
          throw new Error("A registered item is not a static record");
        const raw = item as Record<string, unknown>;
        const jurisdictionCode = stringValue(
          raw.jurisdictionCode ?? defaultRecord.defaultJurisdictionCode,
          "jurisdictionCode",
        ).toLowerCase();
        const programCode = stringValue(
          raw.programCode ?? defaultRecord.defaultProgramCode,
          "programCode",
        ).toLowerCase();
        const id = stringValue(raw.id, "rule id");
        stringValue(raw.ruleName, "rule name");
        stringValue(raw.description, "rule description");
        stringValue(raw.eligibilityDomain, "eligibilityDomain");
        const ruleType = stringValue(raw.ruleType, "ruleType");
        stringValue(raw.statutoryCitation, "statutoryCitation");
        if (ruleType !== "manual_review_required")
          stringValue(raw.z3Logic, "z3Logic");
        const dateIssues: string[] = [];
        for (const [field, value] of [
          ["effectiveDate", raw.effectiveDate],
          ["expirationDate", raw.expirationDate],
        ] as const) {
          try {
            sourceDate(value, field);
          } catch (error) {
            dateIssues.push(
              error instanceof Error ? `${field}: ${error.message}` : field,
            );
          }
        }
        const payload = {
          ...raw,
          jurisdictionCode,
          programCode,
          effectiveDate: raw.effectiveDate ?? null,
          expirationDate: raw.expirationDate ?? null,
        };
        const sourcePayloadSha256 = sha256(stable(raw));
        const sourceNormalizedPayload = {
          ...raw,
          jurisdictionCode,
          programCode,
          ...(normalizationLabel
            ? { [normalizationLabel.labelField]: normalizationLabel.labelValue }
            : {}),
        };
        const sourceDeclaredDigest = `sha256:${sha256(stable(sourceNormalizedPayload))}`;
        const recordSha256 = sha256(
          stable({
            sourcePayloadSha256,
            jurisdictionCode,
            programCode,
          }),
        );
        const normalized = {
          sourceKey: `${sourceId}:${id}`,
          sourceId,
          sourcePath,
          exportName,
          ownerProduct: "jawn_iee",
          representation: "z3",
          sourcePayloadSha256,
          payload,
          ...(dateIssues.length ? { sourceDateIssues: dateIssues } : {}),
        };
        records.push({
          record: normalized,
          occurrence: {
            sourceKey: `${sourceId}:${id}`,
            sourceId,
            sourcePath,
            exportName,
            revision,
            branches,
            sourceBodySha256: sourceBody.sha256,
            sourceRegistryBodySha256: registryBody.sha256,
            sourceNormalization: normalizationLabel
              ? {
                  ...normalizationLabel,
                  declaredDigest: sourceDeclaredDigest,
                }
              : null,
            recordSha256,
          },
        });
      }
    } catch (error) {
      families.push({
        sourceId,
        sourcePath,
        exportName,
        ownerProduct: "jawn_iee",
        representation: "z3",
        revision,
        branches,
        sourceBodySha256: registryBody.sha256,
        status: "unresolved",
        reason: error instanceof Error ? error.message : String(error),
        sourceExpression: expression.getText(registry.source).slice(0, 1000),
      });
      const successful = families.at(-2);
      if (
        successful?.status === "extracted" &&
        successful.sourceId === sourceId
      )
        families.splice(-2, 1);
    }
  }
  return { families, records };
}

async function main() {
  const register = JSON.parse(
    await readFile(path.resolve(ROOT, REGISTER_PATH), "utf8"),
  ) as BranchRegister;
  const capture = JSON.parse(
    await readFile(path.resolve(ROOT, SOURCE_PATH), "utf8"),
  ) as SourceCapture;
  if (
    !register.complete ||
    register.repository !== "Nash0984/jawnarch" ||
    capture.repository !== register.repository
  )
    throw new Error("A complete matching jawnarch source capture is required.");
  for (const occurrence of capture.occurrences) {
    if (!occurrence.path) continue;
    const revisions =
      occurrence.revisions ??
      (occurrence.revision ? [occurrence.revision] : []);
    for (const revision of revisions) {
      const key = `${revision}:${occurrence.path}`;
      const values = sourceBodies.get(key) ?? [];
      values.push(occurrence);
      sourceBodies.set(key, values);
    }
  }
  const revisionBranches = new Map<string, string[]>();
  for (const branch of register.branches) {
    const values = revisionBranches.get(branch.revision) ?? [];
    values.push(branch.name);
    revisionBranches.set(branch.revision, values);
  }
  const families: FamilyOccurrence[] = [];
  const allRecords: {
    record: Record<string, unknown>;
    occurrence: RuleOccurrence;
  }[] = [];
  for (const [revision, branches] of [...revisionBranches.entries()].sort(
    (a, b) => a[0].localeCompare(b[0]),
  )) {
    const result = await extractRevision(
      revision,
      branches.sort((a, b) => a.localeCompare(b)),
    );
    families.push(...result.families);
    allRecords.push(...result.records);
  }
  const grouped = new Map<
    string,
    {
      record: Record<string, unknown>;
      occurrences: RuleOccurrence[];
    }
  >();
  for (const entry of allRecords) {
    const key = entry.occurrence.recordSha256;
    const group = grouped.get(key) ?? {
      record: entry.record,
      occurrences: [],
    };
    group.occurrences.push(entry.occurrence);
    grouped.set(key, group);
  }
  const rules = [...grouped.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([recordSha256, item]) => ({
      ...item.record,
      recordSha256,
      sourceOccurrences: item.occurrences.sort(
        (left, right) =>
          left.revision.localeCompare(right.revision) ||
          left.sourcePath.localeCompare(right.sourcePath) ||
          left.sourceKey.localeCompare(right.sourceKey),
      ),
    }));
  const output = {
    schemaVersion: 1,
    sourceRepository: register.repository,
    branchCapture: REGISTER_PATH,
    sourceCapture: SOURCE_PATH,
    branchCount: register.branches.length,
    revisionCount: revisionBranches.size,
    families,
    familyCounts: {
      extracted: families.filter((item) => item.status === "extracted").length,
      unresolved: families.filter((item) => item.status === "unresolved")
        .length,
    },
    uniqueRuleBodies: rules.length,
    ruleOccurrences: allRecords.length,
    rules,
    note: "Mechanically extracted source records only. The source approval label is retained as data; it does not establish QC evidence tier, current legal effect, applicability, installation, or case execution.",
  };
  await writeFile(
    path.resolve(ROOT, OUTPUT_PATH),
    `${JSON.stringify(output, null, 2)}\n`,
  );
  console.log(
    JSON.stringify({
      branchCount: output.branchCount,
      revisionCount: output.revisionCount,
      extractedFamilies: output.familyCounts.extracted,
      unresolvedFamilies: output.familyCounts.unresolved,
      uniqueRuleBodies: output.uniqueRuleBodies,
      ruleOccurrences: output.ruleOccurrences,
      output: OUTPUT_PATH,
    }),
  );
}

await main();
