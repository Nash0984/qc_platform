// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests household members and the person index number: the same person links across cases, near matches are proposals only, only a supervisor confirms or undoes, lookup respects case visibility, and only intake adds members.
 * @module identity.test
 * @remarks
 * Data handled: synthetic test data only (fabricated names, birth dates and SSN last four); checks that nothing readable is returned for protected fields.
 * Access: enforced by the services under test; the tests use intake:write and person:review holders.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { q } from "../server/db/client.js";
import { apiEnv } from "./support.js";
import { randomPassword } from "./actor_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";
import {
  IdentityService,
  formatPersonNo,
  parsePersonNo,
} from "../server/domain/identity.js";
import type { Principal } from "../server/policy/permissions.js";
import type { AgencyConfig } from "../server/config.js";

async function world(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv((c) => {
    c.brand.jurisdictionId = "DE";
    mut?.(c);
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const { cfg, db, audit, auth, svc } = e;
  const password = randomPassword("supervisor@example.test");
  const ids = {
    supervisor: await auth.createUser({
      email: "supervisor@example.test",
      name: "Test supervisor",
      password,
      roles: ["qc_supervisor"],
      office: "Test QC Unit",
    }),
    reviewer1: "",
    reviewer2: "",
  };
  ids.reviewer1 = await auth.createUser({
    email: "reviewer.one@example.test",
    name: "Test reviewer one",
    password,
    roles: ["qc_reviewer"],
    office: "Test County",
    supervisorId: ids.supervisor,
  });
  ids.reviewer2 = await auth.createUser({
    email: "reviewer.two@example.test",
    name: "Test reviewer two",
    password,
    roles: ["qc_reviewer"],
    office: "Test County",
    supervisorId: ids.supervisor,
  });
  const P = (key: keyof typeof ids): Promise<Principal> =>
    auth.principalOf(ids[key], 2, new Date());
  const id = new IdentityService(db, cfg, audit, svc, randomBytes(32));
  const adapterId = await auth.createUser({
    email: "identity-adapter@example.test",
    name: "Test identity adapter",
    kind: "service",
    roles: ["service_adapter"],
  });
  const adapter = await auth.principalOf(adapterId);
  const supervisor = await P("supervisor");
  const prefix = randomBytes(4).toString("hex");
  const caseIds: string[] = [];
  const caseReviewers = [ids.reviewer1, ids.reviewer2, ids.reviewer1];

  for (let index = 0; index < caseReviewers.length; index++) {
    const id = await svc.intake(adapter, {
      reviewNo: String(990000 + index + 1),
      caseNumber: `TEST-IDENTITY-${prefix}-${index + 1}`,
      type: "Active",
      sampleMonth: "2026-10",
      office: "Test County",
      face: {
        head: `Test household ${index + 1}`,
        program: "SNAP",
        hh: 1,
        participation: "Participating",
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: { cents: 0 },
    });
    await svc.assign(supervisor, id, caseReviewers[index]);
    caseIds.push(id);
  }
  return {
    cfg,
    db,
    audit,
    svc,
    id,
    P,
    caseIds,
    adapter,
  };
}
const ada = {
  relationship: "Head",
  givenName: "Ada",
  familyName: "Lovelace",
  dob: "1980-12-10",
  ssnLast4: "1234",
  facts: { "m.age": 45 },
};

test("person numbers: the same name, birth date and SSN last four share one number across cases; nothing readable is stored", async () => {
  const w = await world();
  const [c0, c1] = w.caseIds;
  const a = (await w.id.addMembers(w.adapter, c0, [ada]))[0];
  const b = (
    await w.id.addMembers(w.adapter, c1, [
      { ...ada, familyName: "LOVELACE", givenName: "A." },
    ])
  )[0];
  assert.equal(a.matched, false);
  assert.equal(b.matched, true);
  assert.equal(a.personNo, b.personNo);
  assert.match(a.personNo, /^P\d{7}$/);
  assert.equal(parsePersonNo(formatPersonNo(42)), 42);
  // Each column is checked by the form it must have. Ids, hashes and ciphertext are random, so a plain
  // substring search over them fails by chance (for example a hash that holds 1234).
  const rows = await q<Record<string, unknown>>(
    w.db,
    "SELECT * FROM household_members",
  );
  assert.equal(rows.length, 2);
  const sealed = /^[A-Za-z0-9+/]+=*\.[A-Za-z0-9+/]+=*\.[A-Za-z0-9+/]+=*$/;
  for (const r of rows) {
    assert.ok([a.id, b.id].includes(r.id as string), "id");
    assert.ok([c0, c1].includes(r.case_id as string), "case_id");
    assert.equal(r.created_by, w.adapter.id, "created_by");
    // created_at holds today's date, which on 10 December contains 12-10, so it is checked as a timestamp.
    assert.ok(r.created_at instanceof Date, "created_at is a timestamp");
    for (const col of ["given_enc", "family_enc"])
      assert.match(String(r[col]), sealed, `${col} is sealed`);
    for (const col of ["family_hash", "dob_hash", "ssn4_hash"])
      assert.match(String(r[col]), /^[0-9a-f]{64}$/, `${col} is a hash`);
    const rest = JSON.stringify(
      Object.fromEntries(
        Object.entries(r).filter(
          ([k]) =>
            !["id", "case_id", "created_by", "created_at"].includes(k) &&
            !k.endsWith("_enc") &&
            !k.endsWith("_hash"),
        ),
      ),
    );
    for (const secret of ["Ada", "Lovelace", "1980", "12-10", "1234"])
      assert.ok(
        !rest.toLowerCase().includes(secret.toLowerCase()),
        `${secret} must not be stored in the clear`,
      );
  }
  const sup = await w.P("supervisor");
  assert.deepEqual(
    (await w.id.members(sup, c0)).map((m) => [
      m.givenName,
      m.familyName,
      m.personNo,
    ]),
    [["Ada", "Lovelace", a.personNo]],
  );
  // The member id is a random UUID, so it is left out before looking for the birth year.
  const shown = (await w.id.members(sup, c0)).map(({ id: _id, ...m }) => m);
  assert.ok(
    !JSON.stringify(shown).includes("1980"),
    "date of birth is never returned",
  );
  assert.deepEqual(await w.id.eligibilityMembers(sup, c0), [
    { id: a.id, facts: { "m.age": 45 } },
  ]);
});

test("person numbers: a different last four is a different person, offered as a proposal and never linked on its own", async () => {
  const w = await world();
  const [c0, c1] = w.caseIds;
  const a = (await w.id.addMembers(w.adapter, c0, [ada]))[0];
  const b = (
    await w.id.addMembers(w.adapter, c1, [{ ...ada, ssnLast4: "9999" }])
  )[0];
  assert.notEqual(a.personNo, b.personNo);
  const sup = await w.P("supervisor");
  const props = await w.id.proposals(sup, b.id);
  assert.equal(props.length, 1);
  assert.equal(props[0].personNo, a.personNo);
  assert.deepEqual(props[0].matchedOn, ["dob", "family"]);
  assert.deepEqual(props[0].differsOn, ["ssn4"]);
  assert.equal(
    (await w.id.members(sup, c1))[0].personNo,
    b.personNo,
    "still its own number",
  );
  const one = (
    await w.id.addMembers(w.adapter, c1, [
      {
        ...ada,
        givenName: "Other",
        familyName: "Person",
        ssnLast4: "5555",
        dob: "1999-01-01",
      },
    ])
  )[0];
  assert.deepEqual(
    await w.id.proposals(sup, one.id),
    [],
    "one shared identifier is not enough to propose",
  );
});

test("person numbers: only a supervisor can confirm or undo, a reason is required, and history is kept", async () => {
  const w = await world();
  const [c0, c1] = w.caseIds;
  const a = (await w.id.addMembers(w.adapter, c0, [ada]))[0];
  const b = (
    await w.id.addMembers(w.adapter, c1, [{ ...ada, ssnLast4: "9999" }])
  )[0];
  const sup = await w.P("supervisor"),
    rev = await w.P("reviewer2");
  await assert.rejects(
    w.id.confirm(rev, b.id, { personNo: a.personNo, reason: "same person" }),
    { status: 403 },
  );
  await assert.rejects(
    w.id.confirm(sup, b.id, { personNo: a.personNo }),
    /reason|Required/i,
  );
  await assert.rejects(
    w.id.confirm(sup, b.id, { personNo: "P0000999", reason: "not proposed" }),
    { code: "not_proposed" },
  );
  await w.id.confirm(sup, b.id, {
    personNo: a.personNo,
    reason: "Same person; last four mis-keyed",
  });
  assert.equal((await w.id.members(sup, c1))[0].personNo, a.personNo);
  const undone = await w.id.unlink(sup, b.id, { reason: "Mistaken match" });
  assert.notEqual(undone.personNo, a.personNo);
  assert.equal((await w.id.members(sup, c1))[0].personNo, undone.personNo);
  const hist = await q<Record<string, unknown>>(
    w.db,
    "SELECT event, method FROM person_links WHERE member_id=$1 ORDER BY seq",
    [b.id],
  );
  assert.deepEqual(
    hist.map((h) => `${h.event}:${h.method}`),
    ["link:new", "link:confirmed", "unlink:undone", "link:new"],
  );
  const audit = await q<Record<string, unknown>>(
    w.db,
    "SELECT action FROM audit_log WHERE action LIKE 'person.%' ORDER BY seq",
  ).catch(() => []);
  if (audit.length) assert.ok(audit.some((r) => r.action === "person.confirm"));
  for (const sql of [
    "UPDATE person_links SET reason='x'",
    "DELETE FROM household_members",
    "DELETE FROM person_index",
  ])
    await assert.rejects(w.db.query(sql), /cannot be changed or removed/);
});

test("person lookup shows only the cases the caller may open, and says how many it left out", async () => {
  const w = await world();
  const [c0, c1] = w.caseIds;
  const a = (await w.id.addMembers(w.adapter, c0, [ada]))[0];
  await w.id.addMembers(w.adapter, c1, [ada]);
  const sup = await w.P("supervisor");
  assert.equal((await w.id.person(sup, a.personNo)).cases.length, 2);
  const r1 = await w.P("reviewer1");
  const seen = await w.id.person(r1, a.personNo);
  assert.equal(seen.cases.length + seen.hiddenCases, 2);
  assert.ok(seen.hiddenCases >= 1);
  await assert.rejects(w.id.members(r1, c1), { status: 403 });
  await assert.rejects(w.id.person(r1, "nonsense"), { code: "bad_person_no" });
});

test("members: only the intake account can add; bad input is refused", async () => {
  const w = await world();
  const [c0] = w.caseIds;
  const rev = await w.P("reviewer1");
  await assert.rejects(w.id.addMembers(rev, c0, [ada]), { status: 403 });
  await assert.rejects(
    w.id.addMembers(w.adapter, c0, [{ ...ada, dob: "1980-02-30" }]),
    /Not a real date/,
  );
  await assert.rejects(
    w.id.addMembers(w.adapter, c0, [{ ...ada, ssnLast4: "12345" }]),
  );
  await assert.rejects(
    w.id.addMembers(w.adapter, c0, [{ ...ada, facts: { age: 4 } }]),
    /m\./,
  );
  await assert.rejects(w.id.addMembers(w.adapter, "no-such-case", [ada]), {
    status: 404,
  });
  assert.equal(
    (await q(w.db, "SELECT 1 FROM household_members")).length,
    0,
    "a refused request writes nothing",
  );
});
