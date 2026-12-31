// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests extra checks before approval: a run needs the Recheck flagged cases list settings on, and for each element list its own approved setting on and passing evidence, an emergency off stops runs and hides flags, a run flags cases against published element lists and leaves out cases in the QC sample, each role sees only its own scope, answers are append-only and carry to the next run, QC roles see nothing, and a run and an answer change no other table.
 * @module pre_approval.test
 * @see docs/PRE_APPROVAL_CHECKS.md
 * @remarks
 * Data handled: synthetic cases and test users only; no real data. Element lists are written to a temporary folder.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootWorld } from "./support.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";
import { PreApprovalService } from "../server/domain/pre_approval.js";
import {
  learnElementRules,
  loadElementLists,
} from "../server/domain/second_look_elements.js";
import { publishElementLists } from "../server/domain/second_look_publish.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import type { CanonicalCase } from "../server/iee/canonical.js";
import { caseKeyOf } from "../server/iee/mapping.js";
import type { Principal } from "../server/policy/permissions.js";
import { insertEvidence } from "./second_look_evidence_fixture.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import { createTestActor } from "./actor_fixture.js";
import { pendingCase } from "./pre_approval_case_fixture.js";

const KEY = "33".repeat(32);
const NOW = new Date("2026-10-14T12:00:00Z");

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
function labelled(months: string[], per: number, seed: number): LabelledCase[] {
  const r = rng(seed);
  const out: LabelledCase[] = [];
  let k = 0;
  for (const month of months)
    for (let i = 0; i < per; i++) {
      const earned = r() < 0.4 ? Math.round(100 + r() * 1500) : 0;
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
      const error = r() < 0.15;
      out.push({
        key: `${seed}-${k++}`,
        month,
        features: f,
        error,
        errorDollars: error ? 40 : 0,
        elements: error ? [earned > 0 ? "311" : "560"] : undefined,
      });
    }
  return out;
}
const M1 = ["2023-01", "2023-02", "2023-03", "2023-04", "2023-05", "2023-06"];
const M2 = ["2024-01", "2024-02", "2024-03", "2024-04", "2024-05", "2024-06"];

/** A canonical case with every fact the engine needs; `earnedCents` decides whether the 311 list fires. */
function mkCase(
  num: string,
  worker: string | undefined,
  earnedCents: number,
  program = "SNAP",
): CanonicalCase {
  return pendingCase(caseKeyOf(KEY, num), worker, earnedCents, program);
}

