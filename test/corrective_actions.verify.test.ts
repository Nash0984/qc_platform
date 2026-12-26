// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves corrective action plan rules: an owner before submitting, the allowed status moves, one winner when two moves race, the due-date alerts, and the training gate on closing. Also proves the 7 CFR 275.16(b) trigger test against the qc.cap.* rule records: items and their order from the test record, met at and above each threshold, a (b)(2) rate below its threshold left to a person, "unavailable" for missing or bad figures, active and negative samples apart, both "not complete" shares counted from the dispositions stored on the cases (FNS-380-1 item 7 and FNS-245 item N) with typed counts refused, facts with no threshold left to a person, agreement with the record itself, EngineMismatch when Z3 and the evaluator disagree, a change to the record changing the result, missing and expired records, effective-date precedence, jurisdiction depth and ties, and refused threshold records.
 * @module corrective_actions.verify.test
 * @see X-2.7; X-18.1; X-18.2; X-18.4; 7 CFR 275.16(b)
 * @remarks
 * Data handled: isolated test records with made-up plan titles and users.
 * Access: runs as a policy staff user (ca:write), a second policy staff user and a State QC director for approval, and a QC reviewer owner.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { randomPassword } from "./actor_fixture.js";
import { bootWorld, agencyDay } from "./support.js";
import {
  CorrectiveActionService,
  correctiveActionTriggers,
  proveCorrectiveActionTriggers,
  triggerPlanTitle,
  TRIGGER_FACTS,
  type SampleCount,
  type TriggerInput,
  type TriggerResult,
} from "../server/domain/corrective_actions.js";
import {
  DISP_CODES,
  DISP_COMPLETE,
  DISP_INCOMPLETE,
  NEGATIVE_DISP,
} from "../server/domain/codes.js";
import { monthsOfFiscalYear } from "../server/domain/sampling.js";
import {
  asPercent,
  CORRECTIVE_ACTION_TEST_RULE,
  PERCENT_MAX,
  QcRules,
} from "../server/domain/qc_rules.js";
import {
  EngineMismatch,
  rulesInForceOnForSampleMonth,
} from "../server/domain/calc.js";
import { DomainError } from "../server/domain/errors.js";
import { evaluate } from "../server/rules/evaluate.js";
import {
  currentJurisdictions,
  JurisdictionTree,
} from "../server/rules/jurisdictions.js";
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { RuleSet } from "../server/rules/ruleset.js";
import type { Expr, RuleRecord } from "../server/rules/types.js";
import { AlertService } from "../server/domain/alerts.js";
import { stopSolver } from "../server/rules/solve.js";
import { loadStateConfig } from "../server/config.js";

async function world() {
  const { cfg, db, audit, auth } = await bootWorld();
  const mk = (
    email: string,
    roles: string[],
    supervisorId?: string,
  ): Promise<string> =>
    auth.createUser({
      email,
      name: email,
      password: randomPassword(email),
      roles,
      office: "Test Office",
      supervisorId,
    });
  const supId = await mk("sup@t.example", ["qc_supervisor"]);
  const ownerId = await mk("owner@t.example", ["qc_reviewer"], supId);
  const authorId = await mk("author@t.example", ["policy_staff"]);
  const approverId = await mk("approver@t.example", ["policy_staff"]);
  const adminId = await mk("admin@t.example", ["system_admin"]);
  const directorId = await mk("director@t.example", ["qc_director"]);
  const countyId = await mk("county@t.example", ["county_staff"]);
  const P = (id: string) => auth.principalOf(id, 2, new Date());
  return {
    cfg,
    db,
    ca: new CorrectiveActionService(
      db,
      cfg,
      audit,
      new QcRules(RULES, US, cfg.solverTimeoutMs),
    ),
    audit,
    alerts: new AlertService(db, cfg, audit),
    supId,
    ownerId,
    author: await P(authorId),
    approver: await P(approverId),
    sup: await P(supId),
    owner: await P(ownerId),
    admin: await P(adminId),
    director: await P(directorId),
    county: await P(countyId),
  };
}
const ymd = (n: number) => agencyDay(n);
/** Adds one fiscal year's active QC cases with the given FNS-380-1 item 7 codes (null: not coded yet). */
async function seedCases(
  w: Awaited<ReturnType<typeof world>>,
  fy: number,
  codes: (string | null)[],
  o: { kind?: "qc" | "qa"; type?: "Active" | "Negative" } = {},
) {
  const month = monthsOfFiscalYear(fy)[0];
  const base = (
    await w.db.query<{ n: number }>("SELECT count(*)::int AS n FROM cases")
  ).rows[0].n;
  for (const [i, code] of codes.entries()) {
    const no = String(900000 + base + i);
    await w.db.query(
      "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, due_date, data, kind, disposition) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      [
        `t-${no}`,
        w.cfg.agencyId,
        no,
        `C${no}`,
        o.type ?? "Active",
        month,
        "Test Office",
        `${month}-28`,
        "{}",
        o.kind ?? "qc",
        code,
      ],
    );
  }
}
/** FNS-245 item N codes that take a negative case out of the sample: every code but complete and incomplete. */
const NEGATIVE_OUT_OF_SAMPLE = Object.keys(NEGATIVE_DISP).filter(
  (c) => c !== DISP_COMPLETE && c !== DISP_INCOMPLETE,
);
/** Item 7 codes that take a case out of the sample: every code but complete and incomplete. */
const OUT_OF_SAMPLE = DISP_CODES.filter(
  (c) => c !== DISP_COMPLETE && c !== DISP_INCOMPLETE,
);

