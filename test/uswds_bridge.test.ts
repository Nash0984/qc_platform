// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the USWDS bridge (portal/uswds_bridge.css): the classes the portal code uses are read from the code, each class that the installed USWDS 3 style sheet paints with a fixed color, a serif font, a radius or a focus ring has a bridge rule (the failure lists the classes), every class the bridge names exists in USWDS, the bridge holds no color value and reads only tokens that every theme defines, index.css loads it into the components layer, and the text, link and ring colors of the bridged parts keep their WCAG 2.2 contrast in each installed theme.
 * @module uswds_bridge.test
 * @see docs/DESIGN_TOKENS.md
 * @see https://www.w3.org/TR/WCAG22/#contrast-minimum
 * @remarks
 * Data handled: none - reads portal style and source files only.
 * Access: none - test; no sign-in, no network.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { uswdsClassesUsed } from "../scripts/check_portal_ui.js";
import { contrastRatio } from "../shared/contrast.js";
import { DESIGN_SYSTEMS, THEME_TOKENS } from "../shared/design_systems.js";
import {
  parseThemeCss,
  readDeclarations,
  readRules,
  resolveHexColor,
  splitSelectors,
  stripComments,
  type TokenMap,
} from "../shared/theme_css.js";

const BRIDGE_FILE = "portal/uswds_bridge.css";
const indexCss = readFileSync("portal/index.css", "utf8");
const bridgeCss = readFileSync(BRIDGE_FILE, "utf8");
const themeCss = (id: string) =>
  readFileSync(`portal/design-systems/${id}.css`, "utf8");

/** Full upstream CSS remains the independent reference for the selective build and theme bridge. */
const uswdsSpecifier = "@uswds/uswds/css/uswds.min.css";
const uswdsFile = createRequire(resolve("portal/package.json")).resolve(
  uswdsSpecifier,
);
const uswdsRoot = uswdsFile.replace(/\/dist\/css\/[^/]+$/, "");
const uswdsVersion = (
  JSON.parse(readFileSync(`${uswdsRoot}/package.json`, "utf8")) as {
    version: string;
  }
).version;
const uswdsRules = readRules(stripComments(readFileSync(uswdsFile, "utf8")))
  .filter((rule) => !rule.prelude.startsWith("@"))
  // Forced-colors and print rules use system colors on purpose.
  .filter((rule) => !rule.parents.some((p) => /forced-colors|print/.test(p)));
const bridgeRules = readRules(stripComments(bridgeCss)).filter(
  (rule) => !rule.prelude.startsWith("@"),
);

test("selective USWDS compilation retains every used class and upstream state selector", () => {
  const portalRequire = createRequire(resolve("portal/package.json"));
  const sass = portalRequire("sass") as {
    compile: (
      path: string,
      options: { loadPaths: string[] },
    ) => { css: string };
  };
  const compiled = stripComments(
    sass.compile("portal/uswds.scss", {
      loadPaths: [join(dirname(dirname(uswdsFile)), "..", "packages")],
    }).css,
  );
  const rules = readRules(compiled).filter((r) => !r.prelude.startsWith("@"));
  const classes = new Set(
    rules.flatMap((r) =>
      [...r.prelude.matchAll(/\.([\w-]+)/g)].map((match) => match[1]),
    ),
  );
  const used = classesInUse().classes;
  assert.deepEqual(
    [...used].filter((n) => uswdsClassNames.has(n) && !classes.has(n)),
    [],
    "Every styled class used by the portal is compiled, including dynamic alert variants",
  );
  const normalize = (s: string) =>
    s.replace(/\s+/g, "").replace(/\*(?=:)/g, "");
  const selectors = new Set(
    rules.flatMap((r) => splitSelectors(r.prelude).map(normalize)),
  );
  // Include print/forced-color rules, not only the ordinary paint rules above.
  const missing = readRules(stripComments(readFileSync(uswdsFile, "utf8")))
    .filter((r) => !r.prelude.startsWith("@"))
    .flatMap((r) => splitSelectors(r.prelude))
    .filter((s) => {
      const names = everyClass(s);
      return (
        names.length > 0 &&
        names.every((n) => used.has(n)) &&
        // Vendor-only selectors are supplied by Vite's target-aware CSS build.
        !/::?-(?:webkit|moz|ms)-/.test(s) &&
        !selectors.has(normalize(s))
      );
    });
  assert.deepEqual(
    missing,
    [],
    "Used controls retain all upstream state selectors",
  );
  assert.match(compiled, /@layer theme, base, components, utilities;/);
  assert.equal(
    (compiled.match(/@font-face/g) ?? []).length,
    (readFileSync(uswdsFile, "utf8").match(/@font-face/g) ?? []).length,
    "Shared package dependencies must not duplicate font declarations",
  );
  for (const name of [
    "margin-top-0",
    "margin-top-05",
    "margin-bottom-3",
    "margin-y-0",
    "margin-0",
    "text-base-dark",
    "text-normal",
    "maxw-tablet",
  ])
    assert.ok(
      classes.has(name),
      `Shared form/prose utility ${name} is retained`,
    );
  assert.doesNotMatch(compiled, /\.usa-banner\b|\.padding-top-1\b/);
});