async function world(opts: { on?: boolean; approved?: boolean } = {}) {
  const e = await bootWorld((c) => {
    c.brand.jurisdictionId = "DE";
    c.preApproval = { enabled: opts.on ?? true, sourceLabel: "pending" };
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
  );
  const agency = e.cfg.agencyId;
  const dir = mkdtempSync(join(tmpdir(), "preapproval-"));
  const model = await learnElementRules({
    train: labelled(M1, 600, 1),
    validation: labelled(M2, 600, 2),
    provenance: "seeded",
  });
  // Only the wages list is published, so the expected flags are the same in every test.
  publishElementLists(dir, {
    ...model,
    trained: { "311": model.trained["311"] },
  });
  const user = async (
    id: string,
    role: string,
    o: { ref?: string; boss?: string; office?: string | null } = {},
  ): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status, office, staff_ref, staff_manager_ref) VALUES ($1,$2,$3,$4,'human','active',$5,$6,$7)",
      [
        id,
        agency,
        `${id}@example.test`,
        id,
        o.office ?? null,
        o.ref ?? null,
        o.boss ?? null,
      ],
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
      office: o.office ?? null,
      staffRef: o.ref ?? null,
      mfaAt: new Date(),
    };
  };
  const w1 = await user("w1", "iee_worker", {
    ref: "W1",
    boss: "S1",
    office: "Riverside",
  });
  const w2 = await user("w2", "iee_worker", {
    ref: "W2",
    boss: "S1",
    office: "Riverside",
  });
  const w3 = await user("w3", "iee_worker", {
    ref: "W3",
    boss: "S9",
    office: "Kent",
  });
  const sup = await user("s1", "iee_supervisor", {
    ref: "S1",
    office: "Riverside",
  });
  const countyR = await user("cr", "county_staff", { office: "Riverside" });
  const countyK = await user("ck", "county_staff", { office: "Kent" });
  const callR = await user("cc", "call_center_staff", { office: "Riverside" });
  const rev = await user("rv", "qc_reviewer");
  const qdir = await user("qd", "qc_director");
  const extract = async (cases: CanonicalCase[], at: string) => {
    const id = randomUUID();
    await e.db.query(
      "INSERT INTO iee_extracts (id, agency_id, source_label, mapping_id, mapping_version, files_sha256, n_cases, n_rejects, loaded_by, loaded_at) VALUES ($1,$2,'pending','m',1,$3,$4,0,$5,$6)",
      [
        id,
        agency,
        createHash("sha256").update(id).digest("hex"),
        cases.length,
        qdir.id,
        at,
      ],
    );
    for (const c of cases)
      await e.db.query(
        "INSERT INTO iee_cases (id, extract_id, agency_id, case_key, canonical) VALUES ($1,$2,$3,$4,$5)",
        [randomUUID(), id, agency, c.caseKey, JSON.stringify(c)],
      );
    return id;
  };
  // The Recheck flagged cases list settings are on (HG-10) and the 311 list has passing evidence, unless the test says otherwise.
  if (opts.approved ?? true) {
    const evId = await insertEvidence(
      e.db,
      agency,
      "learned_el311.csv",
      "core,buffer",
      "w3",
      { dir },
    );
    await e.db.query(
      "INSERT INTO second_look_settings (id, agency_id, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,1,0,true,'learned_el311.csv','core,buffer','Turn the extra checks on for the pilot','active','w1',$3,now(),'Approved for the pilot',$4)",
      [randomUUID(), agency, qdir.id, evId],
    );
    // The 311 list has its own approved setting too: a list is used only when its own setting is on.
    await e.db.query(
      "INSERT INTO second_look_settings (id, agency_id, element_code, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,'311',1,0,true,'learned_el311.csv','core,buffer','Turn the element list on for the pilot','active','w1',$3,now(),'Approved for the pilot',$4)",
      [randomUUID(), agency, qdir.id, evId],
    );
  }
  const svc = new PreApprovalService(e.db, e.cfg, e.audit, () => KEY, dir);
  return {
    e,
    dir,
    svc,
    extract,
    w1,
    w2,
    w3,
    sup,
    countyR,
    countyK,
    callR,
    rev,
    qdir,
    model,
  };
}
const CASES = () => [
  mkCase("1001", "W1", 200000),
  mkCase("1002", "W1", 0),
  mkCase("1003", "W2", 200000),
  mkCase("1004", "W3", 200000),
  mkCase("1005", "W1", 200000, "TANF"), // not SNAP: not checked
  {
    ...mkCase("1006", "W2", 200000),
    medicalCents: { ok: false as const, reason: "not_supplied" },
  }, // a fact missing: not checked
];

test("a run flags the cases the lists fire on, counts the ones it could not check, and a repeat adds nothing", async () => {
  const w = await world();
  assert.equal(w.model.coverage.withRule >= 1, true);
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const r = (await w.svc.generate("system", NOW))!;
  assert.equal(r.created, true);
  assert.equal(
    r.unchecked,
    2,
    "the TANF case and the case with a missing fact",
  );
  assert.equal(r.flags, 3, "1001, 1003 and 1004 earn income; 1002 does not");
  const again = (await w.svc.generate("system", NOW))!;
  assert.equal(again.created, false);
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM preapproval_flags",
      )
    ).rows[0].n,
    3,
  );
  const run = (
    await w.e.db.query<{ provenance: string; n_cases: number }>(
      "SELECT provenance, n_cases FROM preapproval_runs",
    )
  ).rows[0];
  assert.deepEqual([run.provenance, run.n_cases], ["seeded", 6]);
  const flag = (await w.svc.forCase(w.w1, "1001")).items[0].flags[0];
  const bytes = readFileSync(join(w.dir, "lists", "learned_el311.csv"));
  const digest = createHash("sha256").update(bytes).digest("hex");
  assert.deepEqual(flag.model, {
    id: "learned-rules",
    version: digest.slice(0, 12),
    listFile: "learned_el311.csv",
    sha256: digest,
    program: "SNAP",
    scope: "element",
  });
  assert.deepEqual(
    (await w.svc.list(w.w1)).items[0].flags[0].model,
    flag.model,
    "list and lookup identify the same exact model",
  );
});

