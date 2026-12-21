// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Extracts complete syntactic units from saved source bodies without executing them.
 * @module tools/dev/extract_corpus_units
 * @remarks
 * Data handled: existing policy/code captures, original text and source-byte anchors.
 * Access: local content-addressed files only; no networks, credentials or source execution.
 */
import { createHash } from "node:crypto";
import { Buffer } from "node:buffer";
import { readFile, writeFile, mkdir, realpath } from "node:fs/promises";
import { TextDecoder } from "node:util";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parseAllDocuments, isMap, isSeq } from "yaml";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const kinds = new Map([
  [ts.SyntaxKind.FunctionDeclaration, "function"],
  [ts.SyntaxKind.FunctionExpression, "function_expression"],
  [ts.SyntaxKind.ArrowFunction, "arrow_function"],
  [ts.SyntaxKind.MethodDeclaration, "method"],
  [ts.SyntaxKind.Constructor, "constructor"],
  [ts.SyntaxKind.GetAccessor, "getter"],
  [ts.SyntaxKind.SetAccessor, "setter"],
  [ts.SyntaxKind.ObjectLiteralExpression, "object_literal"],
  [ts.SyntaxKind.ClassDeclaration, "class"],
  [ts.SyntaxKind.InterfaceDeclaration, "interface"],
  [ts.SyntaxKind.TypeAliasDeclaration, "type_alias"],
  [ts.SyntaxKind.EnumDeclaration, "enum"],
  [ts.SyntaxKind.VariableDeclaration, "variable"],
  [ts.SyntaxKind.ImportDeclaration, "module_dependency"],
  [ts.SyntaxKind.ExportDeclaration, "module_export"],
]);

function anchored(text, entries) {
  // TypeScript/YAML positions use UTF-16. Calculate byte offsets once per boundary.
  const offsets = [...new Set(entries.flatMap((x) => [x.start, x.end]))].sort(
    (a, b) => a - b,
  );
  const bytes = new Map();
  let prior = 0;
  let total = 0;
  for (const offset of offsets) {
    total += Buffer.byteLength(text.slice(prior, offset));
    bytes.set(offset, total);
    prior = offset;
  }
  const lines = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === "\n") lines.push(i + 1);
  const lineAt = (offset) => {
    let lo = 0,
      hi = lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lines[mid] <= offset) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return entries.map(({ start, end, ...entry }) => {
    const sourceText = text.slice(start, end);
    return {
      ...entry,
      startByte: bytes.get(start),
      endByte: bytes.get(end),
      firstLine: lineAt(start),
      lastLine: lineAt(Math.max(start, end - 1)),
      sourceText,
      sourceTextSha256: digest(sourceText),
    };
  });
}

