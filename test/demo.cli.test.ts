// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the opt-in demo command for real: it fills an empty folder named by QCP_DB_DIR, and a second run refuses and changes nothing, so it can never damage a database that already has users. Also checks that a training copy's sample months put deadlines around the seed date.
 * @module demo.cli.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic demo users and cases written to a temporary folder that the test deletes.
 * Access: none - the test runs the seed command as a developer would; it never touches data/pgdata.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {trainingSampleMonths} from '../tools/demo/seed.js';
import {QcRules} from '../server/domain/qc_rules.js';
import {RuleSet} from '../server/rules/index.js';
import {readRuleFiles} from '../server/rules/store.js';
import {diffDays, disposalDeadline} from '../server/domain/deadlines.js';

const seed = (env: Record<string, string>) =>
  spawnSync('node', ['--import', 'tsx', 'tools/demo/seed.ts'], {
    env: {...process.env, QCP_ALLOW_DEV_KEY: '1', ...env},
    encoding: 'utf8',
    timeout: 120_000,
  });

test('seeding fills an empty folder from QCP_DB_DIR, and a second run refuses and says why', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'seedcli-')), 'db');
  try {
    const first = seed({QCP_DB_DIR: dir});
    assert.equal(first.status, 0, first.stderr);
    assert.match(
      first.stdout,
      new RegExp(`into ${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      'it must seed the folder it was told to, not the default',
    );
    const second = seed({QCP_DB_DIR: dir});
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already has \d+ users/);
  } finally {
    rmSync(join(dir, '..'), {recursive: true, force: true});
  }
});

test('a training copy spreads deadlines around the seed date: a few late, some due soon, most on time', () => {
  const qc = new QcRules(new RuleSet(readRuleFiles().map(x => x.rule)));
  const days = (m: string) => qc.dispositionDays(m);
  for (const today of ['2026-11-06', '2026-03-15', '2027-01-31']) {
    const months = trainingSampleMonths(24, today, days);
    const left = months.map(m => diffDays(disposalDeadline(m, days(m)), today));
    const late = left.filter(d => d < 0).length;
    const soon = left.filter(d => d >= 0 && d < 30).length;
    const later = left.filter(d => d >= 30).length;
    assert.deepEqual(
      [late, soon, later],
      [4, 8, 12],
      `${today}: ${left.join(', ')}`,
    );
    assert.ok(
      left.every(d => d >= -31 && d < 91),
      `${today}: every deadline is within 31 days before to 90 days after`,
    );
    assert.ok(
      months.every(m => m < today.slice(0, 7)),
      'no month to come',
    );
  }
  // The deadline is the month's last day plus the disposition days in force: 115 (qc.disposition_days, FNA Handbook 310 section 120).
  assert.equal(days('2026-07'), 115);
  assert.deepEqual(trainingSampleMonths(3, '2026-11-06', days), [
    '2026-07',
    '2026-08',
    '2026-09',
  ]);
});
