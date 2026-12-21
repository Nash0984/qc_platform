// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of desk aids and handouts generated from the rule store (X-19.13): the aid prints each rule's edition and the manual section that cites it and links its training module; changing a rule changes the aid's edition and flags the module.
 * @module desk_aids.test
 * @see X-19.13
 * @remarks
 * Data handled: isolated test accounts, one installed rule, and an invented manual page.
 * Access: runs as accounts created by this test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { ManualService } from "../server/domain/manual.js";
import { AlertService } from "../server/domain/alerts.js";
import { TrainingService } from "../server/domain/training.js";
import { DeskAidService } from "../server/domain/desk_aids.js";

const RULE = "snap.ded.std_size_cap"; // cites 7 CFR 273.9(d)(1)(i)

async function world() {
  const e = await apiEnv();
  const rule = readRuleFiles().find(({ rule }) => rule.id === RULE)?.rule;
  assert.ok(rule, `the checked-in rule ${RULE} exists`);
  await installRuleFixture(e, [rule]);
  const trainer = await createTestActor(e, {
    name: "Test trainer",
    roles: ["trainer"],
  });
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  const manual = new ManualService(
    e.db,
    e.cfg,
    e.audit,
    new AlertService(e.db, e.cfg, e.audit),
  );
  const prof = await manual.saveProfile(policy.principal, {
    name: "Numbered headings",
    profile: {
      mode: "heading",
      pattern: "^(?<section>\\d+(?:\\.\\d+)*)\\s+(?<title>.+)$",
    },
  });
  await manual.loadBook(policy.principal, {
    family: "Test handbook",
    title: "Test handbook",
    edition: "2026",
    profileId: prof.id,
    text: "273.9 Income and deductions\nThe standard deduction depends on household size, up to a set size.\n",
  });
  const mod = await new TrainingService(e.db, e.cfg, e.audit).createModule(
    trainer.principal,
    {
      code: "DED-1",
      title: "Deductions basics",
    },
  );
  const aids = new DeskAidService(e.db, e.cfg, e.audit, () => "2026-10-15");
  return {
    e,
    aids,
    trainer: trainer.principal,
    reviewer: reviewer.principal,
    mod,
  };
}

test("X-19.13: a desk aid prints the rule edition, the manual section and the training module that uses it", async () => {
  const w = await world();
  const aid = await w.aids.create(w.trainer, {
    title: "Standard deduction desk aid",
    ruleIds: [RULE],
    moduleId: w.mod.id,
  });
  const entry = aid.entries[0];
  assert.equal(entry.inForce, true);
  assert.match(entry.ruleEdition ?? "", /^\d{4}-\d{2}-\d{2}\.[0-9a-f]{10}$/);
  assert.deepEqual(
    entry.manual.map((m) => [m.book, m.edition, m.section]),
    [["Test handbook", "2026", "273.9"]],
  );
  assert.equal(aid.module?.code, "DED-1");
  assert.match(aid.text, /Rule edition: /);
  assert.match(aid.text, /Manual: Test handbook \(2026\) section 273\.9/);
  assert.match(aid.text, /training module DED-1: Deductions basics/);
  const again = await w.aids.get(w.reviewer, aid.id);
  assert.equal(again.edition, aid.edition, "same rules give the same edition");
  assert.equal(Reflect.get(again, "moduleFlagged"), undefined);
});

test("X-19.13: changing a rule changes the aid's edition and flags its module", async () => {
  const w = await world();
  const aid = await w.aids.create(w.trainer, {
    title: "Standard deduction desk aid",
    ruleIds: [RULE],
    moduleId: w.mod.id,
  });
  await w.e.db.query(
    "UPDATE rule_records SET record = jsonb_set(record, '{value}', '7'::jsonb), updated_at = now() WHERE id=$1",
    [RULE],
  );
  assert.equal(await w.aids.ruleChanged(RULE, w.trainer.id), 1);
  const after = await w.aids.get(w.reviewer, aid.id);
  assert.notEqual(after.edition, aid.edition);
  assert.notEqual(after.entries[0].ruleEdition, aid.entries[0].ruleEdition);
  assert.equal(after.entries[0].value, "7 count");
  const flags = await w.aids.flags(w.trainer, w.mod.id);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].oldEdition, aid.edition);
  assert.equal(flags[0].newEdition, after.edition);
  assert.deepEqual(flags[0].ruleIds, [RULE]);
  await w.aids.reviewFlag(w.trainer, flags[0].id);
  assert.equal((await w.aids.flags(w.trainer, w.mod.id)).length, 0);
});

test("X-19.13: only a training author makes an aid, and only from rules in the rule store", async () => {
  const w = await world();
  await assert.rejects(
    w.aids.create(w.reviewer, { title: "Mine", ruleIds: [RULE] }),
    /permission/,
  );
  await assert.rejects(
    w.aids.create(w.trainer, { title: "Bad", ruleIds: ["no.such.rule"] }),
    /no\.such\.rule/,
  );
});
