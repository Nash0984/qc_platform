// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file API tests for fair hearings: the compliance clock, the benefit-cut guard, and benefits continued only at a stored earlier amount.
 * They also check that one person cannot both write and approve a decision, or both schedule a hearing and decide its continuance.
 * @module hearings.test
 * @see 7 CFR 273.15(c)(1), 273.15(k)
 * @remarks
 * Data handled: synthetic test data only (demo cases, notices and hearing decision text).
 * Access: enforced by the application under test; the tests sign in as the demo supervisor and director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { addDays, todayYmd } from "../server/domain/deadlines.js";

type Env = Awaited<ReturnType<typeof apiEnv>>;
type Jar = Awaited<ReturnType<Env["signin"]>>;
type Scenario = Awaited<ReturnType<typeof createCaseEligibilityScenario>>;

/** Signs in the two people a decision needs. Each signs in once, because a second sign-in asks for the authenticator code. */
async function people(env: Env, scenario: Scenario) {
  return {
    sup: await env.signin(scenario.emails.supervisor, scenario.password),
    dir: await env.signin(scenario.emails.director, scenario.password),
  };
}

async function hearingWorld() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env);
  const p = await people(env, scenario);
  const configured = await env.call(p.sup, "PUT", "/api/notice-settings", {
    ...NOTICE_SETTINGS,
  });
  assert.equal(configured.status, 200, JSON.stringify(configured.json));
  return { env, scenario, p };
}

/** The fields these tests read from an API reply. */
interface Reply {
  id: string;
  error?: string;
  message: string;
  aidPending: string;
  frozenBenefitCents: number | null;
  finalActionDue: string;
  complianceDue: string | null;
  blocked: boolean;
  complianceDays: number;
  maxContinuances: number;
}
/** Calls the API and reads the reply as the fields above. */
async function call(env: Env, ...args: Parameters<Env["call"]>) {
  const r = await env.call(...args);
  return { status: r.status, json: r.json as Reply };
}

const OK = 200;
/** 7 CFR 273.15(c)(1): an increase reaches the household's EBT account within 10 days of the hearing decision. */
const FEDERAL_COMPLIANCE_DAYS = 10;
/** The table default for continuances; an agency choice, since 7 CFR 273.15 sets no federal limit. */
const DEFAULT_CONTINUANCES = 3;
/** A longer count an agency may save to match its normal issuance cycle. */
const AGENCY_COMPLIANCE_DAYS = 14;
const NOTICE_SETTINGS = {
  appealWindowDays: 90,
  aidPendingDays: 10,
  advanceNoticeDays: 10,
  finalActionDays: 60,
  complianceDays: FEDERAL_COMPLIANCE_DAYS,
  maxContinuances: DEFAULT_CONTINUANCES,
};
/** The monthly benefit before the change, so the request freezes aid paid pending. */
const PRIOR_BENEFIT_CENTS = 29850;

