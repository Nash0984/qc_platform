// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests that the server process refuses to start in production without a State code unless the deployment is set to Federal-only on purpose (X-1.2).
 * @module startup.verify.test
 * @see X-1.2
 * @remarks
 * Data handled: none; the test starts the real server entry point with a throwaway State folder and no database.
 * Access: none - runs a child process.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** A copy of the demonstration State folder with the brand block and optional deployment fields changed. */
function stateFolder(
  brand: Record<string, unknown>,
  over: Record<string, unknown> = {},
): string {
  const dir = mkdtempSync(join(tmpdir(), "state-"));
  cpSync(join(ROOT, "settings/agencies/demo"), dir, { recursive: true });
  const f = join(dir, "deployment.json");
  const dep = JSON.parse(readFileSync(f, "utf8"));
  Object.assign(dep, over);
  dep.brand = {
    ...dep.brand,
    federalOnly: undefined,
    jurisdictionId: undefined,
    ...brand,
  };
  writeFileSync(f, JSON.stringify(dep));
  const pf = join(dir, "policy.json");
  const pol = JSON.parse(readFileSync(pf, "utf8"));
  pol.extends = join(ROOT, "settings/policy/base.json");
  writeFileSync(pf, JSON.stringify(pol));
  return dir;
}
const start = (env: Record<string, string>) =>
  spawnSync(process.execPath, ["--import", "tsx", "server/server.ts"], {
    // Keep only the loader setting needed by the unmodified Node archive on
    // Nix, not the application environment or any database/authentication keys.
    env: {
      PATH: process.env.PATH ?? "",
      ...(process.env.LD_LIBRARY_PATH
        ? { LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH }
        : {}),
      NODE_ENV: "production",
      ...env,
    },
    cwd: ROOT,
    encoding: "utf8",
    timeout: 60_000,
  });

test("X-1.2: production start with no State code and no Federal-only setting exits 1 with a clear message", () => {
  const r = start({ QCP_STATE: stateFolder({}) });
  assert.equal(r.status, 1);
  assert.match(
    r.stderr,
    /Refusing to start: brand\.jurisdictionId is not set in the state configuration \(set brand\.federalOnly to run on Federal rules alone, on purpose\)/,
  );
});

test("SEC-109: cfg.environment=production enforces https BASE_URL even when NODE_ENV=development", () => {
  const r = start({
    NODE_ENV: "development",
    BASE_URL: "http://localhost:3000",
    QCP_STATE: stateFolder(
      { federalOnly: true },
      { environment: "production", auth: { localSignIn: "off" } },
    ),
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Refusing to start: BASE_URL must be https:\/\//);
});
