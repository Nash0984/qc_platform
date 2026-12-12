// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the copy guard (scripts/check_copy.ts) and the sentence helpers in server/domain/reading_level.ts: sentence splitting, word counts, web addresses left out of the grade, the docs paragraph reader, each count on temporary trees (25 words pass, 26 fail, class lists, components/ui, the changelog, task history and quoted words are skipped), the committed baseline passing, a rise failing with the file and the first words, and a fall passing with a reminder.
 * @module copy_guard.test
 * @see docs/COPY_STANDARD.md
 * @remarks
 * Data handled: none - reads source and docs files and writes only to temporary folders.
 * Access: none - test; no sign-in, no network.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {after, test} from 'node:test';
import {compare, paragraphs, scan} from '../scripts/check_copy.js';
import {
  gradeLevel,
  sentences,
  wordCount,
} from '../server/domain/reading_level.js';

const script = 'scripts/check_copy.ts';
const temps: string[] = [];
after(() => {
  for (const dir of temps) rmSync(dir, {recursive: true, force: true});
});

/** A temporary root holding the given files (path to text). */
function tree(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'qc-copy-'));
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
    {cwd: process.cwd(), encoding: 'utf8'},
  );
  assert.ifError(result.error);
  return result;
}

/** A sentence of exactly `n` words. */
const sentence = (n: number) => `${'word '.repeat(n - 1)}end.`;

test('sentences splits at a stop before a capital letter and keeps numbers and citations whole', () => {
  assert.deepEqual(sentences('One two. Three four! Five six? Seven.'), [
    'One two.',
    'Three four!',
    'Five six?',
    'Seven.',
  ]);
  assert.deepEqual(
    sentences('See 7 CFR 273.10(c)(1)(ii) for the rule. Then act.'),
    ['See 7 CFR 273.10(c)(1)(ii) for the rule.', 'Then act.'],
  );
  assert.deepEqual(sentences('Read "this one." Then stop.'), [
    'Read "this one."',
    'Then stop.',
  ]);
  assert.deepEqual(sentences(''), []);
});

test('wordCount counts pieces with a letter or digit; a merge field is one word and a dash is none', () => {
  assert.equal(wordCount('Enter the review number.'), 4);
  assert.equal(wordCount('See 7 CFR 273.10(c) - now'), 5);
  assert.equal(wordCount('Dear {{ household_name }}, we wrote.'), 4);
});

test('a web address is one word, and its length does not change the grade', () => {
  const [first] = sentences(
    'Open https://www.example.org/a/very/long/path/to/a/page to start.',
  );
  assert.equal(first, 'Open link to start.');
  assert.equal(wordCount(first), 4);
  const plain = 'Open the page to start. Sign in with your code.';
  assert.equal(
    gradeLevel(
      `${plain} https://www.example.org/a/very/long/path/to/a/page/now`,
    ),
    gradeLevel(plain),
  );
});

test('a full stop after a web address still ends the sentence', () => {
  assert.deepEqual(
    sentences('Go to https://x.example.org/help. Then sign in.'),
    ['Go to link.', 'Then sign in.'],
  );
  assert.equal(
    gradeLevel('Go to https://x.example.org/help. Then sign in.'),
    gradeLevel('Go to the link. Then sign in.'),
  );
});

test('a sentence that starts with a digit starts a new sentence, and emphasis marks and code spans do not hide a sentence end', () => {
  assert.deepEqual(sentences('Stop here. 7 CFR 273 applies.'), [
    'Stop here.',
    '7 CFR 273 applies.',
  ]);
  assert.deepEqual(
    paragraphs('This is **bold**. `code` starts the next one.'),
    ['This is bold. Code starts the next one.'],
  );
  assert.equal(
    sentences(paragraphs('This is **bold**. `code` starts the next one.')[0])
      .length,
    2,
  );
});

test('a screen sentence split by an expression or an inline element is counted whole', () => {
  const words = 'word '.repeat(14);
  const root = tree({
    'portal/pages/a.tsx': `export const A = () => <p>${words}{n} <b>${words}</b> end.</p>;\n`,
    'portal/pages/b.tsx': `export const B = () => <p>Cause: {a} <b>{b}</b> ${words.repeat(2)} {c}</p>;\n`,
    'portal/pages/c.tsx': `export const C = () => <div><p>${words}</p><p>${words}</p></div>;\n`,
  });
  assert.deepEqual(scan(root).longSentenceShown.files, {
    'portal/pages/a.tsx': 1,
  });
});