const CLASS = /\.(usa-[\w-]+)/g;
/** The classes a selector names, not counting those inside :not(), :is(), :where() and :has(). */
const selectorClasses = (selector: string) =>
  [
    ...selector
      .replace(/:(?:not|is|where|has)\((?:[^()]|\([^()]*\))*\)/g, "")
      .matchAll(CLASS),
  ].map((m) => m[1]);
/** Every class a selector names, including those inside :not() and friends. */
const everyClass = (selector: string) =>
  [...selector.matchAll(CLASS)].map((m) => m[1]);

const uswdsClassNames = new Set(
  uswdsRules.flatMap((rule) =>
    splitSelectors(rule.prelude).flatMap(everyClass),
  ),
);

/** Class names in the USWDS markup templates and scripts. USWDS names some parts in its markup that its style sheet never styles (usa-pagination__page-no), and those are valid in the portal. */
const uswdsMarkupClasses = new Set(
  readdirSync(join(uswdsRoot, "packages"), {
    recursive: true,
    encoding: "utf8",
  })
    .filter((path) => /\.(?:twig|html|js|json)$/.test(path))
    .flatMap((path) => {
      const text = readFileSync(join(uswdsRoot, "packages", path), "utf8");
      return [...text.matchAll(/(?<![\w-])usa-[a-z0-9_-]+/g)].map((m) => m[0]);
    }),
);

/** The classes the portal code uses, and every USWDS class that starts with a name front the code completes at run time (`usa-alert--${tone}`). */
function classesInUse() {
  const found = uswdsClassesUsed(".");
  const classes = new Set(found.classes.keys());
  for (const prefix of found.prefixes.keys())
    for (const name of uswdsClassNames)
      if (name.startsWith(prefix)) classes.add(name);
  return { found, classes };
}

const PAINT_PROPERTY =
  /^(?:color|background(?:-color)?|border(?:-(?!radius)[a-z]+)*|outline(?:-color)?|box-shadow|fill|stroke|-webkit-text-fill-color)$/;
const COLOR_LITERAL = /#[\da-f]{3,8}\b|rgba?\(/i;
const lengthOf = (value: string) =>
  /^(\d*\.?\d+)(rem|px)$/.exec(value)?.[0] ?? null;