/** Files a notice and a hearing request on the first demo case, then returns the hearing. A notice without an earlier benefit amount continues nothing. */
async function request(
  env: Env,
  sup: Jar,
  kind: string,
  priorBenefitCents?: number,
) {
  const { rows } = await env.db.query<{ id: string }>(
    "SELECT id FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1",
    [env.cfg.agencyId],
  );
  const notice = await call(env, sup, "POST", "/api/notices", {
    caseId: rows[0].id,
    kind,
    noticeDate: "2026-10-01",
    ...(priorBenefitCents === undefined ? {} : { priorBenefitCents }),
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const hearing = await call(env, sup, "POST", "/api/hearings", {
    anchorId: notice.json.id,
    requestedOn: "2026-10-05",
  });
  assert.equal(hearing.status, OK, JSON.stringify(hearing.json));
  return hearing.json as {
    id: string;
    aidPending: string;
    frozenBenefitCents: number | null;
  };
}

/** Schedules, holds and writes the decision for a hearing as one person, leaving it waiting for approval. */
async function writeDecision(
  env: Env,
  sup: Jar,
  id: string,
  outcome: "upheld" | "reversed" | "remanded",
) {
  const steps: [string, unknown][] = [
    [
      `/api/hearings/${id}/schedule`,
      { date: "2026-10-20", officer: "Test Officer" },
    ],
    [`/api/hearings/${id}/held`, { recordRef: "Recording 2026-10-20" }],
    [
      `/api/hearings/${id}/decision`,
      {
        outcome,
        findings: "Test findings of fact for this hearing.",
        conclusions: "Test conclusions of law for this hearing.",
        order: "Test order.",
      },
    ],
  ];
  // Each step needs the one before it, so they run one after another.
  await steps.reduce(async (before, [url, body]) => {
    await before;
    const r = await call(env, sup, "POST", url, body);
    assert.equal(r.status, OK, `${url}: ${JSON.stringify(r.json)}`);
  }, Promise.resolve());
}

/** Takes one demo case from a notice to an approved decision through the API. The supervisor writes the decision and the director approves it, because one person cannot do both. */
async function decide(
  env: Env,
  sup: Jar,
  dir: Jar,
  outcome: "upheld" | "reversed" | "remanded",
  decidedOn: string,
) {
  const { id } = await request(
    env,
    sup,
    `reduction-${outcome}`,
    PRIOR_BENEFIT_CENTS,
  );
  await writeDecision(env, sup, id, outcome);
  const approved = await call(
    env,
    dir,
    "POST",
    `/api/hearings/${id}/decision/approve`,
    { decidedOn },
  );
  assert.equal(approved.status, OK, JSON.stringify(approved.json));
  return { approved: approved.json as { complianceDue: string | null } };
}

test("hearings: a configured agency uses 10 days to carry out a decision and allows 3 continuances", async () => {
  const env = await apiEnv();
  const supervisor = await createTestActor(env, {
    email: "hearing.supervisor@example.test",
    name: "Test hearing supervisor",
    roles: ["qc_supervisor"],
  });
  const sup = await supervisor.signIn();
  const configured = await env.call(sup, "PUT", "/api/notice-settings", {
    ...NOTICE_SETTINGS,
  });
  assert.equal(configured.status, 200, JSON.stringify(configured.json));
  const r = await call(env, sup, "GET", "/api/notice-settings");
  assert.equal(r.status, OK);
  assert.equal(r.json.complianceDays, FEDERAL_COMPLIANCE_DAYS);
  assert.equal(r.json.maxContinuances, DEFAULT_CONTINUANCES);
});

test("hearings: notice settings below the federal floors are refused", async () => {
  const env = await apiEnv();
  const supervisor = await createTestActor(env, {
    email: "hearing.floor@example.test",
    name: "Test hearing floor supervisor",
    roles: ["qc_supervisor"],
  });
  const sup = await supervisor.signIn();
  // 7 CFR 273.15(g): 90 days to ask for a hearing. 7 CFR 273.13(a)(1): 10 days of notice.
  for (const below of [
    { appealWindowDays: 89 },
    { advanceNoticeDays: 9 },
  ] as const) {
    const refused = await env.call(sup, "PUT", "/api/notice-settings", {
      ...NOTICE_SETTINGS,
      ...below,
    });
    assert.equal(refused.status, 400, JSON.stringify(below));
    assert.match(JSON.stringify(refused.json), /Enter (90|10) or more/);
  }
});

test("hearings: approving a reversed or remanded decision sets the due date 10 days later; an upheld decision sets none", async () => {
  const { env, p } = await hearingWorld();
  assert.equal(
    (await decide(env, p.sup, p.dir, "reversed", "2026-11-02")).approved
      .complianceDue,
    "2026-11-12",
  );
  assert.equal(
    (await decide(env, p.sup, p.dir, "remanded", "2026-10-25")).approved
      .complianceDue,
    "2026-11-04",
    "the count runs across a month end",
  );
  assert.equal(
    (await decide(env, p.sup, p.dir, "upheld", "2026-11-02")).approved
      .complianceDue,
    null,
  );
});

test("hearings: an agency that saves more days gets its own number on the next decision", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const now = (await call(env, sup, "GET", "/api/notice-settings")).json;
  const saved = await call(env, sup, "PUT", "/api/notice-settings", {
    ...now,
    complianceDays: AGENCY_COMPLIANCE_DAYS,
  });
  assert.equal(saved.status, OK, JSON.stringify(saved.json));
  assert.equal(
    (await decide(env, p.sup, p.dir, "reversed", "2026-11-02")).approved
      .complianceDue,
    "2026-11-16",
  );
});

test("hearings: the benefit-cut guard answers only people who may see hearings (7 CFR 273.15(k)(2))", async () => {
  const { env, scenario, p } = await hearingWorld();
  const sup = p.sup;
  const rev = await env.signin(scenario.emails.reviewerOne, scenario.password);
  const { rows } = await env.db.query<{ id: string }>(
    "SELECT id FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1",
    [env.cfg.agencyId],
  );
  const caseId = rows[0].id;
  const notice = await call(env, sup, "POST", "/api/notices", {
    caseId,
    kind: "reduction-guard",
    noticeDate: "2026-10-01",
    priorBenefitCents: PRIOR_BENEFIT_CENTS,
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const hearing = await call(env, sup, "POST", "/api/hearings", {
    anchorId: notice.json.id,
    requestedOn: "2026-10-05",
  });
  assert.equal(hearing.status, OK, JSON.stringify(hearing.json));
  const seen = await call(env, sup, "GET", `/api/hearings/guard/${caseId}`);
  assert.equal(seen.status, OK, JSON.stringify(seen.json));
  assert.equal(seen.json.blocked, true);
  assert.equal(seen.json.frozenBenefitCents, PRIOR_BENEFIT_CENTS);
  // A benefit held at the earlier amount always has that amount (7 CFR 273.15(k)(1)).
  await assert.rejects(
    env.db.query(
      "UPDATE hearings SET frozen_benefit_cents = NULL WHERE case_id=$1 AND aid_pending='active'",
      [caseId],
    ),
    /hearings_frozen_benefit_when_held/,
  );
  const refused = await call(env, rev, "GET", `/api/hearings/guard/${caseId}`);
  assert.equal(refused.status, 403, JSON.stringify(refused.json));
  assert.equal(refused.json.frozenBenefitCents, undefined);
  const logged = await env.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM audit_log WHERE action='hearing.guard' AND outcome='deny' AND resource_id=$1",
    [caseId],
  );
  assert.equal(logged.rows[0].n, 1, "the refusal is logged with the case");
  const unknown = await call(
    env,
    sup,
    "GET",
    "/api/hearings/guard/00000000-0000-0000-0000-000000000000",
  );
  assert.equal(unknown.status, 404, JSON.stringify(unknown.json));
});

test("hearings: the person who wrote a decision cannot approve it, and the refusal says who can", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const { id } = await request(
    env,
    sup,
    "reduction-own-decision",
    PRIOR_BENEFIT_CENTS,
  );
  await writeDecision(env, sup, id, "upheld");
  const own = await call(
    env,
    sup,
    "POST",
    `/api/hearings/${id}/decision/approve`,
    {
      decidedOn: "2026-10-21",
    },
  );
  assert.equal(own.status, 403, JSON.stringify(own.json));
  assert.match(
    JSON.stringify(own.json),
    /The person who wrote the decision cannot approve it\. Ask another person who approves hearing decisions\./,
  );
});

test("hearings: the person who scheduled a hearing cannot decide its continuance, and the refusal says who can", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const { id } = await request(
    env,
    sup,
    "reduction-own-continuance",
    PRIOR_BENEFIT_CENTS,
  );
  const scheduled = await call(
    env,
    sup,
    "POST",
    `/api/hearings/${id}/schedule`,
    {
      date: "2026-10-20",
      officer: "Test Officer",
    },
  );
  assert.equal(scheduled.status, OK, JSON.stringify(scheduled.json));
  const asked = await call(
    env,
    sup,
    "POST",
    `/api/hearings/${id}/continuances`,
    {
      reason: "The household asked for more time to gather pay stubs.",
      askedBy: "household",
    },
  );
  assert.equal(asked.status, OK, JSON.stringify(asked.json));
  const own = await call(
    env,
    sup,
    "POST",
    `/api/hearing-continuances/${asked.json.id}/decide`,
    {
      grant: true,
      newDate: "2026-10-27",
    },
  );
  assert.equal(own.status, 403, JSON.stringify(own.json));
  assert.match(
    JSON.stringify(own.json),
    /The person who scheduled the hearing cannot decide its continuance\. Ask another person who decides continuances\./,
  );
});

