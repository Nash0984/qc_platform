// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the hosted test helper reports no server software when the folder lacks initdb and pg_ctl, so the hosted tests skip. CircleCI has pg_config and the client tools but runs its Postgres in Docker, and the hosted tests used to fail there.
 * @module hosted_cluster.test
 * @remarks
 * Data handled: none - uses an empty temporary folder.
 * Access: none - test code only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCluster } from "./hosted_cluster.js";

test("a folder without initdb and pg_ctl means no server software, so the hosted tests skip instead of failing", async () => {
  const empty = mkdtempSync(join(tmpdir(), "qcp-no-pg-"));
  try {
    assert.equal(await startCluster({ QCP_PG_BIN: empty }), undefined);
  } finally {
    rmSync(empty, { recursive: true, force: true });
  }
});