test("X-18.1: a draft plan cannot jump to closed, approved or in progress", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, { title: "Fix income checks" });
  for (const to of ["closed", "approved", "in_progress"] as const)
    await assert.rejects(
      w.ca.move(w.author, id, to),
      (e: { status?: number; code?: string; message?: string }) =>
        e.code === "wrong_state" && e.status === 409,
      `draft -> ${to} must be refused`,
    );
  const row = await w.db.query<{ status: string }>(
    "SELECT status FROM corrective_actions WHERE id=$1",
    [id],
  );
  assert.equal(row.rows[0].status, "draft");
});

test("X-18.1: a plan walks draft, submitted, approved, in progress, closed with an event row per move", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, {
    title: "Fix shelter costs",
    ownerUserId: w.owner.id,
  });
  assert.deepEqual(
    await w.ca.move(w.author, id, "submitted", undefined, ymd(30)),
    { status: "submitted" },
  );
  assert.deepEqual(await w.ca.move(w.approver, id, "approved"), {
    status: "approved",
  });
  assert.deepEqual(await w.ca.move(w.approver, id, "in_progress"), {
    status: "in_progress",
  });
  assert.deepEqual(await w.ca.move(w.approver, id, "closed"), {
    status: "closed",
  });
  const h = await w.ca.history(w.author, id);
  assert.deepEqual(
    h.map((e) => `${e.from ?? "-"}>${e.to}`),
    [
      "->draft",
      "draft>submitted",
      "submitted>approved",
      "approved>in_progress",
      "in_progress>closed",
    ],
  );
  // A closed plan is final: no way back.
  for (const to of ["draft", "in_progress", "withdrawn"] as const)
    await assert.rejects(
      w.ca.move(w.approver, id, to, "long enough note"),
      (e: { code?: string }) => e.code === "wrong_state",
    );
});

test("X-18.1: two moves of one plan at the same time: one applies, the other is refused and changes nothing", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, {
    title: "Fix shelter costs",
    ownerUserId: w.owner.id,
  });
  await w.ca.move(w.author, id, "submitted", undefined, ymd(30));
  const r = await Promise.allSettled([
    w.ca.move(w.approver, id, "approved"),
    w.ca.move(w.author, id, "draft", "needs more detail"),
  ]);
  const won = r.filter((x) => x.status === "fulfilled");
  const lost = r.filter((x) => x.status === "rejected");
  assert.equal(won.length, 1, "exactly one move applies");
  assert.equal(lost.length, 1);
  const e = lost[0].reason as DomainError;
  assert.equal(e.status, 409);
  assert.equal(e.code, "wrong_state");
  const h = await w.ca.history(w.author, id);
  assert.equal(
    h.filter((x) => x.from === "submitted").length,
    1,
    "one event row for the move that applied",
  );
});

test("X-18.2: due-soon and overdue alerts reach the owner and supervisor; far-off and closed plans raise none", async () => {
  const w = await world();
  await w.alerts.createRule(w.admin, {
    name: "Plan due soon",
    trigger: "plan_due_soon",
    threshold: 7,
    recipients: ["owner", "supervisor"],
    channels: ["in_app"],
  });
  await w.alerts.createRule(w.admin, {
    name: "Plan overdue",
    trigger: "plan_overdue",
    threshold: null,
    recipients: ["owner", "supervisor"],
    channels: ["in_app"],
  });
  const mkPlan = async (title: string, due: string) => {
    const { id } = await w.ca.create(w.author, {
      title,
      ownerUserId: w.owner.id,
      due,
    });
    return id;
  };
  await mkPlan("Plan near", ymd(5));
  await mkPlan("Plan late", ymd(-3));
  await mkPlan("Plan far", ymd(60));
  const closed = await mkPlan("Plan closed late", ymd(-10));
  await w.db.query(
    "UPDATE corrective_actions SET status='closed' WHERE id=$1",
    [closed],
  );

  const r = await w.alerts.evaluate(new Date());
  assert.equal(r.created, 4, "2 plans x (owner + supervisor)");
  for (const who of [w.owner, w.sup]) {
    const msgs = (await w.alerts.inbox(who)).map((a) => a.message).sort();
    assert.deepEqual(msgs, [
      'Corrective action plan "Plan late" is 3 day(s) past its due date.',
      'Corrective action plan "Plan near" is due in 5 day(s).',
    ]);
  }
  assert.equal(
    (
      await w.db.query(
        "SELECT 1 FROM alerts WHERE recipient_id <> $1 AND recipient_id <> $2",
        [w.ownerId, w.supId],
      )
    ).rows.length,
    0,
    "a user who is not the owner or supervisor gets nothing",
  );
  assert.equal(
    (await w.alerts.evaluate(new Date())).created,
    0,
    "a second run adds no repeats",
  );
});

test("X-18.1: the State QC director approves a plan one policy staff member wrote, and cannot approve a plan they wrote", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, {
    title: "Fix wage checks",
    ownerUserId: w.owner.id,
  });
  await w.ca.move(w.author, id, "submitted", undefined, ymd(30));
  assert.deepEqual(await w.ca.move(w.director, id, "approved"), {
    status: "approved",
  });
  const own = await w.ca.create(w.director, {
    title: "Director plan",
    ownerUserId: w.owner.id,
  });
  await w.ca.move(w.director, own.id, "submitted", undefined, ymd(30));
  await assert.rejects(
    w.ca.move(w.director, own.id, "approved"),
    /someone else must approve/,
  );
});

