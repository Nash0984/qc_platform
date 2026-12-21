// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Safely projects a small, explicit Z3 subset from a captured source into
 * the existing rule-expression engine for source tests and governed rule proposals.
 * @module rules/captured_z3
 * @remarks
 * Data handled: captured public policy logic and caller-supplied test facts,
 * held in memory only. It never writes or installs rules; proposals are sent
 * separately through the existing rule-change workflow.
 * Access: none for projection; callers enforce access to the source and proposals.
 */
import type { CapturedRuleSourceDetail } from "./inventory.js";
import {
  canonicalProgramOf,
  type CanonicalProgramMapping,
} from "./inventory.js";
import type { Expr, RuleRecord } from "./types.js";
import { currentJurisdictions } from "./jurisdictions.js";
import {
  recoverSnippetEffectiveDate,
  recoverSnippetTaxYear,
  resolveLogicTemplateTokens,
} from "./captured_source_constants.js";

export type SourceFactType = "number" | "boolean" | "string";

export interface CapturedZ3RulePreview {
  ruleId: string;
  title: string;
  program: string;
  jurisdiction: string;
  citation: string;
  sourceEffectiveFrom: string | null;
  sourceEffectiveTo: string | null;
  sourceTaxYear: number | null;
  recoveredEffectiveDateConstant?: string;
  recoveredLogicConstants?: { name: string; value: number }[];
  conflictingEffectiveDateConstant?: { name: string; values: string[] };
  conflictingTaxYearConstant?: { name: string; values: number[] };
  inputTypes: Record<string, SourceFactType>;
  sourceId: string;
  locator: string;
  jsonPointer: string;
  contentSha256: string;
}

export interface CompiledCapturedZ3Rule extends CapturedZ3RulePreview {
  rule: RuleRecord;
  testDateBasis:
    "source_effective_date" | "source_tax_year" | "user_selected_test_date";
}

export type CapturedZ3RuleProposal =
  | {
      available: true;
      record: RuleRecord;
      programMapping: CanonicalProgramMapping;
    }
  | {
      available: false;
      reason: string;
      programMapping: CanonicalProgramMapping;
    };

export class CapturedZ3RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CapturedZ3RuleError";
  }
}

type SExpr = string | SExpr[];
type InferredType = SourceFactType | "unknown";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const own = (value: Record<string, unknown>, key: string): unknown =>
  Object.hasOwn(value, key)
    ? Object.getOwnPropertyDescriptor(value, key)?.value
    : undefined;

const validIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

const sourceRecord = (detail: CapturedRuleSourceDetail) => {
  const capturedValue = isObject(detail.capturedValue)
    ? detail.capturedValue
    : null;
  if (detail.capturedValueIsSourceRecord && capturedValue) return capturedValue;
  return isObject(detail.sourceRecord) ? detail.sourceRecord : capturedValue;
};

const sourcePayload = (detail: CapturedRuleSourceDetail) =>
  isObject(detail.policyPayload)
    ? detail.policyPayload
    : isObject(detail.capturedValue)
      ? detail.capturedValue
      : null;