test("it does nothing unless the State turned it on and published lists", async () => {
  const off = await world({ on: false });
  await off.extract(CASES(), "2026-10-14T06:00:00Z");
  assert.equal(await off.svc.generate("system", NOW), null);
  const empty = await world();
  await empty.extract(CASES(), "2026-10-14T06:00:00Z");
  const none = new PreApprovalService(
    empty.e.db,
    empty.e.cfg,
    empty.e.audit,
    () => KEY,
    mkdtempSync(join(tmpdir(), "none-")).concat(""),
  );
  await assert.rejects(() =>
    Promise.resolve().then(() => none.generate("system", NOW)),
  );
});

test("each role sees only its own scope, and the order says nothing about people", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  await w.svc.generate("system", NOW);
  const codes = async (p: Principal) => (await w.svc.list(p)).items.length;
  assert.equal(
    await codes(w.w1),
    1,
    "W1 has one flagged case (1001); 1002 is clear and 1005 was not checked",
  );
  assert.equal(await codes(w.w2), 1);
  assert.equal(await codes(w.w3), 1);
  const team = await w.svc.list(w.sup);
  assert.equal(team.items.length, 2, "W1 and W2 report to S1; W3 does not");
  assert.ok(team.items.every((i) => i.workerRef));
  assert.deepEqual(
    team.summary!.map((s) => [s.flagged, s.answered]),
    [[2, 0]],
  );
  assert.ok(
    !JSON.stringify(team.summary).includes("W1"),
    "no counts per person",
  );
  assert.equal(await codes(w.countyR), 2, "Riverside holds W1 and W2");
  assert.equal(await codes(w.countyK), 1);
  assert.equal(await codes(w.callR), 2);
  assert.equal(
    (await w.svc.list(w.w1)).items[0].workerRef,
    undefined,
    "a worker is not shown a worker id",
  );
  assert.equal((await w.svc.list(w.countyR)).items[0].workerRef, undefined);
  assert.equal((await w.svc.list(w.w1)).practiceData, true);
});

test("QC roles and services see nothing and the refusal is audited", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  await w.svc.generate("system", NOW);
  for (const p of [
    w.rev,
    w.qdir,
    {
      id: "svc",
      kind: "service",
      roles: ["service_adapter"],
      aal: 2,
    } as Principal,
  ]) {
    await assert.rejects(
      () => w.svc.list(p),
      (x: { status?: number }) => x.status === 403,
    );
    await assert.rejects(
      () => w.svc.forCase(p, "1001"),
      (x: { status?: number }) => x.status === 403,
    );
    await assert.rejects(
      () =>
        w.svc.respond(p, { flagId: randomUUID(), outcome: "checked_fixed" }),
      (x: { status?: number }) => x.status === 403,
    );
  }
  assert.ok(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM audit_log WHERE action LIKE 'preapproval.%' AND outcome='deny'",
      )
    ).rows[0].n >= 9,
  );
});

test("a lookup by case number finds the note without keeping the number, and hides cases outside the scope", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  await w.svc.generate("system", NOW);
  const own = await w.svc.forCase(w.w1, " 1001 ");
  assert.equal(own.items[0].flags[0].element.code, "311");
  assert.ok(own.items[0].flags[0].why[0].length > 10, "the reason is in words");
  assert.doesNotMatch(own.items[0].flags[0].why[0], /_by_hh_size|_i /);
  const other = await w.svc.forCase(w.w1, "1003"),
    none = await w.svc.forCase(w.w1, "9999"),
    clear = await w.svc.forCase(w.w1, "1002");
  assert.deepEqual(other.items, []);
  assert.deepEqual(other.items, none.items);
  assert.deepEqual(clear.items, []);
  const log = JSON.stringify(
    (
      await w.e.db.query<{ detail: string }>(
        "SELECT detail FROM audit_log WHERE action='preapproval.read'",
      )
    ).rows,
  );
  assert.doesNotMatch(log, /1001|1003/, "the number is never logged");
  await assert.rejects(
    () => w.svc.forCase(w.w1, ""),
    (x: { status?: number }) => x.status === 400,
  );
});