test("X-18.1: whoever returns a plan to draft or submits it cannot approve it, so a director cannot change the due date and then approve", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, {
    title: "Fix wage checks",
    ownerUserId: w.owner.id,
  });
  await w.ca.move(w.author, id, "submitted", undefined, ymd(30));
  await w.ca.move(w.director, id, "draft", "Due date is too far out");
  await w.ca.move(w.director, id, "submitted", undefined, ymd(90));
  await assert.rejects(
    w.ca.move(w.director, id, "approved"),
    /changed or submitted this plan, so someone else must approve it/,
  );
  // Another approver still can.
  assert.deepEqual(await w.ca.move(w.approver, id, "approved"), {
    status: "approved",
  });
});

test("a plan keeps what it will do, and the list returns it with the plan", async () => {
  const w = await world();
  const description =
    "Train office 12 on wage checks. Answers the wages findings in the FY2026 sample.";
  const { id } = await w.ca.create(w.author, {
    title: "Fix wage checks",
    description,
  });
  const listed = (
    (await w.ca.list(w.author)) as { id: string; description: string | null }[]
  ).find((r) => r.id === id);
  assert.equal(listed?.description, description);
});

test("X-2.7: a plan cannot be submitted until it names an owner", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, { title: "Fix wage checks" });
  await assert.rejects(
    w.ca.move(w.author, id, "submitted", undefined, ymd(30)),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "owner_required" && e.status === 400,
  );
  const draft = await w.db.query<{ status: string }>(
    "SELECT status FROM corrective_actions WHERE id=$1",
    [id],
  );
  assert.equal(draft.rows[0].status, "draft");
  // Naming the owner with the move lets the plan go to approval.
  assert.deepEqual(
    await w.ca.move(w.author, id, "submitted", undefined, ymd(30), "Dana Ruiz"),
    { status: "submitted" },
  );
  const plan = (
    (await w.ca.list(w.author)) as { id: string; owner: string }[]
  ).find((p) => p.id === id)!;
  assert.equal(plan.owner, "Dana Ruiz");
});

async function module_(w: Awaited<ReturnType<typeof world>>, code: string) {
  const id = `mod-${code}`;
  await w.db.query(
    "INSERT INTO training_modules (id,agency_id,code,title,created_by,status) VALUES ($1,$2,$3,$4,$5,'published')",
    [id, w.cfg.agencyId, code, "Income basics", w.supId],
  );
  return id;
}
async function inProgress(
  w: Awaited<ReturnType<typeof world>>,
  trainingModuleId: string,
) {
  const { id } = await w.ca.create(w.author, {
    title: "Retrain on income",
    ownerUserId: w.owner.id,
    trainingModuleId,
  });
  await w.ca.move(w.author, id, "submitted", undefined, ymd(30));
  await w.ca.move(w.approver, id, "approved");
  await w.ca.move(w.approver, id, "in_progress");
  return id;
}

test("X-18.4: a plan stays open until its owner has passed the module, then closes", async () => {
  const w = await world();
  const mod = await module_(w, "INC1");
  const id = await inProgress(w, mod);
  const stays = (e: { status?: number; code?: string; message?: string }) =>
    e.code === "training_required" && e.status === 409;
  await assert.rejects(
    w.ca.move(w.approver, id, "closed"),
    stays,
    "no completion",
  );
  for (const status of ["in_progress", "failed"])
    await w.db
      .query(
        "INSERT INTO training_completions (id,agency_id,module_id,user_id,status) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (module_id,user_id) DO UPDATE SET status=$5",
        [`c-${status}`, w.cfg.agencyId, mod, w.ownerId, status],
      )
      .then(() =>
        assert.rejects(w.ca.move(w.approver, id, "closed"), stays, status),
      );
  assert.equal(
    (
      await w.db.query<{ status: string }>(
        "SELECT status FROM corrective_actions WHERE id=$1",
        [id],
      )
    ).rows[0].status,
    "in_progress",
  );
  await w.db.query("UPDATE training_completions SET status='passed'");
  assert.deepEqual(await w.ca.move(w.approver, id, "closed"), {
    status: "closed",
  });
});

// ---- 7 CFR 275.16(b) corrective action triggers. Items, thresholds, titles and citations are read from the rule records, never typed here. ----
const MONTH = "2026-10";
const AT = rulesInForceOnForSampleMonth(MONTH);
const RULES = ruleSetFromSourceFiles();
const QC = new QcRules(RULES);
const CAP = CORRECTIVE_ACTION_TEST_RULE;
const recordOf = (id: string, rules = RULES, jurisdiction?: string) =>
  rules.resolve(id, { rulesInForceOn: AT, jurisdiction }).rule;
const FED = recordOf(CAP);
/** The federal jurisdiction, read from the federal record. */
const US = FED.jurisdiction;
interface Part {
  fact: string;
  ref?: string;
}
/** The test record's items, in record order: a fact, and the threshold record it is compared with if any. */
const PARTS: Part[] = (FED.expr as { args: Expr[] }).args.map((a) =>
  typeof a === "object" && "fact" in a
    ? { fact: a.fact }
    : {
        fact: ((a as { args: Expr[] }).args[0] as { fact: string }).fact,
        ref: ((a as { args: Expr[] }).args[1] as { ref: string }).ref,
      },
);
const refOf = (fact: string) => PARTS.find((p) => p.fact === fact)!.ref!;
const thOf = (fact: string, rules = RULES, j?: string) =>
  recordOf(refOf(fact), rules, j).value as number;
