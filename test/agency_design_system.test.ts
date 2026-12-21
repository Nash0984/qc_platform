// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the design system API: an administrator picks an installed design, other agencies are unchanged, signed-out and reviewer requests are refused, and the database role cannot read or change another agency's saved design.
 * @module agency_design_system.test
 * @remarks
 * Data handled: none - fictional agencies and demo accounts only.
 * Access: none - test; signs in as the demo administrator and a reviewer.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { DESIGN_SYSTEMS_PATH as path } from "../shared/design_systems.js";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv, bootWorld } from "./support.js";

test("an agency administrator chooses an installed design without changing other agencies", async () => {
  const e = await apiEnv();
  const other = await bootWorld(undefined, "de");
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewerActor = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const adminActor = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const admin = await adminActor.signIn();
  const reviewer = await reviewerActor.signIn();
  assert.deepEqual((await e.call({}, "GET", path)).json, {
    active: "qc-standard",
    unavailable: false,
    installed: ["qc-standard", "harbor"],
  });
  assert.equal((await e.call({}, "PUT", path, { id: "harbor" })).status, 401);
  assert.equal(
    (await e.call(reviewer, "PUT", path, { id: "harbor" })).status,
    403,
  );
  assert.equal(
    (
      await e.call(admin, "PUT", path, {
        id: "harbor",
        agencyId: other.cfg.agencyId,
      })
    ).status,
    400,
  );
  const unavailable = await e.call(admin, "PUT", path, { id: "not-installed" });
  assert.equal(unavailable.status, 400);
  assert.equal(
    z.object({ error: z.string() }).parse(unavailable.json).error,
    "design_system_unavailable",
  );
  assert.equal(
    (await e.call(admin, "PUT", path, { id: "harbor" })).status,
    200,
  );
  assert.deepEqual((await e.call({}, "GET", path)).json, {
    active: "harbor",
    unavailable: false,
    installed: ["qc-standard", "harbor"],
  });
  assert.deepEqual((await other.app.inject(path)).json(), {
    active: "qc-standard",
    unavailable: false,
    installed: ["qc-standard"],
  });
  assert.equal(
    (await e.call(admin, "PUT", path, { id: "harbor" })).status,
    200,
  );
  const audit = await e.db.query<{ detail: string }>(
    "SELECT detail FROM audit_log WHERE action='config.design_system' AND agency_id=$1",
    [e.cfg.agencyId],
  );
  assert.equal(audit.rows.length, 1);
  assert.equal(
    z
      .object({ designSystem: z.string() })
      .parse(JSON.parse(audit.rows[0].detail)).designSystem,
    "harbor",
  );
  await e.db.query(
    "UPDATE agency_design_system SET design_system_id=$1 WHERE agency_id=$2",
    ["retired-pack", e.cfg.agencyId],
  );
  assert.deepEqual((await e.call({}, "GET", path)).json, {
    active: "qc-standard",
    unavailable: true,
    installed: ["qc-standard", "harbor"],
  });
  assert.equal(
    (await e.call(admin, "PUT", path, { id: "qc-standard" })).status,
    200,
  );
  assert.equal(
    z
      .object({ unavailable: z.boolean() })
      .parse((await e.call({}, "GET", path)).json).unavailable,
    false,
  );
});

test("the database app role cannot read or update another agency’s saved design", async () => {
  const e = await bootWorld();
  await e.db.query(
    "INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2), ($3, $4)",
    [e.cfg.agencyId, "qc-standard", "other-agency", "harbor"],
  );
  await e.db.exec("SET ROLE qcp_app");
  try {
    const visible = await e.db.query<{ agency_id: string }>(
      "SELECT agency_id FROM agency_design_system",
    );
    assert.deepEqual(
      visible.rows.map((row) => row.agency_id),
      [e.cfg.agencyId],
    );
    const blocked = await e.db.query(
      "UPDATE agency_design_system SET design_system_id=$1 WHERE agency_id=$2 RETURNING agency_id",
      ["qc-standard", "other-agency"],
    );
    assert.deepEqual(blocked.rows, []);
    await assert.rejects(
      e.db.query("INSERT INTO agency_design_system VALUES ($1, $2)", [
        "third-agency",
        "harbor",
      ]),
      /row-level security/,
    );
  } finally {
    await e.db.exec("RESET ROLE");
  }
});
