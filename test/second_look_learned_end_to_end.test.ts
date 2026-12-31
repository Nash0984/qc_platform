// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests the learning path end to end on seeded labels: learn rules, publish them with digests of the list, the card and the scoring code, load them through the same loader as delivered lists, refuse a tampered list or model card, or a list published by other scoring code, at load and at approval, refuse approval when the list was published again after its evidence was prepared, refuse a delivered list checked against other scoring code at approval and at the next run, check that a refused run records every case of the month as unavailable with the reason and that a refused run for a month with no cases is still audited, and score them with the evidence service and its promotion gates.
 * @module second_look_learned_end_to_end.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: test-generated cases from a fixed pseudo-random sequence and test users only; no real data. Output goes to a temporary folder, never the live delivery folder.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { z } from "zod";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import { SecondLookEvidenceService } from "../server/domain/second_look_evidence.js";
import { DomainError } from "../server/domain/errors.js";
import {
  learnedCsv,
  publishLearned,
} from "../server/domain/second_look_publish.js";
import {
  loadSecondLookModel,
  SecondLookService,
} from "../server/domain/second_look_service.js";
import { createTestActor } from "./actor_fixture.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import {
  loadDeliveredList,
  packageRoot,
  RuleListError,
  runningCodeSha256,
  SCORING_CODE_FILES,
  scoringCodeSha256,
  SECOND_LOOK_DIR,
} from "../server/domain/second_look_rules.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import {
  learnRules,
  type TrainResult,
} from "../server/domain/second_look_train.js";
import { insertEvidence } from "./second_look_evidence_fixture.js";
import type { Principal } from "../server/policy/permissions.js";

const manifestSchema = z.object({
  sha256: z.record(z.string(), z.string()),
  learned: z.record(z.string(), z.unknown()),
});

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
function cases(months: string[], per: number, seed: number): LabelledCase[] {
  const r = rng(seed);
  const out: LabelledCase[] = [];
  let k = 0;
  for (const month of months)
    for (let i = 0; i < per; i++) {
      const earned = r() < 0.3 ? Math.round(200 + r() * 1200) : 0;
      const f = Object.fromEntries(
        FEATURE_NAMES.map((n) => [
          n,
          n === "HH_size_n"
            ? { ok: true, value: 2 }
            : n === "earned_by_hh_size"
              ? { ok: true, value: earned }
              : { ok: false, needs: ["x." + n] },
        ]),
      ) as FeatureSet;
      const err = r() < (earned > 0 ? 0.4 : 0.07);
      out.push({
        key: `${seed}-${k++}`,
        month,
        features: f,
        error: err,
        errorDollars: err ? 60 : 0,
        groups: { g: i % 2 ? "A" : "B" },
      });
    }
  return out;
}
const M23 = ["2023-01", "2023-02", "2023-03", "2023-04", "2023-05", "2023-06"];
const M24 = ["2024-01", "2024-02", "2024-03", "2024-04", "2024-05", "2024-06"];
const M25 = ["2025-01", "2025-02", "2025-03", "2025-04", "2025-05", "2025-06"];

test("a learned list is published, loads like a delivered list, and a tampered copy is refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "learned-"));
  const res = await learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: "seeded",
  });
  assert.ok(res.list.rules.length >= 1);
  const out = publishLearned(dir, "learned_test.csv", res);
  const list = loadDeliveredList(dir, "learned_test.csv");
  assert.equal(list.fileSha256, out.csvSha256);
  assert.equal(list.rules.length, res.list.rules.length);
  assert.ok(list.rules.every((r) => r.pool === "state"));
  const manifest = JSON.parse(
    readFileSync(join(dir, "MANIFEST.json"), "utf8"),
  ) as Manifest;
  assert.equal(manifest.learned["learned_test.csv"].claimAllowed, false);
  writeFileSync(
    join(dir, "lists", "learned_test.csv"),
    readFileSync(join(dir, "lists", "learned_test.csv"), "utf8") +
      "\n# edited\n",
  );
  assert.throws(
    () => loadDeliveredList(dir, "learned_test.csv"),
    RuleListError,
  );
});

test("seeded labels cannot be published into the live delivery folder, and bad names are refused", async () => {
  const res = await learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: "seeded",
  });
  assert.throws(
    () => publishLearned(SECOND_LOOK_DIR, "learned_test.csv", res),
    /seeded labels/,
  );
  assert.throws(
    () => publishLearned(tmpdir(), "../x.csv", res),
    /file names look like/,
  );
});

