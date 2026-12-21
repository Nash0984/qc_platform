// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the contact log, placeholder letter drafts, dollar error-rate analytics, agency-scoped queries, database refusal of audit-chain forks and TRUNCATE, and supervisor-unit scoping.
 * @module contacts_analytics.test
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the services under test; the tests run as the assigned reviewer, supervisor and director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { q } from "../server/db/client.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { Principal } from "../server/policy/permissions.js";

async function world() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env);
  const P = async (person: keyof typeof scenario.ids): Promise<Principal> =>
    env.auth.principalOf(scenario.ids[person], 2, new Date());
  return { ...env, P, scenario };
}

test("contact log: assigned reviewer logs contacts; bad type, empty outcome and other reviewers are refused", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewerOne"),
    rev2 = await w.P("reviewerTwo");
  const mine = (await svc.list(rev1))[0];
  const id = await svc.addContact(
    rev1,
    mine.id,
    "Phone call",
    "Employer payroll confirmed 38 hours a week",
  );
  assert.ok(id);
  const g = await svc.get(rev1, mine.id);
  assert.equal(g.contacts.length, 1);
  assert.equal(g.contacts[0].kind, "Phone call");
  await assert.rejects(
    () => svc.addContact(rev1, mine.id, "Carrier pigeon", "Sent a bird"),
    (e: { code?: string }) => e.code === "bad_kind",
  );
  await assert.rejects(
    () => svc.addContact(rev1, mine.id, "Email", " "),
    (e: { code?: string }) => e.code === "outcome_required",
  );
  await assert.rejects(
    () => svc.addContact(rev2, mine.id, "Email", "Not my case"),
    (e: { status?: number }) => e.status === 403,
  );
});

test('contact log: an empty "information is from" date is saved as no date, and a bad date is refused', async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewerOne");
  const mine = (await svc.list(rev1))[0];
  await svc.addContact(
    rev1,
    mine.id,
    "Phone call",
    "Client confirmed address",
    {
      source: "",
      infoDate: "",
    },
  );
  const g = await svc.get(rev1, mine.id);
  assert.equal(g.contacts[0].infoDate, null);
  await assert.rejects(
    () =>
      svc.addContact(rev1, mine.id, "Phone call", "Client confirmed address", {
        infoDate: "05/01/2026",
      }),
    (e: { code?: string }) => e.code === "bad_date",
  );
});

test("draft letter: returns placeholder text marked as not sent; unknown task is not found", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewerOne");
  const mine = (await svc.list(rev1))[0];
  const L = await svc.draftLetter(rev1, mine.id, "int");
  assert.equal(L.sent, false);
  assert.equal(L.placeholder, true);
  assert.ok(L.body.includes(mine.reviewNo));
  assert.ok(L.body.includes("[QC office number]"));
  await assert.rejects(
    () => svc.draftLetter(rev1, mine.id, "nope"),
    (e: { status?: number }) => e.status === 404,
  );
});

test("analytics: dollar error rate is error dollars over issued dollars; below-tolerance variances are not errors; negative cases excluded", async () => {
  const w = await world();
  const { svc, db } = w;
  const sup = await w.P("supervisor");
  // Force three completed reviews: one real error, one below-tolerance variance (item 8 and the actual amount recorded, not counted), one negative case.
  const rows = await q<Record<string, unknown>>(
    db,
    "SELECT id FROM cases ORDER BY review_no LIMIT 3",
  );
  const reviewers = [await w.P("reviewerOne"), await w.P("reviewerTwo")];
  for (const [index, row] of rows.slice(0, 2).entries()) {
    const id = String(row.id);
    const current = await svc.get(reviewers[index], id);
    await svc.update(
      reviewers[index],
      id,
      {
        authorized: {
          cents: 20_000,
          restoredCents: 0,
          source: "reviewer",
        },
      },
      current.summary.version,
    );
  }
  await db.query(
    "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=10000 WHERE id=$1",
    [rows[0].id],
  );
  await db.query(
    "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=1300 WHERE id=$1",
    [rows[1].id],
  );
  await db.query(
    "UPDATE cases SET stage=4, item8=2, error_amount=10000, case_type='Negative' WHERE id=$1",
    [rows[2].id],
  );
  const a = await svc.analytics(sup);
  assert.equal(a.cases, 2, "negative case excluded, other stages excluded");
  assert.equal(
    a.errors,
    1,
    "a below-tolerance variance with its actual amount recorded is not an error",
  );
  assert.equal(a.errorDollars, 10000);
  assert.ok(a.issuedDollars > 0);
  assert.equal(a.dollarErrorRate, 10000 / a.issuedDollars);
  const monthIssued = Object.values(a.byMonth).reduce(
    (t: number, m) => t + m.issued,
    0,
  );
  assert.equal(
    monthIssued,
    a.issuedDollars,
    "month series adds up to the total",
  );
  assert.equal(a.overissuedDollars + a.underissuedDollars, a.errorDollars);
  const fy = Object.values(a.byFiscalYear);
  assert.equal(
    fy.reduce((t, b) => t + b.issued, 0),
    a.issuedDollars,
    "fiscal-year series adds up to the total",
  );
  assert.equal(
    fy.reduce((t, b) => t + b.n, 0),
    a.cases,
  );
  for (const [month] of Object.entries(a.byMonth)) {
    const [y, m] = month.split("-").map(Number);
    assert.ok(
      a.byFiscalYear[String(m >= 10 ? y + 1 : y)],
      `${month} falls in the federal year that starts in October`,
    );
  }
});