const F = TRIGGER_FACTS;
const SAMPLED = 100_000;
/** A sample of 100,000 cases whose "not complete" share is `pct`, plus `extra` cases. */
const sample = (pct: number, extra = 0) => ({
  sampled: SAMPLED,
  notComplete: Math.round((pct * SAMPLED) / PERCENT_MAX) + extra,
});
/** One case of the sample, as a percent. */
const ONE_CASE = PERCENT_MAX / SAMPLED;
const run = (input: TriggerInput, qc = QC) =>
  correctiveActionTriggers(qc, MONTH, input);
const byItem = (r: TriggerResult[]) =>
  Object.fromEntries(r.map((x) => [x.item, x])) as Record<
    string,
    TriggerResult
  >;
const isDomain = (code: string) => (e: unknown) =>
  e instanceof DomainError && e.code === code;
/** A rule set with the delivered rules, the given changes, and two test jurisdictions: a county under MD, and a region under both MD and VA. */
const TREE = new JurisdictionTree([
  ...currentJurisdictions().all(),
  { id: "T-COUNTY", name: "Test county", type: "county", parents: ["MD"] },
  {
    id: "T-REGION",
    name: "Test region",
    type: "region",
    parents: ["MD", "VA"],
  },
]);
const withRules = (change: (r: RuleRecord[]) => RuleRecord[]) =>
  new RuleSet(change(RULES.all()), TREE);

test("275.16(b): the items and their order come from the test record", () => {
  assert.deepEqual(
    run({}).map((r) => r.item),
    PARTS.map((p) => p.fact),
  );
  for (const f of Object.values(F))
    assert.ok(refOf(f), `${f} has a threshold record`);
});

test("275.16(b)(1): the payment error rate is met at the threshold and above, and not met below", () => {
  const th = thOf(F.paymentErrorRatePct);
  const at = (v: number) =>
    byItem(run({ paymentErrorRatePct: v }))[F.paymentErrorRatePct];
  assert.equal(at(th).status, "met");
  assert.equal(at(th + ONE_CASE).status, "met");
  assert.equal(
    at(th - ONE_CASE).status,
    "not_met",
    `${th - ONE_CASE} stays not met`,
  );
  const r = at(th);
  assert.ok(r.status === "met");
  const rec = recordOf(refOf(F.paymentErrorRatePct));
  assert.equal(r.value, th);
  assert.equal(r.threshold, th);
  assert.equal(r.ruleId, rec.id);
  assert.equal(r.citation, rec.source.citation);
  assert.equal(r.label, rec.title);
  assert.equal(r.jurisdiction, US);
});

test('275.16(b)(2): a negative case error rate under the threshold needs a person, never "not met"', () => {
  const th = thOf(F.negativeErrorRatePct);
  const at = (v: number) =>
    byItem(run({ negativeErrorRatePct: v }))[F.negativeErrorRatePct];
  assert.equal(at(th).status, "met");
  for (const v of [th - ONE_CASE, 0]) {
    const r = at(v);
    assert.equal(r.status, "needs_person", String(v));
    assert.equal(r.ruleId, refOf(F.negativeErrorRatePct));
    assert.equal(r.citation, recordOf(r.ruleId).source.citation);
  }
});

test('275.16(b)(4): each "not complete" share is met at the threshold and above, not met below, and the samples are tested apart', () => {
  const th = thOf(F.active);
  for (const [extra, want] of [
    [0, "met"],
    [1, "met"],
    [-1, "not_met"],
  ] as const) {
    const r = byItem(
      run({ active: sample(th, extra), negative: sample(th, extra) }),
    );
    assert.equal(r[F.active].status, want, `active ${extra}`);
    assert.equal(r[F.negative].status, want, `negative ${extra}`);
  }
  const split = byItem(run({ active: sample(th), negative: sample(th, -1) }));
  assert.equal(split[F.active].status, "met");
  assert.equal(split[F.negative].status, "not_met");
  const r = split[F.active];
  assert.ok(r.status === "met");
  assert.equal(r.value, th);
  assert.equal(r.ruleId, refOf(F.active));
});

test('275.16(b): missing or bad figures give "unavailable" with a reason, never "not met"', () => {
  for (const r of run({}).filter((x) => x.status !== "needs_person"))
    assert.equal(r.status, "unavailable", r.item);
  const bad: [keyof TriggerInput, TriggerInput][] = [
    ["paymentErrorRatePct", { paymentErrorRatePct: -1 }],
    ["paymentErrorRatePct", { paymentErrorRatePct: Number.POSITIVE_INFINITY }],
    ["paymentErrorRatePct", { paymentErrorRatePct: Number.NaN }],
    ["paymentErrorRatePct", { paymentErrorRatePct: PERCENT_MAX * 1.5 }],
    ["negativeErrorRatePct", { negativeErrorRatePct: null }],
    ["active", { active: { sampled: 10, notComplete: 11 } }],
    ["active", { active: { sampled: 10, notComplete: -1 } }],
    ["active", { active: { sampled: 10, notComplete: 1.5 } }],
    ["active", { active: { sampled: 0, notComplete: 0 } }],
    ["negative", { negative: { sampled: -10, notComplete: 0 } }],
  ];
  for (const [key, input] of bad) {
    const r = byItem(run(input))[F[key]];
    assert.equal(r.status, "unavailable", JSON.stringify(input));
    assert.ok(r.status === "unavailable" && r.reason.length > 0);
    assert.equal(r.ruleId, refOf(F[key]));
  }
});

