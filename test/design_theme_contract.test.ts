// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the theme contract: every installed design is a theme file that defines every token in THEME_TOKENS, THEME_TOKENS matches the tokens in portal/index.css, the QC Standard theme file equals the first-paint values in index.css, text, link, action, focus and muted colors pass WCAG 2.2 AA in each theme (known gaps are listed and may only shrink), each agency accent color keeps link and action text at 4.5:1 on each theme (known gaps listed and may only shrink), a theme with a missing or unresolved token, a nested rule or a block outside the top level fails with a message that names it, and nothing in the portal uses a token that is not in THEME_TOKENS.
 * @module design_theme_contract.test
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - reads portal style and source files only.
 * Access: none - test; no sign-in, no network.
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';
import {USWDS_ACCESSIBLE_ACCENTS} from '../server/config.js';
import {contrastRatio} from '../shared/contrast.js';
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
  THEME_TOKENS,
} from '../shared/design_systems.js';
import {
  missingThemeTokens,
  parseThemeCss,
  parseTokenBlocks,
  type TokenMap,
  resolveHexColor,
  resolveToken,
  stripComments,
  themeContractProblem,
} from '../shared/theme_css.js';

const themeCss = (id: string) =>
  readFileSync(`portal/design-systems/${id}.css`, 'utf8');
const indexCss = readFileSync('portal/index.css', 'utf8');
const defaults = parseTokenBlocks(indexCss, ':root', ['@layer base']);
const declared = new Set<string>(THEME_TOKENS);

/** A foreground and background token, and the WCAG 2.2 minimum ratio for the pair (1.4.3 text 4.5, 1.4.11 non-text 3). */
const PAIRS = [
  {
    name: 'text on background',
    fg: '--color-text',
    bg: '--color-surface',
    min: 4.5,
  },
  {
    name: 'muted text on background',
    fg: '--color-text-muted',
    bg: '--color-surface',
    min: 4.5,
  },
  {
    name: 'muted text on subtle surface',
    fg: '--color-text-muted',
    bg: '--color-surface-subtle',
    min: 4.5,
  },
  {
    name: 'link on background',
    fg: '--color-action',
    bg: '--color-surface',
    min: 4.5,
  },
  {
    name: 'text on primary action',
    fg: '--color-action-on',
    bg: '--color-action',
    min: 4.5,
  },
  {
    name: 'text on primary action, hover',
    fg: '--color-action-on',
    bg: '--color-action-hover',
    min: 4.5,
  },
  {
    name: 'focus ring on background',
    fg: '--color-focus',
    bg: '--color-surface',
    min: 3,
  },
  {
    name: 'link on surface, raw values',
    fg: '--uswds-primary',
    bg: '--uswds-white',
    min: 4.5,
  },
  {
    name: 'text on primary, raw values',
    fg: '--uswds-white',
    bg: '--uswds-primary',
    min: 4.5,
  },
  {
    name: 'text on navigation',
    fg: '--uswds-white',
    bg: '--color-nav-footer',
    min: 4.5,
  },
  {
    name: 'dark text on light action',
    fg: '--uswds-primary-darker',
    bg: '--uswds-primary-lighter',
    min: 4.5,
  },
  {
    name: 'muted navigation text',
    fg: '--color-nav-muted',
    bg: '--color-nav-footer',
    min: 4.5,
  },
  {
    name: 'navigation hover text',
    fg: '--color-nav-hover-text',
    bg: '--color-nav-hover',
    min: 4.5,
  },
  {
    name: 'navigation active text',
    fg: '--color-nav-active-text',
    bg: '--color-nav-active',
    min: 4.5,
  },
  {
    name: 'navigation count text',
    fg: '--color-nav-count-text',
    bg: '--color-nav-count',
    min: 4.5,
  },
  {
    name: 'featured heading text',
    fg: '--color-featured-text',
    bg: '--color-featured-surface',
    min: 4.5,
  },
  {
    name: 'page header text',
    fg: '--color-header-text',
    bg: '--color-header-surface',
    min: 4.5,
  },
  {
    name: 'error text on error background',
    fg: '--uswds-error',
    bg: '--uswds-error-bg',
    min: 4.5,
  },
  {
    name: 'warning text on warning background',
    fg: '--uswds-warning',
    bg: '--uswds-warning-bg',
    min: 4.5,
  },
  {
    name: 'success text on success background',
    fg: '--uswds-success',
    bg: '--uswds-success-bg',
    min: 4.5,
  },
  {
    name: 'info text on info background',
    fg: '--uswds-info',
    bg: '--uswds-info-bg',
    min: 4.5,
  },
  {
    name: 'focus ring on soft action',
    fg: '--uswds-focus',
    bg: '--uswds-primary-lighter',
    min: 3,
  },
  {
    name: 'focus ring on subtle surface',
    fg: '--uswds-focus',
    bg: '--uswds-base-lightest',
    min: 3,
  },
] as const;

