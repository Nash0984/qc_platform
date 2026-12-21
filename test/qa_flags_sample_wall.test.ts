// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the daily flag list never lists a case that is in the QC sample and records how many it left out, the State's sample window, and the FNS-safe defaults and limits of the QC safeguard settings.
 * @module qa_flags_sample_wall.test
 * @see X-2.6
 * @remarks
 * Data handled: synthetic cases and one test user only; no real data.
 * Access: none - runs in an in-memory test database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { bootWorld } from "./support.js";
import { QaFlagService } from "../server/domain/qa_flags.js";
import { caseKeyOf } from "../server/iee/mapping.js";

const KEY = "44".repeat(32);

test("a sampled case is left off the daily flag list", async () => {
  const e = await bootWorld();
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('u1',$1,'u1@example.test','u1','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO qa_flag_rules (id, agency_id, name, field, op, value, created_by) VALUES ($1,$2,'High earnings','earnedCents','gt',100000,'u1')",
    [randomUUID(), agency],
  );
  await e.db.query(
    "INSERT INTO sample_list (agency_id, sample_month, case_type, review_no, case_number, loaded_by) VALUES ($1,'2026-09','Active','R-1','2001','u1')",
    [agency],
  );
  const ex = randomUUID();
  await e.db.query(
    "INSERT INTO iee_extracts (id, agency_id, source_label, mapping_id, mapping_version, files_sha256, n_cases, n_rejects, loaded_by) VALUES ($1,$2,'x','m',1,$3,2,0,'u1')",
    [ex, agency, createHash("sha256").update(ex).digest("hex")],
  );
  for (const num of ["2001", "2002"])
    await e.db.query(
      "INSERT INTO iee_cases (id, extract_id, agency_id, case_key, canonical) VALUES ($1,$2,$3,$4,$5)",
      [
        randomUUID(),
        ex,
        agency,
        caseKeyOf(KEY, num),
        JSON.stringify({
          workerRef: "W1",
          earnedCents: { ok: true, value: 200000 },
        }),
      ],
    );
  const svc = new QaFlagService(e.db, e.cfg, e.audit, () => KEY);
  const r = (await svc.generate("2026-10-16"))!;
  assert.equal(r.items, 1);
  const keys = (
    await e.db.query<{ case_key: string }>("SELECT case_key FROM qa_flag_items")
  ).rows.map((x) => x.case_key);
  assert.deepEqual(keys, [caseKeyOf(KEY, "2002")]);
  const detail = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='qa.flags.generate'",
    )
  ).rows[0]?.detail;
  assert.equal(
    (typeof detail === "string" ? JSON.parse(detail) : detail)?.skippedSampled,
    1,
  );
});

test("a State's window leaves out only recently sampled cases, and the window is at least 12 months", async () => {
  const { sampledCaseKeys, firstMonth } =
    await import("../server/domain/sample_wall.js");
  assert.equal(
    firstMonth(new Date("2026-10-16T00:00:00Z"), 12, "UTC"),
    "2025-11",
  );
  // 9 pm in New York on 31 Oct: the agency is still in October, so the 12-month window starts in November 2025, not December.
  assert.equal(
    firstMonth(new Date("2026-11-01T01:00:00Z"), 12, "America/New_York"),
    "2025-11",
  );
  assert.equal(
    firstMonth(new Date("2026-11-01T01:00:00Z"), 12, "UTC"),
    "2025-12",
  );
  const e = await bootWorld();
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('u1',$1,'u1@example.test','u1','human','active')",
    [agency],
  );
  for (const [m, n, r] of [
    ["2024-01", "3001", "R-1"],
    ["2026-09", "3002", "R-2"],
  ])
    await e.db.query(
      "INSERT INTO sample_list (agency_id, sample_month, case_type, review_no, case_number, loaded_by) VALUES ($1,$2,'Active',$3,$4,'u1')",
      [agency, m, r, n],
    );
  const all = await sampledCaseKeys(
    e.db,
    agency,
    KEY,
    e.cfg.accountManagement.workHours.timeZone,
  );
  assert.equal(all.size, 2);
  const recent = await sampledCaseKeys(
    e.db,
    agency,
    KEY,
    e.cfg.accountManagement.workHours.timeZone,
    12,
    new Date("2026-10-16T00:00:00Z"),
  );
  assert.deepEqual([...recent], [caseKeyOf(KEY, "3002")]);
});

test("the QC safeguard defaults are the FNS-safe ones, and a window under 12 months is refused", async () => {
  const { AgencyConfigSchema } = await import("../server/config.js");
  const e = await bootWorld();
  assert.equal(e.cfg.qcSafeguards.ruleZ, 2.326);
  assert.equal(e.cfg.qcSafeguards.errorLabel, "fns");
  assert.equal(e.cfg.qcSafeguards.sampleWallMonths, undefined);
  const block = AgencyConfigSchema.shape.qcSafeguards;
  assert.equal(block.safeParse({ sampleWallMonths: 6 }).success, false);
  assert.equal(block.safeParse({ ruleZ: 1.5 }).success, false);
  assert.equal(
    block.safeParse({
      sampleWallMonths: 24,
      ruleZ: 3,
      errorLabel: "any_variance",
    }).success,
    true,
  );
});
