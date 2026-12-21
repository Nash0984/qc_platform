// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Enforces installed theme tokens and WCAG contrast for default and agency-accent colors without exceptions; checks shared token declarations and invalid theme diagnostics.
 * @module design_theme_contract.test
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - reads portal style and source files only.
 * Access: none - test; no sign-in, no network.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { USWDS_ACCESSIBLE_ACCENTS } from "../server/config.js";
import { contrastRatio } from "../shared/contrast.js";
import { agencyAccentTokens } from "../shared/agency_accent.js";
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
  THEME_TOKENS,
} from "../shared/design_systems.js";
import {
  missingThemeTokens,
  parseThemeCss,
  parseTokenBlocks,
  type TokenMap,
  resolveHexColor,
  resolveToken,
  stripComments,
  themeContractProblem,
} from "../shared/theme_css.js";

const themeCss = (id: string) =>
  readFileSync(`portal/design-systems/${id}.css`, "utf8");
const indexCss = readFileSync("portal/index.css", "utf8");
const defaults = parseTokenBlocks(indexCss, ":root", ["@layer base"]);
const declared = new Set<string>(THEME_TOKENS);

/** A foreground and background token, and the WCAG 2.2 minimum ratio for the pair (1.4.3 text 4.5, 1.4.11 non-text 3). */
const PAIRS = [
  {
    name: "text on background",
    fg: "--color-text",
    bg: "--color-surface",
    min: 4.5,
  },
  {
    name: "muted text on background",
    fg: "--color-text-muted",
    bg: "--color-surface",
    min: 4.5,
  },
  {
    name: "muted text on subtle surface",
    fg: "--color-text-muted",
    bg: "--color-surface-subtle",
    min: 4.5,
  },
  {
    name: "link on background",
    fg: "--color-action",
    bg: "--color-surface",
    min: 4.5,
  },
  {
    name: "text on primary action",
    fg: "--color-action-on",
    bg: "--color-action",
    min: 4.5,
  },
  {
    name: "text on primary action, hover",
    fg: "--color-action-on",
    bg: "--color-action-hover",
    min: 4.5,
  },
  {
    name: "focus ring on background",
    fg: "--color-focus",
    bg: "--color-surface",
    min: 3,
  },
  {
    name: "link on surface, raw values",
    fg: "--uswds-primary",
    bg: "--uswds-white",
    min: 4.5,
  },
  {
    name: "text on primary, raw values",
    fg: "--uswds-white",
    bg: "--uswds-primary",
    min: 4.5,
  },
  {
    name: "text on navigation",
    fg: "--uswds-white",
    bg: "--color-nav-footer",
    min: 4.5,
  },
  {
    name: "dark text on light action",
    fg: "--uswds-primary-darker",
    bg: "--uswds-primary-lighter",
    min: 4.5,
  },
  {
    name: "muted navigation text",
    fg: "--color-nav-muted",
    bg: "--color-nav-footer",
    min: 4.5,
  },
  {
    name: "navigation hover text",
    fg: "--color-nav-hover-text",
    bg: "--color-nav-hover",
    min: 4.5,
  },
  {
    name: "navigation active text",
    fg: "--color-nav-active-text",
    bg: "--color-nav-active",
    min: 4.5,
  },
  {
    name: "navigation count text",
    fg: "--color-nav-count-text",
    bg: "--color-nav-count",
    min: 4.5,
  },
  {
    name: "featured heading text",
    fg: "--color-featured-text",
    bg: "--color-featured-surface",
    min: 4.5,
  },
  {
    name: "page header text",
    fg: "--color-header-text",
    bg: "--color-header-surface",
    min: 4.5,
  },
  {
    name: "error text on error background",
    fg: "--uswds-error",
    bg: "--uswds-error-bg",
    min: 4.5,
  },
  {
    name: "warning text on warning background",
    fg: "--uswds-warning",
    bg: "--uswds-warning-bg",
    min: 4.5,
  },
  {
    name: "success text on success background",
    fg: "--uswds-success",
    bg: "--uswds-success-bg",
    min: 4.5,
  },
  {
    name: "info text on info background",
    fg: "--uswds-info",
    bg: "--uswds-info-bg",
    min: 4.5,
  },
  {
    name: "focus ring on soft action",
    fg: "--uswds-focus",
    bg: "--uswds-primary-lighter",
    min: 3,
  },
  {
    name: "focus ring on subtle surface",
    fg: "--uswds-focus",
    bg: "--uswds-base-lightest",
    min: 3,
  },
  {
    name: "link on subtle surface",
    fg: "--color-action",
    bg: "--color-surface-subtle",
    min: 4.5,
  },
  {
    name: "link on header surface",
    fg: "--color-action",
    bg: "--color-header-surface",
    min: 4.5,
  },
  {
    name: "soft action text",
    fg: "--color-action-soft-text",
    bg: "--color-action-soft",
    min: 4.5,
  },
  {
    name: "rail focus on navigation",
    fg: "--color-rail-focus",
    bg: "--color-nav-footer",
    min: 3,
  },
  {
    name: "current rail focus",
    fg: "--color-rail-current-focus",
    bg: "--color-nav-active",
    min: 3,
  },
] as const;