/**
 * Pairs that fail today, as `theme|pair name`, with the ratio measured on 2026-11-30. A theme's colors are not changed
 * here. This list may only shrink: a pair that passes is removed (the test fails until it is), and a new theme or
 * change may not add one.
 */
const KNOWN_GAPS: Record<string, number> = {};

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

test('every installed design is a theme file that defines every theme token', () => {
  assert.equal(
    new Set(THEME_TOKENS).size,
    THEME_TOKENS.length,
    'no token is listed twice',
  );
  assert.ok(DESIGN_SYSTEMS.some(({id}) => id === DEFAULT_DESIGN_SYSTEM));
  for (const {id} of DESIGN_SYSTEMS)
    assert.equal(themeContractProblem(themeCss(id), id), null, `theme ${id}`);
});

test('THEME_TOKENS is the font, radius, raw color and --color-* list in portal/index.css', () => {
  const inIndex = [...defaults.keys()].filter(name =>
    /^--(?:color-|uswds-|design-font-)|^--radius$/.test(name),
  );
  assert.deepEqual([...inIndex].sort(), [...THEME_TOKENS].sort());
});

test('a theme with a missing token fails with a message that names the token and the theme', () => {
  const token = '--color-focus';
  const broken = themeCss('qc-standard').replace(
    new RegExp(`^\\s*${token}:.*$`, 'm'),
    '',
  );
  assert.deepEqual(missingThemeTokens(broken, 'qc-standard'), [token]);
  const problem = themeContractProblem(broken, 'qc-standard');
  assert.ok(
    problem?.includes(token) && problem.includes('"qc-standard"'),
    String(problem),
  );
  assert.deepEqual(missingThemeTokens('', 'new-theme'), [...THEME_TOKENS]);
  assert.match(
    String(themeContractProblem('', 'new-theme')),
    new RegExp(`"new-theme" does not define ${THEME_TOKENS.length} token`),
  );
});