test("275.16(b)(3),(5): a fact with no threshold always needs a person, cited to the test record", () => {
  const people = PARTS.filter((p) => !p.ref);
  assert.ok(people.length > 0);
  const all = {
    paymentErrorRatePct: thOf(F.paymentErrorRatePct),
    negativeErrorRatePct: thOf(F.negativeErrorRatePct),
    active: sample(thOf(F.active)),
    negative: sample(thOf(F.negative)),
  };
  for (const input of [{}, all]) {
    const r = byItem(run(input));
    for (const p of people) {
      const x = r[p.fact];
      assert.equal(x.status, "needs_person", p.fact);
      assert.equal(x.ruleId, CAP);
      assert.equal(x.citation, FED.source.citation);
      assert.equal(x.jurisdiction, US);
    }
  }
});

test("275.16(b): the code agrees with the test record for the same figures", () => {
  const facts = (input: TriggerInput): Record<string, number | boolean> => ({
    ...Object.fromEntries(
      PARTS.filter((p) => !p.ref).map((p) => [p.fact, false]),
    ),
    [F.paymentErrorRatePct]: input.paymentErrorRatePct!,
    [F.negativeErrorRatePct]: input.negativeErrorRatePct!,
    [F.active]:
      ((input.active as SampleCount).notComplete * PERCENT_MAX) /
      (input.active as SampleCount).sampled,
    [F.negative]:
      ((input.negative as SampleCount).notComplete * PERCENT_MAX) /
      (input.negative as SampleCount).sampled,
  });
  for (const d of [-ONE_CASE, 0, ONE_CASE]) {
    for (const which of Object.values(F)) {
      const v = (f: string) => thOf(f) + (f === which ? d : -1);
      const input: TriggerInput = {
        paymentErrorRatePct: v(F.paymentErrorRatePct),
        negativeErrorRatePct: v(F.negativeErrorRatePct),
        active: sample(v(F.active)),
        negative: sample(v(F.negative)),
      };
      const record = evaluate(RULES, facts(input), { rulesInForceOn: AT }, [
        CAP,
      ]).values[CAP];
      assert.equal(
        run(input).some((r) => r.status === "met"),
        record,
        `${which} ${d}`,
      );
    }
  }
});

test("275.16(b): a change to the test record changes the result", () => {
  const rules = withRules((all) =>
    all.map((r) =>
      r.id === CAP
        ? {
            ...r,
            expr: {
              op: "or",
              args: (r.expr as { args: Expr[] }).args.filter(
                (a) =>
                  !(
                    typeof a === "object" &&
                    "op" in a &&
                    JSON.stringify(a).includes(F.paymentErrorRatePct)
                  ),
              ),
            },
          }
        : r,
    ),
  );
  const items = run({}, new QcRules(rules)).map((r) => r.item);
  assert.ok(!items.includes(F.paymentErrorRatePct));
  assert.equal(items.length, PARTS.length - 1);
});

test("275.16(b): a missing or expired record gives no_parameters", () => {
  for (const id of [CAP, refOf(F.paymentErrorRatePct)]) {
    const gone = new QcRules(
      withRules((all) => all.filter((r) => r.id !== id)),
    );
    assert.throws(
      () => run({}, gone),
      isDomain("no_parameters"),
      `${id} missing`,
    );
    const expired = new QcRules(
      withRules((all) =>
        all.map((r) =>
          r.id === id
            ? { ...r, effective: { ...r.effective, to: before1(AT) } }
            : r,
        ),
      ),
    );
    assert.throws(
      () => run({}, expired),
      isDomain("no_parameters"),
      `${id} expired`,
    );
  }
});

test("275.16(b): of two federal versions in force, the later start date wins; one not yet in force is not used", () => {
  const ref = refOf(F.paymentErrorRatePct);
  const fed = recordOf(ref);
  const th = fed.value as number;
  const rules = withRules((all) => [
    ...all,
    {
      ...fed,
      value: th + 2,
      effective: { from: "2000-01-01", to: before1(fed.effective.from) },
    },
    { ...fed, value: th - 1, effective: { from: AT } },
    {
      ...fed,
      value: th + 1,
      effective: { from: `${Number(AT.slice(0, 4)) + 1}${AT.slice(4)}` },
    },
  ]);
  const r = byItem(run({ paymentErrorRatePct: th - 1 }, new QcRules(rules)))[
    F.paymentErrorRatePct
  ];
  assert.equal(r.status, "met");
  assert.ok(r.status === "met" && r.threshold === th - 1);
});

test("275.16(b): a record nearer the jurisdiction wins; two equally near are refused; an unknown jurisdiction is refused", () => {
  const ref = refOf(F.paymentErrorRatePct);
  const fed = recordOf(ref);
  const th = fed.value as number;
  const rules = withRules((all) => [
    ...all,
    { ...fed, jurisdiction: "MD", value: th - 1 },
    { ...fed, jurisdiction: "VA", value: th - 1 },
    { ...fed, jurisdiction: "T-COUNTY", value: th - 2 },
  ]);
  const at = (j: string) =>
    byItem(run({ paymentErrorRatePct: th - 2 }, new QcRules(rules, j)))[
      F.paymentErrorRatePct
    ];
  const county = at("T-COUNTY");
  assert.ok(county.status === "met" && county.threshold === th - 2);
  assert.equal(county.jurisdiction, "T-COUNTY");
  const md = at("MD");
  assert.ok(md.status === "not_met" && md.threshold === th - 1);
  assert.equal(md.jurisdiction, "MD");
  assert.equal(
    byItem(run({}, new QcRules(rules, "MD")))[F.negativeErrorRatePct]
      .jurisdiction,
    US,
  );
  assert.throws(() => at("T-REGION"), isDomain("no_parameters"));
  assert.throws(() => at("NOWHERE"), isDomain("invalid"));
});

