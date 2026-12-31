// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the eligibility-system (IEE) adapter layer: readers, mapping, the recompute, the append-only store, permissions, the screen's use of the case record, and static proofs that the layer cannot touch sample selection or write files.
 * @module iee.test
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: deterministic test households and test accounts only.
 * Access: tests pass explicit principals; no default users or cases are loaded.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calc, testParams, foreignKeysFrom, type Inputs } from "./support.js";
import {
  readDelimited,
  readJsonLines,
  readFixedWidth,
  ExtractRefused,
} from "../server/iee/readers.js";
import {
  mappingSchema,
  mapExtract,
  dollarsToCents,
} from "../server/iee/mapping.js";
import {
  toInputs,
  toCertFacts,
  compareAllotment,
} from "../server/iee/case_for_recompute.js";
import { generate, CASE_COLUMNS, MEMBER_COLUMNS } from "./iee/composite.js";

const mapping = mappingSchema.parse(
  JSON.parse(
    readFileSync(
      new URL("../settings/iee/composite-test.json", import.meta.url),
      "utf8",
    ),
  ),
);
const KEY = "test-only-case-key";
const load = (g: { cases: string; members: string }) =>
  mapExtract(
    mapping,
    {
      cases: readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS })
        .rows,
      members: readJsonLines(g.members, { columns: MEMBER_COLUMNS }).rows,
    },
    KEY,
  );
const P = testParams();
const recompute = (i: Inputs) => calc(i, P).allot;

test("the case builder is deterministic for the same input key", () => {
  assert.deepEqual(generate("s1", 40), generate("s1", 40));
  assert.notEqual(generate("s1", 40).cases, generate("s2", 40).cases);
  assert.deepEqual(
    load(generate("s1", 40)).cases,
    load(generate("s1", 40)).cases,
  );
});

test("a hand-worked case maps to exactly the engine inputs, in whole cents", () => {
  const cases =
    "CASE_NO|HH_SIZE|EARNED|UNEARNED|MEDICAL|DEPCARE|CHILDSUP|RENT|UTIL|HOMELESS|CAT_ELIG|ALLOT\nA1|3|1200.50|300|0|150.25|0|900|200.05|N|N|412\n";
  const members =
    '{"case_no":"A1","seq":1,"age":34,"disabled":0,"abawd":0}\n{"case_no":"A1","seq":2,"age":9,"disabled":0,"abawd":0}\n{"case_no":"A1","seq":3,"age":61,"disabled":0,"abawd":0}\n';
  const r = load({ cases, members });
  assert.equal(r.rejects.length, 0);
  const i = toInputs(r.cases[0]);
  assert.ok(i.ok);
  assert.deepEqual(i.value, {
    hh: 3,
    ed: true,
    cat: false,
    earned: 120050,
    unearned: 30000,
    medical: 0,
    depcare: 15025,
    child: 0,
    rent: 90000,
    util: 20005,
    homeless: false,
  });
});

test("the case number is never kept, only its keyed digest; a different key gives a different digest", () => {
  const g = generate("k", 3);
  const a = load(g).cases[0].caseKey;
  assert.ok(!JSON.stringify(load(g).cases).includes("C000001"));
  assert.notEqual(
    a,
    mapExtract(
      mapping,
      {
        cases: readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS })
          .rows,
        members: [],
      },
      "other",
    ).cases[0].caseKey,
  );
  assert.throws(
    () => mapExtract(mapping, { cases: [], members: [] }, ""),
    /not configured/,
  );
});

test("missing or unmapped facts are unavailable with a reason, never zero or a default", () => {
  const cases =
    "CASE_NO|HH_SIZE|EARNED|UNEARNED|MEDICAL|DEPCARE|CHILDSUP|RENT|UTIL|HOMELESS|CAT_ELIG|ALLOT\nB1|2||0|0|0|0|500|100|MAYBE|N|\n";
  const c = load({
    cases,
    members: '{"case_no":"B1","seq":1,"age":30,"disabled":0,"abawd":0}\n',
  }).cases[0];
  assert.deepEqual(c.earnedCents, { ok: false, reason: "blank" });
  assert.deepEqual(c.homeless, { ok: false, reason: "unmapped_code" });
  const i = toInputs(c);
  assert.ok(!i.ok);
  assert.ok(i.needs.includes("earnedCents") && i.needs.includes("homeless"));
  assert.deepEqual(compareAllotment(c, recompute).status, "unavailable");
});