export function extractTypeScript(text, extension = ".ts") {
  const scriptKind =
    {
      ".tsx": ts.ScriptKind.TSX,
      ".jsx": ts.ScriptKind.JSX,
      ".js": ts.ScriptKind.JS,
      ".mjs": ts.ScriptKind.JS,
      ".cjs": ts.ScriptKind.JS,
    }[extension] ?? ts.ScriptKind.TS;
  const file = ts.createSourceFile(
    "source" + extension,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );
  if (file.parseDiagnostics.length)
    return {
      state: "syntax_unresolved",
      units: [],
      diagnostics: file.parseDiagnostics.map((d) => ({
        code: d.code,
        start: d.start,
        length: d.length,
        message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
      })),
    };
  const entries = [];
  let visitedNodes = 0;
  function visit(node) {
    visitedNodes++;
    const kind = kinds.get(node.kind);
    if (kind) {
      const entry = {
        start: node.getStart(file),
        end: node.end,
        syntax: kind,
        name: node.name?.getText(file) ?? null,
      };
      if (ts.isObjectLiteralExpression(node)) {
        const literalProperties = Object.create(null);
        for (const property of node.properties) {
          if (
            !ts.isPropertyAssignment(property) ||
            !property.name ||
            ts.isComputedPropertyName(property.name)
          )
            continue;
          const name = property.name.text;
          const value = property.initializer;
          if (
            ts.isStringLiteral(value) ||
            ts.isNoSubstitutionTemplateLiteral(value)
          )
            literalProperties[name] = value.text;
          else if (ts.isNumericLiteral(value))
            literalProperties[name] = Number(value.text);
          else if (value.kind === ts.SyntaxKind.TrueKeyword)
            literalProperties[name] = true;
          else if (value.kind === ts.SyntaxKind.FalseKeyword)
            literalProperties[name] = false;
          else if (value.kind === ts.SyntaxKind.NullKeyword)
            literalProperties[name] = null;
        }
        entry.literalProperties = literalProperties;
      }
      entries.push(entry);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return {
    state: "complete_syntax_traversal_not_semantic_review",
    visitedNodes,
    units: anchored(text, entries),
  };
}

export function extractYaml(text) {
  const documents = parseAllDocuments(text, {
    keepSourceTokens: true,
    uniqueKeys: true,
  });
  const errors = documents.flatMap((d) => d.errors);
  if (errors.length)
    return {
      state: "syntax_unresolved",
      units: [],
      diagnostics: errors.map((e) => ({ code: e.code, message: e.message })),
    };
  const entries = [];
  let visitedNodes = 0;
  function visit(node, pointer) {
    if (!node) return;
    visitedNodes++;
    if (isMap(node) || isSeq(node)) {
      if (node.range)
        entries.push({
          start: node.range[0],
          end: node.range[1],
          syntax: isMap(node) ? "yaml_mapping" : "yaml_sequence",
          pointer,
        });
      node.items.forEach((item, i) => {
        if (isMap(node)) {
          visit(item.key, pointer + "/key/" + i);
          visit(item.value, pointer + "/value/" + i);
        } else visit(item, pointer + "/" + i);
      });
    }
  }
  documents.forEach((d, i) => visit(d.contents, "/document/" + i));
  return {
    state: "complete_syntax_traversal_not_semantic_review",
    visitedNodes,
    units: anchored(text, entries),
  };
}

export function extractSql(text) {
  if (/\bCOPY\b[\s\S]*?\bFROM\s+stdin\b/i.test(text))
    return { state: "copy_stream_sql_pending", units: [] };
  const entries = [];
  let start = 0,
    i = 0,
    block = 0,
    quote = null,
    dollar = null,
    line = false;
  for (; i < text.length; i++) {
    const c = text[i],
      next = text[i + 1];
    if (line) {
      if (c === "\n") line = false;
      continue;
    }
    if (block) {
      if (c === "/" && next === "*") {
        block++;
        i++;
      } else if (c === "*" && next === "/") {
        block--;
        i++;
      }
      continue;
    }
    if (dollar) {
      if (text.startsWith(dollar, i)) {
        i += dollar.length - 1;
        dollar = null;
      }
      continue;
    }
    if (quote) {
      if (c === quote) {
        if (next === quote) i++;
        else quote = null;
      } else if (quote === "'" && c === "\\") {
        // PostgreSQL string-escape modes differ; do not silently pick one.
        return { state: "escape_mode_sql_pending", units: [] };
      }
      continue;
    }
    if (c === "-" && next === "-") {
      line = true;
      i++;
      continue;
    }
    if (c === "/" && next === "*") {
      block++;
      i++;
      continue;
    }
    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }
    if (c === "$") {
      const match = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(text.slice(i));
      if (match) {
        dollar = match[0];
        i += dollar.length - 1;
        continue;
      }
    }
    if (c === ";") {
      entries.push({ start, end: i + 1, syntax: "sql_statement" });
      start = i + 1;
    }
  }
  if (block || quote || dollar)
    return { state: "unterminated_sql_pending", units: [] };
  if (text.slice(start).trim())
    entries.push({ start, end: text.length, syntax: "sql_statement" });
  return {
    state: "complete_lexical_segmentation_not_semantic_review",
    units: anchored(text, entries),
  };
}

export function extractBody(text, extension) {
  // Extensions select grammars, never inclusion or rule relevance.
  if ([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".gs"].includes(extension))
    return extractTypeScript(text, extension);
  if ([".yaml", ".yml"].includes(extension)) return extractYaml(text);
  if (extension === ".sql") return extractSql(text);
  try {
    const parsed = JSON.parse(text);
    // JSON keeps all original fields as structured content, not selected policy columns.
    return {
      state: "complete_json_parse_not_semantic_review",
      units: [
        {
          syntax: "json_document",
          pointer: "",
          value: parsed,
          startByte: 0,
          endByte: Buffer.byteLength(text),
          sourceTextSha256: digest(text),
        },
      ],
    };
  } catch {
    return {
      state: "preserved_format_pending_structural_extraction",
      units: [],
    };
  }
}

async function main() {
  const [manifestPath, rootPath, cachePath, outputPath] = process.argv.slice(2);
  if (!outputPath)
    throw new Error(
      "Expected manifest, native-body root, cache directory and output paths",
    );
  const root = await realpath(rootPath);
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const analyzerSha256 = digest(await readFile(fileURLToPath(import.meta.url)));
  await mkdir(cachePath, { recursive: true });
  const output = [];
  // Stream one completed body at a time; the manifest has only body descriptors.
  await writeFile(outputPath, "");
  const { appendFile } = await import("node:fs/promises");
  for (const body of manifest) {
    if (!/^source-bodies\/[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(body.name))
      throw new Error("Invalid native-body locator");
    const filename = await realpath(path.join(root, body.name));
    if (!filename.startsWith(root + path.sep))
      throw new Error("Native body escapes corpus");
    const raw = await readFile(filename);
    if (digest(raw) !== body.sha256 || raw.length !== body.bytes)
      throw new Error("Native-body bytes no longer match the shared master");
    const extension = path.extname(body.name);
    const key = digest(
      analyzerSha256 +
        body.sha256 +
        extension +
        JSON.stringify(body.priorCapture ?? null),
    );
    const cachedPath = path.join(cachePath, key + ".json");
    let result;
    let reused = false;
    try {
      const cached = JSON.parse(await readFile(cachedPath, "utf8"));
      if (
        cached.analyzerSha256 !== analyzerSha256 ||
        cached.bodySha256 !== body.sha256 ||
        cached.resultSha256 !== digest(JSON.stringify(cached.result))
      )
        throw new Error("Invalid extraction cache identity");
      result = cached.result;
      reused = true;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      // Reuse complete earlier captures; do not re-extract the metadata/log populations.
      if (body.priorCapture)
        result = {
          state: "existing_capture_accounting_reused",
          priorCapture: body.priorCapture,
          units: [],
        };
      else {
        try {
          const text = new TextDecoder("utf-8", { fatal: true }).decode(raw);
          result = extractBody(text, extension);
        } catch (error) {
          if (error.code !== "ERR_ENCODING_INVALID_ENCODED_DATA") throw error;
          result = {
            state: "preserved_binary_pending_structural_extraction",
            units: [],
          };
        }
      }
      await writeFile(
        cachedPath,
        JSON.stringify({
          analyzerSha256,
          bodySha256: body.sha256,
          resultSha256: digest(JSON.stringify(result)),
          result,
        }) + "\n",
      );
    }
    await appendFile(
      outputPath,
      JSON.stringify({ body, analyzerSha256, reused, ...result }) + "\n",
    );
    output.push(result.state);
  }
  process.stdout.write(
    JSON.stringify({ bodies: output.length, analyzerSha256 }) + "\n",
  );
}

if (
  process.argv[1] &&
  (await realpath(process.argv[1])) === fileURLToPath(import.meta.url)
)
  await main();
