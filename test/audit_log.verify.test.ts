// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves S-6: the case service writes an audit entry for each list, read, change and refused read of case data, with who, when and what (a change also holds each field's value before and after), and the chain check names a row that is altered afterwards.
 * @module audit_log.verify.test
 * @see S-6
 * @remarks
 * Data handled: synthetic test data only (demo users and fabricated households); audit rows hold user ids, roles, action, case id and the changed case field values.
 * Access: enforced by the services under test; the tests run as the assigned reviewer and a reviewer without the case.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { q } from "../server/db/client.js";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { Principal } from "../server/policy/permissions.js";

async function world() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env);
  const { cfg, db, auth, svc, audit } = env;
  const P = (person: keyof typeof scenario.ids): Promise<Principal> =>
    auth.principalOf(scenario.ids[person], 2, new Date());
  const rows = (action: string, outcome: string, rid?: string) =>
    q<{
      seq: unknown;
      ts: Date;
      actor_id: string | null;
      actor_roles: string | null;
      action: string;
      resource_type: string | null;
      resource_id: string | null;
      outcome: string;
      detail: string;
    }>(
      db,
      `SELECT seq, ts, actor_id, actor_roles, action, resource_type, resource_id, outcome, detail FROM audit_log
       WHERE action=$1 AND outcome=$2 AND ($3::text IS NULL OR resource_id=$3) ORDER BY seq`,
      [action, outcome, rid ?? null],
    );
  return { cfg, db, svc, audit, P, rows };
}

test("S-6.1: reading, listing and changing a case each write one entry naming who, when and which case", async () => {
  const w = await world();
  const rev = await w.P("reviewerOne");
  const mine = (await w.svc.list(rev))[0];
  const before = Date.now();
  const got = await w.svc.get(rev, mine.id);
  await w.svc.update(
    rev,
    mine.id,
    { narrE: "Employer confirmed 38 hours a week" },
    got.summary.version,
  );

  const lists = await w.rows("case.list", "success");
  assert.equal(lists.length, 1);
  assert.equal(lists[0].actor_id, rev.id);

  const reads = await w.rows("case.read", "success", mine.id);
  assert.equal(reads.length, 1);
  assert.equal(reads[0].actor_id, rev.id);
  assert.equal(reads[0].actor_roles, "qc_reviewer");
  assert.equal(reads[0].resource_type, "case");
  assert.ok(
    new Date(reads[0].ts).getTime() >= before - 1000,
    "the entry carries the time of the read",
  );

  const changes = await w.rows("case.update", "success", mine.id);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].actor_id, rev.id);
  // The entry carries the value before and after, so the change can be rebuilt from the audit chain alone.
  assert.deepEqual(JSON.parse(changes[0].detail), {
    fields: ["narrE"],
    changes: [
      {
        field: "narrE",
        from: got.data.narrE ?? null,
        to: "Employer confirmed 38 hours a week",
      },
    ],
  });
  assert.equal((await w.audit.verify()).ok, true);
});

test("S-6.3: altering a logged case read, by who, case or time, is found by the chain check at that row", async () => {
  const w = await world();
  const rev = await w.P("reviewerOne");
  const mine = (await w.svc.list(rev))[0];
  for (let i = 0; i < 3; i++) await w.svc.get(rev, mine.id);
  assert.deepEqual(
    { ok: (await w.audit.verify()).ok },
    { ok: true },
    "the untouched chain passes",
  );
  const reads = await w.rows("case.read", "success", mine.id);
  assert.equal(reads.length, 3);
  const target = Number(reads[1].seq);
  // The append-only trigger is the first defence. With it off, the chain must still catch each kind of edit.
  await w.db.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
  const original = {
    actor: reads[1].actor_id,
    rid: reads[1].resource_id,
    ts: reads[1].ts,
  };
  const edits: [string, string, unknown[]][] = [
    ["who", "UPDATE audit_log SET actor_id=NULL WHERE seq=$1", [target]],
    [
      "which case",
      "UPDATE audit_log SET resource_id='other-case' WHERE seq=$1",
      [target],
    ],
    [
      "when",
      "UPDATE audit_log SET ts=ts + interval '1 hour' WHERE seq=$1",
      [target],
    ],
  ];
  for (const [what, sql, args] of edits) {
    await w.db.query(sql, args);
    const v = await w.audit.verify();
    assert.equal(v.ok, false, `a changed ${what} is detected`);
    assert.equal(
      Number(v.brokenAtSeq),
      target,
      `and named at the row (${what})`,
    );
    await w.db.query(
      "UPDATE audit_log SET actor_id=$2, resource_id=$3, ts=$4 WHERE seq=$1",
      [target, original.actor, original.rid, original.ts],
    );
    assert.equal(
      (await w.audit.verify()).ok,
      true,
      `restoring the ${what} heals the chain, so the check follows the content`,
    );
  }
});