test("an initial month is unavailable because the extract has no application day to prorate from", () => {
  const g = generate("initial", 3);
  const c = load(g).cases.find((x) => toInputs(x).ok);
  assert.ok(c, "a household with every fact the recompute needs");
  const initialMonth: typeof c.initialMonth = { ok: true, value: true };
  const initial = { ...c, initialMonth };
  const i = toInputs(initial);
  assert.ok(!i.ok);
  assert.deepEqual(i.needs, ["applicationDay"]);
  assert.equal(compareAllotment(initial, recompute).status, "unavailable");
  // Not an initial month: the same household recomputes.
  const ongoing = { ...c, initialMonth: { ok: true, value: false } as const };
  assert.ok(toInputs(ongoing).ok);
});

test("money needs a declared unit and decimal dollars never pass through floating point", () => {
  assert.equal(dollarsToCents("19.99"), 1999);
  assert.equal(dollarsToCents("0.1"), 10);
  assert.equal(dollarsToCents("1e3"), null);
  assert.equal(dollarsToCents("-5"), null);
  const noUnit = {
    ...mapping,
    case: {
      ...mapping.case,
      earnedCents: { ...mapping.case.earnedCents, unit: undefined },
    },
  };
  const g = generate("u", 2);
  const c = mapExtract(
    noUnit,
    {
      cases: readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS })
        .rows,
      members: [],
    },
    KEY,
  ).cases[0];
  assert.deepEqual(c.earnedCents, { ok: false, reason: "unit_not_declared" });
});

test("the recompute ignores the agency allotment and reports a difference as a variance, not an error", () => {
  const g = generate("v", 60);
  const cs = load(g).cases.filter((c) => toInputs(c).ok);
  assert.ok(cs.length > 20);
  for (const c of cs) {
    const own = recompute((toInputs(c) as { value: Inputs }).value);
    const changed = {
      ...c,
      agencyAllotmentCents: { ok: true as const, value: 999999 },
    };
    const cmp = compareAllotment(changed, recompute);
    assert.equal(cmp.status, "variance");
    assert.equal(cmp.recomputedCents, own);
    const same = compareAllotment(
      { ...c, agencyAllotmentCents: { ok: true, value: own } },
      recompute,
    );
    assert.equal(same.status, "match");
  }
});

test("screen facts: a short member list is unavailable and an absent fact stays absent", () => {
  const c = load(generate("f", 10)).cases[0];
  assert.equal(toCertFacts(c).memberAbawd?.length, c.members.length);
  const short = {
    ...c,
    householdSize: { ok: true as const, value: c.members.length + 1 },
  };
  assert.equal(toCertFacts(short).memberAbawd, null);
  assert.equal(toCertFacts(c).monthsSinceCert, null);
  assert.equal(toCertFacts(c).bbce, null);
});

test("readers: a bad header or wrong trailer refuses the whole file; a bad row is rejected alone", () => {
  assert.throws(
    () => readDelimited("a|b\n1|2\n", { delimiter: "|", columns: ["a", "c"] }),
    (e) => e instanceof ExtractRefused && e.reason === "header_mismatch",
  );
  assert.throws(
    () =>
      readDelimited("a|b\n1|2\n", {
        delimiter: "|",
        columns: ["a", "b"],
        trailerCount: 5,
      }),
    /trailer_count_mismatch/,
  );
  assert.throws(
    () => readDelimited("", { delimiter: "|", columns: ["a"] }),
    /empty_file/,
  );
  assert.throws(
    () => readDelimited("a\u0000b\n", { delimiter: "|", columns: ["a"] }),
    /binary_or_wrong_encoding/,
  );
  const r = readDelimited("a|b\n1|2\n3\n4|5\n", {
    delimiter: "|",
    columns: ["a", "b"],
  });
  assert.equal(r.rows.length, 2);
  assert.deepEqual(r.rejects, [{ line: 3, reason: "column_count" }]);
  const j = readJsonLines('{"a":1}\nnot json\n[1]\n', { columns: ["a"] });
  assert.equal(j.rows.length, 1);
  assert.equal(j.rejects.length, 2);
  const f = readFixedWidth("AB12\nCD3\nEF45\n", {
    width: 4,
    fields: [
      ["x", 0, 2],
      ["y", 2, 2],
    ],
  });
  assert.equal(f.rows.length, 2);
  assert.equal(f.rejects[0].reason, "record_length");
  assert.equal(
    readDelimited('a,b\n"x,1",2\n', { delimiter: ",", columns: ["a", "b"] })
      .rows[0].a,
    "x,1",
  );
});

