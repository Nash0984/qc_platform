// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Exercises the Replit startup script with isolated command fixtures to verify build ordering and failure handling without opening an application database.
 * @module replit_startup.test
 * @remarks
 * Data handled: synthetic environment values and temporary build markers only.
 * Access: local test fixtures; never starts a real server or scanner.
 */
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

function start(buildFails: boolean) {
  const root = mkdtempSync(join(tmpdir(), 'qc-startup-'));
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(root, 'data/replit-owner'), {recursive: true});
  copyFileSync(
    'scripts/replit_owner.sh',
    join(root, 'scripts/replit_owner.sh'),
  );
  writeFileSync(join(root, 'scripts/replit_env.sh'), ':\n');
  writeFileSync(join(root, 'scripts/check_replit_network.py'), 'pass\n');
  writeFileSync(
    join(root, 'bin/npm'),
    `#!/usr/bin/env bash
set -eu
test "$*" = "run build"
test "$NODE_ENV" = production
test -z "\${DATABASE_URL+x}"
test -z "\${DATABASE_URL_DIRECT+x}"
test -z "\${QCP_OWNER_INITIAL_PASSWORD+x}"
echo build >> order
${buildFails ? 'exit 19' : 'mkdir -p public; echo fixture > public/index.html'}
`,
  );
  chmodSync(join(root, 'bin/npm'), 0o700);
  writeFileSync(
    join(root, 'scripts/start-preview-with-clamav.sh'),
    `#!/usr/bin/env bash
set -eu
test -s public/index.html
test "$QCP_DB_DIR" = data/replit-owner
test "$PORT" = 5000
test "$HOST" = 0.0.0.0
test "$NODE_ENV" = development
test "$BASE_URL" = https://qc.synthetic.invalid
echo start >> order
`,
  );
  const result = spawnSync('bash', ['scripts/replit_owner.sh', 'start'], {
    cwd: root,
    encoding: 'utf8',
    env: {
      PATH: `${root}/bin:${process.env.PATH ?? ''}`,
      HOME: root,
      REPLIT_DEV_DOMAIN: 'qc.synthetic.invalid',
      DATABASE_URL: 'dummy-external-database-must-not-be-used',
      DATABASE_URL_DIRECT: 'dummy-external-database-must-not-be-used',
      QCP_OWNER_INITIAL_PASSWORD: 'dummy-owner-initial-password',
    },
  });
  return {root, result};
}

test('preview builds the checked-out portal before starting its isolated server', () => {
  const {root, result} = start(false);
  try {
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(join(root, 'order'), 'utf8'), 'build\nstart\n');
    assert.ok(existsSync(join(root, 'public/index.html')));
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('a failed portal build stops startup rather than serving a broken preview', () => {
  const {root, result} = start(true);
  try {
    assert.ifError(result.error);
    assert.equal(result.status, 19, result.stderr);
    assert.equal(readFileSync(join(root, 'order'), 'utf8'), 'build\n');
    assert.equal(existsSync(join(root, 'public/index.html')), false);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('a second preview cannot replace the certificate of a running scanner', async () => {
  const root = mkdtempSync(join(tmpdir(), 'qc-scanner-lock-'));
  const state = join(root, 'cache/qc-platform/clamav-preview');
  mkdirSync(join(root, 'scripts'));
  mkdirSync(join(root, 'bin'));
  mkdirSync(join(state, 'runtime'), {recursive: true});
  const certificate = join(state, 'runtime/preview-scanner.crt');
  writeFileSync(certificate, 'existing certificate\n');
  copyFileSync(
    'scripts/start-preview-with-clamav.sh',
    join(root, 'scripts/start-preview-with-clamav.sh'),
  );
  for (const command of ['clamd', 'clamscan', 'freshclam', 'openssl']) {
    const file = join(root, 'bin', command);
    writeFileSync(
      file,
      `#!/usr/bin/env bash\n${command === 'clamscan' ? "echo 'ClamAV 1.4.6/test'" : 'exit 99'}\n`,
    );
    chmodSync(file, 0o700);
  }
  const holder = spawn('flock', [
    '-x',
    join(state, 'preview.lock'),
    'bash',
    '-c',
    'printf ready; cat',
  ]);
  try {
    await once(holder.stdout, 'data');
    const result = spawnSync('bash', ['scripts/start-preview-with-clamav.sh'], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        PATH: `${root}/bin:${process.env.PATH ?? ''}`,
        HOME: root,
        XDG_CACHE_HOME: join(root, 'cache'),
      },
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /scanner is already running/);
    assert.equal(readFileSync(certificate, 'utf8'), 'existing certificate\n');
    assert.equal(existsSync(join(state, 'runtime/freshclam.conf')), false);
  } finally {
    const exited = once(holder, 'exit');
    holder.stdin.end();
    await exited;
    rmSync(root, {recursive: true, force: true});
  }
});
