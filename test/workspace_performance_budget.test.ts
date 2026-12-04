// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves workspace budgets block downloads, not noisy readiness timing.
 * @module workspace_performance_budget.test
 * @remarks Data handled: fabricated resource measurements only; no accounts.
 * Access: unit test; no browser, network, or database.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {
  evaluateWorkspacePerformance,
  type WorkspaceSample,
} from './workspace_performance_budget.js';
import budgets from './workspace_performance_budgets.json' with {type: 'json'};

function asset(path: string, bytes: number) {
  return {path, transferBytes: bytes, encodedBytes: bytes, decodedBytes: bytes};
}

function measurements(): WorkspaceSample[] {
  return Object.entries(budgets.readinessBaselineMs).flatMap(([profile, b]) =>
    [1, 2, 3].map(run => ({
      profile,
      run,
      signinReadyMs: b.signin,
      startupReadyMs: b.startup,
      signinResources: [
        asset('/assets/index-hash.js', budgets.startupJavaScriptBytes),
      ],
      startupResources: [
        asset('/assets/index-hash.js', budgets.startupJavaScriptBytes),
        asset(
          '/assets/index-hash.css',
          budgets.startupTransferBytes - budgets.startupJavaScriptBytes,
        ),
      ],
      switches: [
        {
          action: 'cases-first',
          readyMs: b['cases-first'],
          resources: [
            asset('/assets/cases-hash.js', budgets.firstCasesJavaScriptBytes),
          ],
        },
        {
          action: 'account-first',
          readyMs: b['account-first'],
          resources: [
            asset(
              '/assets/my_account-hash.js',
              budgets.firstAccountJavaScriptBytes,
            ),
          ],
        },
        {action: 'home-return', readyMs: b['home-return'], resources: []},
        {action: 'cases-repeat', readyMs: b['cases-repeat'], resources: []},
      ],
    })),
  );
}

test('all approved profiles pass at exact byte limits and baseline timing', () => {
  const result = evaluateWorkspacePerformance(measurements());
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(
    result.medians.length,
    Object.keys(budgets.readinessBaselineMs).length * 6,
  );
});

test('one byte over any transfer limit fails even in just one run', () => {
  for (const stage of ['signinResources', 'startupResources'] as const) {
    for (const kind of ['JavaScript', 'transfer']) {
      const samples = measurements();
      samples[0][stage].push(
        asset(
          kind === 'JavaScript' ? '/extra.js' : '/extra.css',
          kind === 'JavaScript'
            ? 1
            : budgets.startupTransferBytes -
                samples[0][stage].reduce((n, r) => n + r.transferBytes, 0) +
                1,
        ),
      );
      assert.ok(
        evaluateWorkspacePerformance(samples).failures.some(f =>
          f.includes(
            `${stage === 'signinResources' ? 'signin' : 'startup'} ${kind}`,
          ),
        ),
      );
    }
  }
  for (const i of [0, 1]) {
    const samples = measurements();
    samples[0].switches[i].resources.push(asset('/extra.js', 1));
    assert.ok(
      evaluateWorkspacePerformance(samples).failures.some(f =>
        f.includes(samples[0].switches[i].action),
      ),
    );
  }
});

test('unopened modules and repeat JavaScript fail even with zero-byte cache evidence', () => {
  for (const stage of ['signinResources', 'startupResources'] as const) {
    for (const name of [
      'cases',
      'case_page',
      'accounts',
      'audit_log',
      'access_explanation',
      'my_account',
      'rules',
      'pdf_viewer',
      'pdf.worker',
    ]) {
      const samples = measurements();
      samples[0][stage].push(asset(`/assets/${name}-new.js`, 0));
      assert.ok(
        evaluateWorkspacePerformance(samples).failures.some(f =>
          f.includes('unopened workspace'),
        ),
      );
    }
  }
  for (const i of [2, 3]) {
    const samples = measurements();
    samples[0].switches[i].resources.push(asset('/repeat.mjs', 0));
    assert.ok(
      evaluateWorkspacePerformance(samples).failures.some(f =>
        f.includes('repeat visit'),
      ),
    );
  }
});

test('readiness uses medians; consistent slow timing warns but never blocks', () => {
  const samples = measurements();
  samples[0].startupReadyMs *= 100;
  assert.deepEqual(evaluateWorkspacePerformance(samples).warnings, []);
  samples[1].startupReadyMs *= 100;
  const result = evaluateWorkspacePerformance(samples);
  assert.deepEqual(result.failures, []);
  assert.equal(result.warnings.length, 1);
  assert.match(result.warnings[0], /desktop startup.*not a merge blocker/);
  for (const s of samples) {
    s.signinReadyMs *= 100;
    s.startupReadyMs *= 100;
    for (const sw of s.switches) sw.readyMs *= 100;
  }
  assert.equal(
    evaluateWorkspacePerformance(samples).warnings.length,
    Object.keys(budgets.readinessBaselineMs).length * 6,
  );
});

