// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies public-reference feature timing boundaries, source labels and refusal of direct agency publication.
 * @module public_qc_reference.test
 * @remarks
 * Data handled: invented public-format quality-control rows and local analysis outputs; no agency records.
 * Access: isolated test runner; no external requests or model activation.
 */
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { publicReferenceCase } from "../server/domain/public_qc_reference.js";
import { learnRules } from "../server/domain/second_look_train.js";
import { publishLearned } from "../server/domain/second_look_publish.js";

const row = {
  type: "row",
  SOURCE_RELEASE: "invented-public-format-fixture-fy2022",
  SOURCE_YEAR: 2022,
  SOURCE_RECORD: 1,
  YRMONTH: "202110",
  STATE: "24",
  CERTHHSZ: "3",
  LASTCERT: "0",
  STATUS: "2",
  AMTERR: "24",
};

test("public reference maps documented covariates without inventing financial inputs", () => {
  const mapped = publicReferenceCase(row);
  assert.equal(
    Object.values(mapped.features).filter((value) => value.ok).length,
    2,
  );
  assert.deepEqual(mapped.features.HH_size_n, { ok: true, value: 3 });
  assert.deepEqual(mapped.features.months_since_cert_n, { ok: true, value: 0 });
  assert.equal(mapped.features.gross_by_hh_size.ok, false);
  assert.equal(mapped.features.rawben_rel_max.ok, false);
  assert.equal(mapped.month, "2021-10");
  assert.equal(mapped.error, true);
  assert.equal(mapped.errorDollars, 24);
  assert.equal(mapped.errorDirection, "over");
});

test("changing public labels never changes candidate features", () => {
  const over = publicReferenceCase(row);
  const correct = publicReferenceCase({ ...row, STATUS: "1", AMTERR: "0" });
  const under = publicReferenceCase({ ...row, STATUS: "3", AMTERR: "18" });
  assert.deepEqual(over.features, correct.features);
  assert.deepEqual(over.features, under.features);
  assert.equal(correct.error, false);
  assert.equal(correct.errorDirection, undefined);
  assert.equal(under.error, true);
  assert.equal(under.errorDirection, "under");
});

test("missing, noninteger and negative public covariates remain unavailable rather than zero", () => {
  for (const value of [null, "", ".", "-1", "1.5", "NaN"]) {
    const result = publicReferenceCase({
      ...row,
      LASTCERT: value,
      CERTHHSZ: value,
    });
    assert.equal(result.features.months_since_cert_n.ok, false);
    assert.equal(result.features.HH_size_n.ok, false);
  }
  assert.equal(
    publicReferenceCase({ ...row, CERTHHSZ: "0" }).features.HH_size_n.ok,
    false,
  );
});

test("public source projection refuses outcome features and invalid source periods", () => {
  assert.throws(() => publicReferenceCase({ ...row, ELEMENT1: "311" }));
  assert.throws(() => publicReferenceCase({ ...row, STATUS: "4" }));
  assert.throws(() => publicReferenceCase({ ...row, AMTERR: null }));
  assert.throws(() => publicReferenceCase({ ...row, AMTERR: "Infinity" }));
  assert.throws(() => publicReferenceCase({ ...row, YRMONTH: "202213" }));
  assert.throws(
    () => publicReferenceCase({ ...row, YRMONTH: "202210" }),
    /fiscal-year/,
  );
});

test("public hypotheses cannot be directly published into any agency candidate folder", async () => {
  const result = await learnRules({
    train: [],
    validation: [],
    provenance: "public_reference",
  });
  const directory = mkdtempSync(join(tmpdir(), "qc-public-publish-"));
  try {
    assert.equal(result.card.claimAllowed, false);
    assert.equal(result.card.provenance, "public_reference");
    assert.deepEqual(result.card.confidenceBound, {
      method: "one_sided_wilson",
      z: 2.326,
    });
    assert.throws(
      () => publishLearned(directory, "learned_public_fixture.csv", result),
      /Public-reference hypotheses cannot be published as agency candidates/,
    );
    assert.equal(existsSync(join(directory, "lists")), false);
    assert.equal(existsSync(join(directory, "MANIFEST.json")), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("invalid confidence settings fail before native mining or model publication", async () => {
  for (const z of [NaN, Infinity, 0, -1]) {
    await assert.rejects(
      learnRules({ train: [], validation: [], provenance: "seeded", z }),
      /finite positive/,
    );
  }
});
