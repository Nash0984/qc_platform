// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-17.1, X-17.4, X-17.5 and X-17.7: cited lessons, server-side scoring and attempt limits, certificates with refresher reminders, and the unchecked-lesson flag.
 * @module training.verify.test
 * @see X-17.1; X-17.4; X-17.5; X-17.7
 * @remarks
 * Data handled: synthetic test data only (demo staff accounts and invented lesson text).
 * Access: enforced by the application under test; the tests run as policy staff, supervisor, administrator and reviewer roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor, randomPassword } from "./actor_fixture.js";
import { TrainingService } from "../server/domain/training.js";
import { AlertService } from "../server/domain/alerts.js";
import type { Principal } from "../server/policy/permissions.js";
import type { Db } from "../server/db/client.js";
import { ZodError } from "zod";

const ymd = (d: Date) => d.toISOString().slice(0, 10);

async function world() {
  const env = await apiEnv();
  const { db, cfg, audit, auth } = env;
  const policy = await createTestActor(env, {
    email: "policy@demo.example",
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const supervisor = await createTestActor(env, {
    email: "supervisor@demo.example",
    name: "Test Supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(env, {
    email: "reviewer1@demo.example",
    name: "Test Reviewer One",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const reviewerTwo = await createTestActor(env, {
    email: "reviewer2@demo.example",
    name: "Test Reviewer Two",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const administrator = await createTestActor(env, {
    email: "admin@demo.example",
    name: "Test Administrator",
    roles: ["system_admin"],
  });
  const actors = { policy, supervisor, reviewer, reviewerTwo, administrator };
  const ids = Object.fromEntries(
    Object.values(actors).map((actor) => [actor.email, actor.id]),
  );
  const P = (email: string): Promise<Principal> =>
    auth.principalOf(ids[email], 2, new Date());
  const alerts = new AlertService(db, cfg, audit);
  const training = new TrainingService(db, cfg, audit, alerts);
  const author = actors.policy.principal;
  const checker = actors.supervisor.principal;
  const learner = actors.reviewer.principal;
  const lesson = (over: Record<string, unknown> = {}) => ({
    title: "Counting earned income",
    body: "Earned income is counted before the deduction is applied. Check the pay stubs for the month.",
    citations: ["7 CFR 273.9(b)(1)", "Handbook 310 s.621"],
    questions: [
      {
        prompt: "Is earned income counted gross?",
        options: ["Yes", "No"],
        correct: 0,
      },
      {
        prompt: "Which month is reviewed?",
        options: ["Sample", "Budget", "Next"],
        correct: 0,
      },
    ],
    ...over,
  });
  const mod = async (over: Record<string, unknown> = {}) => {
    const { id } = await training.createModule(author, {
      code: "T1",
      title: "Earned income basics",
      passScore: 70,
      maxAttempts: 2,
      validMonths: 12,
      refresherDays: 30,
      lessons: [lesson()],
      ...over,
    });
    return id;
  };
  /** Verified and published, with its lesson ids. */
  const published = async (over: Record<string, unknown> = {}) => {
    const id = await mod(over);
    const g = await training.get(author, id);
    for (const l of g.lessons)
      await training.verifyLesson(
        checker,
        l.id,
        "Checked against the cited sections",
      );
    await training.publish(checker, id);
    return { id, lessons: g.lessons.map((l) => l.id) };
  };
  return {
    ...env,
    ids,
    reviewer: actors.reviewer,
    P,
    training,
    alerts,
    author,
    checker,
    learner,
    lesson,
    mod,
    published,
  };
}
const rows = async (w: { db: Db }, sql: string, args: unknown[] = []) =>
  (await w.db.query(sql, args)).rows;

test("X-17.1: a lesson keeps its cited sources, and a lesson with no cited source cannot be verified", async () => {
  const w = await world();
  const id = await w.mod({
    lessons: [
      w.lesson(),
      w.lesson({ title: "A lesson with no source", citations: [] }),
    ],
  });
  const g = await w.training.get(w.author, id);
  assert.deepEqual(g.lessons[0].citations, [
    "7 CFR 273.9(b)(1)",
    "Handbook 310 s.621",
  ]);
  assert.deepEqual(g.lessons[1].citations, []);
  await assert.rejects(
    w.training.verifyLesson(
      w.checker,
      g.lessons[1].id,
      "Checked against nothing at all",
    ),
    (e: { code: string; message: string }) =>
      e.code === "no_citations" && e.message.includes("cannot be verified"),
  );
  assert.equal(
    (await w.training.get(w.author, id)).lessons[1].verification,
    "pending",
  );
  await w.training.verifyLesson(
    w.checker,
    g.lessons[0].id,
    "Checked against the cited sections",
  );
  assert.equal(
    (await w.training.get(w.author, id)).lessons[0].verification,
    "verified",
  );
  await assert.rejects(
    w.training.verifyLesson(
      w.author,
      g.lessons[0].id,
      "Checked my own lesson twice",
    ),
    (e: { code?: string }) => e.code === "forbidden",
    "the author cannot verify their own lesson",
  );
  await assert.rejects(
    w.training.createModule(w.learner, {
      code: "X",
      title: "Not allowed",
      lessons: [],
    }),
    (e: { code?: string }) => e.code === "forbidden",
  );
});

test("training modules accept program names up to 80 characters", async () => {
  const w = await world();
  const program = "P".repeat(80);
  assert.equal(program.length, 80);

  const id = await w.mod({ program });
  const result = await w.db.query(
    "SELECT program FROM training_modules WHERE id=$1 AND agency_id=$2",
    [id, w.cfg.agencyId],
  );
  assert.equal(result.rows[0]?.program, program);

  await assert.rejects(
    () => w.mod({ code: "T2", program: "P".repeat(81) }),
    (error: unknown) =>
      error instanceof ZodError &&
      error.issues.some(
        (issue) =>
          issue.path.join(".") === "program" && issue.code === "too_big",
      ),
    "an 81-character program name fails the normal field validation",
  );
});

test("team-only training access shows managed staff progress without assignment authority", async () => {
  const w = await world();
  const managerId = await w.auth.createUser({
    email: "training-team-manager@demo.example",
    name: "Test Team Manager",
    roles: ["iee_supervisor"],
    staffRef: "TRAINING-MANAGER-1",
    viaIdp: true,
    password: randomPassword("training-team-manager@demo.example"),
  });
  const manager = await w.auth.principalOf(managerId, 2, new Date());
  const teamMember = await createTestActor(w, {
    email: "training-team-member@demo.example",
    name: "Test Team Member",
    roles: ["qc_reviewer"],
    staffRef: "TRAINING-STAFF-1",
  });
  const otherMember = await createTestActor(w, {
    email: "training-other-member@demo.example",
    name: "Test Other Member",
    roles: ["qc_reviewer"],
    staffRef: "TRAINING-STAFF-2",
  });
  await w.db.query("UPDATE users SET staff_manager_ref=$2 WHERE id=$1", [
    teamMember.id,
    "TRAINING-MANAGER-1",
  ]);
  await w.db.query("UPDATE users SET staff_manager_ref=$2 WHERE id=$1", [
    otherMember.id,
    "OTHER-MANAGER",
  ]);

  const { id: moduleId } = await w.published();
  const visible = (await w.training.progress(manager)) as { userId: string }[];
  assert.deepEqual(
    visible.map((member) => member.userId),
    [teamMember.id],
    "team progress follows the manager reference, not agency-wide training access",
  );
  await assert.rejects(
    w.training.push(manager, moduleId, {
      userIds: [teamMember.id],
      reason: "Assign this lesson",
    }),
    (error: unknown) => (error as { code?: string }).code === "forbidden",
    "team progress access does not grant assignment authority",
  );
});

test("a training module on element 110 (Age) is refused: FNS-380-1 lists error elements from 111", async () => {
  const w = await world();
  await assert.rejects(
    w.training.createModule(w.author, {
      code: "AGE",
      title: "Verifying age",
      element: 110,
      lessons: [],
    }),
    (e: { code?: string }) => e.code === "bad_element",
  );
});

test("X-17.4: the server scores the answers: a posted score is ignored", async () => {
  const w = await world();
  const { id, lessons } = await w.published();
  const jar = await w.reviewer.signIn();
  const r = await w.call(jar, "POST", `/api/training/modules/${id}/attempt`, {
    answers: { [lessons[0]]: [0, 1] },
    score: 100,
    passed: true,
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.score, 50, "one of two answers is right");
  assert.equal(r.json.passed, false);
  assert.equal(r.json.passScore, 70);
  const done = await rows(
    w,
    "SELECT status, best_score, attempts FROM training_completions",
  );
  assert.equal(done.length, 1);
  assert.equal(done[0].status, "failed");
  assert.equal(done[0].best_score, 50);
  assert.equal(done[0].attempts, 1);
  // The learner's view of the lessons holds no answers.
  const view = await w.training.get(w.learner, id);
  assert.equal(view.lessons[0].questions[0].correct, undefined);
  assert.equal(
    view.lessons[0].questions[0].prompt,
    "Is earned income counted gross?",
  );
});

test("X-17.4: the pass score decides, and a failed last attempt blocks another try until a supervisor resets it", async () => {
  const w = await world();
  const { id, lessons } = await w.published();
  const wrong = { [lessons[0]]: [1, 1] };
  const half = { [lessons[0]]: [0, 1] };
  const all = { [lessons[0]]: [0, 0] };
  assert.equal((await w.training.attempt(w.learner, id, wrong)).score, 0);
  const second = await w.training.attempt(w.learner, id, half);
  assert.equal(second.score, 50);
  assert.equal(second.passed, false);
  await assert.rejects(
    w.training.attempt(w.learner, id, all),
    (e: { code?: string }) => e.code === "no_attempts",
    "two attempts are the limit, so a perfect third try is refused",
  );
  assert.equal(
    (await rows(w, "SELECT attempts FROM training_completions"))[0].attempts,
    2,
  );
  await assert.rejects(
    w.training.resetAttempts(w.learner, id, w.learner.id),
    (e: { code?: string }) => e.code === "forbidden",
    "a learner cannot reset their own attempts",
  );
  await w.training.resetAttempts(w.checker, id, w.learner.id);
  const pass = await w.training.attempt(w.learner, id, all);
  assert.equal(pass.score, 100);
  assert.equal(pass.passed, true);
  await assert.rejects(
    w.training.attempt(w.learner, id, all),
    (e: { code?: string }) => e.code === "already_passed",
  );
});

test("X-17.5: an expired test certificate triggers a refresher reminder, once, and not before the window", async () => {
  const w = await world();
  const admin = await w.P("admin@demo.example");
  await w.alerts.createRule(admin, {
    name: "Training refresher",
    trigger: "training_refresher",
    threshold: null,
    recipients: ["reviewer"],
    channels: ["in_app"],
  });
  const { id, lessons } = await w.published();
  await w.training.attempt(w.learner, id, { [lessons[0]]: [0, 0] });
  const cert = (
    await rows(
      w,
      "SELECT id, expires_on::text AS exp FROM training_certificates",
    )
  )[0];
  const exp = new Date(`${cert.exp}T00:00:00Z`);
  const on = (days: number) => ymd(new Date(exp.getTime() + days * 86_400_000));
  // The window is 30 days before expiry.
  assert.equal(
    (await w.training.refresherSweep(on(-31))).reminded,
    0,
    "31 days out is too early",
  );
  assert.equal((await w.alerts.inbox(w.learner)).length, 0);
  assert.equal((await w.training.refresherSweep(on(-30))).reminded, 1);
  const inbox = await w.alerts.inbox(w.learner);
  assert.equal(inbox.length, 1);
  assert.equal(
    inbox[0].message,
    `Training T1: your training certificate runs out on ${cert.exp}. Take the module again before then.`,
  );
  assert.equal(
    (await w.training.refresherSweep(on(-10))).reminded,
    0,
    "one reminder per certificate",
  );
  // A certificate that has already run out also gets its reminder, in its own words.
  await w.db.query(
    "UPDATE training_certificates SET refresher_sent_on=NULL, expires_on=$2 WHERE id=$1",
    [cert.id, "2020-01-31"],
  );
  await w.db.query("UPDATE alerts SET resolved_at=now(), status='resolved'");
  assert.equal((await w.training.refresherSweep("2020-02-15")).reminded, 1);
  assert.equal(
    (await rows(w, "SELECT message FROM alerts WHERE resolved_at IS NULL"))[0]
      .message,
    "Training T1: your training certificate ran out on 2020-01-31. Take the module again.",
  );
  // Taking the module again replaces the certificate and closes the reminder.
  await w.training.attempt(w.learner, id, { [lessons[0]]: [0, 0] });
  const certs = await rows(
    w,
    "SELECT status FROM training_certificates ORDER BY issued_on, status",
  );
  assert.deepEqual(certs.map((c) => c.status).sort(), [
    "current",
    "superseded",
  ]);
  assert.equal(
    (await rows(w, "SELECT 1 FROM alerts WHERE resolved_at IS NULL")).length,
    0,
  );
});

test("X-17.7: an unchecked lesson shows as pending, and the module cannot be published until every lesson is checked", async () => {
  const w = await world();
  const id = await w.mod({
    lessons: [w.lesson(), w.lesson({ title: "Second lesson on income" })],
  });
  const draft = await w.training.get(w.author, id);
  assert.deepEqual(
    draft.lessons.map((l) => l.verification),
    ["pending", "pending"],
  );
  await assert.rejects(
    w.training.publish(w.checker, id),
    (e: { code?: string; message?: string }) =>
      e.code === "unverified" &&
      e.message === "Every lesson must be verified before publishing",
  );
  await w.training.verifyLesson(
    w.checker,
    draft.lessons[0].id,
    "Checked against the cited sections",
  );
  assert.deepEqual(
    (await w.training.get(w.author, id)).lessons.map((l) => l.verification),
    ["verified", "pending"],
  );
  await assert.rejects(
    w.training.publish(w.checker, id),
    (e: { code?: string }) => e.code === "unverified",
  );
  await assert.rejects(
    w.training.get(w.learner, id),
    (e: { code?: string }) => e.code === "not_found",
    "learners never see an unpublished module",
  );
  await w.training.verifyLesson(
    w.checker,
    draft.lessons[1].id,
    "Checked against the cited sections",
  );
  await w.training.publish(w.checker, id);
  const live = await w.training.get(w.learner, id);
  assert.deepEqual(
    live.lessons.map((l) => l.verification),
    ["verified", "verified"],
  );
});