test("the evidence service scores a learned list and names every gate; a seeded run still needs a second person", async () => {
  const dir = mkdtempSync(join(tmpdir(), "learned-"));
  const res = await learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: "seeded",
  });
  publishLearned(dir, "learned_test.csv", res);
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('adm-9',$1,'adm-9@example.test','adm-9','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('adm-9','system_admin')",
  );
  const admin: Principal = {
    id: "adm-9",
    kind: "human",
    roles: ["system_admin"],
    aal: 2,
    office: null,
    mfaAt: new Date(),
  };
  const svc = new SecondLookEvidenceService(e.db, e.cfg, e.audit, dir);
  const later = [...cases(M24, 300, 3), ...cases(M25, 300, 4)];
  const out = await svc.prepare(admin, {
    listFile: "learned_test.csv",
    roles: "core",
    cases: later,
    groupName: "g",
    attestRandomSample: true,
  });
  assert.ok(out.gates.length >= 4);
  assert.ok(out.gates.every((g) => typeof g.id === "string"));
  const rec = await svc.get(out.id);
  assert.equal(rec.listFile, "learned_test.csv");
  assert.equal(rec.preparedBy, "adm-9");
  assert.equal(svc.check(rec, "adm-9", false).pass, false); // the person who prepared it cannot approve it
});

/** The parts of MANIFEST.json these tests read. */
interface Manifest {
  learned: Record<
    string,
    { claimAllowed?: boolean; cardSha256?: string; codeSha256?: string }
  >;
}

/** Publishes a seeded learned list into a new temporary folder and returns the folder, the card path and what was trained. */
async function published() {
  const dir = mkdtempSync(join(tmpdir(), "learned-"));
  const res = await learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: "seeded",
  });
  publishLearned(dir, "learned_test.csv", res);
  return { dir, res, card: join(dir, "cards", "learned_test.card.json") };
}

