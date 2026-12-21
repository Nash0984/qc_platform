// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies current FNS-245 upload bytes and the signed-in state transmittal workflow.
 * @module snapqcs_transmittal.test
 * @see https://snapqcs.fns.usda.gov/Get380Schema.aspx
 * @remarks
 * Data handled: fabricated reviews only; no federal endpoint is contacted.
 * Access: real application password/passkey sessions in an isolated test database.
 */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { z } from "zod";
import {
  buildNegativeUpload,
  validateNegativeExport,
} from "../server/export/snapqcs_negative.js";
import { completeFns245, fns245Identification } from "./fns245_fixture.js";
import { apiEnv } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { stageMarks } from "../server/domain/stages.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const options = {
  fy: 2026,
  jurisdictionFips: "42",
  jurisdictionName: "Pennsylvania",
};
const negative = {
  reviewNo: "900001",
  caseNumber: "SYN-N-01",
  lac: "047",
  sampleMonth: "2025-10",
  disposition: "1",
  report: completeFns245,
};

test("a complete negative export uses current numbered FNS-245 fields and omits Section I", () => {
  const file = buildNegativeUpload([negative], options);
  for (const line of [
    "$Negative",
    "900001",
    "{245.2}SYN-N-01",
    "{245.3}047",
    "{245.4}202510",
    "{245.6}10/07/2025",
    "{245.7}10/10/2025",
    "{245.10a}1",
    "{245.11}1",
    "{245.12a}11",
    "{245.13}1",
    "{245.14d}11",
    "{245.19.1}01",
    "{245.20.1}04",
    "$TRAIL$2026$42$Pennsylvania$1",
  ])
    assert.ok(file.split("\n").includes(line), line);
  assert.doesNotMatch(file, /\{(?:380\.|245\.[A-G]|\b245\.10b)/);
  assert.equal(file.split("\n").filter((l) => l === "900001").length, 1);
});

test("the negative exporter rejects missing NSTR and completed findings, and omits inapplicable answers", () => {
  const notSubject = { ...negative, disposition: "2" };
  assert.ok(
    validateNegativeExport([notSubject], options).some((p) =>
      p.includes("10(b)"),
    ),
  );
  const file = buildNegativeUpload(
    [
      {
        ...notSubject,
        report: { ...completeFns245, noticeSent: "no", nstrReason: "08" },
      },
    ],
    options,
  );
  assert.match(file, /\{245\.6\}99\/99\/9999\n/);
  assert.match(file, /\{245\.10b\}08\n/);
  assert.doesNotMatch(file, /\{245\.(11|12a|V)\}/);
  assert.throws(
    () =>
      buildNegativeUpload(
        [
          {
            ...negative,
            report: { ...completeFns245, finding: "2" },
          },
        ],
        options,
      ),
    /at least one element and nature code/,
  );
  assert.throws(
    () => buildNegativeUpload([negative, negative], options),
    /Duplicate review number/,
  );
});

test("overlapping drafts and empty years", { timeout: 60_000 }, async (t) => {
  const e = await apiEnv((c) => {
    c.workflow.returnedReopensAt = "determination";
  });
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: negative.sampleMonth,
    localAgencyCode: negative.lac,
    authorizedCents: 29_800,
    includeStaffReferences: true,
  });
  const directorEmail = scenario.emails.director;
  const [directorJar, reviewerJar] = await Promise.all([
    e.signin(directorEmail, scenario.password),
    e.signin(scenario.emails.reviewerOne, scenario.password),
  ]);
  const principal = (role: keyof typeof scenario.ids) =>
    e.auth.principalOf(scenario.ids[role], 2, new Date());
  const [reviewer, supervisor] = await Promise.all([
    principal("reviewerOne"),
    principal("supervisor"),
  ]);
  const id = await e.svc.intake(await e.auth.principalOf(scenario.adapterId), {
    reviewNo: negative.reviewNo,
    caseNumber: negative.caseNumber,
    type: "Negative",
    sampleMonth: negative.sampleMonth,
    office: reviewer.office!,
    localAgencyCode: negative.lac,
    face: {
      head: "Test negative household",
      hh: 1,
      program: "SNAP",
      participation: "Not Participating",
      address: "999 Test Avenue, Test City",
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
  await e.svc.assign(supervisor, id, reviewer.id);
  const get = () => e.svc.get(reviewer, id);
  let record = await get();
  await e.svc.advance(reviewer, id, record.summary.version);
  record = await get();
  await e.svc.update(
    reviewer,
    id,
    {
      tasks: record.data.tasks.map((t) => ({ ...t, st: "Done" as const })),
    },
    record.summary.version,
  );
  record = await get();
  await e.svc.advance(reviewer, id, record.summary.version);
  const save = async (fns245: typeof completeFns245, disposition?: string) =>
    e.call(reviewerJar, "PATCH", `/api/cases/${id}`, {
      version: (await get()).summary.version,
      patch: { fns245, ...(disposition ? { disposition } : {}) },
    });
  assert.equal((await save(fns245Identification, "1")).status, 200);
  await assert.rejects(
    async () => e.svc.advance(reviewer, id, (await get()).summary.version),
    (err: { code?: string }) => err.code === "gate_open",
  );
  assert.equal((await save(completeFns245)).status, 200);
  await e.svc.advance(reviewer, id, (await get()).summary.version);
  record = await get();
  await e.svc.update(
    reviewer,
    id,
    {
      narrE: completeFns245.narrative!,
      narrF: completeFns245.narrative!,
      docs: record.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    record.summary.version,
  );
  await e.svc.advance(reviewer, id, (await get()).summary.version);
  await e.svc.clearance(supervisor, id, { decision: "cleared" });
  const [activeId] = scenario.caseIds;
  await workCase(e.svc, reviewer, activeId);
  await e.svc.clearance(supervisor, activeId, { decision: "cleared" });

  const requestDraft = (caseType: "Active" | "Negative", fiscalYear = 2026) =>
    e.call(directorJar, "POST", "/api/transmittals", {
      fiscalYear,
      caseType,
    });
  function draftId(result: Awaited<ReturnType<typeof requestDraft>>) {
    assert.equal(result.status, 200, JSON.stringify(result.json));
    const payload = z
      .object({ count: z.literal(1), id: z.string().uuid() })
      .parse(result.json);
    return payload.id;
  }
  const fetchFile = async (tx: string) => {
    const result = await e.call(directorJar, "GET", `/api/transmittals/${tx}`);
    assert.equal(result.status, 200);
    return z
      .object({ file: z.string(), hash: z.string(), status: z.string() })
      .parse(result.json);
  };
  const approve = (tx: string) =>
    e.call(directorJar, "POST", `/api/transmittals/${tx}/approve`, {});
  const recordSent = (tx: string, confirmed: boolean) =>
    e.call(directorJar, "POST", `/api/transmittals/${tx}/record-sent`, {
      confirmed,
    });
  assert.equal(
    (
      await e.call(reviewerJar, "POST", "/api/transmittals", {
        fiscalYear: 2026,
        caseType: "Negative",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(directorJar, "POST", "/api/transmittals", {
        fiscalYear: 2026,
        caseType: "Other",
      })
    ).status,
    400,
  );
  const active = draftId(await requestDraft("Active"));
  const overlappingDrafts = async (year: number) => {
    const draft = e.svc.draftTransmittal.bind(e.svc);
    let release!: () => void;
    const bothEntered = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered = 0;
    // Session queries can stagger requests. Let both authenticated routes
    // reach the service before running the unchanged database operations.
    const overlap = t.mock.method(
      e.svc,
      "draftTransmittal",
      async (...args: Parameters<typeof draft>) => {
        if (++entered === 2) release();
        await bothEntered;
        return draft(...args);
      },
    );
    try {
      return await Promise.all([
        requestDraft("Negative", year),
        requestDraft("Negative", year),
      ]);
    } finally {
      overlap.mock.restore();
    }
  };
  const empty = await overlappingDrafts(2031);
  for (const result of empty) {
    assert.equal(result.status, 409);
    assert.deepEqual(result.json, {
      error: "nothing_to_send",
      message: "No cleared negative cases for fiscal year 2031.",
    });
  }
  const [winner, loser] = (await overlappingDrafts(2026)).sort(
    (a, b) => a.status - b.status,
  );
  const first = draftId(winner);
  assert.equal(loser.status, 409);
  assert.deepEqual(loser.json, {
    error: "review_already_reserved",
    message:
      "The cleared negative reviews for fiscal year 2026 are already in an upload file.",
    detail: [first],
  });
  const reservations = async () =>
    (
      await e.db.query<{ transmittal_id: string; review_round: number }>(
        "SELECT transmittal_id, review_round FROM transmittal_review_reservations WHERE agency_id=$1 AND case_id=$2",
        [e.cfg.agencyId, id],
      )
    ).rows;
  assert.deepEqual(await reservations(), [
    { transmittal_id: first, review_round: 1 },
  ]);
  const files = await e.call(directorJar, "GET", "/api/transmittals");
  assert.equal(files.status, 200);
  assert.deepEqual(
    z
      .array(z.object({ id: z.uuid() }))
      .parse(files.json)
      .map((t) => t.id)
      .sort(),
    [active, first].sort(),
  );
  const payload = await fetchFile(first);
  assert.equal(payload.status, "drafted");
  assert.match(payload.file, /^\$Negative\n900001\n/);
  assert.match((await fetchFile(active)).file, /^\$Active\n/);
  assert.equal(
    payload.hash,
    createHash("sha256").update(payload.file).digest("hex"),
  );
  assert.equal(
    (await recordSent(first, true)).status,
    409,
    "draft cannot be recorded sent",
  );
  assert.equal((await approve(first)).status, 200);
  const duplicate = randomUUID();
  // A file created before the migration has no reservation rows.
  await e.db.query(
    `INSERT INTO transmittals (id, agency_id, fiscal_year, case_type, review_count, case_ids, file_text, file_hash, created_by)
     SELECT $2, agency_id, fiscal_year, case_type, review_count, case_ids, file_text, file_hash, created_by
     FROM transmittals WHERE id=$1`,
    [first, duplicate],
  );
  await assert.rejects(
    e.db.query(
      `INSERT INTO transmittal_review_reservations (agency_id, case_id, review_round, transmittal_id)
       VALUES ($1,$2,1,$3)`,
      [e.cfg.agencyId, id, duplicate],
    ),
    (err: { code?: string }) => err.code === "23505",
  );
  const approval = await approve(duplicate);
  assert.equal(approval.status, 409);
  assert.match(JSON.stringify(approval.json), /review_already_reserved/);
  assert.equal((await fetchFile(first)).status, "approved");
  assert.equal((await fetchFile(duplicate)).status, "drafted");

  const reopened = await e.svc.reopen(
    supervisor,
    id,
    "The file needs to be regenerated",
  );
  assert.deepEqual(reopened.withdrawn.sort(), [first, duplicate].sort());
  assert.deepEqual(await reservations(), []);
  assert.equal((await fetchFile(first)).status, "withdrawn");
  assert.equal((await recordSent(first, true)).status, 409);
  await e.svc.clearance(supervisor, id, { decision: "cleared" });
  const replacement = draftId(await requestDraft("Negative"));
  assert.notEqual(replacement, first);
  assert.deepEqual(await reservations(), [
    { transmittal_id: replacement, review_round: 2 },
  ]);
  assert.equal((await approve(replacement)).status, 200);
  assert.equal((await recordSent(replacement, false)).status, 400);
  assert.equal((await recordSent(replacement, true)).status, 200);
  assert.equal((await fetchFile(replacement)).status, "released");
  for (const result of await overlappingDrafts(2026)) {
    assert.equal(result.status, 409);
    const conflict = z
      .object({ error: z.string(), detail: z.array(z.uuid()) })
      .parse(result.json);
    assert.equal(conflict.error, "reviews_already_sent");
    assert.deepEqual(conflict.detail, [replacement]);
  }
  assert.deepEqual(await reservations(), [
    { transmittal_id: replacement, review_round: 2 },
  ]);
  assert.equal((await fetchFile(active)).status, "drafted");
  const row = await e.db.query<{ note: string }>(
    "SELECT detail::jsonb->>'note' AS note FROM audit_log WHERE resource_id=$1 AND action='transmittal.record_sent' AND outcome='success'",
    [replacement],
  );
  assert.deepEqual(row.rows, [
    { note: "Staff confirmed an external upload; not a federal acceptance" },
  ]);

  // The Regional Office returns the sent review. Once it is cleared again it is
  // a new review round, so the released file of the earlier round must not
  // block it.
  const returned = await e.call(
    directorJar,
    "POST",
    `/api/cases/${id}/regional-outcomes`,
    {
      outcome: "returned",
      letterDate: "2026-10-01",
      note: "Returned for a correction, see the Regional letter",
      elements: [311],
    },
  );
  assert.equal(returned.status, 200, JSON.stringify(returned.json));
  // Round 3: the review is redone, its result is frozen again and the case is
  // cleared again. The test copies round 2 and moves the case to the cleared
  // stage, as test/labelled_cases.verify.test.ts does.
  await e.db.exec(
    `CREATE TEMP TABLE next_round AS SELECT * FROM negative_case_results WHERE case_id='${id}' AND round=2;
     UPDATE next_round SET round=3, frozen_at=now();
     INSERT INTO negative_case_results SELECT * FROM next_round;
     DROP TABLE next_round;`,
  );
  await e.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    id,
    stageMarks(e.cfg).cleared,
  ]);
  const secondRound = draftId(await requestDraft("Negative"));
  assert.notEqual(secondRound, replacement);
  assert.equal((await fetchFile(replacement)).status, "released");
  assert.deepEqual(await reservations(), [
    { transmittal_id: replacement, review_round: 2 },
    { transmittal_id: secondRound, review_round: 3 },
  ]);
  assert.equal((await approve(secondRound)).status, 200);
});