test("readers: a column named constructor or __proto__ reads only the row, never an inherited value", () => {
  const j = readJsonLines('{"a":1}\n', {
    columns: ["a", "constructor", "__proto__", "toString"],
  });
  assert.equal(j.rows[0].a, "1");
  for (const c of ["constructor", "__proto__", "toString"])
    assert.equal(Object.getOwnPropertyDescriptor(j.rows[0], c)?.value, "", c);
});

test("a mapping may fill only canonical case facts: caseKey, members, provenance and inherited names are refused", () => {
  const raw = JSON.parse(
    readFileSync(
      new URL("../settings/iee/composite-test.json", import.meta.url),
      "utf8",
    ),
  ) as { case: Record<string, unknown> };
  const rule = Object.values(raw.case)[0];
  for (const field of [
    "caseKey",
    "members",
    "provenance",
    "constructor",
    "__proto__",
  ]) {
    const bad = JSON.parse(JSON.stringify(raw)) as typeof raw;
    Object.defineProperty(bad.case, field, {
      value: rule,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const parsed = mappingSchema.safeParse(bad);
    if (field === "__proto__") {
      // zod 4 leaves the key out: the parsed mapping has no such field and a plain prototype.
      assert.ok(parsed.success);
      assert.equal(Object.hasOwn(parsed.data.case, field), false);
      assert.equal(Object.getPrototypeOf(parsed.data.case), Object.prototype);
    } else assert.equal(parsed.success, false, field);
    const forced = {
      ...mapping,
      case: Object.defineProperty({ ...mapping.case }, field, {
        value: mapping.case[Object.keys(mapping.case)[0]],
        enumerable: true,
      }),
    };
    assert.throws(
      () =>
        mapExtract(
          forced,
          {
            cases: readDelimited(generate("p", 1).cases, {
              delimiter: "|",
              columns: CASE_COLUMNS,
            }).rows,
            members: [],
          },
          KEY,
        ),
      /not a canonical case fact/,
      field,
    );
  }
});

test("the same case can arrive by delimited or fixed-width transport and map the same", () => {
  const a = readDelimited("K|N\nA1|7\n", {
    delimiter: "|",
    columns: ["K", "N"],
  }).rows;
  const b = readFixedWidth("A1 7\n", {
    width: 4,
    fields: [
      ["K", 0, 2],
      ["N", 3, 1],
    ],
  }).rows;
  assert.deepEqual(a, b);
});

test("duplicate cases and orphan or duplicate members are rejected, not merged", () => {
  const h =
    "CASE_NO|HH_SIZE|EARNED|UNEARNED|MEDICAL|DEPCARE|CHILDSUP|RENT|UTIL|HOMELESS|CAT_ELIG|ALLOT\n";
  const row = "A1|1|0|0|0|0|0|0|0|N|N|0\n";
  const m =
    '{"case_no":"A1","seq":1,"age":30,"disabled":0,"abawd":0}\n{"case_no":"A1","seq":1,"age":30,"disabled":0,"abawd":0}\n{"case_no":"ZZ","seq":1,"age":3,"disabled":0,"abawd":0}\n';
  const r = load({ cases: h + row + row, members: m });
  assert.deepEqual(r.rejects.map((x) => x.reason).sort(), [
    "duplicate_case",
    "duplicate_member",
    "unknown_case",
  ]);
  assert.equal(r.cases[0].members.length, 1);
});

// ---- store, permissions, and the screen wiring ----
import { randomUUID, createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { IeeExtractStore } from "../server/iee/saved_extracts.js";
import {
  SecondLookService,
  MODEL_ID,
  type SecondLookModel,
} from "../server/domain/second_look_service.js";
import { loadRuleList } from "../server/domain/second_look_rules.js";
import type { Principal } from "../server/policy/permissions.js";

async function world() {
  const e = await apiEnv();
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, e.cfg.agencyId, `${id}@example.test`, id],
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
  return { e, mk, store: new IeeExtractStore(e.db, e.cfg, e.audit) };
}
const input = (
  g: { cases: string; members: string },
  label = "composite-test",
) => {
  const c = readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS }),
    m = readJsonLines(g.members, { columns: MEMBER_COLUMNS });
  return {
    sourceLabel: label,
    mapping,
    fileTexts: [g.cases, g.members],
    mapped: mapExtract(mapping, { cases: c.rows, members: m.rows }, KEY),
    readRejects: [
      { source: "cases", rejects: c.rejects },
      { source: "members", rejects: m.rejects },
    ],
  };
};