test("275.16(b): a threshold record that is not a percent above 0 and at most 100 is refused", () => {
  const ref = refOf(F.paymentErrorRatePct);
  for (const change of [
    { value: 0 },
    { value: -1 },
    { value: PERCENT_MAX * 1.5 },
    { value: "six" },
    { unit: "count" as const },
  ]) {
    const qc = new QcRules(
      withRules((all) =>
        all.map((r) => (r.id === ref ? { ...r, ...change } : r)),
      ),
    );
    assert.throws(
      () => run({}, qc),
      isDomain("bad_value"),
      JSON.stringify(change),
    );
  }
});

/** The day before an ISO date. */
function before1(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() - 1);
  return t.toISOString().slice(0, 10);
}

// ---- Phase 1 pilot: the same 7 CFR 275.16(b) answers from Z3, and the trigger check staff run. ----
/** The deployment's Z3 time limit, read from the demo State's settings. */
const TIMEOUT_MS = loadStateConfig("demo").solverTimeoutMs;
const QC_Z3 = new QcRules(RULES, undefined, TIMEOUT_MS);
// Z3 runs on WebAssembly worker threads; ending them lets the test process exit.
after(() => stopSolver());
/** Figures at, just below and just above each threshold, as rates and as sample counts. */
const edges = (th: number) => [th - ONE_CASE, th, th + ONE_CASE];

test("275.16(b) on Z3: Z3 gives the same answer as the rule engine at, below and above every threshold", async () => {
  const pay = thOf(F.paymentErrorRatePct);
  const neg = thOf(F.negativeErrorRatePct);
  const share = thOf(F.active);
  const cases: TriggerInput[] = [
    ...edges(pay).map((v) => ({ paymentErrorRatePct: v })),
    ...edges(neg).map((v) => ({ negativeErrorRatePct: v })),
    ...[-1, 0, 1].map((extra) => ({
      active: sample(share, extra),
      negative: sample(share, -extra),
    })),
  ];
  const all = await Promise.all(
    cases.map((input) => proveCorrectiveActionTriggers(QC_Z3, MONTH, input)),
  );
  all.forEach(({ results, proofs }, i) => {
    assert.ok(proofs.length >= 1, `case ${i} asks Z3 at least once`);
    proofs.forEach((z) => {
      assert.match(z.ruleSetHash, /^[0-9a-f]{64}$/);
      const r = results.find((x) => x.item === z.item)!;
      if (r.status === "met" || r.status === "not_met")
        assert.equal(z.met, r.status === "met", `${z.item} in case ${i}`);
    });
  });
});

test("275.16(b) on Z3: the proof needs the Z3 time limit setting", async () => {
  await assert.rejects(
    proveCorrectiveActionTriggers(QC, MONTH, { paymentErrorRatePct: 1 }),
    /solverTimeoutMs/,
  );
});

test("275.16(b) on Z3: prove() throws EngineMismatch when Z3 and the evaluator disagree", async () => {
  let inSetup = true;
  let seenInProve = false;
  const targetId = refOf(F.paymentErrorRatePct);
  const diverging = new Proxy(RULES, {
    get(target, key) {
      if (key === "resolve")
        return (id: string, scope: Parameters<RuleSet["resolve"]>[1]) => {
          const res = target.resolve(id, scope);
          if (!inSetup && id === targetId) {
            if (!seenInProve) {
              seenInProve = true;
              return res;
            }
            return { ...res, rule: { ...res.rule, value: PERCENT_MAX } };
          }
          return res;
        };
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function"
        ? (value as (...args: unknown[]) => unknown).bind(target)
        : value;
    },
  });
  const cat = new QcRules(
    diverging,
    undefined,
    TIMEOUT_MS,
  ).correctiveActionTest(MONTH);
  inSetup = false;
  const threshold = asPercent(thOf(F.paymentErrorRatePct));
  assert.ok(threshold !== null);
  await assert.rejects(
    cat.prove(F.paymentErrorRatePct, threshold),
    (e: unknown) =>
      e instanceof EngineMismatch && e.ruleId === CORRECTIVE_ACTION_TEST_RULE,
  );
  assert.equal(seenInProve, true);
});