test("concurrent processes preserve every immutable candidate and retry a busy publication explicitly", async () => {
  const { dir, res } = await published();
  try {
    const original = readFileSync(join(dir, "MANIFEST.json"), "utf8");
    const input = join(dir, "publication-input.json");
    writeFileSync(input, JSON.stringify(res));
    const code = `
      import {readFileSync} from 'node:fs';
      import {publishLearned} from './server/domain/second_look_publish.ts';
      try { publishLearned(process.argv[1],process.argv[2],JSON.parse(readFileSync(process.argv[3],'utf8'))); }
      catch(error) { if(error.code==='EEXIST') process.exit(75); throw error; }
    `;
    const names = ["learned_concurrent_a.csv", "learned_concurrent_b.csv"];
    const outcomes = await Promise.all(
      names.map(
        (file) =>
          new Promise<number>((resolve, reject) => {
            const child = spawn(
              process.execPath,
              [
                "--import",
                "tsx",
                "--input-type=module",
                "--eval",
                code,
                dir,
                file,
                input,
              ],
              { cwd: process.cwd(), stdio: ["ignore", "ignore", "pipe"] },
            );
            let error = "";
            child.stderr.on("data", (chunk) => {
              error += String(chunk);
            });
            child.on("error", reject);
            child.on("close", (status) =>
              [0, 75].includes(status ?? -1)
                ? resolve(status!)
                : reject(new Error(error)),
            );
          }),
      ),
    );
    assert.ok(outcomes.includes(0));
    outcomes.forEach((status, i) => {
      if (status === 75) publishLearned(dir, names[i], res);
    });
    const manifest = manifestSchema.parse(
      JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")),
    );
    const previous = manifestSchema.parse(JSON.parse(original));
    assert.ok(Object.hasOwn(manifest.learned, "learned_test.csv"));
    assert.ok(Object.hasOwn(previous.learned, "learned_test.csv"));
    assert.deepEqual(
      manifest.learned["learned_test.csv"],
      previous.learned["learned_test.csv"],
    );
    for (const file of names)
      assert.equal(
        loadDeliveredList(dir, file).fileSha256,
        manifest.sha256[file],
      );
    assert.throws(
      () => publishLearned(dir, "learned_test.csv", changed(res)),
      /immutable/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const ROOT = fileURLToPath(new URL("../", import.meta.url));
/** The digest of the scoring code with one change to its first file, made in a copy in a temporary folder, never in the real source. */
function changedCodeSha256(): string {
  const root = mkdtempSync(join(tmpdir(), "code-"));
  for (const f of SCORING_CODE_FILES) cpSync(join(ROOT, f), join(root, f));
  appendFileSync(join(root, SCORING_CODE_FILES[0]), "\n// changed\n");
  return scoringCodeSha256(root);
}
/** Writes a scoring code digest into the list's manifest entry, as if that code had published the list. */
function setCodeSha256(dir: string, sha: string | undefined) {
  const mp = join(dir, "MANIFEST.json");
  const m = JSON.parse(readFileSync(mp, "utf8")) as Manifest;
  m.learned["learned_test.csv"].codeSha256 = sha;
  writeFileSync(mp, JSON.stringify(m));
}

test("publish records the scoring code digest in the sha256sum form, and a list from the running code loads", async () => {
  const { dir } = await published();
  const m = JSON.parse(
    readFileSync(join(dir, "MANIFEST.json"), "utf8"),
  ) as Manifest;
  const lines = SCORING_CODE_FILES.map(
    (f) =>
      `${createHash("sha256")
        .update(readFileSync(join(ROOT, f)))
        .digest("hex")}  ${f}\n`,
  ).join("");
  const expected = createHash("sha256").update(lines).digest("hex");
  assert.equal(m.learned["learned_test.csv"].codeSha256, expected);
  assert.equal(runningCodeSha256(), expected);
  assert.ok(loadDeliveredList(dir, "learned_test.csv").rules.length >= 1);
});

test("a list published by changed scoring code, or with no code digest, is refused at load", async () => {
  const a = await published();
  setCodeSha256(a.dir, changedCodeSha256());
  assert.throws(
    () => loadDeliveredList(a.dir, "learned_test.csv"),
    (e: Error) =>
      e instanceof RuleListError &&
      e.message.includes(
        '"learned_test.csv" was published by scoring code that differs from the code running now',
      ) &&
      e.message.endsWith(
        'Publish "learned_test.csv" again with the code running now, prepare new evidence for it, then approve it again',
      ),
  );
  const b = await published();
  setCodeSha256(b.dir, undefined);
  assert.throws(
    () => loadDeliveredList(b.dir, "learned_test.csv"),
    /names no scoring code digest/,
  );
});

test("a model card edited after publishing is refused at load, also after a load was cached", async () => {
  const { dir, card } = await published();
  assert.ok(loadDeliveredList(dir, "learned_test.csv").rules.length >= 1);
  const c = JSON.parse(readFileSync(card, "utf8")) as Record<string, unknown>;
  writeFileSync(card, JSON.stringify({ ...c, claimAllowed: true }));
  assert.throws(
    () => loadDeliveredList(dir, "learned_test.csv"),
    (e: Error) =>
      e instanceof RuleListError &&
      e.message.includes(
        'model card of "learned_test.csv" does not match its manifest digest',
      ) &&
      e.message.includes('Publish "learned_test.csv" again'),
  );
});

test("a learned list whose manifest entry has no card digest, or whose card is gone, is refused", async () => {
  const a = await published();
  const mp = join(a.dir, "MANIFEST.json");
  const m = JSON.parse(readFileSync(mp, "utf8")) as Manifest;
  delete m.learned["learned_test.csv"].cardSha256;
  writeFileSync(mp, JSON.stringify(m));
  assert.throws(
    () => loadDeliveredList(a.dir, "learned_test.csv"),
    /names no model card digest/,
  );
  const b = await published();
  rmSync(b.card);
  assert.throws(
    () => loadDeliveredList(b.dir, "learned_test.csv"),
    /model card of "learned_test\.csv" cannot be read/,
  );
});

test("approval checks the list, its card and its scoring code again and says what to do when one changed after the proposal", async () => {
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("adm-8", "system_admin"),
    director = await mk("dir-8", "qc_director");
  for (const edit of ["card", "list", "code"] as const) {
    const { dir, card } = await published();
    const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
    const { id } = await settings.propose(admin, {
      enabled: false,
      listFile: "learned_test.csv",
      roles: "core",
      reason: "Name the learned list while the screen stays off",
    });
    if (edit === "code") setCodeSha256(dir, changedCodeSha256());
    else {
      const path =
        edit === "card" ? card : join(dir, "lists", "learned_test.csv");
      writeFileSync(path, readFileSync(path, "utf8") + " ");
    }
    await assert.rejects(
      settings.decide(director, id, {
        approve: true,
        note: "Approved for the pilot",
      }),
      (err: DomainError) =>
        err instanceof DomainError &&
        err.code === "bad_list" &&
        err.status === 400 &&
        err.message.includes(
          edit === "code"
            ? "published by scoring code that differs from the code running now"
            : "does not match its manifest digest",
        ) &&
        err.message.endsWith(
          "Reject this change. Publish the list again, prepare new evidence, then propose the change again",
        ),
      edit,
    );
    assert.equal(await settings.current(), null, edit);
  }
});

/** The same rules with one changed count, so the published file has new bytes. */
const changed = (r: TrainResult): TrainResult => ({
  ...r,
  list: {
    ...r.list,
    rules: r.list.rules.map((x) => ({
      ...x,
      nFlaggedState: x.nFlaggedState + 1,
    })),
  },
});

/** Out-of-band corruption, not an allowed publication: approval/scoring must detect it. */
function corruptPublished(dir: string, file: string, r: TrainResult) {
  assert.throws(() => publishLearned(dir, file, r), /immutable/);
  const csv = learnedCsv(r);
  writeFileSync(join(dir, "lists", file), csv);
  const path = join(dir, "MANIFEST.json");
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(path, "utf8")));
  manifest.sha256[file] = createHash("sha256").update(csv).digest("hex");
  writeFileSync(path, JSON.stringify(manifest));
}

test("a list published again with new bytes after its evidence was prepared is refused at proposal, at approval and at the next run after approval; the unchanged list is approved and runs", async () => {
  const e = await apiEnv();
  await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-09",
  });
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("adm-7", "system_admin"),
    director = await mk("dir-7", "qc_director");
  const FILE = "learned_test.csv";
  const turnOn = (settings: SecondLookSettingsService, evidenceId: string) =>
    settings.propose(admin, {
      enabled: true,
      listFile: FILE,
      roles: "core",
      reason: "Turn the learned list on for the pilot",
      evidenceId,
    });
  const approve = (settings: SecondLookSettingsService, id: string) =>
    settings.decide(director, id, {
      approve: true,
      note: "Approved for the pilot",
    });
  const isChanged = (end: string) => (err: DomainError) =>
    err instanceof DomainError &&
    err.code === "list_changed" &&
    err.status === 409 &&
    err.message.includes(
      "was published again after this evidence was prepared",
    ) &&
    err.message.endsWith(end);

  // Published again between evidence and approval: refused at approval, and nothing goes live.
  const a = await published();
  const sa = new SecondLookSettingsService(e.db, e.cfg, e.audit, a.dir);
  const evA = await insertEvidence(e.db, agency, FILE, "core", admin.id, {
    dir: a.dir,
  });
  const { id } = await turnOn(sa, evA);
  const before = loadDeliveredList(a.dir, FILE).fileSha256;
  corruptPublished(a.dir, FILE, changed(a.res));
  assert.notEqual(loadDeliveredList(a.dir, FILE).fileSha256, before);
  await assert.rejects(
    approve(sa, id),
    isChanged(
      "Reject this change. Prepare new evidence for the list as it is now, then propose the change again",
    ),
  );
  assert.equal(await sa.current(), null);

  // Published again between evidence and proposal: refused at proposal.
  const b = await published();
  const sb = new SecondLookSettingsService(e.db, e.cfg, e.audit, b.dir);
  const evB = await insertEvidence(e.db, agency, FILE, "core", admin.id, {
    dir: b.dir,
  });
  corruptPublished(b.dir, FILE, changed(b.res));
  await assert.rejects(
    turnOn(sb, evB),
    isChanged(
      "Prepare new evidence for the list as it is now, then propose the change",
    ),
  );

  // Unchanged list: proposed, approved and run. Published again after approval: the next run is refused.
  const c = await published();
  const sc = new SecondLookSettingsService(e.db, e.cfg, e.audit, c.dir);
  const evC = await insertEvidence(e.db, agency, FILE, "core", admin.id, {
    dir: c.dir,
  });
  const ok = await turnOn(sc, evC);
  assert.equal((await approve(sc, ok.id)).status, "active");
  assert.equal((await sc.current())?.listFile, FILE);
  const month = "2026-09";
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc, c.dir);
  assert.equal((await svc.runJob(month, "job:second_look")).budget, "learned");
  corruptPublished(c.dir, FILE, changed(c.res));
  await assert.rejects(
    svc.runJob(month, "job:second_look"),
    (err: DomainError) =>
      err instanceof DomainError &&
      err.code === "list_changed" &&
      err.status === 409 &&
      err.message.includes("is not the file that was approved"),
  );
  // The refused run still records every case of the month as unavailable, with the reason, under the digest the approval scored.
  await assertRefusedRun(e, svc, agency, month, "list_changed", evC);
  // A refused run for a month with no cases writes no prediction and no run, but its failure is still on the audit chain (AU-12).
  const empty = "2099-01";
  const runsBefore = await e.db.query("SELECT id FROM second_look_runs");
  await assert.rejects(
    svc.runJob(empty, "job:second_look"),
    (err: DomainError) => err.code === "list_changed" && err.status === 409,
  );
  assert.equal(
    (await e.db.query("SELECT id FROM second_look_runs")).rows.length,
    runsBefore.rows.length,
  );
  const failed = (
    await e.db.query<{ outcome: string; actor_id: string; detail: unknown }>(
      "SELECT outcome, actor_id, detail FROM audit_log WHERE action='second_look.file_run' ORDER BY seq DESC LIMIT 1",
    )
  ).rows[0];
  const fd = (
    typeof failed.detail === "string"
      ? JSON.parse(failed.detail)
      : failed.detail
  ) as {
    reason: string;
    month: string;
    cases: number;
  };
  assert.deepEqual(
    [failed.outcome, failed.actor_id, fd.reason, fd.month, fd.cases],
    ["failure", "job:second_look", "list_changed", empty, 0],
  );
  assert.equal((await e.audit.verify()).ok, true);
});