test("only a director loads an extract; reading needs iee:read; every refusal is audited", async () => {
  const { e, mk, store } = await world();
  const dir = await mk("iee-dir", "qc_director"),
    rev = await mk("iee-rev", "qc_reviewer"),
    adm = await mk("iee-adm", "system_admin");
  const g = generate("p", 5);
  await assert.rejects(store.record(rev, input(g)), /no permission/);
  await assert.rejects(store.record(adm, input(g)), /no permission/);
  await assert.rejects(store.list(rev), /no permission/);
  await assert.rejects(
    store.record({ ...dir, kind: "service" }, input(g)),
    /no permission/,
  );
  const r = await store.record(dir, input(g));
  assert.equal(r.nCases, 5);
  assert.equal((await store.list(dir)).length, 1);
  assert.equal((await store.cases(dir, r.id)).length, 5);
  assert.ok(
    Number(
      (
        await e.db.query<{ n: number }>(
          "SELECT count(*)::int n FROM audit_log WHERE action LIKE 'iee.%' AND outcome='deny'",
        )
      ).rows[0].n,
    ) >= 4,
  );
});

test("loading the same bytes again is recognised and writes nothing; changed bytes make a new extract", async () => {
  const { e, mk, store } = await world();
  const dir = await mk("iee-dir2", "qc_director");
  const a = await store.record(dir, input(generate("same", 8)));
  const b = await store.record(dir, input(generate("same", 8)));
  assert.equal(b.alreadyLoaded, true);
  assert.equal(b.id, a.id);
  assert.equal(
    Number(
      (await e.db.query<{ n: number }>("SELECT count(*)::int n FROM iee_cases"))
        .rows[0].n,
    ),
    8,
  );
  const c = await store.record(dir, input(generate("other", 8)));
  assert.notEqual(c.id, a.id);
});

test("the store is append-only and never holds the case number or any name", async () => {
  const { e, mk, store } = await world();
  const dir = await mk("iee-dir3", "qc_director");
  const g = generate("app", 4);
  const r = await store.record(dir, input(g));
  for (const sql of [
    "UPDATE iee_cases SET case_key='x'",
    "DELETE FROM iee_cases",
    "UPDATE iee_extracts SET n_cases=0",
    "DELETE FROM iee_extracts",
    "TRUNCATE iee_cases",
  ])
    await assert.rejects(e.db.query(sql), /append-only/, sql);
  const dump =
    JSON.stringify((await e.db.query("SELECT * FROM iee_cases")).rows) +
    JSON.stringify((await e.db.query("SELECT * FROM iee_extracts")).rows);
  assert.ok(!/C00000\d/.test(dump));
  assert.ok(r.id);
});