test("an answer needs a reason only to dismiss, is append-only, stays with the case into the next run, and only a worker or supervisor can give it", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  await w.svc.generate("system", NOW);
  const flag = (await w.svc.list(w.w1)).items[0].flags[0];
  await assert.rejects(
    () => w.svc.respond(w.w1, { flagId: flag.id, outcome: "not_needed" }),
    (x: { code?: string }) => x.code === "reason_needed",
  );
  await assert.rejects(
    () =>
      w.svc.respond(w.w1, {
        flagId: flag.id,
        outcome: "not_needed",
        reason: "short",
      }),
    (x: { code?: string }) => x.code === "reason_needed",
  );
  await assert.rejects(
    () => w.svc.respond(w.w2, { flagId: flag.id, outcome: "checked_fixed" }),
    (x: { status?: number }) => x.status === 404,
    "another worker's flag",
  );
  await assert.rejects(
    () =>
      w.svc.respond(w.countyR, { flagId: flag.id, outcome: "checked_fixed" }),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () => w.svc.respond(w.callR, { flagId: flag.id, outcome: "checked_fixed" }),
    (x: { status?: number }) => x.status === 403,
  );
  assert.deepEqual(
    await w.svc.respond(w.w1, { flagId: flag.id, outcome: "checked_fixed" }),
    { outcome: "checked_fixed", label: "Checked and fixed" },
  );
  assert.equal(
    (await w.svc.list(w.w1)).items[0].flags[0].response!.label,
    "Checked and fixed",
  );
  assert.equal((await w.svc.list(w.sup)).summary![0].answered, 1);
  await w.svc.respond(w.sup, {
    flagId: (await w.svc.list(w.sup)).items.find((i) => i.workerRef === "W2")!
      .flags[0].id,
    outcome: "not_needed",
    reason: "Income was entered twice by mistake",
  });
  await w.svc.respond(w.w1, { flagId: flag.id, outcome: "checked_no_change" });
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM preapproval_responses WHERE case_key=$1",
        [caseKeyOf(KEY, "1001")],
      )
    ).rows[0].n,
    2,
    "both answers stay on record",
  );
  await assert.rejects(
    () => w.e.db.query("UPDATE preapproval_responses SET outcome='not_needed'"),
    /append-only/,
  );
  await assert.rejects(
    () => w.e.db.query("DELETE FROM preapproval_flags"),
    /append-only/,
  );
  await assert.rejects(
    () => w.e.db.query("UPDATE preapproval_runs SET n_flags=0"),
    /append-only/,
  );
  // A newer extract with the same case: a new flag appears and the answer stays.
  await w.extract(CASES(), "2026-10-15T06:00:00Z");
  assert.equal((await w.svc.generate("system", NOW))!.created, true);
  assert.equal(
    (await w.svc.list(w.w1)).items[0].flags[0].response!.outcome,
    "checked_no_change",
  );
  await assert.rejects(
    () => w.svc.respond(w.w1, { flagId: flag.id, outcome: "checked_fixed" }),
    (x: { status?: number }) => x.status === 404,
    "the old flag is out of date",
  );
});

test("a run and an answer change no table outside the extra-check tables and the audit log", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const snap = async () => {
    const names = (
      await w.e.db.query<Record<string, unknown>>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' ORDER BY 1",
      )
    ).rows
      .map((r) => r.table_name as string)
      .filter((n) => !n.startsWith("preapproval_") && !n.startsWith("audit"));
    const out: Record<string, string> = {};
    for (const n of names)
      out[n] = createHash("sha256")
        .update(
          JSON.stringify(
            (await w.e.db.query<Record<string, unknown>>(`SELECT * FROM ${n}`))
              .rows,
            (_k, v) => (typeof v === "bigint" ? String(v) : v),
          ),
        )
        .digest("hex");
    return out;
  };
  const before = await snap();
  await w.svc.generate("system", NOW);
  await w.svc.respond(w.w1, {
    flagId: (await w.svc.list(w.w1)).items[0].flags[0].id,
    outcome: "checked_fixed",
  });
  await w.svc.list(w.sup);
  await w.svc.forCase(w.countyR, "1001");
  assert.deepEqual(await snap(), before);
  assert.ok(
    Object.keys(before).includes("cases") &&
      Object.keys(before).includes("hitl_tasks"),
  );
});