/** Checks the newest run: every case of the month is unavailable with `reason`, under the approved digest; the case page and the run list show it; the audit says it failed. */
async function assertRefusedRun(
  e: Awaited<ReturnType<typeof apiEnv>>,
  svc: SecondLookService,
  agency: string,
  month: string,
  reason: "bad_list" | "list_changed",
  evidenceId: string,
) {
  const approved = (
    await e.db.query<{ rules_sha256: string }>(
      "SELECT rules_sha256 FROM second_look_evidence WHERE id=$1",
      [evidenceId],
    )
  ).rows[0].rules_sha256;
  const run = (
    await e.db.query<{
      id: string;
      n_cases: number;
      n_unavailable: number;
      n_comparison: number;
      list_sha256: string;
    }>(
      "SELECT id, n_cases, n_unavailable, n_comparison, list_sha256 FROM second_look_runs WHERE agency_id=$1 ORDER BY created_at DESC, id LIMIT 1",
      [agency],
    )
  ).rows[0];
  const nCases = Number(
    (
      await e.db.query<{ n: string }>(
        "SELECT count(*) AS n FROM cases WHERE agency_id=$1 AND sample_month=$2",
        [agency, month],
      )
    ).rows[0].n,
  );
  assert.ok(nCases > 0);
  assert.deepEqual(
    [run.n_cases, run.n_unavailable, run.n_comparison, run.list_sha256],
    [nCases, nCases, 0, approved],
  );
  const rows = (
    await e.db.query<{
      case_id: string;
      result: string;
      unavailable_reason: string;
      list_sha256: string;
    }>(
      `SELECT case_id, result, unavailable_reason, list_sha256 FROM second_look_predictions
       WHERE agency_id=$1 AND sample_month=$2 AND unavailable_reason=$3`,
      [agency, month, reason],
    )
  ).rows;
  assert.equal(rows.length, nCases);
  assert.ok(
    rows.every((r) => r.result === "unavailable" && r.list_sha256 === approved),
  );
  // The case page reads the same rows: the newest look at the case is unavailable with the reason.
  const newest = (await svc.history(rows[0].case_id))[0];
  assert.deepEqual(
    [newest.result, newest.unavailableReason, newest.firedRanks],
    ["unavailable", reason, []],
  );
  const audit = (
    await e.db.query<{ outcome: string; detail: unknown }>(
      "SELECT outcome, detail FROM audit_log WHERE action='second_look.file_run' AND resource_id=$1",
      [run.id],
    )
  ).rows[0];
  const d = (
    typeof audit.detail === "string" ? JSON.parse(audit.detail) : audit.detail
  ) as { reason?: string; unavailable?: number };
  assert.deepEqual(
    [audit.outcome, d.reason, d.unavailable],
    ["failure", reason, nCases],
  );
}