const ratioOf = (css: string, id: string, fg: string, bg: string) =>
  ratioFrom(parseThemeCss(css, id), id, fg, bg);

function ratioFrom(tokens: TokenMap, id: string, fg: string, bg: string) {
  for (const name of [fg, bg]) {
    const value = resolveToken(tokens, name);
    assert.ok(value !== null, `${id} does not define ${name}`);
    assert.ok(
      resolveHexColor(tokens, name) !== null,
      `${id}: ${name} is "${value}", not a six-digit or three-digit hex color`,
    );
  }
  return contrastRatio(
    resolveHexColor(tokens, fg)!,
    resolveHexColor(tokens, bg)!,
  )!;
}

test("every installed design is a theme file that defines every theme token", () => {
  assert.equal(
    new Set(THEME_TOKENS).size,
    THEME_TOKENS.length,
    "no token is listed twice",
  );
  assert.ok(DESIGN_SYSTEMS.some(({ id }) => id === DEFAULT_DESIGN_SYSTEM));
  for (const { id } of DESIGN_SYSTEMS)
    assert.equal(themeContractProblem(themeCss(id), id), null, `theme ${id}`);
});

test("THEME_TOKENS is the font, radius, raw color and --color-* list in portal/index.css", () => {
  const inIndex = [...defaults.keys()].filter((name) =>
    /^--(?:color-|uswds-|design-font-)|^--radius$/.test(name),
  );
  assert.deepEqual([...inIndex].sort(), [...THEME_TOKENS].sort());
});

test("a theme with a missing token fails with a message that names the token and the theme", () => {
  const token = "--color-focus";
  const broken = themeCss("qc-standard").replace(
    new RegExp(`^\\s*${token}:.*$`, "m"),
    "",
  );
  assert.deepEqual(missingThemeTokens(broken, "qc-standard"), [token]);
  const problem = themeContractProblem(broken, "qc-standard");
  assert.ok(
    problem?.includes(token) && problem.includes('"qc-standard"'),
    String(problem),
  );
  assert.deepEqual(missingThemeTokens("", "new-theme"), [...THEME_TOKENS]);
  assert.match(
    String(themeContractProblem("", "new-theme")),
    new RegExp(`"new-theme" does not define ${THEME_TOKENS.length} token`),
  );
});

test("the QC Standard theme file has the same values as the first-paint block in portal/index.css", () => {
  const theme = parseThemeCss(
    themeCss(DEFAULT_DESIGN_SYSTEM),
    DEFAULT_DESIGN_SYSTEM,
  );
  for (const token of THEME_TOKENS)
    assert.equal(
      resolveToken(theme, token),
      resolveToken(defaults, token),
      `${token} differs between qc-standard.css and index.css`,
    );
});

test("each theme passes WCAG 2.2 AA for text, action, navigation and focus pairs", () => {
  for (const { id } of DESIGN_SYSTEMS)
    for (const { name, fg, bg, min } of PAIRS) {
      const ratio = ratioOf(themeCss(id), id, fg, bg);
      const key = `${id}|${name}`;
      assert.ok(
        ratio >= min,
        `${key} is ${ratio}:1, below ${min}:1 (${fg} on ${bg})`,
      );
    }
});

const portalFiles = (pattern: RegExp) =>
  readdirSync("portal", { recursive: true, encoding: "utf8" })
    .map((path) => `portal/${path}`.replaceAll("\\", "/"))
    .filter(
      (path) =>
        pattern.test(path) &&
        !path.includes("node_modules/") &&
        !path.startsWith("portal/design-systems/") &&
        !path.endsWith(".d.ts"),
    );