test("hearings: a request with no earlier benefit amount continues nothing, and the database refuses continued benefits with no amount (7 CFR 273.15(k)(1))", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const h = await request(env, sup, "reduction-no-prior-amount");
  assert.equal(h.aidPending, "none");
  assert.equal(h.frozenBenefitCents, null);
  const caseRow = await env.db.query<{ case_id: string; anchor_id: string }>(
    "SELECT case_id, anchor_id FROM hearings WHERE id=$1",
    [h.id],
  );
  const { case_id, anchor_id } = caseRow.rows[0];
  // 7 CFR 273.15(k)(1): benefits continued pending the hearing stay at the amount authorized before the adverse-action
  // notice, so a row with aid_pending 'active' must carry that amount.
  // The rows are withdrawn, so the one-open-hearing index skips them and only the amount check can refuse the first.
  const insert = (frozenBenefitCents: number | null) =>
    env.db.query(
      "INSERT INTO hearings (id,agency_id,case_id,anchor_id,requested_on,final_action_due,status,aid_pending,frozen_benefit_cents,created_by) VALUES (gen_random_uuid(),$1,$2,$3,'2026-10-05','2026-12-19','withdrawn','active',$4,'test')",
      [env.cfg.agencyId, case_id, anchor_id, frozenBenefitCents],
    );
  await assert.rejects(insert(null), /hearings_frozen_benefit_when_held/);
  await insert(PRIOR_BENEFIT_CENTS);
});