test('the QC Standard theme file has the same values as the first-paint block in portal/index.css', () => {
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

test('each theme passes WCAG 2.2 AA for its text, link, action, focus and muted pairs, except the known gaps', () => {
  const failing: string[] = [];
  for (const {id} of DESIGN_SYSTEMS)
    for (const {name, fg, bg, min} of PAIRS) {
      const ratio = ratioOf(themeCss(id), id, fg, bg);
      const key = `${id}|${name}`;
      if (ratio < min) {
        failing.push(key);
        assert.ok(
          key in KNOWN_GAPS,
          `${key} is ${ratio.toFixed(2)}:1, below ${min}:1 (${fg} on ${bg})`,
        );
        assert.ok(
          ratio <= KNOWN_GAPS[key],
          `${key} was recorded at ${KNOWN_GAPS[key]}:1 and is now ${ratio.toFixed(2)}:1`,
        );
      }
    }
  for (const key of Object.keys(KNOWN_GAPS))
    assert.ok(
      failing.includes(key),
      `${key} now passes: remove it from KNOWN_GAPS`,
    );
});

const portalFiles = (pattern: RegExp) =>
  readdirSync('portal', {recursive: true, encoding: 'utf8'})
    .map(path => `portal/${path}`.replaceAll('\\', '/'))
    .filter(
      path =>
        pattern.test(path) &&
        !path.includes('node_modules/') &&
        !path.startsWith('portal/design-systems/') &&
        !path.endsWith('.d.ts'),
    );

test('every color token that portal CSS and TSX read through var() is in THEME_TOKENS', () => {
  const unknown: string[] = [];
  let reads = 0;
  for (const file of portalFiles(/\.(?:css|tsx?)$/))
    for (const m of stripComments(readFileSync(file, 'utf8')).matchAll(
      /var\((--(?:color|uswds)-[\w-]+)/g,
    )) {
      reads++;
      if (!declared.has(m[1])) unknown.push(`${file}: ${m[1]}`);
    }
  assert.ok(reads > 0, 'the scan found var() reads');
  assert.deepEqual(unknown, []);
});

test('every Tailwind color class name resolves to a token in THEME_TOKENS', () => {
  const inline = /@theme\s+inline\s*\{([^{}]*)\}/.exec(stripComments(indexCss));
  assert.ok(inline, 'index.css has an @theme inline block');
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
        defaults.get(current) ?? '',
      )?.[1];
    if (!current || !declared.has(current))
      notInContract.push(`${name} -> ${source}`);
  }
  assert.deepEqual(notInContract, []);
});

const completeTheme = (id: string, extra = '') =>
  `:root[data-design-system='${id}'] {\n${THEME_TOKENS.map(token => `  ${token}: #fff;`).join('\n')}\n}\n${extra}`;

test('only a top-level block with exactly the theme selector counts', () => {
  const token = THEME_TOKENS[0];
  const open = ":root[data-design-system='x'] {\n";
  const tokens = THEME_TOKENS.map(t => `  ${t}: #fff;`).join('\n');
  assert.equal(themeContractProblem(completeTheme('x'), 'x'), null);
  assert.equal(
    themeContractProblem(completeTheme('x').replace(/'/g, '"'), 'x'),
    null,
    'double quotes are accepted',
  );
  for (const [label, css] of [
    ['inside @media', `@media (min-width: 40em) {\n${open}${tokens}\n}}`],
    ['inside @supports', `@supports (color: red) {\n${open}${tokens}\n}}`],
    ['descendant selector', `${open.replace(' {', ' body {')}${tokens}\n}`],
    ['compound selector', `${open.replace("']", "'].dark")}${tokens}\n}`],
  ] as const) {
    const problem = String(themeContractProblem(css, 'x'));
    assert.ok(
      problem.includes(`"x" does not define ${THEME_TOKENS.length}`),
      `${label}: ${problem}`,
    );
    assert.ok(problem.includes(token), label);
  }
});

test('a rule nested inside the token block gets its own message', () => {
  const nested = completeTheme('x').replace(
    /\n\}\n$/,
    '\n  & a {\n    color: red;\n  }\n}\n',
  );
  const problem = String(themeContractProblem(nested, 'x'));
  assert.match(problem, /"x" has a rule inside its token block/);
});

test('a token that does not resolve to a value fails and the message names it', () => {
  const typo = completeTheme('x').replace(
    '--color-text: #fff;',
    '--color-text: var(--nope);',
  );
  assert.match(
    String(themeContractProblem(typo, 'x')),
    /"x" has 1 token\(s\) that do not resolve to a value: --color-text: var\(--nope\)/,
  );
  const loop = completeTheme('x')
    .replace('--color-text: #fff;', '--color-text: var(--color-surface);')
    .replace('--color-surface: #fff;', '--color-surface: var(--color-text);');
  assert.match(
    String(themeContractProblem(loop, 'x')),
    /2 token\(s\) that do not resolve/,
  );
});

test('a contrast pair with a value that is not a hex color fails with that message', () => {
  const tokens = parseThemeCss(
    completeTheme('x').replace(
      '--color-text: #fff;',
      '--color-text: oklch(20% 0 0);',
    ),
    'x',
  );
  assert.throws(
    () => ratioFrom(tokens, 'x', '--color-text', '--color-surface'),
    /--color-text is "oklch\(20% 0 0\)", not a six-digit or three-digit hex color/,
  );
  assert.throws(
    () => ratioFrom(tokens, 'x', '--color-missing', '--color-surface'),
    /x does not define --color-missing/,
  );
});

/**
 * Agency accent colors (USWDS_ACCESSIBLE_ACCENTS, which server/config.ts checks only against white) on each theme, as
 * `theme|accent|pair`, with the ratio measured on 2026-11-30. applyAgencyAccent sets the accent as the action color, so
 * a link shows the accent on the theme surface and action-on text shows on the accent. Colors and the accent list are
 * not changed here; a later step fixes them. This list may only shrink.
 */
const KNOWN_ACCENT_GAPS: Record<string, number> = {
  'harbor|#0076d6|link on surface': 4.22,
  'harbor|#0076d6|action-on on accent': 4.22,
  'harbor|#0081a1|link on surface': 4.14,
  'harbor|#0081a1|action-on on accent': 4.14,
  'harbor|#008480|link on surface': 4.18,
  'harbor|#008480|action-on on accent': 4.18,
  'harbor|#008659|link on surface': 4.23,
  'harbor|#008659|action-on on accent': 4.23,
  'harbor|#008817|link on surface': 4.25,
  'harbor|#008817|action-on on accent': 4.25,
  'harbor|#0d7ea2|link on surface': 4.26,
  'harbor|#0d7ea2|action-on on accent': 4.26,
  'harbor|#168092|link on surface': 4.25,
  'harbor|#168092|action-on on accent': 4.25,
  'harbor|#2378c3|link on surface': 4.24,
  'harbor|#2378c3|action-on on accent': 4.24,
  'harbor|#2672de|link on surface': 4.24,
  'harbor|#2672de|action-on on accent': 4.24,
  'harbor|#2e8367|link on surface': 4.23,
  'harbor|#2e8367|action-on on accent': 4.23,
  'harbor|#3a7d95|link on surface': 4.24,
  'harbor|#3a7d95|action-on on accent': 4.24,
  'harbor|#40807e|link on surface': 4.18,
  'harbor|#40807e|action-on on accent': 4.18,
  'harbor|#4866ff|link on surface': 4.17,
  'harbor|#4866ff|action-on on accent': 4.17,
  'harbor|#496fd8|link on surface': 4.23,
  'harbor|#496fd8|action-on on accent': 4.23,
  'harbor|#4a77b4|link on surface': 4.2,
  'harbor|#4a77b4|action-on on accent': 4.2,
  'harbor|#4d8055|link on surface': 4.25,
  'harbor|#4d8055|action-on on accent': 4.25,
  'harbor|#538200|link on surface': 4.22,
  'harbor|#538200|action-on on accent': 4.22,
  'harbor|#607f35|link on surface': 4.2,
  'harbor|#607f35|action-on on accent': 4.2,
  'harbor|#656bd7|link on surface': 4.15,
  'harbor|#656bd7|action-on on accent': 4.15,
  'harbor|#676cc8|link on surface': 4.23,
  'harbor|#676cc8|action-on on accent': 4.23,
  'harbor|#6a7d00|link on surface': 4.24,
  'harbor|#6a7d00|action-on on accent': 4.24,
  'harbor|#6f7a41|link on surface': 4.25,
  'harbor|#6f7a41|action-on on accent': 4.25,
  'harbor|#71767a|link on surface': 4.21,
  'harbor|#71767a|action-on on accent': 4.21,
  'harbor|#745fe9|link on surface': 4.23,
  'harbor|#745fe9|action-on on accent': 4.23,
  'harbor|#757575|link on surface': 4.23,
  'harbor|#757575|action-on on accent': 4.23,
  'harbor|#7665d1|link on surface': 4.23,
  'harbor|#7665d1|action-on on accent': 4.23,
  'harbor|#76766a|link on surface': 4.22,
  'harbor|#76766a|action-on on accent': 4.22,
  'harbor|#8168b3|link on surface': 4.22,
  'harbor|#8168b3|action-on on accent': 4.22,
  'harbor|#8a7237|link on surface': 4.24,
  'harbor|#8a7237|action-on on accent': 4.24,
  'harbor|#8e704f|link on surface': 4.21,
  'harbor|#8e704f|action-on on accent': 4.21,
  'harbor|#9355dc|link on surface': 4.21,
  'harbor|#9355dc|action-on on accent': 4.21,
  'harbor|#936f38|link on surface': 4.21,
  'harbor|#936f38|action-on on accent': 4.21,
  'harbor|#947100|link on surface': 4.17,
  'harbor|#947100|action-on on accent': 4.17,
  'harbor|#a86437|link on surface': 4.24,
  'harbor|#a86437|action-on on accent': 4.24,
  'harbor|#b04abd|link on surface': 4.22,
  'harbor|#b04abd|action-on on accent': 4.22,
  'harbor|#bd5727|link on surface': 4.23,
  'harbor|#bd5727|action-on on accent': 4.23,
  'harbor|#be32d0|link on surface': 4.23,
  'harbor|#be32d0|action-on on accent': 4.23,
  'harbor|#c05600|link on surface': 4.21,
  'harbor|#c05600|action-on on accent': 4.21,
  'harbor|#c3512c|link on surface': 4.25,
  'harbor|#c3512c|action-on on accent': 4.25,
  'harbor|#c84281|link on surface': 4.23,
  'harbor|#c84281|action-on on accent': 4.23,
  'harbor|#cd425b|link on surface': 4.26,
  'harbor|#cd425b|action-on on accent': 4.26,
  'harbor|#cf4900|link on surface': 4.18,
  'harbor|#cf4900|action-on on accent': 4.18,
  'harbor|#d54309|link on surface': 4.15,
  'harbor|#d54309|action-on on accent': 4.15,
  'harbor|#d72d79|link on surface': 4.24,
  'harbor|#d72d79|action-on on accent': 4.24,
  'harbor|#d83933|link on surface': 4.23,
  'harbor|#d83933|action-on on accent': 4.23,
  'harbor|#e41d3d|link on surface': 4.24,
  'harbor|#e41d3d|action-on on accent': 4.24,
  'harbor|#e52207|link on surface': 4.22,
  'harbor|#e52207|action-on on accent': 4.22,
};

test('each agency accent keeps link and action text at 4.5:1 on each theme, except the known gaps', () => {
  const found: Record<string, number> = {};
  for (const {id} of DESIGN_SYSTEMS) {
    const tokens = parseThemeCss(themeCss(id), id);
    const surface = resolveHexColor(tokens, '--color-surface');
    const actionOn = resolveHexColor(tokens, '--color-action-on');
    assert.ok(surface && actionOn, `${id} has a surface and action-on color`);
    for (const accent of USWDS_ACCESSIBLE_ACCENTS) {
      for (const [pair, a, b] of [
        ['link on surface', accent, surface],
        ['action-on on accent', actionOn, accent],
      ] as const) {
        const ratio = contrastRatio(a, b)!;
        if (ratio < 4.5)
          found[`${id}|${accent}|${pair}`] = Number(ratio.toFixed(2));
      }
    }
  }
  for (const [key, ratio] of Object.entries(found))
    assert.ok(
      key in KNOWN_ACCENT_GAPS && ratio >= KNOWN_ACCENT_GAPS[key] - 0.005,
      `${key} is ${ratio}:1, below 4.5:1`,
    );
  for (const key of Object.keys(KNOWN_ACCENT_GAPS))
    assert.ok(
      key in found,
      `${key} now passes: remove it from KNOWN_ACCENT_GAPS`,
    );
});