test("rejected rows are recorded by reason and line only, never by content", async () => {
  const { e, mk, store } = await world();
  const dir = await mk("iee-dir4", "qc_director");
  const g = generate("rej", 3);
  const bad = {
    cases: g.cases + "short|row\n",
    members: g.members + "garbage secret text\n",
  };
  const r = await store.record(dir, input(bad));
  assert.equal(r.nRejects, 2);
  const rows = (
    await e.db.query<{
      id: string;
      extract_id: string;
      source: string;
      line_no: number | null;
      reason: string;
    }>("SELECT * FROM iee_rejects WHERE extract_id=$1", [r.id])
  ).rows;
  assert.ok(
    !JSON.stringify(rows).includes("secret") &&
      !JSON.stringify(rows).includes("short"),
  );
});

test("a test-only mapping is refused in a production deployment", async () => {
  const { e, mk } = await world();
  const dir = await mk("iee-dir5", "qc_director");
  const prod = new IeeExtractStore(
    e.db,
    { ...e.cfg, environment: "production" },
    e.audit,
  );
  await assert.rejects(prod.record(dir, input(generate("t", 2))), /test-only/);
});

test("the Recheck flagged cases list reads the case record: facts the IEE supplied are used, facts it did not stay unavailable", async () => {
  const { e } = await world();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const t = (
    await e.db.query<{
      id: string;
      agency_id: string;
      review_no: string;
      case_number: string;
      household_id: string | null;
      client_id: string | null;
      case_type: string;
      sample_month: string;
      office: string;
      stage: number;
      reviewer_id: string | null;
      ew_ref: string | null;
      assigned_date: unknown;
      due_date: unknown;
      data: string;
      item8: number | null;
      error_amount: number | null;
      cleared_by: string | null;
      cleared_at: Date | null;
      transmitted_at: Date | null;
      version: number;
      created_at: Date;
      stage_entered_at: Date;
      kind: string;
    }>("SELECT * FROM cases WHERE id=$1", [scenario.caseIds[0]])
  ).rows[0];
  const text =
    [
      "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state",
      ...(["1", "2-3", "4+"] as const).map(
        (s, i) => `${i + 1},core,"HH_size_n >= 1",${s},national,0.6,0.5,100,10`,
      ),
    ].join("\n") + "\n";
  const f = join(mkdtempSync(join(tmpdir(), "ie-")), "all.csv");
  writeFileSync(f, text);
  const model: SecondLookModel = {
    id: MODEL_ID,
    version: "test",
    listFile: "all_budget05.csv",
    budget: "05",
    roles: ["core"],
    list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
  };
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
  const base = JSON.parse(t.data);
  const c = load(generate("scr", 3)).cases[0];
  const withIee = {
    ...c,
    married: { ok: true as const, value: true },
    bbce: { ok: true as const, value: true },
  };
  const mkCase = async (data: Record<string, unknown>) => {
    const id = randomUUID();
    await e.db.query(
      "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, stage, reviewer_id, due_date, data) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10)",
      [
        id,
        t.agency_id,
        `IE-${id.slice(0, 4)}`,
        `IE${id.slice(0, 5)}`,
        "Active",
        t.sample_month,
        t.office,
        t.reviewer_id,
        t.due_date,
        JSON.stringify(data),
      ],
    );
    return id;
  };
  const a = await svc.scoreSampledCase(
    await mkCase({ ...base, iee: withIee }),
    model,
    "job:second_look",
  );
  const b = await svc.scoreSampledCase(
    await mkCase(base),
    model,
    "job:second_look",
  );
  const fa = a.features,
    fb = b.features;
  assert.equal(fa.married, 1);
  assert.equal(fa.bbce_state_i, 1);
  assert.equal(fb.married, null);
  assert.equal(fb.bbce_state_i, null);
  const bad = await svc.scoreSampledCase(
    await mkCase({ ...base, iee: { version: 99 } }),
    model,
    "job:second_look",
  );
  assert.equal(bad.features.married, null);
});