/** Today in the agency's time zone, as the server reads it. */
const today = (env: Env) =>
  todayYmd(env.cfg.accountManagement.workHours.timeZone);
/** The first demo case's id and review number. */
async function firstCase(env: Env) {
  const { rows } = await env.db.query<{ id: string; review_no: string }>(
    "SELECT id, review_no FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1",
    [env.cfg.agencyId],
  );
  return rows[0];
}

test("hearings: a hearing set for a later day cannot be marked held before that day, and the message says when it can", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const { id } = await request(env, sup, "held-too-early", PRIOR_BENEFIT_CENTS);
  const later = addDays(today(env), 20);
  const s = await call(env, sup, "POST", `/api/hearings/${id}/schedule`, {
    date: later,
    officer: "Test Officer",
  });
  assert.equal(s.status, OK, JSON.stringify(s.json));
  const held = await call(env, sup, "POST", `/api/hearings/${id}/held`, {
    recordRef: "Recording",
  });
  assert.equal(held.status, 409, JSON.stringify(held.json));
  assert.match(held.json.message, /Mark it held on or after that day\./);
  const row = await env.db.query<{ status: string }>(
    "SELECT status FROM hearings WHERE id=$1",
    [id],
  );
  assert.equal(row.rows[0].status, "scheduled");
});

test("hearings: a decision or a carried-out order cannot be dated after today or before the step it follows", async () => {
  const { env, p } = await hearingWorld();
  const { id } = await request(
    env,
    p.sup,
    "dates-in-order",
    PRIOR_BENEFIT_CENTS,
  );
  await writeDecision(env, p.sup, id, "reversed");
  const url = `/api/hearings/${id}/decision/approve`;
  const ahead = await call(env, p.dir, "POST", url, {
    decidedOn: addDays(today(env), 1),
  });
  assert.equal(ahead.status, 400, JSON.stringify(ahead.json));
  const before = await call(env, p.dir, "POST", url, {
    decidedOn: "2026-10-19",
  });
  assert.equal(before.status, 400, JSON.stringify(before.json));
  assert.match(before.json.message, /before the hearing on October 20, 2026/);
  const ok = await call(env, p.dir, "POST", url, { decidedOn: "2026-10-22" });
  assert.equal(ok.status, OK, JSON.stringify(ok.json));
  const done = `/api/hearings/${id}/compliance`;
  const early = await call(env, p.sup, "POST", done, { on: "2026-10-21" });
  assert.equal(early.status, 400, JSON.stringify(early.json));
  const now = await call(env, p.sup, "POST", done, { on: "2026-10-23" });
  assert.equal(now.status, OK, JSON.stringify(now.json));
});