function sourceString(
  record: Record<string, unknown> | null,
  payload: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = [record && own(record, key), payload && own(payload, key)].find(
    (candidate) => typeof candidate === "string" && candidate.trim().length > 0,
  );
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function sourceLogic(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
): string | string[] | null {
  const value = [own(record, "z3Logic"), own(payload, "z3Logic")].find(
    (candidate) =>
      (typeof candidate === "string" && candidate.trim().length > 0) ||
      (Array.isArray(candidate) &&
        candidate.length > 0 &&
        candidate.every(
          (item) => typeof item === "string" && item.trim().length > 0,
        )),
  );
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map((item) => (item as string).trim());
  return null;
}

function resolvedSourceLogic(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
): {
  logic: string | string[];
  resolvedConstants: { name: string; value: number }[];
} | null {
  const raw = sourceLogic(record, payload);
  if (!raw) return null;
  const resolved = new Map<string, number>();
  const resolveOne = (entry: string): string => {
    const result = resolveLogicTemplateTokens(entry);
    if (result.conflictingConstant)
      throw new CapturedZ3RuleError(
        `The captured logic references "${result.conflictingConstant.name}", which has conflicting source definitions (${result.conflictingConstant.values.join(", ")}).`,
      );
    for (const item of result.resolvedConstants)
      resolved.set(item.name, item.value);
    return result.logic;
  };
  const logic = Array.isArray(raw) ? raw.map(resolveOne) : resolveOne(raw);
  return {
    logic,
    resolvedConstants: [...resolved.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => ({ name, value })),
  };
}

function sourceSnippets(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
  detail: CapturedRuleSourceDetail,
): string[] {
  const snippets: string[] = [];
  const pushFrom = (candidate: unknown) => {
    if (!isObject(candidate)) return;
    const nested = own(candidate, "sourcePayload");
    if (isObject(nested)) {
      const snippet = own(nested, "full_source_snippet");
      if (typeof snippet === "string" && snippet.trim()) snippets.push(snippet);
    }
    const direct = own(candidate, "full_source_snippet");
    if (typeof direct === "string" && direct.trim()) snippets.push(direct);
  };
  pushFrom(payload);
  pushFrom(record);
  for (const copy of detail.sourceRecordCopies ?? []) {
    try {
      pushFrom(JSON.parse(copy.payloadJson));
    } catch {
      // Malformed copy JSON cannot supply recovered constants.
    }
  }
  return snippets;
}

function sourceDate(
  record: Record<string, unknown> | null,
  payload: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = [record && own(record, key), payload && own(payload, key)].find(
    (candidate) =>
      candidate !== undefined && candidate !== null && candidate !== "",
  );
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string")
    throw new CapturedZ3RuleError(`The source ${key} is not a date string.`);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
      ? new Date(value).toISOString().slice(0, 10)
      : null;
  if (!day || !validIsoDate(day))
    throw new CapturedZ3RuleError(`The source ${key} is not a valid date.`);
  return day;
}

function sourceTaxYear(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
  program: string,
): number | null {
  const canonicalProgram = canonicalProgramOf(program).canonicalProgram;
  if (
    !/^(?:tax_|tax$|aotc$|llc$|eitc$|vita$)/i.test(program.trim()) &&
    !/(?:tax|credit)/i.test(canonicalProgram)
  )
    return null;
  const years = new Set<number>();
  const inspectYear = (value: unknown) => {
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 1900 &&
      value <= 2100
    )
      years.add(value);
    if (typeof value === "string" && /^20\d{2}$/.test(value))
      years.add(Number(value));
  };
  for (const source of [record, payload]) {
    inspectYear(own(source, "taxYear"));
    inspectYear(own(source, "tax_year"));
    for (const key of ["ruleName", "description", "full_source_snippet"]) {
      const text = own(source, key);
      if (typeof text !== "string") continue;
      for (const match of text.matchAll(/\bTY\s*[- ]?(20\d{2})\b/gi))
        years.add(Number(match[1]));
      for (const match of text.matchAll(/\btax[ -]year\s*(20\d{2})\b/gi))
        years.add(Number(match[1]));
      for (const match of text.matchAll(/\btaxYear\s*:\s*(20\d{2})\b/g))
        years.add(Number(match[1]));
    }
    const nested = own(source, "sourcePayload");
    if (isObject(nested)) {
      inspectYear(own(nested, "taxYear"));
      inspectYear(own(nested, "tax_year"));
      const snippet = own(nested, "full_source_snippet");
      if (typeof snippet === "string") {
        for (const match of snippet.matchAll(/\bTY\s*[- ]?(20\d{2})\b/gi))
          years.add(Number(match[1]));
        for (const match of snippet.matchAll(/\btax[ -]year\s*(20\d{2})\b/gi))
          years.add(Number(match[1]));
        for (const match of snippet.matchAll(/\btaxYear\s*:\s*(20\d{2})\b/g))
          years.add(Number(match[1]));
      }
    }
  }
  return years.size === 1 ? [...years][0] : null;
}

function sourceProgramCode(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
): string | null {
  const explicit = sourceString(record, payload, "programCode");
  if (explicit) return explicit;
  const id = sourceString(record, payload, "id")?.toLowerCase() ?? "";
  const title = sourceString(record, payload, "ruleName")?.toUpperCase() ?? "";
  if (id.startsWith("fr_fed_cross_") && title.startsWith("CROSS_ENROLLMENT:"))
    return "cross_enrollment";
  return null;
}