test("the service never names the QC sample, due dates, documents, letters or the review queue, and no QC role holds the permissions", () => {
  const code = readFileSync(
    new URL("../server/domain/pre_approval.ts", import.meta.url),
    "utf8",
  )
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    // Import paths name files such as second_look_rules.js; the check below is about tables and queries.
    .replace(/^import[\s\S]*?from ['"][^'"]+['"];$/gm, "");
  for (const bad of [
    /\bFROM\s+cases\b/i,
    /\bJOIN\s+cases\b/i,
    /hitl_tasks/,
    /second_look_/,
    /qa_(reviews|draws|pool)/,
    /\bdue\b/i,
    /documents?_/,
    /letters/,
    /sample_month/,
  ])
    assert.doesNotMatch(code, bad, String(bad));
  const sql = readFileSync(
    new URL("../server/db/schema.sql", import.meta.url),
    "utf8",
  );
  const block = sql
    .slice(sql.indexOf("CREATE TABLE IF NOT EXISTS preapproval_runs"))
    .replace(/--.*$/gm, "");
  assert.doesNotMatch(block, /REFERENCES\s+(cases|hitl_tasks|documents)\b/i);
  const base = JSON.parse(
    readFileSync(
      new URL("../settings/policy/base.json", import.meta.url),
      "utf8",
    ),
  ).roles as Record<string, { permissions: string[] }>;
  const holders = Object.entries(base)
    .filter(([, r]) => r.permissions.some((p) => p.startsWith("preapproval:")))
    .map(([n]) => n)
    .sort();
  assert.deepEqual(holders, [
    "call_center_staff",
    "county_staff",
    "iee_supervisor",
    "iee_worker",
  ]);
  assert.deepEqual(base.call_center_staff.permissions, ["preapproval:read"]);
  assert.deepEqual(
    base.county_staff.permissions.filter((p) => p.startsWith("preapproval:")),
    ["preapproval:read"],
  );
});

test("published element lists load through the digest check and an altered file is refused", async () => {
  const dir = mkdtempSync(join(tmpdir(), "el-"));
  const m = await learnElementRules({
    train: labelled(M1, 600, 1),
    validation: labelled(M2, 600, 2),
    provenance: "seeded",
  });
  publishElementLists(dir, m);
  const got = loadElementLists(dir);
  assert.deepEqual(
    got.map((g) => g.code),
    Object.keys(m.lists).sort(),
  );
  assert.ok(got.every((g) => g.provenance === "seeded"));
  const f = join(dir, "lists", got[0].file);
  require_write(f, readFileSync(f, "utf8") + "\n# edited\n");
  assert.throws(() => loadElementLists(dir));
});
function require_write(p: string, s: string) {
  writeFileSyncCompat(p, s);
}
import { writeFileSync as writeFileSyncCompat } from "node:fs";

test("a case in the QC sample is never checked, so no flag points staff at it", async () => {
  const w = await world();
  await w.e.db.query(
    "INSERT INTO sample_list (agency_id, sample_month, case_type, review_no, case_number, loaded_by) VALUES ($1,'2026-09','Active','R-1','1001',$2)",
    [w.e.cfg.agencyId, w.qdir.id],
  );
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const r = (await w.svc.generate("system", NOW))!;
  assert.equal(
    r.flags,
    2,
    "1003 and 1004 are flagged; 1001 is in the sample and is left out",
  );
  const keys = (
    await w.e.db.query<{ case_key: string }>(
      "SELECT case_key FROM preapproval_flags",
    )
  ).rows.map((x) => x.case_key);
  assert.equal(keys.includes(caseKeyOf(KEY, "1001")), false);
  assert.equal(
    (
      await w.e.db.query<{ n_cases: number }>(
        "SELECT n_cases FROM preapproval_runs",
      )
    ).rows[0].n_cases,
    5,
  );
});

test("an emergency off stops every run and hides the flags already shown", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  assert.equal((await w.svc.generate("system", NOW))!.flags, 3);
  assert.equal((await w.svc.list(w.w1)).items.length, 1);
  await new SecondLookSettingsService(
    w.e.db,
    w.e.cfg,
    w.e.audit,
    w.dir,
  ).emergencyOff(w.qdir, "Rules look wrong, stop them now");
  assert.equal((await w.svc.list(w.w1)).items.length, 0);
  assert.equal((await w.svc.forCase(w.w1, "1001")).items.length, 0);
  await w.extract(CASES(), "2026-10-14T08:00:00Z");
  assert.equal(await w.svc.generate("system", NOW), null);
  const n = await w.e.db.query<{ n: number }>(
    "SELECT count(*)::int n FROM preapproval_runs",
  );
  assert.equal(n.rows[0].n, 1, "no run after the switch-off");
});