test("a delivered list whose recorded scoring code differs from the running code is refused at approval and at the next run, and the run records every case as unavailable with the reason (GRD-08, GRD-09)", async () => {
  const e = await apiEnv();
  await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-09",
  });
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("adm-5", "system_admin"),
    director = await mk("dir-5", "qc_director");
  const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
  const dir = mkdtempSync(join(tmpdir(), "delivered-"));
  cpSync(SECOND_LOOK_DIR, dir, { recursive: true });
  const setDeliveredCode = (sha: string) => {
    const mp = join(dir, "MANIFEST.json");
    const m = JSON.parse(readFileSync(mp, "utf8")) as Record<string, unknown>;
    writeFileSync(mp, JSON.stringify({ ...m, codeSha256: sha }));
  };
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
  const ev = await insertEvidence(e.db, agency, FILE, "core", admin.id, {
    dir,
  });
  const turnOn = () =>
    settings.propose(admin, {
      enabled: true,
      listFile: FILE,
      roles: "core",
      reason: "Turn the delivered list on for the pilot",
      evidenceId: ev,
    });
  const approve = (id: string) =>
    settings.decide(director, id, {
      approve: true,
      note: "Approved for the pilot",
    });
  const otherCode = changedCodeSha256();
  const isOtherCode = (status: number) => (err: DomainError) =>
    err instanceof DomainError &&
    err.code === "bad_list" &&
    err.status === status &&
    err.message.includes(
      `"${FILE}" was checked against scoring code that differs from the code running now`,
    );

  // Changed between proposal and approval: refused at approval, and nothing goes live.
  const first = await turnOn();
  setDeliveredCode(otherCode);
  await assert.rejects(approve(first.id), isOtherCode(400));
  assert.equal(await settings.current(), null);

  // Approved and run under the running code; changed after approval: the next run is refused and records why.
  setDeliveredCode(runningCodeSha256());
  const second = await turnOn();
  assert.equal((await approve(second.id)).status, "active");
  const month = "2026-09";
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc, dir);
  assert.equal((await svc.runJob(month, "job:second_look")).budget, "05");
  setDeliveredCode(otherCode);
  await assert.rejects(
    svc.runJob(month, "job:second_look"),
    (err: DomainError) =>
      isOtherCode(409)(err) &&
      err.message.startsWith(
        `The rule list "${FILE}" cannot be used, so no case was scored:`,
      ) &&
      err.message.endsWith("Until then, turn Recheck flagged cases off"),
  );
  await assertRefusedRun(e, svc, agency, month, "bad_list", ev);
});