test("hearings: the decision clock counts from the day the request was received, which cannot be after today or before the notice", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const c = await firstCase(env);
  const notice = await call(env, sup, "POST", "/api/notices", {
    caseId: c.id,
    kind: "received-date",
    noticeDate: "2026-10-01",
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const ask = (requestedOn: string) =>
    call(env, sup, "POST", "/api/hearings", {
      anchorId: notice.json.id,
      requestedOn,
    });
  const future = await ask(addDays(today(env), 1));
  assert.equal(future.status, 400, JSON.stringify(future.json));
  assert.match(future.json.message, /cannot be after today/);
  const early = await ask("2026-09-30");
  assert.equal(early.status, 400, JSON.stringify(early.json));
  assert.match(early.json.message, /before the notice date, October 1, 2026/);
  const mailed = await ask("2026-10-08");
  assert.equal(mailed.status, OK, JSON.stringify(mailed.json));
  // 7 CFR 273.15(c)(1): 60 days from the day the request was received.
  assert.equal(mailed.json.finalActionDue, "2026-12-07");
});

test("hearings: a late request is refused and the refusal is written to the audit log", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const c = await firstCase(env);
  const notice = await call(env, sup, "POST", "/api/notices", {
    caseId: c.id,
    kind: "late-request",
    noticeDate: "2026-06-01",
  });
  const late = await call(env, sup, "POST", "/api/hearings", {
    anchorId: notice.json.id,
    requestedOn: "2026-10-01",
  });
  assert.equal(late.status, 409, JSON.stringify(late.json));
  const logged = await env.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM audit_log WHERE action='hearing.request' AND outcome='deny' AND resource_id=$1",
    [notice.json.id],
  );
  assert.equal(logged.rows[0].n, 1);
});

test("hearings: staff record a notice by review number or case number, and a notice of a cut needs its effective date and earlier amount", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const c = await firstCase(env);
  const byNo = await call(env, sup, "POST", "/api/notices", {
    caseId: c.review_no,
    kind: "by-review-number",
    noticeDate: "2026-10-01",
  });
  assert.equal(byNo.status, OK, JSON.stringify(byNo.json));
  const saved = await env.db.query<{ case_id: string }>(
    "SELECT case_id FROM notice_anchors WHERE id=$1",
    [byNo.json.id],
  );
  assert.equal(saved.rows[0].case_id, c.id);
  const unknown = await call(env, sup, "POST", "/api/notices", {
    caseId: "no-such-number",
    kind: "by-review-number",
    noticeDate: "2026-10-02",
  });
  assert.equal(unknown.status, 404, JSON.stringify(unknown.json));
  assert.match(unknown.json.message, /review number or case number/);
  const bare = await call(env, sup, "POST", "/api/notices", {
    caseId: c.review_no,
    kind: "adverse_action",
    noticeDate: "2026-10-01",
  });
  assert.equal(bare.status, 400, JSON.stringify(bare.json));
  assert.match(bare.json.message, /Enter both\./);
});

test("hearings: a request before the change takes effect holds the benefit even after the aid-paid-pending days (7 CFR 273.15(k)(1))", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const c = await firstCase(env);
  const notice = await call(env, sup, "POST", "/api/notices", {
    caseId: c.id,
    kind: "adverse_action",
    noticeDate: "2026-10-01",
    effectiveDate: "2026-10-25",
    priorBenefitCents: PRIOR_BENEFIT_CENTS,
  });
  assert.equal(notice.status, OK, JSON.stringify(notice.json));
  const r = await call(env, sup, "POST", "/api/hearings", {
    anchorId: notice.json.id,
    requestedOn: "2026-10-20",
  });
  assert.equal(r.status, OK, JSON.stringify(r.json));
  assert.equal(r.json.aidPending, "active");
  assert.equal(r.json.frozenBenefitCents, PRIOR_BENEFIT_CENTS);
});

