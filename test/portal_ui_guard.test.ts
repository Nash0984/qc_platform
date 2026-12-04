// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the portal UI guard (scripts/check_portal_ui.ts): it passes on the committed baseline, fails with a plain message when a temporary portal tree gains a raw button, passes and prints a reminder when a count falls, counts each category in a sample tree, and skips components/ui for the categories where it is the allowed home.
 * @module portal_ui_guard.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none - reads portal source files and writes only to temporary folders.
 * Access: none - test; no sign-in, no network.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {after, test} from 'node:test';
import {CATEGORIES, scan, type Category} from '../scripts/check_portal_ui.js';

const script = 'scripts/check_portal_ui.ts';
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, {recursive: true, force: true});
});

/** A temporary root holding the given portal files (path to text). */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'qc-portal-ui-'));
  temps.push(root);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), {recursive: true});
    writeFileSync(join(root, path), text);
  }
  return root;
}

function run(...args: string[]) {
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', script, ...args],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
    },
  );
  assert.ifError(result.error);
  return result;
}

const button = (n: number) =>
  `export const A = () => (\n  <div>\n${'    <button type="button">Go</button>\n'.repeat(n)}  </div>\n);\n`;

test('the committed baseline passes on the portal as it is', () => {
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /check:ui: ok/);
  assert.doesNotMatch(result.stdout, /Lower the baseline/);
});

test('one more raw button than the baseline fails and says what to use', () => {
  const root = tree({'portal/pages/a.tsx': button(1)});
  const baseline = join(root, 'baseline.json');
  assert.equal(
    run('--root', root, '--baseline', baseline, '--write-baseline').status,
    0,
  );
  assert.equal(run('--root', root, '--baseline', baseline).status, 0);

  writeFileSync(join(root, 'portal/pages/a.tsx'), button(2));
  const result = run('--root', root, '--baseline', baseline);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /portal\/pages\/a\.tsx:4: Use the Button component from components\/ui instead of a raw button\. \(rawButton: 2, allowed 1\.\)/,
  );
  assert.match(
    result.stderr,
    /Fix them, or ask the owner before raising the baseline/,
  );
});

for (const [category, source] of Object.entries({
  rawButton: '<button />',
  literalUsaButton: '<div className="usa-button" />',
  rawTable: '<table />',
  literalUsaAlert: '<div className="usa-alert" />',
  softAlertBox: '<div className="bg-warn-soft" />',
  rawInput: '<input />',
  rawSelect: '<select />',
  rawTextarea: '<textarea />',
  rawLabel: '<label />',
  hexInTsx: '<div style={{color: "#fff"}} />',
  namedPaletteClass: '<div className="bg-white" />',
  colorLiteralInCss: '.a { color: #fff; }',
})) {
  test(`the first ${category} use fails against a saved zero-count baseline`, () => {
    const root = tree({
      'portal/pages/a.tsx': 'export const A = () => <div />;\n',
    });
    const baseline = join(root, 'baseline.json');
    const written = run(
      '--root',
      root,
      '--baseline',
      baseline,
      '--write-baseline',
    );
    assert.equal(written.status, 0, written.stderr);
    const before = readFileSync(baseline, 'utf8');
    const parsed: unknown = JSON.parse(before);
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('The saved UI baseline must be an object.');
    assert.deepEqual(Reflect.get(parsed, category), {count: 0});
    const clean = run('--root', root, '--baseline', baseline);
    assert.equal(clean.status, 0, clean.stderr);

    const file =
      category === 'colorLiteralInCss'
        ? 'portal/pages/a.css'
        : 'portal/pages/a.tsx';
    writeFileSync(
      join(root, file),
      category === 'colorLiteralInCss'
        ? `${source}\n`
        : `export const A = () => ${source};\n`,
    );
    const result = run('--root', root, '--baseline', baseline);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.ok(
      result.stderr.includes(`${file}:1: ${CATEGORIES[category as Category]}.`),
    );
    assert.ok(result.stderr.includes(`(${category}: 1, allowed 0.)`));
    assert.match(
      result.stderr,
      /Fix them, or ask the owner before raising the baseline/,
    );
    assert.doesNotMatch(result.stderr, /TypeError/);
    assert.equal(readFileSync(baseline, 'utf8'), before);
  });
}

test('a lower count passes, prints the reminder and leaves the baseline alone', () => {
  const root = tree({'portal/pages/a.tsx': button(2)});
  const baseline = join(root, 'baseline.json');
  run('--root', root, '--baseline', baseline, '--write-baseline');
  const before = readFileSync(baseline, 'utf8');

  writeFileSync(join(root, 'portal/pages/a.tsx'), button(1));
  const result = run('--root', root, '--baseline', baseline);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /rawButton 2 to 1\. Lower the baseline with npm run check:ui -- --write-baseline/,
  );
  assert.equal(readFileSync(baseline, 'utf8'), before);
});

test('a missing baseline fails and says how to create it', () => {
  const root = tree({'portal/pages/a.tsx': button(1)});
  const result = run('--root', root, '--baseline', join(root, 'none.json'));
  assert.equal(result.status, 1);
  assert.match(result.stderr, /--write-baseline/);
});

test('each category is counted once per use in a sample tree', () => {
  const root = tree({
    'portal/pages/sample.tsx': [
      'export const S = () => (',
      '  <div className="bg-warn-soft text-white">',
      '    <button className="usa-button usa-button--outline">A</button>',
      '    <div className="usa-alert usa-alert--info"><p className="usa-alert__text">x</p></div>',
      '    <table><tbody /></table>',
      '    <input /> <select /> <textarea /> <label>l</label>',
      '    <span style={{color: "#ABCDEF"}}>&#169; {"#/cases"}</span>',
      '  </div>',
      ');',
    ].join('\n'),
    'portal/pages/sample.css':
      '/* #123456 */\n.a { color: #fff; background: rgb(1, 2, 3); }\n',
    'portal/index.css': ':root { --c: #112233; }\n',
    'portal/design-systems/x.css': '.b { color: #112233; }\n',
  });
  const counts = scan(root);
  const expected: Record<Category, number> = {
    rawButton: 1,
    literalUsaButton: 1,
    rawTable: 1,
    literalUsaAlert: 1,
    softAlertBox: 1,
    rawInput: 1,
    rawSelect: 1,
    rawTextarea: 1,
    rawLabel: 1,
    hexInTsx: 1,
    namedPaletteClass: 1,
    colorLiteralInCss: 2,
  };
  for (const category of Object.keys(CATEGORIES) as Category[])
    assert.equal(counts[category].count, expected[category], category);
  assert.deepEqual(counts.rawButton.locations, ['portal/pages/sample.tsx:3']);
});

test('components/ui is the allowed home for buttons, tables and fields but its colors are counted', () => {
  const root = tree({
    'portal/components/ui/button.tsx':
      'export const B = () => <button className="usa-button bg-white" style={{color: "#fff"}} />;\n',
    'portal/components/ui/table.tsx': 'export const T = () => <table />;\n',
    'portal/components/ui/input.tsx': 'export const I = () => <input />;\n',
    'portal/components/app/form.tsx':
      'export const F = () => <label><input /><select /></label>;\n',
  });
  const counts = scan(root);
  for (const category of [
    'rawButton',
    'literalUsaButton',
    'rawTable',
    'rawInput',
    'rawSelect',
    'rawLabel',
  ] as const)
    assert.equal(counts[category].count, 0, category);
  assert.equal(counts.hexInTsx.count, 1);
  assert.equal(counts.namedPaletteClass.count, 1);
});