function sourceJurisdictionCode(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
): string | null {
  const explicit = sourceString(record, payload, "jurisdictionCode");
  if (explicit) return explicit;
  const id = sourceString(record, payload, "id")?.toLowerCase() ?? "";
  const program =
    sourceString(record, payload, "programCode")?.toUpperCase() ?? "";
  if (
    program.startsWith("COOK_") ||
    id.startsWith("fr_chi_cook_") ||
    id.startsWith("fr_cook_")
  )
    return "COOK";
  if (id.startsWith("fr_fed_cross_") || program.startsWith("CROSS_ENROLLMENT_"))
    return "US";
  return null;
}

function sourceRuleTitle(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
): string | null {
  const explicit = sourceString(record, payload, "ruleName");
  if (explicit) return explicit;
  const id = sourceString(record, payload, "id")?.toLowerCase();
  const derivedTitles: Record<string, string> = {
    fr_wa_ccdf_60smi: "Washington CCDF 60% SMI income test",
    fr_fed_chip_income_200: "Federal CHIP 200% FPL income test",
    fr_fed_wic_nutritional_risk: "Federal WIC nutritional-risk condition",
    fr_fed_wic_participant_category:
      "Federal WIC participant-category condition",
  };
  return id ? (derivedTitles[id] ?? null) : null;
}

function sourceCitation(
  record: Record<string, unknown>,
  payload: Record<string, unknown>,
  title: string | null,
): string | null {
  const explicit = sourceString(record, payload, "statutoryCitation");
  if (explicit) return explicit;
  const citation = title?.match(/\(([^()§]*§[^()]*)\)/u)?.[1]?.trim();
  return citation === "" ? null : (citation ?? null);
}

function lex(source: string): string[] {
  if (source.length > 16_000)
    throw new CapturedZ3RuleError("The captured logic exceeds the test limit.");
  const tokens: string[] = [];
  let at = 0;
  while (at < source.length) {
    if (/\s/.test(source[at])) {
      at++;
      continue;
    }
    if (source[at] === ";") {
      // SMT-LIB comments extend through the end of the line, not the expression.
      while (at < source.length && source[at] !== "\n" && source[at] !== "\r")
        at++;
      continue;
    }
    if (source[at] === "(" || source[at] === ")") {
      tokens.push(source[at]);
      at++;
    } else if (source[at] === '"') {
      const start = at++;
      let escaped = false;
      while (at < source.length) {
        const char = source[at++];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (char === "\\") {
          escaped = true;
          continue;
        }
        if (char === '"') break;
      }
      if (source[at - 1] !== '"')
        throw new CapturedZ3RuleError(
          "A captured text value has no closing quotation mark.",
        );
      let literal: unknown;
      try {
        literal = JSON.parse(source.slice(start, at));
      } catch {
        throw new CapturedZ3RuleError(
          "A captured text value is not valid quoted text.",
        );
      }
      if (typeof literal !== "string" || literal.length > 200)
        throw new CapturedZ3RuleError(
          "Captured text values must be strings of at most 200 characters.",
        );
      tokens.push(JSON.stringify(literal));
    } else {
      const match = /^[A-Za-z_][A-Za-z0-9_.-]*|^-?\d+|^[+*/<>=!-]+/.exec(
        source.slice(at),
      );
      if (!match)
        throw new CapturedZ3RuleError(
          "The captured logic contains a token this tester does not support.",
        );
      tokens.push(match[0]);
      at += match[0].length;
    }
    if (tokens.length > 3_000)
      throw new CapturedZ3RuleError("The captured logic has too many tokens.");
  }
  return tokens;
}

function parse(source: string): SExpr[] {
  const tokens = lex(source);
  let at = 0;
  let nodeCount = 0;
  const read = (depth: number): SExpr => {
    if (depth > 32 || at >= tokens.length)
      throw new CapturedZ3RuleError(
        "The captured logic has invalid or excessive nesting.",
      );
    const token = tokens[at++];
    if (token !== "(") {
      if (token === ")")
        throw new CapturedZ3RuleError(
          "The captured logic has unmatched brackets.",
        );
      return token;
    }
    const children: SExpr[] = [];
    while (tokens[at] !== ")") {
      if (at >= tokens.length)
        throw new CapturedZ3RuleError(
          "The captured logic has unmatched brackets.",
        );
      children.push(read(depth + 1));
      nodeCount++;
      if (nodeCount > 1_000)
        throw new CapturedZ3RuleError(
          "The captured logic is too large to test.",
        );
    }
    at++;
    return children;
  };
  const expressions: SExpr[] = [];
  while (at < tokens.length) expressions.push(read(0));
  return expressions;
}