test("trigger check: staff enter the FNA figures, a met item makes one draft plan for the year, and each check is logged", async () => {
  const w = await world();
  const fy = 2026;
  // One case coded incomplete in a sample just too large to reach the active limit.
  const atLimit = PERCENT_MAX / thOf(F.active);
  await seedCases(w, fy, [
    DISP_INCOMPLETE,
    ...Array<string>(atLimit).fill(DISP_COMPLETE),
  ]);
  await seedCases(
    w,
    fy,
    [
      DISP_INCOMPLETE,
      ...Array<string>(PERCENT_MAX / thOf(F.negative)).fill(DISP_COMPLETE),
    ],
    { type: "Negative" },
  );
  const over = {
    fiscalYear: fy,
    fnaNoticeDate: "2026-06-24",
    paymentErrorRatePct: thOf(F.paymentErrorRatePct) + 1,
    negativeErrorRatePct: thOf(F.negativeErrorRatePct) - ONE_CASE,
  };
  const first = await w.ca.checkTriggers(w.author, over);
  const byIt = byItem(first.results);
  assert.equal(byIt[F.paymentErrorRatePct].status, "met");
  assert.equal(byIt[F.active].status, "not_met");
  assert.equal(byIt[F.negative].status, "not_met");
  assert.equal(first.plan?.created, true);
  const plan = (
    await w.db.query<{ title: string; status: string; created_by: string }>(
      "SELECT title, status, created_by FROM corrective_actions WHERE id=$1",
      [first.plan.id],
    )
  ).rows[0];
  assert.deepEqual(plan, {
    title: triggerPlanTitle(FED.source.citation, fy),
    status: "draft",
    created_by: w.author.id,
  });

  const words = (
    await w.db.query<{ description: string }>(
      "SELECT description FROM corrective_actions WHERE id=$1",
      [first.plan.id],
    )
  ).rows[0].description;
  assert.ok(
    words.includes(recordOf(refOf(F.paymentErrorRatePct)).title),
    "the plan names the limit by its record title",
  );
  assert.ok(words.includes("June 24, 2026"), "the date reads as words");
  assert.ok(
    words.includes(`the figure entered is ${over.paymentErrorRatePct}%`),
    "the plan shows the entered rate",
  );
  assert.ok(!words.includes(F.paymentErrorRatePct), "no fact ids for staff");

  const again = await w.ca.checkTriggers(w.approver, over);
  assert.deepEqual(again.plan, { id: first.plan.id, created: false });

  const under = await w.ca.checkTriggers(w.author, {
    ...over,
    fiscalYear: fy + 1,
    paymentErrorRatePct: thOf(F.paymentErrorRatePct) - 1,
  });
  assert.equal(under.plan, null, "nothing met, no plan");

  const logged = (
    await w.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='ca.trigger_check' ORDER BY seq",
    )
  ).rows.map(
    (r) =>
      JSON.parse(r.detail) as { planCreated: boolean; fnaNoticeDate: string },
  );
  assert.deepEqual(
    logged.map((d) => d.planCreated),
    [true, false, false],
  );
  assert.equal(logged[0].fnaNoticeDate, over.fnaNoticeDate);
});

test("trigger check: a person without ca:write is refused, and a bad request is refused before any check", async () => {
  const w = await world();
  await assert.rejects(
    w.ca.checkTriggers(w.owner, {
      fiscalYear: 2026,
      fnaNoticeDate: "2026-06-24",
    }),
    isDomain("forbidden"),
  );
  await assert.rejects(
    w.ca.checkTriggers(w.author, { fiscalYear: 2026 }),
    /fnaNoticeDate/,
  );
  await assert.rejects(
    w.ca.checkTriggers(w.author, {
      fiscalYear: 2026,
      fnaNoticeDate: "2026-02-30",
    }),
    /real date/,
  );
  await assert.rejects(
    w.ca.checkTriggers(w.author, {
      fiscalYear: 2026,
      fnaNoticeDate: "2026-06-24",
      extra: 1,
    }),
    /Unrecognized|unrecognized/,
  );
});

test('7 CFR 275.16(b)(4): the active "not complete" share is counted from the disposition stored on each case', async () => {
  const w = await world();
  const fy = 2026;
  const th = thOf(F.active);
  const atLimit = PERCENT_MAX / th;
  assert.ok(Number.isInteger(atLimit), "one case reaches the limit exactly");
  // At the limit: 1 incomplete case in a sample of `atLimit`. Cases out of the sample, QA reviews and negative cases are not counted.
  await seedCases(w, fy, [
    DISP_INCOMPLETE,
    ...Array<string>(atLimit - 1).fill(DISP_COMPLETE),
    ...OUT_OF_SAMPLE,
  ]);
  await seedCases(w, fy, [DISP_INCOMPLETE], { kind: "qa" });
  await seedCases(w, fy, [null], { type: "Negative" });
  await seedCases(w, fy + 1, [DISP_INCOMPLETE]);
  const r = await w.ca.checkTriggers(w.author, {
    fiscalYear: fy,
    fnaNoticeDate: "2026-06-24",
  });
  assert.deepEqual(r.activeSample, {
    cases: atLimit + OUT_OF_SAMPLE.length,
    complete: atLimit - 1,
    notComplete: 1,
    notYetCoded: 0,
    sampled: atLimit,
  });
  const x = byItem(r.results)[F.active];
  assert.equal(x.status, "met");
  assert.equal(x.status === "met" && x.value, th);
  assert.ok(
    r.proofs.some((z) => z.item === F.active && z.met),
    "Z3 agrees on the counted share",
  );
  const words = (
    await w.db.query<{ description: string }>(
      "SELECT description FROM corrective_actions WHERE id=$1",
      [r.plan!.id],
    )
  ).rows[0].description;
  assert.ok(words.includes(`the figure counted from the cases is ${th}%`));
});

test("7 CFR 275.16(b)(4): the active share is unavailable while a case has no disposition or the year has no cases", async () => {
  const w = await world();
  const fy = 2026;
  await seedCases(w, fy, [DISP_INCOMPLETE, DISP_INCOMPLETE, null]);
  const pending = byItem(
    (
      await w.ca.checkTriggers(w.author, {
        fiscalYear: fy,
        fnaNoticeDate: "2026-06-24",
      })
    ).results,
  )[F.active];
  assert.deepEqual(
    pending.status === "unavailable" && pending.reason,
    `1 active case from fiscal year ${fy} has no disposition yet. Record the disposition on each case, then run the check again.`,
  );
  const none = byItem(
    (
      await w.ca.checkTriggers(w.author, {
        fiscalYear: fy + 1,
        fnaNoticeDate: "2026-06-24",
      })
    ).results,
  )[F.active];
  assert.equal(none.status, "unavailable");
  assert.match(
    none.status === "unavailable" ? none.reason : "",
    /No active cases from fiscal year 2027/,
  );
});

