// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the opt-in demo command for real: it fills an empty folder named by QCP_DB_DIR, and a second run refuses and changes nothing, so it can never damage a database that already has users.
 * @module demo.cli.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic demo users and cases written to a temporary folder that the test deletes.
 * Access: none - the test runs the seed command as a developer would; it never touches data/pgdata.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const seed = (env: Record<string, string>) =>
  spawnSync("node", ["--import", "tsx", "tools/demo/seed.ts"], {
    env: { ...process.env, QCP_ALLOW_DEV_KEY: "1", ...env },
    encoding: "utf8",
    timeout: 120_000,
  });

test("seeding fills an empty folder from QCP_DB_DIR, and a second run refuses and says why", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "seedcli-")), "db");
  try {
    const first = seed({ QCP_DB_DIR: dir });
    assert.equal(first.status, 0, first.stderr);
    assert.match(
      first.stdout,
      new RegExp(`into ${dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`),
      "it must seed the folder it was told to, not the default",
    );
    const second = seed({ QCP_DB_DIR: dir });
    assert.equal(second.status, 1);
    assert.match(second.stderr, /already has \d+ users/);
  } finally {
    rmSync(join(dir, ".."), { recursive: true, force: true });
  }
});