test('moving a long sentence from one file to another fails the file that gained it', () => {
  const counts = scan(
    tree({'docs/b.md': `${sentence(26)}\n`, 'docs/a.md': 'Short.\n'}),
  );
  const result = compare(counts, {
    longSentenceDoc: {count: 1, files: {'docs/a.md': 1}},
  });
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /^docs\/b\.md: /);
});

test('paragraphs skips code, tables, headings, the page header and callout tags, and keeps list items apart', () => {
  const md = [
    '---',
    'description: "A header line."',
    '---',
    '# A heading',
    'First line',
    'wraps here.',
    '',
    '- One item with `code` and [a link](x.md).',
    '- Second item.',
    '| a | b |',
    '```',
    'fenced text. Not prose.',
    '```',
    '{% hint style="info" %}',
    'Tail.',
  ].join('\n');
  assert.deepEqual(paragraphs(md), [
    'First line wraps here.',
    'One item with Code and a link.',
    'Second item.',
    'Tail.',
  ]);
});

test('scan counts a 26-word sentence on a screen and in a docs page, and not a 25-word one', () => {
  const root = tree({
    'portal/pages/a.tsx': `export const A = () => <p>${sentence(26)}</p>;\n`,
    'portal/pages/b.tsx': `export const B = () => <p>${sentence(25)}</p>;\n`,
    'docs/page.md': `# Page\n\n${sentence(26)}\n\n${sentence(25)}\n`,
  });
  const counts = scan(root);
  assert.deepEqual(counts.longSentenceShown.files, {'portal/pages/a.tsx': 1});
  assert.deepEqual(counts.longSentenceDoc.files, {'docs/page.md': 1});
});

test('scan reads the shown attributes and sentence-like strings, and skips class lists and components/ui', () => {
  const root = tree({
    'portal/pages/a.tsx': [
      'export const A = () => (',
      `  <div className="${'flex items-center gap-2 '.repeat(12)}">`,
      `    <input aria-label="${sentence(26)}" />`,
      '    <p>{note}</p>',
      '  </div>',
      ');',
      `export const note = "${sentence(26).replace(/^word/, 'Word')}";`,
      '',
    ].join('\n'),
    'portal/components/ui/x.tsx': `export const X = () => <p>${sentence(40)}</p>;\n`,
  });
  assert.deepEqual(scan(root).longSentenceShown.files, {
    'portal/pages/a.tsx': 2,
  });
});

test('scan skips the changelog and task history, and counts words to avoid outside quotation marks', () => {
  const root = tree({
    'docs/CHANGELOG.md': `${sentence(40)}\n`,
    'docs/task-history/a.md': `${sentence(40)}\n`,
    'docs/page.md':
      'Use it, e.g. now, or simply wait. Do not write "e.g." or "just" here.\n\nClick here to go.\n',
  });
  const counts = scan(root);
  assert.equal(counts.longSentenceDoc.count, 0);
  assert.deepEqual(counts.wordToAvoidDoc.files, {'docs/page.md': 3});
});

test('the committed baseline passes on the repository as it is', () => {
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /check:copy: ok/);
  assert.doesNotMatch(result.stdout, /Lower the baseline/);
});

test('one more long screen sentence than the baseline fails and names the file and the sentence', () => {
  const root = tree({
    'portal/pages/a.tsx': `export const A = () => <p>${sentence(25)}</p>;\n`,
  });
  const baseline = join(root, 'baseline.json');
  assert.equal(
    run('--root', root, '--baseline', baseline, '--write-baseline').status,
    0,
  );
  assert.equal(run('--root', root, '--baseline', baseline).status, 0);

  writeFileSync(
    join(root, 'portal/pages/a.tsx'),
    `export const A = () => <p>${sentence(26)}</p>;\n`,
  );
  const result = run('--root', root, '--baseline', baseline);
  assert.equal(result.status, 1);
  assert.match(
    result.stderr,
    /portal\/pages\/a\.tsx: Shorten this sentence on a screen to 25 words or fewer .*\(longSentenceShown: 1 here, allowed 0\.\) Hits start: "word word/,
  );
  assert.match(result.stderr, /1 file\(s\) above the baseline/);
});

test('a count that falls passes and prints a reminder to lower the baseline', () => {
  const root = tree({
    'docs/page.md': `${sentence(26)}\n\n${sentence(27)}\n`,
  });
  const baseline = join(root, 'baseline.json');
  run('--root', root, '--baseline', baseline, '--write-baseline');
  writeFileSync(join(root, 'docs/page.md'), `${sentence(26)}\n`);
  const result = run('--root', root, '--baseline', baseline);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /longSentenceDoc 2 to 1\. Lower the baseline with npm run check:copy -- --write-baseline/,
  );
});