function requireList(value: SExpr): SExpr[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new CapturedZ3RuleError(
      "The captured logic has an empty expression.",
    );
  return value;
}

function isInteger(value: string): boolean {
  if (!/^-?\d+$/.test(value)) return false;
  return Number.isSafeInteger(Number(value));
}

function requireArity(op: string, args: SExpr[], min: number, max = min): void {
  if (args.length < min || args.length > max)
    throw new CapturedZ3RuleError(
      `The captured ${op} expression has an unsupported number of operands.`,
    );
}

function compileTerm(term: SExpr): Expr {
  if (typeof term === "string") {
    if (term.startsWith('"') && term.endsWith('"')) {
      const value: unknown = JSON.parse(term);
      if (typeof value !== "string")
        throw new CapturedZ3RuleError(
          "A captured text literal must be a string.",
        );
      return value;
    }
    if (term === "true") return true;
    if (term === "false") return false;
    if (/^-?\d/.test(term)) {
      if (!isInteger(term))
        throw new CapturedZ3RuleError(
          "Only safe whole-number literals can be tested.",
        );
      return Number(term);
    }
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,159}$/.test(term))
      throw new CapturedZ3RuleError(
        "A captured fact name does not match the supported format.",
      );
    return { fact: term };
  }

  const [operator, ...args] = requireList(term);
  if (typeof operator !== "string")
    throw new CapturedZ3RuleError("The captured expression has no operator.");

  switch (operator) {
    case "and":
    case "or":
      requireArity(operator, args, 1, 100);
      return { op: operator, args: args.map(compileTerm) };
    case "not":
      requireArity(operator, args, 1);
      return { op: "not", args: [compileTerm(args[0])] };
    case "=>":
      requireArity(operator, args, 2);
      return {
        op: "or",
        args: [
          { op: "not", args: [compileTerm(args[0])] },
          compileTerm(args[1]),
        ],
      };
    case "=":
    case "distinct":
      requireArity(operator, args, 2);
      {
        const equalityOp: "eq" | "ne" = operator === "=" ? "eq" : "ne";
        return {
          op: equalityOp,
          args: [compileTerm(args[0]), compileTerm(args[1])],
        };
      }
    case "<":
    case "<=":
    case ">":
    case ">=":
      requireArity(operator, args, 2);
      {
        const comparisonOp: "lt" | "le" | "gt" | "ge" =
          operator === "<"
            ? "lt"
            : operator === "<="
              ? "le"
              : operator === ">"
                ? "gt"
                : "ge";
        return {
          op: comparisonOp,
          args: [compileTerm(args[0]), compileTerm(args[1])],
        };
      }
    case "+":
    case "*":
      requireArity(operator, args, 2, 100);
      return {
        op: operator === "+" ? "add" : "mul",
        args: args.map(compileTerm),
      };
    case "div":
      requireArity(operator, args, 2);
      return { op: "div", args: [compileTerm(args[0]), compileTerm(args[1])] };
    case "min":
    case "max":
      requireArity(operator, args, 2, 100);
      return { op: operator, args: args.map(compileTerm) };
    case "-":
      requireArity(operator, args, 1, 100);
      if (args.length === 1) {
        const item = compileTerm(args[0]);
        if (typeof item === "number") return -item;
        return { op: "mul", args: [-1, item] };
      }
      return { op: "sub", args: args.map(compileTerm) };
    case "ite":
      requireArity(operator, args, 3);
      return {
        op: "if",
        args: [
          compileTerm(args[0]),
          compileTerm(args[1]),
          compileTerm(args[2]),
        ],
      };
    default:
      throw new CapturedZ3RuleError(
        `The captured operator "${operator}" is not supported by this tester.`,
      );
  }
}

