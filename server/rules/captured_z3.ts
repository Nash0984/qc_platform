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
import type {CapturedRuleSourceDetail} from './inventory.js';
import {canonicalProgramOf, type CanonicalProgramMapping} from './inventory.js';
import type {Expr, RuleRecord} from './types.js';
import {currentJurisdictions} from './jurisdictions.js';

export type SourceFactType = 'number' | 'boolean';

export interface CapturedZ3RulePreview {
  ruleId: string;
  title: string;
  program: string;
  jurisdiction: string;
  citation: string;
  sourceEffectiveFrom: string | null;
  sourceEffectiveTo: string | null;
  inputTypes: Record<string, SourceFactType>;
  sourceId: string;
  locator: string;
  jsonPointer: string;
  contentSha256: string;
}

export interface CompiledCapturedZ3Rule extends CapturedZ3RulePreview {
  rule: RuleRecord;
  testDateBasis: 'source_effective_date' | 'user_selected_test_date';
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
    this.name = 'CapturedZ3RuleError';
  }
}

type SExpr = string | SExpr[];
type InferredType = SourceFactType | 'unknown';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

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

const sourceRecord = (detail: CapturedRuleSourceDetail) =>
  isObject(detail.capturedValue) ? detail.capturedValue : null;

const sourcePayload = (detail: CapturedRuleSourceDetail) =>
  isObject(detail.policyPayload) ? detail.policyPayload : null;