test("hearings: a postponement longer than the rule record (30 days, 7 CFR 273.15(c)(4)) is refused, and an agency cannot set 0 postponements", async () => {
  const { env, p } = await hearingWorld();
  const { id } = await request(
    env,
    p.sup,
    "long-postponement",
    PRIOR_BENEFIT_CENTS,
  );
  const s = await call(env, p.sup, "POST", `/api/hearings/${id}/schedule`, {
    date: "2026-10-20",
    officer: "Test Officer",
  });
  assert.equal(s.status, OK, JSON.stringify(s.json));
  const asked = await call(
    env,
    p.sup,
    "POST",
    `/api/hearings/${id}/continuances`,
    {
      reason: "The household needs time to find a witness.",
      askedBy: "household",
    },
  );
  assert.equal(asked.status, OK, JSON.stringify(asked.json));
  const decide = (newDate: string) =>
    call(
      env,
      p.dir,
      "POST",
      `/api/hearing-continuances/${asked.json.id}/decide`,
      {
        grant: true,
        newDate,
      },
    );
  const long = await decide("2026-11-20");
  assert.equal(long.status, 409, JSON.stringify(long.json));
  assert.match(
    long.json.message,
    /at most 30 days\. Choose a date on or before November 19, 2026/,
  );
  const ok = await decide("2026-11-19");
  assert.equal(ok.status, OK, JSON.stringify(ok.json));
  const now = (await call(env, p.sup, "GET", "/api/notice-settings")).json;
  const zero = await call(env, p.sup, "PUT", "/api/notice-settings", {
    ...now,
    maxContinuances: 0,
  });
  assert.equal(zero.status, 400, JSON.stringify(zero.json));
});

/** The final-action date and the hearing date that the list shows for one hearing. */
async function listedDates(env: Env, sup: Jar, id: string) {
  const list = await call(env, sup, "GET", "/api/hearings");
  assert.equal(list.status, OK, JSON.stringify(list.json));
  const row = (
    list.json as unknown as {
      id: string;
      finalActionDue: string;
      scheduledFor: string | null;
    }[]
  ).find((r) => r.id === id);
  assert.ok(row, "the hearing is in the list");
  // The list sends timestamps; the first ten characters are the calendar date. A hearing not yet scheduled has no date.
  return {
    finalActionDue: row.finalActionDue.slice(0, 10),
    scheduledFor: row.scheduledFor?.slice(0, 10) ?? null,
  };
}

/** Schedules a hearing, asks for a later date as `askedBy`, and the director grants 5 days later. */
async function moveHearing(
  env: Env,
  p: Awaited<ReturnType<typeof people>>,
  askedBy: string,
) {
  const h = await request(
    env,
    p.sup,
    `moved-by-${askedBy}`,
    PRIOR_BENEFIT_CENTS,
  );
  const before = await listedDates(env, p.sup, h.id);
  const s = await call(env, p.sup, "POST", `/api/hearings/${h.id}/schedule`, {
    date: "2026-10-20",
    officer: "Test Officer",
  });
  assert.equal(s.status, OK, JSON.stringify(s.json));
  const asked = await call(
    env,
    p.sup,
    "POST",
    `/api/hearings/${h.id}/continuances`,
    {
      reason: "The hearing needs to move to a later date.",
      askedBy,
    },
  );
  assert.equal(asked.status, OK, JSON.stringify(asked.json));
  const granted = await call(
    env,
    p.dir,
    "POST",
    `/api/hearing-continuances/${asked.json.id}/decide`,
    { grant: true, newDate: "2026-10-25" },
  );
  assert.equal(granted.status, OK, JSON.stringify(granted.json));
  return { id: h.id, before, after: await listedDates(env, p.sup, h.id) };
}

test("hearings: a household postponement moves the hearing and the final-action date by the days moved (7 CFR 273.15(c)(4))", async () => {
  const { env, p } = await hearingWorld();
  const r = await moveHearing(env, p, "household");
  assert.equal(r.after.scheduledFor, "2026-10-25");
  assert.equal(r.after.finalActionDue, addDays(r.before.finalActionDue, 5));
});

test("hearings: an agency delay moves the hearing date but not the final-action date", async () => {
  const { env, p } = await hearingWorld();
  const r = await moveHearing(env, p, "agency");
  assert.equal(r.after.scheduledFor, "2026-10-25");
  assert.equal(r.after.finalActionDue, r.before.finalActionDue);
});