test("7 CFR 275.16(b)(4): typed active sample counts are refused with a message that says why", async () => {
  const w = await world();
  await assert.rejects(
    w.ca.checkTriggers(w.author, {
      fiscalYear: 2026,
      fnaNoticeDate: "2026-06-24",
      active: { sampled: 100, notComplete: 1 },
    }),
    /Leave out the active sample counts\. The check counts them from the disposition recorded on each case\./,
  );
});

test('7 CFR 275.16(b)(4): the negative "not complete" share is counted from the FNS-245 disposition stored on each case', async () => {
  const w = await world();
  const fy = 2026;
  const th = thOf(F.negative);
  const atLimit = PERCENT_MAX / th;
  assert.ok(Number.isInteger(atLimit), "one case reaches the limit exactly");
  // At the limit: 1 incomplete negative case in a sample of `atLimit`. Codes 2 and 4, QA reviews and active cases are not counted.
  await seedCases(
    w,
    fy,
    [
      DISP_INCOMPLETE,
      ...Array<string>(atLimit - 1).fill(DISP_COMPLETE),
      ...NEGATIVE_OUT_OF_SAMPLE,
    ],
    { type: "Negative" },
  );
  await seedCases(w, fy, [DISP_INCOMPLETE], { kind: "qa", type: "Negative" });
  await seedCases(w, fy, [null]);
  const r = await w.ca.checkTriggers(w.author, {
    fiscalYear: fy,
    fnaNoticeDate: "2026-06-24",
  });
  assert.deepEqual(r.negativeSample, {
    cases: atLimit + NEGATIVE_OUT_OF_SAMPLE.length,
    complete: atLimit - 1,
    notComplete: 1,
    notYetCoded: 0,
    sampled: atLimit,
  });
  const x = byItem(r.results)[F.negative];
  assert.equal(x.status, "met");
  assert.equal(x.status === "met" && x.value, th);
  assert.ok(
    r.proofs.some((z) => z.item === F.negative && z.met),
    "Z3 agrees on the counted share",
  );
  const pending = byItem(r.results)[F.active];
  assert.equal(
    pending.status === "unavailable" && pending.reason,
    `1 active case from fiscal year ${fy} has no disposition yet. Record the disposition on each case, then run the check again.`,
  );
});

test("7 CFR 275.16(b)(4): typed negative sample counts are refused with a message that says why", async () => {
  const w = await world();
  await assert.rejects(
    w.ca.checkTriggers(w.author, {
      fiscalYear: 2026,
      fnaNoticeDate: "2026-06-24",
      negative: { sampled: 100, notComplete: 1 },
    }),
    /Leave out the negative sample counts\. The check counts them from the disposition recorded on each case\./,
  );
});

test("a plan from a finding links to its case by review number, and the list shows that review", async () => {
  const w = await world();
  await seedCases(w, 2026, [null]);
  const c = (
    await w.db.query<{ id: string; review_no: string }>(
      "SELECT id, review_no FROM cases WHERE agency_id=$1",
      [w.cfg.agencyId],
    )
  ).rows[0];
  const { id } = await w.ca.create(w.author, {
    title: "Fix wage checks",
    reviewNo: c.review_no,
  });
  const listed = (
    (await w.ca.list(w.author)) as {
      id: string;
      caseId: string | null;
      reviewNo: string | null;
    }[]
  ).find((r) => r.id === id);
  assert.equal(listed?.caseId, c.id);
  assert.equal(listed?.reviewNo, c.review_no);
});

test("a reader without ca:write sees the case link only when the case is in their own office", async () => {
  const w = await world();
  await seedCases(w, 2026, [null]);
  const c = (
    await w.db.query<{ id: string; review_no: string; office: string }>(
      "SELECT id, review_no, office FROM cases WHERE agency_id=$1",
      [w.cfg.agencyId],
    )
  ).rows[0];
  const { id } = await w.ca.create(w.author, {
    title: "Fix wage checks",
    office: w.county.office ?? undefined,
    reviewNo: c.review_no,
  });
  interface Row {
    id: string;
    caseId: string | null;
    reviewNo: string | null;
  }
  const seenBy = async () =>
    ((await w.ca.list(w.county)) as Row[]).find((r) => r.id === id);
  await w.db.query("UPDATE cases SET office=$2 WHERE id=$1", [
    c.id,
    "Another Office",
  ]);
  const other = await seenBy();
  assert.ok(other, "the plan is in the reader office, so it is listed");
  assert.equal(other.caseId, null);
  assert.equal(other.reviewNo, null);
  await w.db.query("UPDATE cases SET office=$2 WHERE id=$1", [
    c.id,
    w.county.office,
  ]);
  const same = await seenBy();
  assert.equal(same?.caseId, c.id);
  assert.equal(same?.reviewNo, c.review_no);
});

test("a plan with no review number has no case link", async () => {
  const w = await world();
  const { id } = await w.ca.create(w.author, { title: "Train on wage checks" });
  const listed = (
    (await w.ca.list(w.author)) as {
      id: string;
      caseId: string | null;
      reviewNo: string | null;
    }[]
  ).find((r) => r.id === id);
  assert.equal(listed?.caseId, null);
  assert.equal(listed?.reviewNo, null);
});

test("a plan naming a review number that no case holds is refused, and no plan is written", async () => {
  const w = await world();
  await assert.rejects(
    w.ca.create(w.author, { title: "Fix wage checks", reviewNo: "000000" }),
    (e: unknown) =>
      e instanceof DomainError &&
      e.code === "bad_review" &&
      e.message.includes("No case has review number 000000"),
  );
  const count = await w.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM corrective_actions",
  );
  assert.equal(count.rows[0].n, 0);
});