const STATES: [string, RegExp][] = [
  ["hover", /:hover/],
  ["active", /:active/],
  ["focus", /:focus/],
  ["visited", /:visited/],
  ["disabled", /:disabled|\[aria-disabled|\[disabled/],
  ["checked", /:checked/],
  ["first-child", /:first-child/],
  ["last-child", /:last-child/],
];
/** The states a selector is for. A :where(), :not() or :has() part is left out, as it only narrows the target. */
const statesOf = (selector: string) => {
  if (/:has\([^]*?disabled/.test(selector)) return ["disabled"];
  const own = selector.replace(
    /:(?:not|where|has)\((?:[^()]|\([^()]*\))*\)/g,
    "",
  );
  const states = STATES.filter(([, re]) => re.test(own)).map(([name]) => name);
  // A disabled part keeps its disabled look under hover, pressed and focus, so those are one state.
  return states.includes("disabled") ? ["disabled"] : states;
};

/**
 * What the installed USWDS style sheet paints, as keys: `usa-link` for a class, and `usa-link|visited` for a class in
 * one state, each with the first rule that shows it. A rule counts when every class in its selector is one the portal
 * uses (a rule for the site banner or the side menu is left out), and it belongs to the last class of its selector.
 * A rule paints when it declares a fixed color on a color, background, border, outline or shadow, a serif font, a
 * corner radius that is neither zero nor a pill, or a USWDS font name in a rule that a lone class rule cannot cover
 * (the portal sets the body font on usa-* classes with one class selector, which a USWDS rule of more weight beats).
 * The states are hover, active, focus, visited, disabled, checked, first child and last child. A focus outline on the
 * element itself is left out: portal/index.css colors it for every focusable element (asserted below).
 */
function paintedClasses(known: ReadonlySet<string>) {
  const painted = new Map<string, string>();
  const add = (key: string, why: string) => {
    if (!painted.has(key)) painted.set(key, why);
  };
  for (const rule of uswdsRules)
    for (const selector of splitSelectors(rule.prelude)) {
      const all = everyClass(selector);
      if (all.length === 0 || !all.every((name) => known.has(name))) continue;
      const last = selectorClasses(selector).at(-1);
      if (!last) continue;
      const lone = /^\.usa-[\w-]+$/.test(selector);
      for (const [property, value] of readDeclarations(rule.body)) {
        const radius =
          /(?:^|-)radius$/.test(property) &&
          lengthOf(value) !== null &&
          parseFloat(value) > 0 &&
          parseFloat(value) < 50;
        const color =
          PAINT_PROPERTY.test(property) &&
          COLOR_LITERAL.test(value) &&
          value !== "transparent";
        const font =
          property === "font-family" &&
          (value.includes("Merriweather") || !lone);
        if (!(color || radius || font)) continue;
        const why = `${selector} { ${property}: ${value} }`;
        add(last, why);
        const plainFocusRing =
          property.startsWith("outline") && !selector.includes("::");
        for (const state of statesOf(selector))
          if (!(state === "focus" && plainFocusRing))
            add(`${last}|${state}`, why);
      }
    }
  return painted;
}

/** The classes, and each class in each state, that a bridge selector names. */
const bridgeClasses = (css: string) => {
  const found = new Set<string>();
  for (const rule of readRules(stripComments(css)))
    if (!rule.prelude.startsWith("@"))
      for (const selector of splitSelectors(rule.prelude))
        for (const name of everyClass(selector)) {
          found.add(name);
          for (const state of statesOf(selector)) found.add(`${name}|${state}`);
        }
  return found;
};
const uncoveredClasses = (css: string) => {
  const painted = paintedClasses(classesInUse().classes);
  const named = bridgeClasses(css);
  return [...painted]
    .filter(([key]) => !named.has(key))
    .map(([key, why]) => `${key}  (USWDS: ${why})`);
};

test("the portal code uses USWDS classes, and the classes are read from the code", () => {
  const { found, classes } = classesInUse();
  assert.match(uswdsVersion, /^3\./, `USWDS ${uswdsVersion} is version 3`);
  assert.ok(found.classes.size > 50, `${found.classes.size} classes found`);
  for (const name of ["usa-button", "usa-alert", "usa-tag", "usa-table"])
    assert.ok(classes.has(name), `${name} is in use`);
  assert.ok(
    classes.has("usa-alert--success") && classes.has("usa-alert--error"),
    "a name front built at run time (usa-alert--${tone}) lists every USWDS alert state",
  );
  const unknown = [...found.classes.keys()].filter(
    (name) => !uswdsClassNames.has(name) && !uswdsMarkupClasses.has(name),
  );
  assert.deepEqual(
    unknown,
    [],
    `a class in the portal code that USWDS ${uswdsVersion} neither styles nor names in its markup`,
  );
});

test("every USWDS class and state the portal uses that USWDS paints has a bridge rule", () => {
  assert.ok(
    paintedClasses(classesInUse().classes).size > 20,
    "the painted classes were found",
  );
  assert.deepEqual(
    uncoveredClasses(bridgeCss),
    [],
    `Add a rule to ${BRIDGE_FILE} for each class below, with theme tokens in place of the USWDS color`,
  );
});

test("a bridge without the rules for one class is reported with that class", () => {
  const without = readRules(stripComments(bridgeCss))
    .filter(
      (rule) =>
        !rule.prelude.startsWith("@") && !/usa-tag\b/.test(rule.prelude),
    )
    .map((rule) => `${rule.prelude} {${rule.body}}`)
    .join("\n");
  const missing = uncoveredClasses(without);
  assert.equal(missing.length > 0, true);
  assert.ok(
    missing.every((line) =>
      /^usa-(?:tag|collection__meta-item)\b/.test(line),
    ) && missing.some((line) => line.startsWith("usa-tag")),
    missing.join("\n"),
  );
});

test("the bridge names only classes that USWDS defines", () => {
  const unknown = [...bridgeClasses(bridgeCss)]
    .filter((key) => !key.includes("|"))
    .filter((name) => !uswdsClassNames.has(name));
  assert.deepEqual(unknown, []);
});

test("the bridge holds no color value and reads only tokens that every theme defines", () => {
  const locals = new Set(
    bridgeRules
      .filter((rule) => rule.prelude === ":root")
      .flatMap((rule) => readDeclarations(rule.body))
      .map(([name]) => name),
  );
  assert.ok(
    locals.size > 0 && [...locals].every((n) => n.startsWith("--bridge-")),
  );
  const allowed = new Set<string>([...THEME_TOKENS, ...locals]);
  const bad: string[] = [];
  for (const rule of bridgeRules)
    for (const [property, value] of readDeclarations(rule.body)) {
      if (
        !property.startsWith("--") &&
        /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i.test(
          value,
        )
      )
        bad.push(
          `${rule.prelude} { ${property}: ${value} } holds a color value`,
        );
      for (const m of value.matchAll(/var\((--[\w-]+)/g))
        if (!allowed.has(m[1]))
          bad.push(
            `${rule.prelude} { ${property} } reads ${m[1]}, not a theme token`,
          );
      // A color word such as white or red: take out tokens and keywords, then look at what is left.
      if (PAINT_PROPERTY.test(property)) {
        const rest = value
          .replace(/var\([^)]*\)/g, "")
          .replace(/color-mix\((?:[^()]|\([^()]*\))*\)/g, "")
          .replace(
            /\b(?:inset|solid|none|transparent|inherit|currentcolor|initial|unset|0|[\d.]+(?:rem|px|em|%))\b/gi,
            "",
          )
          .replace(/[\s,]+/g, "");
        if (rest)
          bad.push(`${rule.prelude} { ${property}: ${value} } holds "${rest}"`);
      }
    }
  assert.deepEqual(bad, []);
});

test("portal/index.css loads the bridge into the components layer, above USWDS and below Tailwind utilities", () => {
  const css = stripComments(indexCss);
  assert.match(
    css,
    /@import ["']\.\/uswds_bridge\.css["'] layer\(components\);/,
  );
  const order = /@layer\s+([\w\s,-]+);/
    .exec(css)?.[1]
    .split(",")
    .map((name) => name.trim());
  assert.ok(order);
  assert.ok(
    order.indexOf("base") < order.indexOf("components") &&
      order.indexOf("components") < order.indexOf("utilities"),
    `layer order is ${order.join(", ")}`,
  );
  // USWDS focus outlines on the element itself are colored here, not in the bridge.
  assert.match(
    css,
    /html\s+body\s+:is\([^)]*\):focus\s*\{\s*outline-color:\s*var\(--color-focus\)/,
  );
  const main = readFileSync("portal/main.tsx", "utf8");
  assert.match(
    main,
    /import ["']\.\/uswds\.scss["'];[\s\S]*import ["']\.\/index\.css["'];/,
  );
  assert.match(readFileSync("portal/uswds.scss", "utf8"), /@layer base\s*\{/);
});

/** A color value of the bridge as #rrggbb in one theme: var() of a theme token, of a --bridge- property, or color-mix(in srgb, a p%, b). Returns null for transparent and anything else. */
function colorOf(
  expression: string,
  tokens: TokenMap,
  locals: ReadonlyMap<string, string>,
): string | null {
  const text = expression.trim();
  const reference = /^var\((--[\w-]+)\)$/.exec(text);
  if (reference) {
    const local = locals.get(reference[1]);
    return local !== undefined
      ? colorOf(local, tokens, locals)
      : resolveHexColor(tokens, reference[1]);
  }
  const mix = /^color-mix\(\s*in srgb,\s*(.+?)\s+(\d+)%\s*,\s*(.+)\)$/.exec(
    text,
  );
  if (!mix) return null;
  const a = colorOf(mix[1], tokens, locals);
  const b = colorOf(mix[3], tokens, locals);
  if (!a || !b) return null;
  const share = Number(mix[2]) / 100;
  const channel = (hex: string, at: number) =>
    parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(a, at) * share + channel(b, at) * (1 - share))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const localProperties = new Map(
  bridgeRules
    .filter((rule) => rule.prelude === ":root")
    .flatMap((rule) => readDeclarations(rule.body)),
);

/** Text pairs: a bridge rule that sets both a text color and a background, checked at 4.5:1 (WCAG 2.2 1.4.3). A disabled part is exempt (1.4.3 excludes inactive components). */
const ownPairs = bridgeRules.flatMap((rule) =>
  splitSelectors(rule.prelude).flatMap((selector) => {
    if (/:disabled|aria-disabled/.test(selector)) return [];
    const decls = new Map(readDeclarations(rule.body));
    const fg = decls.get("color");
    const bg = decls.get("background-color") ?? decls.get("background");
    return fg && bg ? [{ selector, fg, bg }] : [];
  }),
);

/**
 * Pairs across rules, as var() or color-mix() text so the check reads the same expressions as the bridge. Text on the
 * page, on the subtle page color and on each state background (4.5:1, WCAG 2.2 1.4.3), and the lines, rings and bars
 * that mark a part or its state against the page (3:1, WCAG 2.2 1.4.11).
 */
const BACKGROUNDS = [
  "var(--color-surface)",
  "var(--color-surface-subtle)",
  "var(--color-info-bg)",
  "var(--color-warning-bg)",
  "var(--color-error-bg)",
  "var(--color-success-bg)",
];
const TEXT_ON_ANY_BACKGROUND = [
  ["link", "var(--color-action)"],
  ["link, hover", "var(--color-action-hover)"],
  ["link, pressed", "var(--uswds-primary-darker)"],
  ["link, visited", "var(--color-link-visited)"],
  ["hint and input affix", "var(--color-text-muted)"],
  ["error message", "var(--color-error)"],
] as const;
const NON_TEXT_ON_PAGE = [
  ["outline button ring", "var(--color-action)"],
  ["input edge", "var(--color-border-input)"],
  ["invalid input edge", "var(--color-error)"],
  ["alert bar, info", "var(--color-info)"],
  ["alert bar, warning", "var(--color-warning)"],
  ["alert bar, error", "var(--color-error)"],
  ["alert bar, success", "var(--color-success)"],
  ["radio ring", "var(--color-text)"],
  ["radio tile, chosen", "var(--color-action)"],
  ["table lines", "var(--color-text)"],
  ["step bar, unfinished", "var(--bridge-neutral)"],
] as const;

for (const { id } of DESIGN_SYSTEMS)
  test(`the bridged parts keep their text, link and ring contrast in the ${id} theme`, () => {
    const tokens = parseThemeCss(themeCss(id), id);
    const ratio = (fg: string, bg: string, what: string) => {
      const a = colorOf(fg, tokens, localProperties);
      const b = colorOf(bg, tokens, localProperties);
      assert.ok(a && b, `${id}: ${what}: ${fg} on ${bg} is not a color`);
      return contrastRatio(a, b)!;
    };
    const failing: string[] = [];
    let checked = 0;
    for (const { selector, fg, bg } of ownPairs) {
      checked++;
      const r = ratio(fg, bg, selector);
      if (r < 4.5)
        failing.push(
          `${selector}: ${fg} on ${bg} is ${r.toFixed(2)}:1, below 4.5:1`,
        );
    }
    for (const [what, fg] of TEXT_ON_ANY_BACKGROUND)
      for (const bg of BACKGROUNDS) {
        checked++;
        const r = ratio(fg, bg, what);
        if (r < 4.5)
          failing.push(
            `${what}: ${fg} on ${bg} is ${r.toFixed(2)}:1, below 4.5:1`,
          );
      }
    for (const [what, fg] of NON_TEXT_ON_PAGE) {
      checked++;
      const r = ratio(fg, "var(--color-surface)", what);
      if (r < 3)
        failing.push(
          `${what}: ${fg} on the page is ${r.toFixed(2)}:1, below 3:1`,
        );
    }
    assert.ok(ownPairs.length > 10, `${ownPairs.length} same-rule pairs found`);
    assert.ok(checked > 60, `${checked} pairs checked`);
    assert.deepEqual(failing, []);
  });
