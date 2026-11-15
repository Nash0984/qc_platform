// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Tests the read-only Replit network guard against accidental service exposure.
 * @module replit_network.test
 * @remarks
 * Data handled: synthetic TOML fixtures and port diagnostics only.
 * Access: reads project configuration and writes temporary test files; no sockets or databases.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

const internal = (port: number) => `[[ports]]\nlocalPort = ${port}\n`;
const baseline = `${internal(3310)}${internal(3311)}${internal(5000)}externalPort = 80\n`;

function run(path: string) {
  const result = spawnSync(
    'python3',
    ['-I', 'scripts/check_replit_network.py', path],
    {encoding: 'utf8'},
  );
  assert.ifError(result.error);
  return result;
}

test('actual preview configuration has only intended external services', () => {
  const before = readFileSync('.replit', 'utf8');
  const result = run('.replit');
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout) as {previewNetwork: string};
  assert.equal(report.previewNetwork, 'passed');
  assert.equal(readFileSync('.replit', 'utf8'), before);
});

test('network guard fails closed and never rewrites offending configuration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'qc-network-'));
  const path = join(dir, 'preview.toml');
  try {
    const fixtures: [string, string, number][] = [
      ['intended mappings', baseline, 0],
      [
        'platform-restored historical sandbox mapping',
        baseline + internal(23636) + 'externalPort = 3000\n',
        0,
      ],
      [
        'platform-reassigned historical sandbox mapping',
        baseline + internal(23636) + 'externalPort = 3001\n',
        0,
      ],
      ['unmapped historical sandbox', baseline + internal(23636), 0],
      [
        'sandbox cannot take the application destination',
        baseline + internal(23636) + 'externalPort = 80\n',
        1,
      ],
      [
        'sandbox external port must be valid',
        baseline + internal(23636) + 'externalPort = 65536\n',
        1,
      ],
      [
        'explicit false',
        baseline.replace(
          'localPort = 3310',
          'localPort = 3310\nexposeLocalhost = false',
        ),
        0,
      ],
      [
        'scanner TCP exposure',
        baseline.replace(
          'localPort = 3311',
          'localPort = 3311\nexternalPort = 3001',
        ),
        1,
      ],
      [
        'scanner TLS exposure',
        baseline.replace(
          'localPort = 3310',
          'localPort = 3310\nexternalPort = 3003',
        ),
        1,
      ],
      [
        'browser fixture exposure',
        baseline + internal(3999) + 'externalPort = 3002\n',
        1,
      ],
      ['localhost override', baseline + 'exposeLocalhost = true\n', 1],
      [
        'unclaimed service',
        baseline + internal(5100) + 'externalPort = 3002\n',
        1,
      ],
      [
        'duplicate mapping',
        baseline + internal(5000) + 'externalPort = 80\n',
        1,
      ],
      ['missing internal entry', baseline.replace(internal(3310), ''), 1],
      [
        'wrong web destination',
        baseline.replace('externalPort = 80', 'externalPort = 8080'),
        1,
      ],
      [
        'wrong port type',
        baseline.replace('localPort = 3310', 'localPort = "3310"'),
        1,
      ],
      ['invalid TOML', '[ports', 1],
      ['invalid structure', 'ports = "automatic"\n', 1],
    ];
    for (const [label, content, expected] of fixtures) {
      writeFileSync(path, content);
      const result = run(path);
      assert.equal(
        result.status,
        expected,
        `${label}: ${result.stdout}${result.stderr}`,
      );
      assert.equal(readFileSync(path, 'utf8'), content, label);
      const report = JSON.parse(result.stdout) as {previewNetwork: string};
      assert.equal(report.previewNetwork, expected ? 'failed' : 'passed');
    }
    assert.equal(run(join(dir, 'missing.toml')).status, 1);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