test("hearings: an agency delay that would carry the hearing past its final-action date is refused (7 CFR 273.15(c)(4))", async () => {
  const { env, p } = await hearingWorld();
  const h = await request(env, p.sup, "agency-past-final", PRIOR_BENEFIT_CENTS);
  const s = await call(env, p.sup, "POST", `/api/hearings/${h.id}/schedule`, {
    date: "2026-10-20",
    officer: "Test Officer",
  });
  assert.equal(s.status, OK, JSON.stringify(s.json));
  // Set the final-action date to the scheduled day, so any later date for an agency delay passes it.
  await env.db.query(
    "UPDATE hearings SET final_action_due=scheduled_for WHERE id=$1",
    [h.id],
  );
  const asked = await call(
    env,
    p.sup,
    "POST",
    `/api/hearings/${h.id}/continuances`,
    {
      reason: "The hearing needs to move to a later date.",
      askedBy: "agency",
    },
  );
  assert.equal(asked.status, OK, JSON.stringify(asked.json));
  const refused = await call(
    env,
    p.dir,
    "POST",
    `/api/hearing-continuances/${asked.json.id}/decide`,
    {
      grant: true,
      newDate: "2026-10-25",
    },
  );
  assert.equal(refused.status, 409, JSON.stringify(refused.json));
  assert.equal(refused.json.error, "past_final_action");
});

test("hearings: a continuance request must say who asked, household or agency", async () => {
  const { env, p } = await hearingWorld();
  const h = await request(env, p.sup, "asker-required", PRIOR_BENEFIT_CENTS);
  const s = await call(env, p.sup, "POST", `/api/hearings/${h.id}/schedule`, {
    date: "2026-10-20",
    officer: "Test Officer",
  });
  assert.equal(s.status, OK, JSON.stringify(s.json));
  const reason = "The hearing needs to move to a later date.";
  const unknown = await call(
    env,
    p.sup,
    "POST",
    `/api/hearings/${h.id}/continuances`,
    { reason, askedBy: "court" },
  );
  assert.equal(unknown.status, 400, JSON.stringify(unknown.json));
  const missing = await call(
    env,
    p.sup,
    "POST",
    `/api/hearings/${h.id}/continuances`,
    { reason },
  );
  assert.equal(missing.status, 400, JSON.stringify(missing.json));
});

test("hearings: a notice takes the earlier benefit in whole cents, and a dollar amount or a part of a cent is refused", async () => {
  const { env, p } = await hearingWorld();
  const sup = p.sup;
  const { rows } = await env.db.query<{ id: string }>(
    "SELECT id FROM cases WHERE agency_id = $1 ORDER BY id LIMIT 1",
    [env.cfg.agencyId],
  );
  const notice = (body: object) =>
    call(env, sup, "POST", "/api/notices", {
      caseId: rows[0].id,
      kind: "cents-check",
      noticeDate: "2026-10-01",
      ...body,
    });
  // 298.50 as a dollar number is the old field. Its name is no longer read, so the notice says the amount is missing.
  const oldName = await notice({
    kind: "adverse_action",
    effectiveDate: "2026-10-20",
    priorBenefit: 298.5,
  });
  assert.equal(oldName.status, 400, JSON.stringify(oldName.json));
  assert.match(
    JSON.stringify(oldName.json),
    /monthly benefit before the change/,
  );
  const part = await notice({ priorBenefitCents: 29850.5 });
  assert.equal(part.status, 400, JSON.stringify(part.json));
  const negative = await notice({ priorBenefitCents: -1 });
  assert.equal(negative.status, 400, JSON.stringify(negative.json));
  const ok = await notice({ priorBenefitCents: 29850 });
  assert.equal(ok.status, OK, JSON.stringify(ok.json));
  const stored = await env.db.query<{ prior_benefit_cents: number }>(
    "SELECT prior_benefit_cents FROM notice_anchors WHERE id=$1",
    [ok.json.id],
  );
  assert.equal(stored.rows[0].prior_benefit_cents, 29850);
  const list = await call(env, sup, "GET", "/api/notices");
  assert.equal(list.status, OK, JSON.stringify(list.json));
  assert.equal(
    (list.json as unknown as { id: string; priorBenefitCents: number }[]).find(
      (n) => n.id === ok.json.id,
    )?.priorBenefitCents,
    29850,
  );
});