test("evidence prepared by the service records the digest of the list it scored and of the scoring code running now", async () => {
  const { dir } = await published();
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('adm-6',$1,'adm-6@example.test','adm-6','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('adm-6','system_admin')",
  );
  const svc = new SecondLookEvidenceService(e.db, e.cfg, e.audit, dir);
  const out = await svc.prepare(
    {
      id: "adm-6",
      kind: "human",
      roles: ["system_admin"],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    },
    {
      listFile: "learned_test.csv",
      roles: "core",
      cases: [...cases(M24, 300, 3), ...cases(M25, 300, 4)],
      groupName: "g",
      attestRandomSample: true,
    },
  );
  const rec = await svc.get(out.id);
  assert.equal(
    rec.rulesSha256,
    loadDeliveredList(dir, "learned_test.csv").fileSha256,
  );
  assert.equal(rec.codeSha256, runningCodeSha256());
  // Evidence with no code digest cannot be stored at all.
  await assert.rejects(
    e.db.query(
      "INSERT INTO second_look_evidence (id, agency_id, list_file, roles, rules_sha256, cases_sha256, n_cases, group_name, policy, backtest, prepared_by) VALUES ('no-code',$1,'learned_test.csv','core',$2,$2,1,'g','{}','{}','adm-6')",
      [agency, rec.rulesSha256],
    ),
    /code_sha256/,
  );
});

