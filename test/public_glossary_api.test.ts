// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the staff public glossary draft API enforces program-label length at its documented boundary.
 * @module public_glossary_api.test
 * @remarks Data handled: throwaway glossary drafts in an isolated test database; no agency data.
 * Access: signs in a test QC supervisor with language-management permission.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

test("staff can save an 80-character program label but not an 81-character label", async (t) => {
  const e = await apiEnv();
  t.after(() => e.app.close());
  const staff = await createTestActor(e, {
    name: "Public glossary editor",
    roles: ["qc_supervisor"],
  });
  const session = await staff.signIn();
  const draft = (key: string, program: string) => ({
    key,
    jurisdiction: "US",
    program,
    term: "Program term",
    definition: "A plain-language description of this program term.",
    sources: [{ label: "Official source", url: "https://example.gov/policy" }],
  });

  const accepted = await e.call(
    session,
    "POST",
    "/api/language-access/public-glossary/versions",
    draft("program_label_limit_80", "P".repeat(80)),
  );
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
  assert.equal((accepted.json as { version: number }).version, 1);

  const rejected = await e.call(
    session,
    "POST",
    "/api/language-access/public-glossary/versions",
    draft("program_label_limit_81", "P".repeat(81)),
  );
  assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
  assert.equal((rejected.json as { error: string }).error, "invalid_input");

  const stored = await e.db.query<{ program: string }>(
    `SELECT program FROM public_glossary_versions
      WHERE entry_key IN ($1, $2)
      ORDER BY entry_key`,
    ["program_label_limit_80", "program_label_limit_81"],
  );
  assert.deepEqual(stored.rows, [{ program: "P".repeat(80) }]);
});