test("with no approved settings, or no passing evidence for a list, that list is not used", async () => {
  const none = await world({ approved: false });
  await none.extract(CASES(), "2026-10-14T06:00:00Z");
  assert.equal(await none.svc.generate("system", NOW), null);

  const cases: [string, Parameters<typeof insertEvidence>[5]][] = [
    ["evidence that fails a promotion gate", { failAccuracy: true }],
    ["evidence older than the limit", { preparedAt: "2025-01-01T00:00:00Z" }],
    ["evidence scored by other code", { codeSha256: "b".repeat(64) }],
  ];
  for (const [what, o] of cases) {
    const w = await world({ approved: false });
    await w.extract(CASES(), "2026-10-14T06:00:00Z");
    const ev = await insertEvidence(
      w.e.db,
      w.e.cfg.agencyId,
      "learned_el311.csv",
      "core,buffer",
      "w3",
      { dir: w.dir, ...o },
    );
    await w.e.db.query(
      "INSERT INTO second_look_settings (id, agency_id, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,1,0,true,'learned_el311.csv','core,buffer','Turn the extra checks on for the pilot','active','w1',$3,now(),'Approved for the pilot',$4)",
      [randomUUID(), w.e.cfg.agencyId, w.qdir.id, ev],
    );
    await w.e.db.query(
      "INSERT INTO second_look_settings (id, agency_id, element_code, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,'311',1,0,true,'learned_el311.csv','core,buffer','Turn the element list on for the pilot','active','w1',$3,now(),'Approved for the pilot',$4)",
      [randomUUID(), w.e.cfg.agencyId, w.qdir.id, ev],
    );
    assert.equal(await w.svc.generate("system", NOW), null, what);
  }
});

test("an element list is used only while its own approved setting is on; an emergency off on one element leaves the others and the work list alone", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const first = await w.svc.generate("system", NOW);
  assert.ok(
    first && first.flags > 0,
    "the 311 list flags cases while it is on",
  );
  const settings = new SecondLookSettingsService(
    w.e.db,
    w.e.cfg,
    w.e.audit,
    w.dir,
  );
  await settings.emergencyOff(
    w.qdir,
    "Stop the 311 list while its labels are reviewed",
    "311",
  );
  assert.equal((await settings.current("311"))?.enabled, false);
  assert.equal(
    (await settings.current())?.enabled,
    true,
    "the work list is untouched",
  );
  assert.equal(
    await w.svc.generate("system", NOW),
    null,
    "no element list is left to run",
  );
  assert.deepEqual((await w.svc.list(w.w1)).items, []);
  assert.deepEqual((await w.svc.forCase(w.w1, "1001")).items, []);
});

test("reapproving the same model requires a new run and refuses earlier suggestions until then", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const first = await w.svc.generate("system", NOW);
  assert.ok(first?.flags);
  const original = (await w.svc.forCase(w.w1, "1001")).items[0].flags[0];
  const settings = new SecondLookSettingsService(
    w.e.db,
    w.e.cfg,
    w.e.audit,
    w.dir,
  );
  const approved = await settings.current("311");
  assert.ok(approved?.evidenceId);
  await settings.emergencyOff(
    w.qdir,
    "Pause this element for an approval review",
    "311",
  );
  const proposer = await createTestActor(w.e, {
    name: "Model settings proposer",
    roles: ["system_admin"],
  });
  const proposal = await settings.propose(proposer.principal, {
    enabled: true,
    listFile: approved.listFile,
    evidenceId: approved.evidenceId,
    elementCode: "311",
    reason: "Resume this same model after reviewing the existing evidence",
  });
  await settings.decide(w.qdir, proposal.id, {
    approve: true,
    note: "Reviewed and approved the unchanged model",
  });
  const changed = (error: { code?: string }) =>
    error.code === "preapproval_approval_changed";
  await assert.rejects(w.svc.list(w.w1), changed);
  await assert.rejects(w.svc.forCase(w.w1, "1001"), changed);
  await assert.rejects(
    w.svc.respond(w.w1, {
      flagId: original.id,
      outcome: "checked_no_change",
    }),
    changed,
  );
  const next = await w.svc.generate("system", NOW);
  assert.ok(next?.created);
  assert.notEqual(next.runId, first.runId);
  const refreshed = (await w.svc.forCase(w.w1, "1001")).items[0].flags[0];
  assert.notEqual(refreshed.id, original.id);
  assert.deepEqual(
    refreshed.model,
    original.model,
    "the model bytes and version did not change",
  );
});