test("evidence scored by other scoring code is refused at proposal, at approval and at the next run, and the run records every case as unavailable with the reason (GRD-08, GRD-09)", async () => {
  const e = await apiEnv();
  await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-09",
  });
  const agency = e.cfg.agencyId;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)",
      [id, role],
    );
    return {
      id,
      kind: "human",
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk("adm-4", "system_admin"),
    director = await mk("dir-4", "qc_director");
  const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit);
  // Evidence that another version of the scoring code scored: the list bytes are the same, the code is not.
  const ev = await insertEvidence(e.db, agency, FILE, "core", admin.id, {
    codeSha256: changedCodeSha256(),
  });
  const isCodeChanged = (end: string) => (err: DomainError) =>
    err instanceof DomainError &&
    err.code === "list_changed" &&
    err.status === 409 &&
    err.message.includes("The scoring code changed after") &&
    err.message.endsWith(end);
  await assert.rejects(
    settings.propose(admin, {
      enabled: true,
      listFile: FILE,
      roles: "core",
      reason: "Turn the delivered list on for the pilot",
      evidenceId: ev,
    }),
    isCodeChanged(
      "Prepare new evidence for the list as it is now, then propose the change",
    ),
  );
  // A proposal that names it, as if the code changed after the proposal: refused at approval.
  const proposal = randomUUID();
  await e.db.query(
    "INSERT INTO second_look_settings (id, agency_id, base_version, enabled, list_file, roles, reason, proposed_by, evidence_id) VALUES ($1,$2,0,true,$3,'core','Turn the delivered list on for the pilot',$4,$5)",
    [proposal, agency, FILE, admin.id, ev],
  );
  await assert.rejects(
    settings.decide(director, proposal, {
      approve: true,
      note: "Approved for the pilot",
    }),
    isCodeChanged(
      "Reject this change. Prepare new evidence for the list as it is now, then propose the change again",
    ),
  );
  assert.equal(await settings.current(), null);
  // Settings approved on it, as if the code changed after approval: the next run is refused and records why.
  await e.db.query(
    "INSERT INTO second_look_settings (id, agency_id, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,1,0,true,$3,'core','Turn the delivered list on for the pilot','active',$4,$5,now(),'Approved for the pilot',$6)",
    [randomUUID(), agency, FILE, admin.id, director.id, ev],
  );
  const month = "2026-09";
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
  await assert.rejects(
    svc.runJob(month, "job:second_look"),
    isCodeChanged(
      "Turn Recheck flagged cases off, prepare new evidence for the list with the code running now, then propose and approve the change again",
    ),
  );
  await assertRefusedRun(e, svc, agency, month, "list_changed", ev);
});

test("the scoring code is found from the package root, however deep the running module sits, and refused without one", () => {
  // The real module: the package root is the repository, where both scoring files are.
  assert.equal(packageRoot(), ROOT.replace(/\/$/, ""));
  assert.equal(scoringCodeSha256(), runningCodeSha256());
  // A compiled copy one folder deeper (dist/server/domain) still finds the same root.
  const pkg = mkdtempSync(join(tmpdir(), "pkg-"));
  writeFileSync(join(pkg, "package.json"), "{}");
  const deep = join(pkg, "dist", "server", "domain");
  mkdirSync(deep, { recursive: true });
  assert.equal(
    packageRoot(pathToFileURL(join(deep, "second_look_rules.js"))),
    pkg,
  );
  // With the source missing from that package, the digest is refused and names the file.
  assert.throws(
    () => scoringCodeSha256(pkg),
    /scoring code file .*second_look_features\.ts.* cannot be read/,
  );
  // With no package.json above the code at all, the root is refused.
  const bare = mkdtempSync(join(tmpdir(), "bare-"));
  assert.throws(
    () => packageRoot(pathToFileURL(join(bare, "x.js"))),
    RuleListError,
  );
});