function inferTypes(
  expression: Expr,
  declared: Map<string, SourceFactType>,
): Record<string, SourceFactType> {
  const types = new Map<string, InferredType>();
  const assign = (name: string, type: SourceFactType): void => {
    const previous = types.get(name);
    if (declared.has(name) && declared.get(name) !== type)
      throw new CapturedZ3RuleError(
        `The declared type for "${name}" conflicts with its use in the captured logic.`,
      );
    if (previous && previous !== "unknown" && previous !== type)
      throw new CapturedZ3RuleError(
        `The captured logic uses "${name}" with incompatible fact types.`,
      );
    types.set(name, type);
  };
  const infer = (node: Expr, expected?: SourceFactType): InferredType => {
    if (typeof node === "number") return "number";
    if (typeof node === "boolean") return "boolean";
    if (typeof node === "string") {
      if (expected && expected !== "string")
        throw new CapturedZ3RuleError(
          "A captured text literal conflicts with the expression type.",
        );
      return "string";
    }
    if ("fact" in node) {
      const declaration = declared.get(node.fact);
      if (declaration) assign(node.fact, declaration);
      if (expected) assign(node.fact, expected);
      else if (!types.has(node.fact)) types.set(node.fact, "unknown");
      return types.get(node.fact) ?? "unknown";
    }
    if ("ref" in node || "field" in node)
      throw new CapturedZ3RuleError(
        "Rule references and object fields are not supported in this source tester.",
      );
    if (node.op === "and" || node.op === "or") {
      node.args.forEach((child) => infer(child, "boolean"));
      return "boolean";
    }
    if (node.op === "not") {
      infer(node.args[0], "boolean");
      return "boolean";
    }
    if (
      node.op === "lt" ||
      node.op === "le" ||
      node.op === "gt" ||
      node.op === "ge"
    ) {
      node.args.forEach((child) => infer(child, "number"));
      return "boolean";
    }
    if (node.op === "eq" || node.op === "ne") {
      const left = infer(node.args[0]);
      const right = infer(node.args[1]);
      if (left !== "unknown" && right === "unknown") infer(node.args[1], left);
      else if (right !== "unknown" && left === "unknown")
        infer(node.args[0], right);
      else if (left !== "unknown" && right !== "unknown" && left !== right)
        throw new CapturedZ3RuleError(
          "The captured equality compares different fact types.",
        );
      return "boolean";
    }
    if (node.op === "if") {
      infer(node.args[0], "boolean");
      const yes = infer(node.args[1]);
      const no = infer(node.args[2]);
      if (yes !== "unknown" && no === "unknown") infer(node.args[2], yes);
      else if (no !== "unknown" && yes === "unknown") infer(node.args[1], no);
      else if (yes !== "unknown" && no !== "unknown" && yes !== no)
        throw new CapturedZ3RuleError(
          "The captured conditional returns different value types.",
        );
      return yes === "unknown" ? no : yes;
    }
    if (
      node.op === "add" ||
      node.op === "sub" ||
      node.op === "mul" ||
      node.op === "div" ||
      node.op === "min" ||
      node.op === "max"
    ) {
      node.args.forEach((child) => infer(child, "number"));
      return "number";
    }
    throw new CapturedZ3RuleError(
      "The captured logic contains a rule expression this tester cannot type.",
    );
  };
  if (infer(expression, "boolean") !== "boolean")
    throw new CapturedZ3RuleError(
      "The captured assertions do not produce a true/false result.",
    );
  const result = Object.fromEntries(
    [...types.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, type]) => {
        if (type === "unknown")
          throw new CapturedZ3RuleError(
            `The fact type for "${name}" is not stated by the expression.`,
          );
        return [name, type];
      }),
  );
  if (Object.keys(result).length > 40)
    throw new CapturedZ3RuleError("The rule requires too many test facts.");
  return result;
}

function parseAssertions(
  source: string,
  declared: Map<string, SourceFactType>,
): Expr {
  const forms = parse(source);
  if (forms.length === 0)
    throw new CapturedZ3RuleError(
      "The captured record contains no assertions.",
    );
  const assertions: Expr[] = [];
  for (const form of forms) {
    const list = requireList(form);
    if (list[0] === "declare-const") {
      const [, name, sort] = list;
      if (
        list.length !== 3 ||
        typeof name !== "string" ||
        !/^[A-Za-z_][A-Za-z0-9_.-]{0,159}$/.test(name) ||
        (sort !== "Int" && sort !== "Bool" && sort !== "String")
      )
        throw new CapturedZ3RuleError(
          "Captured declarations must name an Int, Bool or String constant.",
        );
      if (declared.has(name))
        throw new CapturedZ3RuleError(
          `The captured constant "${name}" is declared more than once.`,
        );
      declared.set(
        name,
        sort === "Int" ? "number" : sort === "Bool" ? "boolean" : "string",
      );
      continue;
    }
    if (list[0] !== "assert" || list.length !== 2)
      throw new CapturedZ3RuleError(
        "Only assert expressions and Int/Bool constant declarations are supported; solver commands are not executed.",
      );
    assertions.push(compileTerm(list[1]));
  }
  if (!assertions.length)
    throw new CapturedZ3RuleError(
      "The captured record contains no assertions.",
    );
  return assertions.length === 1
    ? assertions[0]
    : { op: "and", args: assertions };
}