test('missing, duplicated, unknown, invalid or out-of-order evidence cannot pass', () => {
  for (const change of [
    (s: WorkspaceSample[]) => {
      s.pop();
    },
    (s: WorkspaceSample[]) => {
      s[1] = s[0];
    },
    (s: WorkspaceSample[]) => {
      s[0].profile = 'unknown';
    },
    (s: WorkspaceSample[]) => {
      s[0].switches.pop();
    },
    (s: WorkspaceSample[]) => {
      s[0].switches.reverse();
    },
    (s: WorkspaceSample[]) => {
      s[0].startupResources = [];
    },
    (s: WorkspaceSample[]) => {
      s[0].signinResources[0].encodedBytes = -1;
    },
    (s: WorkspaceSample[]) => {
      s[0].startupReadyMs = NaN;
    },
    (s: WorkspaceSample[]) => {
      s[0].switches[0].resources = [];
    },
    (s: WorkspaceSample[]) => {
      s[0].startupResources = [asset('/style.css', 10)];
    },
    (s: WorkspaceSample[]) => {
      s[0].signinResources[0].encodedBytes = 0;
    },
  ]) {
    const samples = measurements();
    change(samples);
    assert.ok(evaluateWorkspacePerformance(samples).failures.length);
  }
  assert.ok(evaluateWorkspacePerformance(null).failures.length);
  assert.ok(evaluateWorkspacePerformance([]).failures.length);
  assert.ok(evaluateWorkspacePerformance([], []).failures.length);
  assert.ok(evaluateWorkspacePerformance([], ['unknown']).failures.length);
  assert.ok(
    evaluateWorkspacePerformance(measurements(), ['desktop', 'desktop'])
      .failures.length,
  );
});

test('explicit local partial profiles are allowed but CI clears the override', () => {
  const samples = measurements().filter(s => s.profile === 'phone');
  assert.deepEqual(
    evaluateWorkspacePerformance(samples, ['phone']).failures,
    [],
  );
  assert.ok(evaluateWorkspacePerformance(samples).failures.length);
  const runner = readFileSync('scripts/workspace_performance_ci.sh', 'utf8');
  assert.match(runner, /unset WORKSPACE_PERF_PROFILES/);
  assert.match(runner, /set -euo pipefail/);
  assert.match(runner, /timeout 25m npm run test:workspace-performance.*tee/);
  const pipeline = readFileSync('.semaphore/semaphore.yml', 'utf8');
  const block = pipeline
    .split('  - name: Workspace performance\n')[1]
    ?.split('  - name: Coverage\n')[0];
  assert.ok(block);
  assert.match(block, /npm run test:workspace-performance:ci/);
  assert.match(block, /epilogue:\n {8}on_fail:/);
  assert.match(
    block,
    /artifact push job generated-artifacts\/workspace-performance/,
  );
});

test('CI runner preserves failing exit codes, logs and partial reports without stale successes', () => {
  const root = mkdtempSync(join(tmpdir(), 'workspace-performance-runner-'));
  try {
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, 'bin'));
    const reports = join(root, 'generated-artifacts/workspace-performance');
    mkdirSync(reports, {recursive: true});
    copyFileSync(
      'scripts/workspace_performance_ci.sh',
      join(root, 'scripts/run.sh'),
    );
    // A small process fixture tests shell orchestration, not browser/auth behavior.
    const npm = join(root, 'bin/npm');
    writeFileSync(
      npm,
      `#!/usr/bin/env bash
set -euo pipefail
test -z "\${WORKSPACE_PERF_PROFILES+x}"
test ! -f "$WORKSPACE_PERF_REPORT"
echo "build output"
echo "failure diagnostics" >&2
printf '{"status":"running","samples":[]}' > "$WORKSPACE_PERF_REPORT"
exit "\${FIXTURE_EXIT_CODE}"
`,
    );
    chmodSync(npm, 0o755);
    for (const code of [0, 7, 124]) {
      writeFileSync(join(reports, 'current.json'), '{"status":"passed"}');
      writeFileSync(join(reports, 'run.log'), 'stale log');
      const result = spawnSync('bash', [join(root, 'scripts/run.sh')], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${join(root, 'bin')}:${process.env.PATH}`,
          WORKSPACE_PERF_PROFILES: 'desktop',
          WORKSPACE_PERF_REPORT: 'ignored.json',
          FIXTURE_EXIT_CODE: String(code),
        },
      });
      assert.equal(result.status, code, result.stderr + result.stdout);
      const log = readFileSync(join(reports, 'run.log'), 'utf8');
      assert.match(log, /build output/);
      assert.match(log, /failure diagnostics/);
      assert.doesNotMatch(log, /stale log/);
      assert.equal(
        readFileSync(join(reports, 'current.json'), 'utf8'),
        '{"status":"running","samples":[]}',
      );
    }
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