test("a published learned list loads its verified model card and writes live conformal and expected-error-dollar scores", async () => {
  const { dir, res } = await published();
  try {
    assert.ok(res.card.calibrator, "model card includes conformal calibrator");
    assert.ok(
      res.card.voteScorer,
      "model card includes BGL v2.8.1 vote scorer",
    );
    const e = await apiEnv();
    try {
      await createCaseEligibilityScenario(e, {
        caseCount: 2,
        sampleMonth: "2026-09",
        authorizedCents: 25000,
      });
      const caseRows = (
        await e.db.query<{
          id: string;
          data: string | Record<string, unknown>;
        }>(
          "SELECT id, data FROM cases WHERE agency_id=$1 ORDER BY case_number",
          [e.cfg.agencyId],
        )
      ).rows;
      for (let i = 0; i < caseRows.length; i++) {
        const raw = caseRows[i].data;
        const parsed = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
          face: Record<string, unknown>;
          ew: Record<string, unknown>;
        };
        parsed.face = { ...parsed.face, hh: 2 };
        parsed.ew = { ...parsed.ew, hh: 2, earned: i === 0 ? 240000 : 0 };
        await e.db.query("UPDATE cases SET data=$1 WHERE id=$2", [
          JSON.stringify(parsed),
          caseRows[i].id,
        ]);
      }
      const caseRow = caseRows[0];
      const model = loadSecondLookModel("learned_test.csv", dir, ["core"]);
      assert.ok(model.card?.calibrator);
      assert.ok(model.card?.voteScorer);
      const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc, dir);
      const pred = await svc.scoreSampledCase(
        caseRow.id,
        model,
        "job:second_look",
      );
      assert.equal(pred.result, "flagged");
      assert.equal(typeof pred.errorProbability, "number");
      assert.ok(
        pred.errorProbability! >= 0 && pred.errorProbability! <= 1,
        "errorProbability in [0, 1]",
      );
      assert.ok(
        [
          "confident_error",
          "confident_clean",
          "uncertain",
          "unavailable",
        ].includes(pred.conformalUncertainty ?? ""),
      );
      assert.equal(typeof pred.voteCount, "number");
      assert.ok(pred.voteCount! >= 1);
      assert.equal(typeof pred.expectedErrorDollars, "number");
      assert.ok(pred.expectedErrorDollars! > 0);

      const stored = (
        await e.db.query<{
          error_probability: number | null;
          conformal_uncertainty: string | null;
          vote_count: number | null;
          expected_error_dollars: number | null;
        }>(
          "SELECT error_probability, conformal_uncertainty, vote_count, expected_error_dollars FROM second_look_predictions WHERE id=$1",
          [pred.id],
        )
      ).rows[0];
      assert.equal(stored.error_probability, pred.errorProbability);
      assert.equal(stored.conformal_uncertainty, pred.conformalUncertainty);
      assert.equal(stored.vote_count, pred.voteCount);
      assert.equal(stored.expected_error_dollars, pred.expectedErrorDollars);

      const director = await createTestActor(e, {
        name: "Score Director",
        roles: ["qc_director"],
      });
      const dirJar = await director.signIn();
      const apiRes = await e.call(
        dirJar,
        "GET",
        `/api/second-look/cases/${caseRow.id}`,
      );
      assert.equal(apiRes.status, 200, JSON.stringify(apiRes.json));
      const rows = apiRes.json as {
        errorProbability: number | null;
        conformalUncertainty: string | null;
        voteCount: number | null;
        expectedErrorDollars: number | null;
      }[];
      assert.equal(rows[0].errorProbability, pred.errorProbability);
      assert.equal(rows[0].conformalUncertainty, pred.conformalUncertainty);
      assert.equal(rows[0].voteCount, pred.voteCount);
      assert.equal(rows[0].expectedErrorDollars, pred.expectedErrorDollars);

      // Activate the learned list and verify writeRun() batch-inserts live scores for both cases.
      const admin = await createTestActor(e, {
        name: "Score Admin",
        roles: ["system_admin"],
      });
      const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
      const evidenceId = await insertEvidence(
        e.db,
        e.cfg.agencyId,
        "learned_test.csv",
        "core",
        admin.id,
        { dir },
      );
      const proposal = await settings.propose(
        { ...admin.principal, aal: 2, mfaAt: new Date() },
        {
          enabled: true,
          listFile: "learned_test.csv",
          roles: "core",
          reason: "Activate learned list with live scores",
          evidenceId,
        },
      );
      await settings.decide(
        { ...director.principal, aal: 2, mfaAt: new Date() },
        proposal.id,
        { approve: true, note: "Approved for live scoring check" },
      );
      const run = await svc.runJob("2026-09", "job:second_look");
      assert.equal(run.budget, "learned");
      const batchRows = (
        await e.db.query<{
          case_id: string;
          result: string;
          error_probability: number | null;
          conformal_uncertainty: string | null;
          vote_count: number | null;
          expected_error_dollars: number | null;
        }>(
          "SELECT case_id, result, error_probability, conformal_uncertainty, vote_count, expected_error_dollars FROM second_look_predictions WHERE agency_id=$1 AND run_kind='file_run' AND sample_month='2026-09' ORDER BY case_id",
          [e.cfg.agencyId],
        )
      ).rows;
      assert.equal(batchRows.length, 2);
      for (const row of batchRows) {
        assert.notEqual(row.result, "unavailable");
        assert.equal(typeof row.error_probability, "number");
        assert.ok(row.conformal_uncertainty !== null);
        assert.equal(typeof row.vote_count, "number");
        assert.equal(typeof row.expected_error_dollars, "number");
      }
    } finally {
      await e.app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