test("every color token that portal CSS and TSX read through var() is in THEME_TOKENS", () => {
  const unknown: string[] = [];
  let reads = 0;
  for (const file of portalFiles(/\.(?:css|tsx?)$/))
    for (const m of stripComments(readFileSync(file, "utf8")).matchAll(
      /var\((--(?:color|uswds)-[\w-]+)/g,
    )) {
      reads++;
      if (!declared.has(m[1])) unknown.push(`${file}: ${m[1]}`);
    }
  assert.ok(reads > 0, "the scan found var() reads");
  assert.deepEqual(unknown, []);
});

test("every Tailwind color class name resolves to a token in THEME_TOKENS", () => {
  const inline = /@theme\s+inline\s*\{([^{}]*)\}/.exec(stripComments(indexCss));
  assert.ok(inline, "index.css has an @theme inline block");
  const names = [
    ...inline[1].matchAll(/--color-([\w-]+)\s*:\s*var\((--[\w-]+)\)/g),
  ];
  assert.ok(names.length > 0);
  const notInContract: string[] = [];
  for (const [, name, source] of names) {
    // Follow shadcn alias names (--primary) in :root until a theme token is reached.
    let current: string | undefined = source;
    for (let hop = 0; hop < 8 && current && !declared.has(current); hop++)
      current = /^var\(\s*(--[\w-]+)\s*\)$/.exec(
        defaults.get(current) ?? "",
      )?.[1];
    if (!current || !declared.has(current))
      notInContract.push(`${name} -> ${source}`);
  }
  assert.deepEqual(notInContract, []);
});

const completeTheme = (id: string, extra = "") =>
  `:root[data-design-system='${id}'] {\n${THEME_TOKENS.map((token) => `  ${token}: #fff;`).join("\n")}\n}\n${extra}`;

test("only a top-level block with exactly the theme selector counts", () => {
  const token = THEME_TOKENS[0];
  const open = ":root[data-design-system='x'] {\n";
  const tokens = THEME_TOKENS.map((t) => `  ${t}: #fff;`).join("\n");
  assert.equal(themeContractProblem(completeTheme("x"), "x"), null);
  assert.equal(
    themeContractProblem(completeTheme("x").replace(/'/g, '"'), "x"),
    null,
    "double quotes are accepted",
  );
  for (const [label, css] of [
    ["inside @media", `@media (min-width: 40em) {\n${open}${tokens}\n}}`],
    ["inside @supports", `@supports (color: red) {\n${open}${tokens}\n}}`],
    ["descendant selector", `${open.replace(" {", " body {")}${tokens}\n}`],
    ["compound selector", `${open.replace("']", "'].dark")}${tokens}\n}`],
  ] as const) {
    const problem = String(themeContractProblem(css, "x"));
    assert.ok(
      problem.includes(`"x" does not define ${THEME_TOKENS.length}`),
      `${label}: ${problem}`,
    );
    assert.ok(problem.includes(token), label);
  }
});

test("a rule nested inside the token block gets its own message", () => {
  const nested = completeTheme("x").replace(
    /\n\}\n$/,
    "\n  & a {\n    color: red;\n  }\n}\n",
  );
  const problem = String(themeContractProblem(nested, "x"));
  assert.match(problem, /"x" has a rule inside its token block/);
});

test("a token that does not resolve to a value fails and the message names it", () => {
  const typo = completeTheme("x").replace(
    "--color-text: #fff;",
    "--color-text: var(--nope);",
  );
  assert.match(
    String(themeContractProblem(typo, "x")),
    /"x" has 1 token\(s\) that do not resolve to a value: --color-text: var\(--nope\)/,
  );
  const loop = completeTheme("x")
    .replace("--color-text: #fff;", "--color-text: var(--color-surface);")
    .replace("--color-surface: #fff;", "--color-surface: var(--color-text);");
  assert.match(
    String(themeContractProblem(loop, "x")),
    /2 token\(s\) that do not resolve/,
  );
});

test("a contrast pair with a value that is not a hex color fails with that message", () => {
  const tokens = parseThemeCss(
    completeTheme("x").replace(
      "--color-text: #fff;",
      "--color-text: oklch(20% 0 0);",
    ),
    "x",
  );
  assert.throws(
    () => ratioFrom(tokens, "x", "--color-text", "--color-surface"),
    /--color-text is "oklch\(20% 0 0\)", not a six-digit or three-digit hex color/,
  );
  assert.throws(
    () => ratioFrom(tokens, "x", "--color-missing", "--color-surface"),
    /x does not define --color-missing/,
  );
});

test("every permitted agency accent passes every theme contrast pair without exceptions", () => {
  for (const { id } of DESIGN_SYSTEMS) {
    for (const accent of USWDS_ACCESSIBLE_ACCENTS) {
      const tokens = new Map(parseThemeCss(themeCss(id), id));
      for (const [token, value] of Object.entries(agencyAccentTokens(accent)))
        tokens.set(token, value);
      for (const { name, fg, bg, min } of PAIRS) {
        const ratio = ratioFrom(tokens, id, fg, bg);
        assert.ok(
          ratio >= min,
          `${id}|${accent}|${name}: ${ratio}:1 < ${min}:1`,
        );
      }
    }
  }
});

test("accent token generation refuses malformed colors", () => {
  for (const input of ["", "#fff", "red", "#gggggg", "#ffffff; color:red"])
    assert.deepEqual(agencyAccentTokens(input), {});
});
