// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the token declarations of a design theme file or of the default block in portal/index.css, follows var() references between tokens, reads a token as a hex color, lists the tokens of THEME_TOKENS that a theme file does not define, and words the problem for a build or test failure. It also lists the rules of any style sheet with their selectors and declarations. The build check in portal/vite.config.ts and the theme and USWDS bridge tests share it.
 * @module shared/theme_css
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - style text only.
 * Access: none - pure functions; the caller reads the files.
 */
import { THEME_TOKENS } from "./design_systems.js";

/** Declarations of one block: token name to the value text, as written. */
export type TokenMap = ReadonlyMap<string, string>;

/** The CSS text without comments. */
export function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** The selector that scopes a theme file: `:root[data-design-system='id']`. */
export function themeSelector(id: string): string {
  return `:root[data-design-system='${id}']`;
}

export interface Rule {
  /** Selector or at-rule text before the brace, whitespace collapsed, quotes single. */
  prelude: string;
  body: string;
  /** The at-rules this rule sits in, outermost first. */
  parents: string[];
}

/** The rules of a style sheet with their parent at-rules, found by counting braces. A rule inside an at-rule such as @media is listed with that at-rule as its parent. */
export function readRules(css: string, parents: string[] = []): Rule[] {
  const rules: Rule[] = [];
  let start = 0;
  let i = 0;
  while (i < css.length) {
    if (css[i] !== "{") {
      i++;
      continue;
    }
    let depth = 1;
    let end = i + 1;
    while (end < css.length && depth > 0) {
      if (css[end] === "{") depth++;
      else if (css[end] === "}") depth--;
      end++;
    }
    const prelude = css
      .slice(start, i)
      .split(";")
      .pop()!
      .replace(/\s+/g, " ")
      .replace(/"/g, "'")
      .trim();
    const body = css.slice(i + 1, end - 1);
    rules.push({ prelude, body, parents });
    if (prelude.startsWith("@"))
      rules.push(...readRules(body, [...parents, prelude]));
    i = end;
    start = end;
  }
  return rules;
}

/** The selectors of a rule, split at the commas that are not inside parentheses or brackets. */
export function splitSelectors(prelude: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of prelude) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(current.trim());
      current = "";
    } else current += ch;
  }
  out.push(current.trim());
  return out.filter(Boolean);
}

/** The property and value of each declaration in a rule body, in order. A semicolon inside parentheses or quotes does not end a declaration. */
export function readDeclarations(body: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  const flush = () => {
    const at = current.indexOf(":");
    if (at > 0)
      out.push([
        current.slice(0, at).trim().toLowerCase(),
        current
          .slice(at + 1)
          .replace(/\s+/g, " ")
          .trim(),
      ]);
    current = "";
  };
  for (const ch of body) {
    if (quote) {
      if (ch === quote) quote = "";
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === ";" && depth === 0) {
      flush();
      continue;
    }
    current += ch;
  }
  flush();
  return out;
}

const normalizeSelector = (selector: string) =>
  selector.replace(/\s+/g, " ").replace(/"/g, "'").trim();

/** The rules whose selector is exactly `selector` and whose parent at-rules are exactly `parents` (none for a theme file). A block inside @media or @supports, or with a longer selector, is not one of them. */
function matchingRules(css: string, selector: string, parents: string[]) {
  const want = normalizeSelector(selector);
  return readRules(stripComments(css)).filter(
    (rule) =>
      rule.prelude === want &&
      rule.parents.length === parents.length &&
      rule.parents.every((parent, k) => parent === parents[k]),
  );
}

/** Declarations of every matching block, later blocks replacing earlier ones. A block with a nested rule contributes no declarations; themeContractProblem reports it. */
export function parseTokenBlocks(
  css: string,
  selector: string,
  parents: string[] = [],
): TokenMap {
  const tokens = new Map<string, string>();
  for (const rule of matchingRules(css, selector, parents)) {
    if (rule.body.includes("{")) continue;
    for (const part of rule.body.split(";")) {
      const colon = part.indexOf(":");
      if (colon === -1) continue;
      const name = part.slice(0, colon).trim();
      if (!/^--[\w-]+$/.test(name)) continue;
      const val = part
        .slice(colon + 1)
        .trim()
        .replace(/\s+/g, " ")
        .replace(/\( /g, "(")
        .replace(/ \)/g, ")");
      if (val) tokens.set(name, val);
    }
  }
  return tokens;
}

/** Declarations of a theme file. */
export function parseThemeCss(css: string, id: string) {
  return parseTokenBlocks(css, themeSelector(id));
}

/** The value of a token after following `var(--other)` references inside the same map. Returns null when the token is missing, a reference is missing or the references loop. */
export function resolveToken(tokens: TokenMap, name: string): string | null {
  const seen = new Set<string>();
  let current = name;
  for (;;) {
    if (seen.has(current)) return null;
    seen.add(current);
    const value = tokens.get(current);
    if (value === undefined) return null;
    const ref = /^var\(\s*(--[\w-]+)\s*\)$/.exec(value);
    if (!ref) return value;
    current = ref[1];
  }
}

/** The token as a six-digit #rrggbb color, after following references and expanding a three-digit hex. Returns null when the value is not a hex color. */
export function resolveHexColor(tokens: TokenMap, name: string): string | null {
  const value = resolveToken(tokens, name);
  if (value === null) return null;
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  return short
    ? `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`
    : null;
}

/** The tokens of THEME_TOKENS that the theme file does not declare. Empty when the theme is complete. */
export function missingThemeTokens(css: string, id: string): string[] {
  const tokens = parseThemeCss(css, id);
  return THEME_TOKENS.filter((token) => !tokens.has(token));
}

/** A message for a theme file that is not complete, or null when it is. It names the theme and each missing token, each token that does not resolve to a value, and any rule nested inside the token block. */
export function themeContractProblem(css: string, id: string): string | null {
  const problems: string[] = [];
  if (
    matchingRules(css, themeSelector(id), []).some((rule) =>
      rule.body.includes("{"),
    )
  )
    problems.push(
      `The theme "${id}" has a rule inside its token block; put rules after the block, not inside it`,
    );
  const missing = missingThemeTokens(css, id);
  if (missing.length > 0)
    problems.push(
      `The theme "${id}" does not define ${missing.length} token(s) at the top level of ${themeSelector(id)}: ${missing.join(", ")}`,
    );
  const tokens = parseThemeCss(css, id);
  const unresolved = THEME_TOKENS.filter(
    (token) => tokens.has(token) && resolveToken(tokens, token) === null,
  );
  if (unresolved.length > 0)
    problems.push(
      `The theme "${id}" has ${unresolved.length} token(s) that do not resolve to a value: ${unresolved.map((t) => `${t}: ${tokens.get(t)}`).join(", ")}`,
    );
  return problems.length === 0 ? null : problems.join(". ");
}