function parseSourceLogic(
  source: string | string[],
  declared = new Map<string, SourceFactType>(),
): Expr {
  const expressions = (Array.isArray(source) ? source : [source]).map((item) =>
    parseAssertions(item, declared),
  );
  return expressions.length === 1
    ? expressions[0]
    : { op: "and", args: expressions };
}

function jurisdictionId(sourceCode: string): string {
  const id = sourceCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,40}$/.test(id))
    throw new CapturedZ3RuleError(
      "The source jurisdiction label cannot be mapped safely to an engine jurisdiction.",
    );
  if (!currentJurisdictions().has(id))
    throw new CapturedZ3RuleError(
      `Jurisdiction "${sourceCode}" is not present in the current jurisdiction tree, so the rule cannot be tested here.`,
    );
  return id;
}

export function inspectCapturedZ3Rule(
  detail: CapturedRuleSourceDetail,
): CapturedZ3RulePreview {
  const wrapper = sourceRecord(detail);
  const payload = sourcePayload(detail);
  if (!wrapper || !payload)
    throw new CapturedZ3RuleError(
      "The captured source does not retain a structured rule body.",
    );
  if (sourceString(wrapper, payload, "representation") !== "z3")
    throw new CapturedZ3RuleError(
      "This captured record is not represented as a Z3 expression.",
    );
  const ruleId = sourceString(wrapper, payload, "id")?.toLowerCase();
  const sourceProgram = sourceProgramCode(wrapper, payload);
  const sourceJurisdiction = sourceJurisdictionCode(wrapper, payload);
  const title = sourceRuleTitle(wrapper, payload);
  const citation = sourceCitation(wrapper, payload, title);
  const logicInfo = resolvedSourceLogic(wrapper, payload);
  if (!ruleId || !/^[a-z][a-z0-9_.]{2,100}$/.test(ruleId))
    throw new CapturedZ3RuleError(
      "The captured rule identifier does not match the engine format.",
    );
  if (!sourceProgram || sourceProgram.length > 40)
    throw new CapturedZ3RuleError(
      "The captured rule has no usable source program label.",
    );
  if (!sourceJurisdiction)
    throw new CapturedZ3RuleError(
      "The captured rule has no source jurisdiction label.",
    );
  const jurisdiction = jurisdictionId(sourceJurisdiction);
  if (!title || title.length > 200)
    throw new CapturedZ3RuleError("The captured rule has no usable title.");
  if (!citation || citation.length > 500)
    throw new CapturedZ3RuleError(
      "The captured rule has no usable citation field.",
    );
  if (!logicInfo)
    throw new CapturedZ3RuleError("The captured rule has no Z3 logic field.");
  let sourceEffectiveFrom = sourceDate(wrapper, payload, "effectiveDate");
  const sourceEffectiveTo = sourceDate(wrapper, payload, "expirationDate");
  let taxYear = sourceTaxYear(wrapper, payload, sourceProgram ?? "");
  let recoveredEffectiveDateConstant: string | undefined;
  let conflictingEffectiveDateConstant:
    { name: string; values: string[] } | undefined;
  let conflictingTaxYearConstant:
    { name: string; values: number[] } | undefined;
  if (!sourceEffectiveFrom || !taxYear) {
    const snippets = sourceSnippets(wrapper, payload, detail);
    if (!sourceEffectiveFrom) {
      for (const snippet of snippets) {
        const recovered = recoverSnippetEffectiveDate(snippet);
        if (recovered.status === "resolved") {
          sourceEffectiveFrom = recovered.date;
          recoveredEffectiveDateConstant = recovered.constantName;
          break;
        }
        if (recovered.status === "conflicting") {
          conflictingEffectiveDateConstant = {
            name: recovered.constantName,
            values: recovered.values,
          };
        }
      }
    }
    if (!taxYear) {
      const canonicalProgram = canonicalProgramOf(
        sourceProgram ?? "",
      ).canonicalProgram;
      const isTaxProgram =
        /^(?:tax_|tax$|aotc$|llc$|eitc$|vita$)/i.test(
          (sourceProgram ?? "").trim(),
        ) || /(?:tax|credit)/i.test(canonicalProgram);
      if (isTaxProgram) {
        for (const snippet of snippets) {
          const recovered = recoverSnippetTaxYear(snippet);
          if (recovered.status === "resolved") {
            taxYear = recovered.year;
            break;
          }
          if (recovered.status === "conflicting") {
            conflictingTaxYearConstant = {
              name: recovered.constantName,
              values: recovered.values,
            };
          }
        }
      }
    }
  }
  if (
    sourceEffectiveFrom &&
    sourceEffectiveTo &&
    sourceEffectiveTo < sourceEffectiveFrom
  )
    throw new CapturedZ3RuleError(
      "The captured source expiration date precedes its effective date.",
    );
  const declared = new Map<string, SourceFactType>();
  const expr = parseSourceLogic(logicInfo.logic, declared);
  const inputTypes = inferTypes(expr, declared);
  return {
    ruleId,
    title,
    program: sourceProgram,
    jurisdiction,
    citation,
    sourceEffectiveFrom,
    sourceEffectiveTo,
    sourceTaxYear: taxYear,
    ...(recoveredEffectiveDateConstant
      ? { recoveredEffectiveDateConstant }
      : {}),
    ...(logicInfo.resolvedConstants.length
      ? { recoveredLogicConstants: logicInfo.resolvedConstants }
      : {}),
    ...(conflictingEffectiveDateConstant
      ? { conflictingEffectiveDateConstant }
      : {}),
    ...(conflictingTaxYearConstant ? { conflictingTaxYearConstant } : {}),
    inputTypes,
    sourceId: detail.sourceId,
    locator: detail.locator,
    jsonPointer: detail.jsonPointer,
    contentSha256: detail.contentSha256,
  };
}

