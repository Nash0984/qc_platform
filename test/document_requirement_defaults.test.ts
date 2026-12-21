// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the default document requirements every agency starts with: each default is backed by a quote found word for word in a stored source, the federal income default leaves maxAgeDays unset (7 CFR 273.10(c)(1)(ii) defines a 30-day lookback period, not a hard document-expiration cutoff), seeding adds each default once as an unapproved candidate, and a second person approves it.
 * @module document_requirement_defaults.test
 * @see 7 CFR 273.10(c)(1)(ii); settings/policy/base.json
 * @remarks
 * Data handled: test-only requirement rows; no case data.
 * Access: enforced by the services under test; the tests run as policy staff and a QC director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { DocumentService } from "../server/domain/documents/service.js";
import { DocumentRequirementService } from "../server/domain/documents/requirements.js";
import { DOC_TYPES } from "../server/domain/documents/reference.js";
import { documentText, loadSourceManifest } from "../server/rules/sources.js";
import { loadStateConfig } from "../server/config.js";

const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
const INCOME_CODE = "INCOME.RECENT_30";

test("every default names real document types and a quote found in its stored source", () => {
  const defaults = loadStateConfig("demo").documents.requirementDefaults;
  assert.ok(defaults.length > 0);
  const manifest = loadSourceManifest();
  for (const d of defaults) {
    for (const t of d.acceptedTypes)
      assert.ok(DOC_TYPES.includes(t), `${d.code}: unknown type ${t}`);
    const doc = manifest.find((s) => s.id === d.sourceId);
    assert.ok(doc, `${d.code}: no stored source ${d.sourceId}`);
    assert.ok(
      norm(documentText(doc)).includes(norm(d.quote)),
      `${d.code}: quote not found in ${d.sourceId}`,
    );
  }
});

test("the federal default for income evidence does not impose a hard document-age expiration limit", () => {
  const income = loadStateConfig("demo").documents.requirementDefaults.find(
    (d) => d.code === INCOME_CODE,
  );
  assert.equal(income?.maxAgeDays, null);
});

test("seeding adds a default once as a candidate, and a second person approves it", async () => {
  const e = await apiEnv();
  const docs = new DocumentService(e.db, e.cfg, e.audit, () => "2026-10-14");
  const requirements = new DocumentRequirementService(e.db, e.cfg, docs);
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const director = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const policyP = await e.auth.principalOf(policy.id, 2, new Date());
  const directorP = await e.auth.principalOf(director.id, 2, new Date());

  // Start-up already seeded the agency, so a second run adds nothing.
  assert.deepEqual(await requirements.seedDefaults(), []);
  const row = (await requirements.listRequirements(policyP)).find(
    (r) => r.code === INCOME_CODE,
  );
  assert.ok(row);
  assert.equal(row.status, "candidate");
  assert.equal(row.origin, "default");
  assert.equal(row.maxAgeDays, null);

  const d = e.cfg.documents.requirementDefaults.find(
    (x) => x.code === INCOME_CODE,
  )!;
  await requirements.approveRequirement(directorP, row.id, {
    basis: d.basis,
    sourceId: d.sourceId,
    quote: d.quote,
  });
  const after = (await requirements.listRequirements(policyP)).find(
    (r) => r.code === INCOME_CODE,
  );
  assert.equal(after?.status, "approved");
  assert.equal(after?.approvedBy, director.id);
});