function sourceString(
  record: Record<string, unknown> | null,
  payload: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = [record && own(record, key), payload && own(payload, key)].find(
    candidate => typeof candidate === 'string' && candidate.trim().length > 0,
  );
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function sourceDate(
  record: Record<string, unknown> | null,
  payload: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = [record && own(record, key), payload && own(payload, key)].find(
    candidate =>
      candidate !== undefined && candidate !== null && candidate !== '',
  );
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string')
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

function lex(source: string): string[] {
  if (source.length > 16_000)
    throw new CapturedZ3RuleError('The captured logic exceeds the test limit.');
  const tokens: string[] = [];
  let at = 0;
  while (at < source.length) {
    if (/\s/.test(source[at])) {
      at++;
      continue;
    }
    if (source[at] === ';')
      throw new CapturedZ3RuleError(
        'Comments in the captured logic must be reviewed before testing.',
      );
    if (source[at] === '(' || source[at] === ')') {
      tokens.push(source[at]);
      at++;
    } else {
      const match = /^[A-Za-z_][A-Za-z0-9_.-]*|^-?\d+|^[+*/<>=!-]+/.exec(
        source.slice(at),
      );
      if (!match)
        throw new CapturedZ3RuleError(
          'The captured logic contains a token this tester does not support.',
        );
      tokens.push(match[0]);
      at += match[0].length;
    }
    if (tokens.length > 3_000)
      throw new CapturedZ3RuleError('The captured logic has too many tokens.');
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
        'The captured logic has invalid or excessive nesting.',
      );
    const token = tokens[at++];
    if (token !== '(') {
      if (token === ')')
        throw new CapturedZ3RuleError(
          'The captured logic has unmatched brackets.',
        );
      return token;
    }
    const children: SExpr[] = [];
    while (tokens[at] !== ')') {
      if (at >= tokens.length)
        throw new CapturedZ3RuleError(
          'The captured logic has unmatched brackets.',
        );
      children.push(read(depth + 1));
      nodeCount++;
      if (nodeCount > 1_000)
        throw new CapturedZ3RuleError(
          'The captured logic is too large to test.',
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
      'The captured logic has an empty expression.',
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
  if (typeof term === 'string') {
    if (term === 'true') return true;
    if (term === 'false') return false;
    if (/^-?\d/.test(term)) {
      if (!isInteger(term))
        throw new CapturedZ3RuleError(
          'Only safe whole-number literals can be tested.',
        );
      return Number(term);
    }
    if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,159}$/.test(term))
      throw new CapturedZ3RuleError(
        'A captured fact name does not match the supported format.',
      );
    return {fact: term};
  }

  const [operator, ...args] = requireList(term);
  if (typeof operator !== 'string')
    throw new CapturedZ3RuleError('The captured expression has no operator.');

  switch (operator) {
    case 'and':
    case 'or':
      requireArity(operator, args, 1, 100);
      return {op: operator, args: args.map(compileTerm)};
    case 'not':
      requireArity(operator, args, 1);
      return {op: 'not', args: [compileTerm(args[0])]};
    case '=>':
      requireArity(operator, args, 2);
      return {
        op: 'or',
        args: [{op: 'not', args: [compileTerm(args[0])]}, compileTerm(args[1])],
      };
    case '=':
    case 'distinct':
      requireArity(operator, args, 2);
      {
        const equalityOp: 'eq' | 'ne' = operator === '=' ? 'eq' : 'ne';
        return {
          op: equalityOp,
          args: [compileTerm(args[0]), compileTerm(args[1])],
        };
      }
    case '<':
    case '<=':
    case '>':
    case '>=':
      requireArity(operator, args, 2);
      {
        const comparisonOp: 'lt' | 'le' | 'gt' | 'ge' =
          operator === '<'
            ? 'lt'
            : operator === '<='
              ? 'le'
              : operator === '>'
                ? 'gt'
                : 'ge';
        return {
          op: comparisonOp,
          args: [compileTerm(args[0]), compileTerm(args[1])],
        };
      }
    case '+':
    case '*':
      requireArity(operator, args, 2, 100);
      return {
        op: operator === '+' ? 'add' : 'mul',
        args: args.map(compileTerm),
      };
    case '-':
      requireArity(operator, args, 1, 100);
      if (args.length === 1) {
        const item = compileTerm(args[0]);
        if (typeof item === 'number') return -item;
        return {op: 'mul', args: [-1, item]};
      }
      return {op: 'sub', args: args.map(compileTerm)};
    case 'ite':
      requireArity(operator, args, 3);
      return {
        op: 'if',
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

function inferTypes(expression: Expr): Record<string, SourceFactType> {
  const types = new Map<string, InferredType>();
  const assign = (name: string, type: SourceFactType): void => {
    const previous = types.get(name);
    if (previous && previous !== 'unknown' && previous !== type)
      throw new CapturedZ3RuleError(
        `The captured logic uses "${name}" as both a number and a true/false fact.`,
      );
    types.set(name, type);
  };
  const infer = (node: Expr, expected?: SourceFactType): InferredType => {
    if (typeof node === 'number') return 'number';
    if (typeof node === 'boolean') return 'boolean';
    if (typeof node === 'string')
      throw new CapturedZ3RuleError(
        'Text values are not supported in this captured logic tester.',
      );
    if ('fact' in node) {
      if (expected) assign(node.fact, expected);
      else if (!types.has(node.fact)) types.set(node.fact, 'unknown');
      return types.get(node.fact) ?? 'unknown';
    }
    if ('ref' in node || 'field' in node)
      throw new CapturedZ3RuleError(
        'Rule references and object fields are not supported in this source tester.',
      );
    if (node.op === 'and' || node.op === 'or') {
      node.args.forEach(child => infer(child, 'boolean'));
      return 'boolean';
    }
    if (node.op === 'not') {
      infer(node.args[0], 'boolean');
      return 'boolean';
    }
    if (
      node.op === 'lt' ||
      node.op === 'le' ||
      node.op === 'gt' ||
      node.op === 'ge'
    ) {
      node.args.forEach(child => infer(child, 'number'));
      return 'boolean';
    }
    if (node.op === 'eq' || node.op === 'ne') {
      const left = infer(node.args[0]);
      const right = infer(node.args[1]);
      if (left !== 'unknown' && right === 'unknown') infer(node.args[1], left);
      else if (right !== 'unknown' && left === 'unknown')
        infer(node.args[0], right);
      else if (left !== 'unknown' && right !== 'unknown' && left !== right)
        throw new CapturedZ3RuleError(
          'The captured equality compares different fact types.',
        );
      return 'boolean';
    }
    if (node.op === 'if') {
      infer(node.args[0], 'boolean');
      const yes = infer(node.args[1]);
      const no = infer(node.args[2]);
      if (yes !== 'unknown' && no === 'unknown') infer(node.args[2], yes);
      else if (no !== 'unknown' && yes === 'unknown') infer(node.args[1], no);
      else if (yes !== 'unknown' && no !== 'unknown' && yes !== no)
        throw new CapturedZ3RuleError(
          'The captured conditional returns different value types.',
        );
      return yes === 'unknown' ? no : yes;
    }
    if (
      node.op === 'add' ||
      node.op === 'sub' ||
      node.op === 'mul' ||
      node.op === 'min' ||
      node.op === 'max'
    ) {
      node.args.forEach(child => infer(child, 'number'));
      return 'number';
    }
    throw new CapturedZ3RuleError(
      'The captured logic contains a rule expression this tester cannot type.',
    );
  };
  if (infer(expression) !== 'boolean')
    throw new CapturedZ3RuleError(
      'The captured assertions do not produce a true/false result.',
    );
  const result = Object.fromEntries(
    [...types.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, type]) => {
        if (type === 'unknown')
          throw new CapturedZ3RuleError(
            `The fact type for "${name}" is not stated by the expression.`,
          );
        return [name, type];
      }),
  );
  if (Object.keys(result).length > 40)
    throw new CapturedZ3RuleError('The rule requires too many test facts.');
  return result;
}

function parseAssertions(source: string): Expr {
  const forms = parse(source);
  if (forms.length === 0)
    throw new CapturedZ3RuleError(
      'The captured record contains no assertions.',
    );
  const assertions = forms.map(form => {
    const list = requireList(form);
    if (list[0] !== 'assert' || list.length !== 2)
      throw new CapturedZ3RuleError(
        'Only top-level assert expressions are supported; declarations and solver commands are not executed.',
      );
    return compileTerm(list[1]);
  });
  return assertions.length === 1
    ? assertions[0]
    : {op: 'and', args: assertions};
}

function jurisdictionId(sourceCode: string): string {
  const id = sourceCode.trim().toUpperCase();
  if (!/^[A-Z0-9_-]{2,40}$/.test(id))
    throw new CapturedZ3RuleError(
      'The source jurisdiction label cannot be mapped safely to an engine jurisdiction.',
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
      'The captured source does not retain a structured rule body.',
    );
  if (sourceString(wrapper, payload, 'representation') !== 'z3')
    throw new CapturedZ3RuleError(
      'This captured record is not represented as a Z3 expression.',
    );
  const ruleId = sourceString(wrapper, payload, 'id');
  const sourceProgram = sourceString(wrapper, payload, 'programCode');
  const sourceJurisdiction = sourceString(wrapper, payload, 'jurisdictionCode');
  const title = sourceString(wrapper, payload, 'ruleName');
  const citation = sourceString(wrapper, payload, 'statutoryCitation');
  const logic = sourceString(wrapper, payload, 'z3Logic');
  if (!ruleId || !/^[a-z][a-z0-9_.]{2,100}$/.test(ruleId))
    throw new CapturedZ3RuleError(
      'The captured rule identifier does not match the engine format.',
    );
  if (!sourceProgram || sourceProgram.length > 40)
    throw new CapturedZ3RuleError(
      'The captured rule has no usable source program label.',
    );
  if (!sourceJurisdiction)
    throw new CapturedZ3RuleError(
      'The captured rule has no source jurisdiction label.',
    );
  const jurisdiction = jurisdictionId(sourceJurisdiction);
  if (!title || title.length > 200)
    throw new CapturedZ3RuleError('The captured rule has no usable title.');
  if (!citation || citation.length > 500)
    throw new CapturedZ3RuleError(
      'The captured rule has no usable citation field.',
    );
  if (!logic)
    throw new CapturedZ3RuleError('The captured rule has no Z3 logic field.');
  const sourceEffectiveFrom = sourceDate(wrapper, payload, 'effectiveDate');
  const sourceEffectiveTo = sourceDate(wrapper, payload, 'expirationDate');
  if (
    sourceEffectiveFrom &&
    sourceEffectiveTo &&
    sourceEffectiveTo < sourceEffectiveFrom
  )
    throw new CapturedZ3RuleError(
      'The captured source expiration date precedes its effective date.',
    );
  const expr = parseAssertions(logic);
  const inputTypes = inferTypes(expr);
  return {
    ruleId,
    title,
    program: sourceProgram,
    jurisdiction,
    citation,
    sourceEffectiveFrom,
    sourceEffectiveTo,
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
    throw new CapturedZ3RuleError('Choose a valid test date.');
  const preview = inspectCapturedZ3Rule(detail);
  if (testDate < (preview.sourceEffectiveFrom ?? testDate))
    throw new CapturedZ3RuleError(
      'The selected test date is before the source effective date.',
    );
  if (preview.sourceEffectiveTo && testDate > preview.sourceEffectiveTo)
    throw new CapturedZ3RuleError(
      'The selected test date is after the source expiration date.',
    );
  const wrapper = sourceRecord(detail)!;
  const payload = sourcePayload(detail)!;
  const description =
    sourceString(wrapper, payload, 'description') ??
    'Test-only evaluation of a captured source expression.';
  const ruleType = sourceString(wrapper, payload, 'ruleType');
  const expr = parseAssertions(sourceString(wrapper, payload, 'z3Logic')!);
  const rule: RuleRecord = {
    id: preview.ruleId,
    jurisdiction: preview.jurisdiction,
    program: preview.program,
    kind: ruleType === 'renewal_condition' ? 'transition' : 'test',
    title: preview.title,
    description,
    effective: {
      from: preview.sourceEffectiveFrom ?? testDate,
      ...(preview.sourceEffectiveTo ? {to: preview.sourceEffectiveTo} : {}),
    },
    unit: 'bool',
    expr,
    inputs: Object.keys(preview.inputTypes).map(name => `fact:${name}`),
    source: {citation: preview.citation, tier: 3},
    status: 'active',
    notes: [
      'Ephemeral source-rule test only; this record is not installed.',
      `Source occurrence: ${detail.sourceId} ${detail.locator}#${detail.jsonPointer}.`,
      `Captured payload SHA-256: ${detail.contentSha256}.`,
      preview.sourceEffectiveFrom
        ? 'Test date is within the source-declared period.'
        : 'The source did not record an effective date; the selected date is only a test input and does not establish legal applicability.',
    ].join(' '),
  };
  return {
    ...preview,
    rule,
    testDateBasis: preview.sourceEffectiveFrom
      ? 'source_effective_date'
      : 'user_selected_test_date',
  };
}

/**
 * Projects a captured predicate into QC rule data only when the source has an
 * effective start date and its program label has an existing inventory mapping.
 * The result remains a proposal until a human approves it in the Rules UI.
 */
export function prepareCapturedZ3RuleProposal(
  detail: CapturedRuleSourceDetail,
): CapturedZ3RuleProposal {
  const preview = inspectCapturedZ3Rule(detail);
  const programMapping = canonicalProgramOf(preview.program);
  if (programMapping.mappingStatus !== 'mapped')
    return {
      available: false,
      reason:
        'The captured program label has no approved mapping in the source register.',
      programMapping,
    };
  if (!preview.sourceEffectiveFrom)
    return {
      available: false,
      reason:
        'The captured source has no effective start date. A test date cannot fill that legal evidence gap.',
      programMapping,
    };

  const compiled = compileCapturedZ3Rule(detail, preview.sourceEffectiveFrom);
  const record: RuleRecord = {
    ...compiled.rule,
    program: programMapping.canonicalProgram,
    kind: 'test',
    inputs: Object.keys(preview.inputTypes).map(name => `fact:${name}`),
    notes: [
      'Standalone predicate compiled from a captured source expression; this is not a complete program eligibility decision.',
      `Source program label "${preview.program}" maps to "${programMapping.canonicalProgram}" (${programMapping.mappingBasis}).`,
      `Source occurrence: ${preview.sourceId} ${preview.locator}#${preview.jsonPointer}.`,
      `Captured payload SHA-256: ${preview.contentSha256}.`,
      'Solver agreement checks evaluator implementation, not source authority or current legal effect.',
    ].join(' '),
  };
  return {available: true, record, programMapping};
}