export function compileCapturedZ3Rule(
  detail: CapturedRuleSourceDetail,
  testDate: string,
): CompiledCapturedZ3Rule {
  if (!validIsoDate(testDate))
    throw new CapturedZ3RuleError("Choose a valid test date.");
  const preview = inspectCapturedZ3Rule(detail);
  if (testDate < (preview.sourceEffectiveFrom ?? testDate))
    throw new CapturedZ3RuleError(
      "The selected test date is before the source effective date.",
    );
  if (preview.sourceEffectiveTo && testDate > preview.sourceEffectiveTo)
    throw new CapturedZ3RuleError(
      "The selected test date is after the source expiration date.",
    );
  const wrapper = sourceRecord(detail)!;
  const payload = sourcePayload(detail)!;
  const description =
    sourceString(wrapper, payload, "description") ??
    "Test-only evaluation of a captured source expression.";
  const ruleType = sourceString(wrapper, payload, "ruleType");
  const expr = parseSourceLogic(resolvedSourceLogic(wrapper, payload)!.logic);
  const rule: RuleRecord = {
    id: preview.ruleId,
    jurisdiction: preview.jurisdiction,
    program: preview.program,
    kind: ruleType === "renewal_condition" ? "transition" : "test",
    title: preview.title,
    description,
    effective: {
      from: preview.sourceEffectiveFrom ?? testDate,
      ...(preview.sourceEffectiveTo ? { to: preview.sourceEffectiveTo } : {}),
    },
    unit: "bool",
    expr,
    inputs: Object.keys(preview.inputTypes).map((name) => `fact:${name}`),
    source: { citation: preview.citation, tier: 3 },
    origin: {
      repository: "Nash0984/jawnarch",
      sourceId: preview.sourceId,
      locator: `${preview.locator}#${preview.jsonPointer}`,
      versionSha256: detail.policyVersionSha256 ?? preview.contentSha256,
      ...(detail.captureSourceRecordSha256
        ? { captureSourceRecordSha256: detail.captureSourceRecordSha256 }
        : {}),
      ...(detail.sourcePayloadSha256
        ? { sourcePayloadSha256: detail.sourcePayloadSha256 }
        : {}),
      sourceRecordJson: JSON.stringify(sourcePayload(detail)),
      ...(detail.sourceOccurrences
        ? { sourceOccurrences: detail.sourceOccurrences }
        : {}),
      ...(detail.sourceRecordCopies?.length
        ? { sourceRecordCopies: detail.sourceRecordCopies }
        : {}),
    },
    status: "active",
    notes: [
      "Ephemeral source-rule test only; this record is not installed.",
      `Source occurrence: ${detail.sourceId} ${detail.locator}#${detail.jsonPointer}.`,
      `Captured payload SHA-256: ${detail.contentSha256}.`,
      ...(detail.policyVersionSha256
        ? [`QC rule-version SHA-256: ${detail.policyVersionSha256}.`]
        : []),
      preview.sourceEffectiveFrom
        ? "Test date is within the source-declared period."
        : "The source did not record an effective date; the selected date is only a test input and does not establish legal applicability.",
    ].join(" "),
  };
  return {
    ...preview,
    rule,
    testDateBasis: preview.sourceEffectiveFrom
      ? "source_effective_date"
      : "user_selected_test_date",
  };
}