// ---- static proofs ----
import { readdirSync } from "node:fs";
test("PROOF: nothing under server/iee names the sample tables or sampling code, and only the extract store and the mapping registry touch the database", async () => {
  const files = readdirSync("server/iee").map((f) => `server/iee/${f}`);
  assert.ok(files.length >= 5);
  for (const f of files) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*(\/\/|--).*$/gm, "");
    assert.doesNotMatch(
      src,
      /sample_frames|sample_plans|sample_list|sampleService|sampling|SampleService/i,
      f,
    );
    if (
      !/(saved_extracts|field_mapping_approvals|recompute|schedule)\.ts$/.test(
        f,
      )
    )
      assert.doesNotMatch(
        src,
        /\.query\(|from '\.\.\/db\//,
        `${f} must not touch the database`,
      );
    assert.doesNotMatch(
      src,
      /\b(writeFile|appendFile|unlink|rmSync|fetch)\b/,
      `${f} must not write files or call out`,
    );
  }
  const fks = await foreignKeysFrom(["iee_"]);
  assert.ok(fks.length > 0, "the check must find the extract tables");
  assert.deepEqual(
    fks.filter((x) => x.includes("-> sample_")),
    [],
    "extract tables must not point at the sample tables",
  );
});

// ---- State parameters come from the platform's rules ----
import { ruleSetFromSourceFiles } from "../server/rules/load.js";
import { withStateParameters } from "../server/iee/parameters.js";
test("the State utility anchor comes from the platform rules for that State and date, never from the extract, and is unavailable without a rule", () => {
  const rules = ruleSetFromSourceFiles();
  const c = load(generate("par", 5)).cases.find(
    (x) => x.members.length && x.householdSize.ok,
  )!;
  const ca = withStateParameters(c, {
    rules,
    scope: { rulesInForceOn: "2026-10-01", jurisdiction: "CA" },
  });
  assert.deepEqual(ca.suaAnchorCents, { ok: true, value: 68600 });
  assert.deepEqual(
    withStateParameters(c, {
      rules,
      scope: { rulesInForceOn: "2026-09-30", jurisdiction: "CA" },
    }).suaAnchorCents,
    { ok: true, value: 66300 },
  );
  assert.throws(
    () =>
      withStateParameters(c, {
        rules,
        scope: { rulesInForceOn: "2026-10-01", jurisdiction: "ZZ" },
      }),
    (e: { code?: string }) => e.code === "unknown_jurisdiction",
    "a jurisdiction that is not in the list stops the run; it is never treated as an empty rule set",
  );
  const planted = { ...c, suaAnchorCents: { ok: true as const, value: 1 } };
  const sua = withStateParameters(planted, {
    rules,
    scope: { rulesInForceOn: "2026-10-01", jurisdiction: "CA" },
  }).suaAnchorCents;
  assert.ok(sua.ok);
  assert.equal(sua.value, 1);
  const noHh = { ...c, householdSize: { ok: false as const, reason: "blank" } };
  assert.deepEqual(
    withStateParameters(noHh, {
      rules,
      scope: { rulesInForceOn: "2026-10-01", jurisdiction: "CA" },
    }).suaAnchorCents,
    { ok: false, reason: "household_size_unavailable" },
  );
});

test("a mapping column that is not in the file, such as constructor or toString, reads as missing and never as an inherited value", () => {
  const g = generate("s1", 3);
  const files = {
    cases: readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS })
      .rows,
    members: readJsonLines(g.members, { columns: MEMBER_COLUMNS }).rows,
  };
  // The case number column names an inherited property: every case row is refused, and nothing throws.
  const noKey = mapExtract(
    { ...mapping, caseKeyCol: "constructor" },
    files,
    KEY,
  );
  assert.equal(noKey.cases.length, 0);
  const caseRejects = noKey.rejects.filter((r) => r.source === "cases");
  assert.equal(caseRejects.length, 3);
  assert.ok(caseRejects.every((r) => r.reason === "missing_case_number"));
  // A case fact whose column names an inherited property stays unavailable.
  const field = Object.keys(mapping.case)[0];
  const odd = mapExtract(
    {
      ...mapping,
      case: {
        ...mapping.case,
        [field]: { ...mapping.case[field], col: "toString" },
      },
    },
    files,
    KEY,
  );
  assert.equal(odd.cases.length, 3);
  for (const c of odd.cases)
    assert.deepEqual((c as unknown as Record<string, unknown>)[field], {
      ok: false,
      reason: "blank",
    });
});