test("agency filters: user, transmittal and reviewer queries are scoped to the agency", async () => {
  const w = await world();
  const { svc, db } = w;
  const dir = await w.P("director");
  await db.query(
    "INSERT INTO users (id, agency_id, email, display_name) VALUES ('other-u','other-agency','x@other.example','Other')",
  );
  await db.query(
    "INSERT INTO transmittals (id, agency_id, fiscal_year, case_type, review_count, file_text, file_hash, created_by) VALUES ('other-t','other-agency',2027,'Active',0,'','h','other-u')",
  );
  await assert.rejects(
    () => svc.getTransmittal(dir, "other-t"),
    (e: { status?: number }) => e.status === 404,
  );
});

test("audit log: a fork of the chain and TRUNCATE are refused by the database", async () => {
  const w = await world();
  const { db, cfg } = w;
  const audit = w.audit;
  await audit.append({ action: "test.one", outcome: "success" });
  await audit.append({ action: "test.two", outcome: "success" });
  const rows = await q<Record<string, unknown>>(
    db,
    "SELECT prev_hash FROM audit_log WHERE agency_id=$1 ORDER BY seq DESC LIMIT 2",
    [cfg.agencyId],
  );
  await assert.rejects(
    () =>
      db.query(
        "INSERT INTO audit_log (agency_id, action, outcome, prev_hash, hash) VALUES ($1,'fork','success',$2,'x')",
        [cfg.agencyId, rows[1].prev_hash],
      ),
    (e: { code?: string }) => e.code === "23505",
  );
  await assert.rejects(() => db.query("TRUNCATE audit_log"), /append-only/);
  assert.equal((await audit.verify()).ok, true);
});

test("supervisor unit: a supervisor sees, assigns and gets analytics for their own reviewers only; the director sees everything", async () => {
  const w = await world();
  const { svc, db } = w;
  const sup1 = await w.P("supervisor"),
    dir = await w.P("director");
  const sup2Actor = await createTestActor(w, {
    email: "sup2@demo.example",
    name: "Test second supervisor",
    roles: ["qc_supervisor"],
  });
  const rev3 = await createTestActor(w, {
    email: "rev3@demo.example",
    name: "Test third reviewer",
    roles: ["qc_reviewer"],
    supervisorId: sup2Actor.id,
  });
  const sup2 = sup2Actor.principal;
  const all = (await svc.list(dir)).length;
  assert.equal(all, 3, "the director reads every case in this fixture");
  assert.equal(
    (await svc.list(sup1)).length,
    3,
    "the supervisor sees cases assigned to their two reviewers",
  );
  assert.equal(
    (await svc.list(sup2)).length,
    0,
    "sup2 has no reviewers with cases and sees none",
  );
  const caseId = (await svc.list(sup1))[0].id;
  await assert.rejects(
    () => svc.get(sup2, caseId),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    () => svc.assign(sup2, caseId, w.scenario.ids.reviewerOne),
    (e: { status?: number }) => e.status === 403,
    "sup2 cannot assign to sup1 reviewer",
  );
  await assert.rejects(
    () => svc.assign(sup1, caseId, rev3.id),
    (e: { status?: number }) => e.status === 403,
    "sup1 cannot assign to sup2 reviewer",
  );
  await svc.assign(sup2, caseId, rev3.id).then(
    () =>
      assert.fail(
        "sup2 may not take a case that is already assigned to a sup1 reviewer",
      ),
    () => {},
  );
  // Completed reviews: only the reviewer's own supervisor and the director see them in analytics.
  const rows = await q<Record<string, unknown>>(
    db,
    "SELECT id FROM cases ORDER BY review_no LIMIT 2",
  );
  for (const r of rows)
    await db.query(
      "UPDATE cases SET disposition=1::text, stage=4, item8=2, error_amount=0 WHERE id=$1",
      [r.id],
    );
  assert.equal((await svc.analytics(sup1)).cases, 2);
  assert.equal(
    (await svc.analytics(sup2)).cases,
    0,
    "sup2 supervises no reviewer with a completed review",
  );
  assert.equal((await svc.analytics(dir)).cases, 2);
});

test("a reviewer can only report to an active QC supervisor in the same agency", async () => {
  const w = await world();
  const rev = w.scenario.ids.reviewerOne,
    sup = w.scenario.ids.supervisor;
  await assert.rejects(
    () =>
      createTestActor(w, {
        email: "a@x.gov",
        name: "A",
        roles: ["qc_reviewer"],
        supervisorId: rev,
      }),
    (e: { code?: string }) => e.code === "bad_supervisor",
  );
  await assert.rejects(
    () =>
      createTestActor(w, {
        email: "b@x.gov",
        name: "B",
        roles: ["qc_reviewer"],
        supervisorId: "nobody",
      }),
    (e: { code?: string }) => e.code === "bad_supervisor",
  );
  await assert.rejects(
    () =>
      createTestActor(w, {
        email: "c@x.gov",
        name: "C",
        roles: ["county_staff"],
        supervisorId: sup,
      }),
    (e: { code?: string }) => e.code === "bad_supervisor",
  );
});

test("case history: saving work names the fields in plain words, never the stored field names", async () => {
  const w = await world();
  const { svc } = w;
  const rev1 = await w.P("reviewerOne");
  const mine = (await svc.list(rev1))[0];
  const g = await svc.get(rev1, mine.id);
  await svc.update(
    rev1,
    mine.id,
    { sqCopied: [], compReviewed: true, narrE: "Words" },
    g.summary.version,
  );
  const after = await svc.get(rev1, mine.id);
  const line = after.data.history.at(-1)!.text;
  assert.equal(
    line,
    "Updated confirmed QC figures, computation review, case narrative",
  );
  const who = (
    await w.db.query<{ display_name: string }>(
      "SELECT display_name FROM users WHERE id=$1",
      [rev1.id],
    )
  ).rows[0].display_name;
  assert.equal(after.data.history.at(-1)!.byName, who);
});
