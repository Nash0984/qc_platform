// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies agency setup is explicit and repeated runtime checks do not create business or policy rows.
 * @module restart.test
 * @remarks
 * Data handled: temporary database configuration only; no users, cases, or policy rules are created.
 * Access: none - test code.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openLocalDb } from "../server/db/client.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";
import { bindAgency } from "../server/db/agency.js";
import { assertDeployment } from "../server/domain/ops.js";
import { assertWorkflowMarksConfigured } from "../server/domain/stages.js";
import { loadStateConfig } from "../server/config.js";

test("runtime guards are read-only after explicit agency provisioning", async () => {
  const dir = mkdtempSync(join(tmpdir(), "qcp-"));
  const cfg = loadStateConfig();
  try {
    for (let start = 0; start < 3; start += 1) {
      const db = await openLocalDb(dir);
      try {
        if (start === 0) {
          await assert.rejects(
            bindAgency(db, cfg.agencyId, { allowMigrationLogin: true }),
            /npm run agency:configure/,
          );
          await assert.rejects(
            assertWorkflowMarksConfigured(db, cfg),
            /npm run agency:configure/,
          );
          await assert.rejects(
            assertDeployment(db, cfg),
            /npm run agency:configure/,
          );
          await configureAgencyDatabase(db, cfg);
        }

        const before = await configuredRows(db);
        assert.equal(
          await bindAgency(db, cfg.agencyId, { allowMigrationLogin: true }),
          "migration-mapped",
        );
        await assertWorkflowMarksConfigured(db, cfg);
        await assertDeployment(db, cfg);
        assert.deepEqual(await configuredRows(db), before);
        assert.deepEqual(await businessRows(db), {
          users: 0,
          cases: 0,
          jurisdictions: 0,
          rule_records: 0,
        });
      } finally {
        await db.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function configuredRows(db: Awaited<ReturnType<typeof openLocalDb>>) {
  return {
    agency: (
      await db.query(
        "SELECT role_name, agency_id, purpose FROM db_login_agency ORDER BY role_name",
      )
    ).rows,
    deployment: (
      await db.query(
        "SELECT environment, agency_id FROM deployment_marker ORDER BY agency_id",
      )
    ).rows,
    stages: (
      await db.query("SELECT kind, idx FROM workflow_marks ORDER BY kind")
    ).rows,
  };
}

async function businessRows(db: Awaited<ReturnType<typeof openLocalDb>>) {
  return (
    await db.query<{
      users: number;
      cases: number;
      jurisdictions: number;
      rule_records: number;
    }>(
      `SELECT
        (SELECT count(*)::int FROM users) AS users,
        (SELECT count(*)::int FROM cases) AS cases,
        (SELECT count(*)::int FROM jurisdictions) AS jurisdictions,
        (SELECT count(*)::int FROM rule_records) AS rule_records`,
    )
  ).rows[0];
}
