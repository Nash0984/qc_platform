// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the chart colors: every chart color is a theme token that every installed design defines, every pair of line, bar, axis and text color against its background keeps its WCAG 2.2 AA ratio (4.5 for text, 3 for lines and bars) in each design, the check fails on a design whose line color is too light, and the chart parts name no color of their own.
 * @module chart_colors.test
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - reads portal style and source files only.
 * Access: none - test; no sign-in, no network.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contrastRatio } from "../shared/contrast.js";
import { DESIGN_SYSTEMS, THEME_TOKENS } from "../shared/design_systems.js";
import {
  parseThemeCss,
  resolveHexColor,
  type TokenMap,
} from "../shared/theme_css.js";
import {
  CHART_COLORS,
  type ChartColor,
} from "../portal/components/app/charts/chart_colors.js";

const themeCss = (id: string) =>
  readFileSync(`portal/design-systems/${id}.css`, "utf8");

const roles = Object.entries(CHART_COLORS) as [string, ChartColor][];

/** The roles whose pair misses its minimum in a theme, as `role: ratio below min`. */
function failing(tokens: TokenMap): string[] {
  const out: string[] = [];
  for (const [role, c] of roles) {
    if ("decorative" in c) continue;
    const fg = resolveHexColor(tokens, c.cssVar);
    const bg = resolveHexColor(tokens, c.against);
    assert.ok(
      fg && bg,
      `${role}: ${c.cssVar} or ${c.against} is not a hex color`,
    );
    const ratio = contrastRatio(fg, bg)!;
    if (ratio < c.min)
      out.push(`${role}: ${ratio.toFixed(2)} is below ${c.min}`);
  }
  return out;
}

test("every chart color is a theme token", () => {
  const declared = new Set<string>(THEME_TOKENS);
  for (const [role, c] of roles) {
    assert.ok(
      declared.has(c.cssVar),
      `${role}: ${c.cssVar} is not a theme token`,
    );
    if ("against" in c)
      assert.ok(
        declared.has(c.against),
        `${role}: ${c.against} is not a theme token`,
      );
  }
});

test("every installed design keeps line, bar, axis and text colors at WCAG 2.2 AA on the chart background", () => {
  assert.ok(DESIGN_SYSTEMS.length >= 2, "both designs are checked");
  for (const { id } of DESIGN_SYSTEMS)
    assert.deepEqual(failing(parseThemeCss(themeCss(id), id)), [], id);
});

test("the pairs have the WCAG minimums: 3 for lines, bars and axes, 4.5 for text", () => {
  const min = (role: keyof typeof CHART_COLORS) => {
    const c: ChartColor = CHART_COLORS[role];
    return "min" in c ? c.min : null;
  };
  assert.equal(min("series"), 3);
  assert.equal(min("axis"), 3);
  assert.equal(min("text"), 4.5);
  assert.equal(min("textMuted"), 4.5);
});

test("the check fails on a design whose line color is too light", () => {
  const css = themeCss("qc-standard").replace(
    /(--uswds-primary:\s*)#[0-9a-f]{6}/i,
    "$1#a9aeb1",
  );
  assert.notEqual(css, themeCss("qc-standard"));
  const found = failing(parseThemeCss(css, "qc-standard"));
  assert.ok(
    found.some((f) => f.startsWith("series:")),
    found.join("; "),
  );
});

/** The CSS named colors, as listed in CSS Color Module Level 4 section 6.1, with "transparent". */
const NAMED_COLORS =
  "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen transparent currentcolor".split(
    " ",
  );

/** Every literal color in code: a hex value, a color function, or a named color given to a color property (fill, stroke, color, background, border, outline). */
function literalColors(code: string): string[] {
  const text = code.replace(/\/\*[\s\S]*?\*\/|(?<![:'"`])\/\/.*$/gm, "");
  const found = [
    ...(text.match(/#[\da-f]{3,8}\b/gi) ?? []),
    ...(text.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi) ??
      []),
  ];
  const prop =
    /\b(?:fill|stroke|color|background(?:Color)?|border(?:[A-Z-]\w*)?|outline(?:Color)?)\b\s*[=:]\s*\{?\s*(['"`])([^'"`]*)\1/g;
  for (const m of text.matchAll(prop))
    for (const word of m[2].toLowerCase().split(/[^a-z]+/))
      if (NAMED_COLORS.includes(word)) found.push(word);
  return found;
}

test("the literal color check finds hex, functions and named colors, and passes tokens", () => {
  assert.deepEqual(literalColors('<rect fill="white" />'), ["white"]);
  assert.deepEqual(literalColors("style={{stroke: 'red'}}"), ["red"]);
  assert.deepEqual(literalColors("style={{background: '1px solid black'}}"), [
    "black",
  ]);
  assert.deepEqual(literalColors('const c = "#fff";'), ["#fff"]);
  assert.deepEqual(literalColors("x = rgb(0 0 0)"), ["rgb("]);
  assert.deepEqual(literalColors('fill="none"'), []);
  assert.deepEqual(literalColors("style={{fill: 'var(--color-action)'}}"), []);
  assert.deepEqual(
    literalColors("const label = 'Red flag in white paper';"),
    [],
  );
});

test("the chart parts name no color of their own", () => {
  for (const file of [
    "portal/components/app/charts/bar_chart.tsx",
    "portal/components/app/charts/rate_chart.tsx",
    "portal/components/app/charts/chart_frame.tsx",
    "portal/components/app/start/director_start.tsx",
  ]) {
    const code = readFileSync(file, "utf8");
    assert.doesNotMatch(code, /var\(--/, `${file} reads a token by name`);
    assert.deepEqual(literalColors(code), [], `${file} has a literal color`);
  }
});