/**
 * Projects a captured predicate into QC rule data only when the source has an
 * explicit effective date or a single, explicit tax year, and its program label
 * has an existing inventory mapping. The result remains governed rule data;
 * imports do not grant evidence authority or make an eligibility decision.
 */
export function prepareCapturedZ3RuleProposal(
  detail: CapturedRuleSourceDetail,
): CapturedZ3RuleProposal {
  const preview = inspectCapturedZ3Rule(detail);
  const programMapping = canonicalProgramOf(preview.program);
  if (programMapping.mappingStatus !== "mapped")
    return {
      available: false,
      reason:
        "The captured program label has no approved mapping in the source register.",
      programMapping,
    };
  if (!preview.sourceEffectiveFrom && !preview.sourceTaxYear) {
    if (preview.conflictingEffectiveDateConstant)
      return {
        available: false,
        reason: `The captured source references effective-date constant "${preview.conflictingEffectiveDateConstant.name}", which has conflicting definitions across captured revisions (${preview.conflictingEffectiveDateConstant.values.join(", ")}).`,
        programMapping,
      };
    if (preview.conflictingTaxYearConstant)
      return {
        available: false,
        reason: `The captured source references tax-year constant "${preview.conflictingTaxYearConstant.name}", which has conflicting definitions across captured revisions (${preview.conflictingTaxYearConstant.values.join(", ")}).`,
        programMapping,
      };
    return {
      available: false,
      reason:
        "The captured source has no effective start date. A test date cannot fill that legal evidence gap.",
      programMapping,
    };
  }

  const from = preview.sourceEffectiveFrom ?? `${preview.sourceTaxYear}-01-01`;
  const to =
    preview.sourceEffectiveTo ??
    (preview.sourceTaxYear ? `${preview.sourceTaxYear}-12-31` : null);
  const compiled = compileCapturedZ3Rule(detail, from);
  const sourceTaxYearScoped =
    !preview.sourceEffectiveFrom && preview.sourceTaxYear !== null;
  const record: RuleRecord = {
    ...compiled.rule,
    program: programMapping.canonicalProgram,
    kind: "test",
    effective: {
      from,
      ...(to ? { to } : {}),
    },
    inputs: Object.keys(preview.inputTypes).map((name) => `fact:${name}`),
    notes: [
      "Standalone predicate compiled from a captured source expression; this is not a complete program eligibility decision.",
      `Source program label "${preview.program}" maps to "${programMapping.canonicalProgram}" (${programMapping.mappingBasis}).`,
      `Source occurrence: ${preview.sourceId} ${preview.locator}#${preview.jsonPointer}.`,
      `Captured payload SHA-256: ${preview.contentSha256}.`,
      ...(preview.recoveredEffectiveDateConstant
        ? [
            `Effective start ${from} recovered from unanimous captured source constant ${preview.recoveredEffectiveDateConstant} without altering the captured payload.`,
          ]
        : []),
      ...(preview.recoveredLogicConstants?.length
        ? [
            `Template constants resolved from unanimous captured source definitions without eval: ${preview.recoveredLogicConstants
              .map((item) => `${item.name}=${item.value}`)
              .join(", ")}.`,
          ]
        : []),
      ...(sourceTaxYearScoped
        ? [
            `The source explicitly identifies tax year ${preview.sourceTaxYear}; this version is limited to that tax year.`,
          ]
        : []),
      ...(detail.policyVersionSha256
        ? [`QC rule-version SHA-256: ${detail.policyVersionSha256}.`]
        : []),
      "Solver agreement checks evaluator implementation, not source authority or current legal effect.",
    ].join(" "),
    origin: {
      ...compiled.rule.origin!,
      ...(sourceTaxYearScoped
        ? {
            sourceTaxYear: preview.sourceTaxYear!,
            effectiveDateBasis: "source_tax_year" as const,
          }
        : {}),
    },
  };
  return {
    available: true,
    record,
    programMapping,
  };
}