test("a model changed after scoring cannot silently supply different explanations", async () => {
  const w = await world();
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  await w.svc.generate("system", NOW);
  const file = join(w.dir, "lists", "learned_el311.csv");
  require_write(
    file,
    readFileSync(file, "utf8") + "\n# modified after scoring\n",
  );
  const unavailable = (error: { code?: string }) =>
    error.code === "preapproval_model_unavailable";
  await assert.rejects(w.svc.list(w.w1), unavailable);
  await assert.rejects(w.svc.forCase(w.w1, "1001"), unavailable);
});

test("an element approval is proposed and approved on its own, and it names its list, rule roles core and buffer, and a code in the dictionary", async () => {
  const w = await world({ approved: false });
  await w.extract(CASES(), "2026-10-14T06:00:00Z");
  const agency = w.e.cfg.agencyId;
  await w.e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('adm-e',$1,'adm-e@example.test','adm-e','human','active')",
    [agency],
  );
  await w.e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('adm-e','system_admin')",
  );
  const admin = {
    id: "adm-e",
    kind: "human" as const,
    roles: ["system_admin"],
    aal: 2,
    office: null,
    mfaAt: new Date(),
  };
  const settings = new SecondLookSettingsService(
    w.e.db,
    w.e.cfg,
    w.e.audit,
    w.dir,
  );
  const reason = "Turn the 311 list on for the pilot";
  await assert.rejects(
    settings.propose(admin, {
      enabled: false,
      listFile: "learned_el311.csv",
      roles: "core",
      reason,
      elementCode: "311",
    }),
    (x: { code?: string }) => x.code === "bad_settings",
    "roles other than core and buffer",
  );
  await assert.rejects(
    settings.propose(admin, {
      enabled: false,
      listFile: "learned_el999.csv",
      reason,
      elementCode: "999",
    }),
    (x: { code?: string }) => x.code === "bad_settings",
    "a code that is not in the dictionary",
  );
  await assert.rejects(
    settings.propose(admin, {
      enabled: false,
      listFile: "learned_el311.csv",
      reason,
      elementCode: "560",
    }),
    (x: { code?: string }) => x.code === "bad_list",
    "an element with no published list",
  );
  await assert.rejects(
    settings.propose(admin, {
      enabled: false,
      listFile: "learned_el560.csv",
      reason,
      elementCode: "311",
    }),
    (x: { code?: string }) => x.code === "bad_list",
    "a file that is not the element list",
  );
  await assert.rejects(
    w.e.db.query(
      "INSERT INTO second_look_settings (id, agency_id, element_code, base_version, enabled, list_file, roles, reason, proposed_by) VALUES ($1,$2,'311',0,false,'blended_delivery_budget05.csv','core,buffer',$3,'adm-e')",
      [randomUUID(), agency, reason],
    ),
    "the database refuses an element row that names another file",
  );

  const evId = await insertEvidence(
    w.e.db,
    agency,
    "learned_el311.csv",
    "core,buffer",
    "w3",
    { dir: w.dir },
  );
  // The work list is on (its own version 1), so pre-approval runs; the element approval below is a separate version.
  await w.e.db.query(
    "INSERT INTO second_look_settings (id, agency_id, version, base_version, enabled, list_file, roles, reason, status, proposed_by, decided_by, decided_at, decision_note, evidence_id) VALUES ($1,$2,1,0,true,'learned_el311.csv','core,buffer','Turn the extra checks on for the pilot','active','adm-e',$3,now(),'Approved for the pilot',$4)",
    [randomUUID(), agency, w.qdir.id, evId],
  );
  const { id } = await settings.propose(admin, {
    enabled: true,
    listFile: "learned_el311.csv",
    reason,
    evidenceId: evId,
    elementCode: "311",
  });
  assert.equal(
    await settings.current("311"),
    null,
    "a proposal changes nothing",
  );
  await settings.decide(w.qdir, id, {
    approve: true,
    note: "Approved for the 311 list",
  });
  const live = await settings.current("311");
  assert.equal(live?.enabled, true);
  assert.equal(live?.version, 1, "the element list has its own version");
  assert.equal(
    (await settings.current())?.version,
    1,
    "the work list version is not changed by an element approval",
  );
  assert.ok(
    (await w.svc.generate("system", NOW))?.flags,
    "the approved element list runs",
  );
});
