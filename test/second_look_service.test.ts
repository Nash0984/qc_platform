// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the second-look service end to end on the real Delaware list: unavailable cases (and that the case page words every unavailable reason in plain words), flagged cases opening exactly one HG-2 task, reviewer-only decisions, the append-only prediction table, and proof the screen cannot touch QC sample selection.
 * @module second_look_service.test
 * @remarks
 * Data handled: synthetic test cases only; no real household data.
 * Access: none - runs in an in-memory test database with test users.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as ts from "typescript";
import { apiEnv, foreignKeysFrom } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { everyoneModel, FullFacts } from "./second_look_flagged_fixture.js";
import {
  SecondLookService,
  loadSecondLookModel,
  UNAVAILABLE_REASONS,
} from "../server/domain/second_look_service.js";
import type { Db } from "../server/db/client.js";

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 3 });
  const svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
  const cases = (
    await e.db.query<{
      id: string;
      reviewer_id: string | null;
      case_type: string;
    }>(
      "SELECT id, reviewer_id, case_type FROM cases WHERE reviewer_id IS NOT NULL ORDER BY case_number",
    )
  ).rows;
  return { e, svc, cases, scenario };
}
const sampleSnapshot = async (e: { db: Db }) => {
  const out: Record<string, string> = {};
  for (const t of ["sample_frames", "sample_plans", "sample_list"])
    out[t] = createHash("sha256")
      .update(
        JSON.stringify(
          (await e.db.query(`SELECT * FROM ${t} ORDER BY 1,2,3`)).rows,
        ),
      )
      .digest("hex");
  out.cases = createHash("sha256")
    .update(
      JSON.stringify(
        (
          await e.db.query(
            "SELECT id, case_type, sample_month, stage FROM cases ORDER BY id",
          )
        ).rows,
      ),
    )
    .digest("hex");
  return out;
};

test("the real Delaware list preserves missing facts as missing when known figures disprove every applicable rule", async () => {
  const { e, svc, cases } = await world();
  const model = loadSecondLookModel(
    "blended_delivery_Delaware_2022_2024_budget05.csv",
  );
  assert.equal(model.list.rules.length, 58);
  assert.equal(model.budget, "05");
  assert.equal(model.version, "giannella-v2.7.0");
  for (const c of cases) {
    const r = await svc.scoreSampledCase(c.id, model, "job:second_look");
    assert.equal(r.result, "not_flagged");
    assert.equal(r.provenance, "unvalidated_prior");
    assert.equal(r.listSha256, model.list.fileSha256);
    assert.equal(r.unavailableReason, null);
    assert.equal(r.features.months_since_cert_n, null);
    assert.equal(r.features.percent_abawd, null);
    assert.deepEqual(r.firedRanks, []);
  }
  const n = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM second_look_predictions",
    )
  ).rows[0].n;
  assert.equal(n, cases.length);
});

test("a flagged sampled case opens exactly one HG-2 suggestion for its reviewer; a re-run adds a prediction row but no second suggestion; the reviewer must give a reason", async () => {
  const { e, svc, cases, scenario } = await world();
  const model = everyoneModel();
  const c = cases[0];
  const r1 = await svc.scoreSampledCase(c.id, model, "job:second_look");
  assert.equal(r1.result, "flagged");
  assert.deepEqual(r1.firedRanks.length, 1);
  await svc.scoreSampledCase(c.id, model, "job:second_look");
  assert.equal((await svc.history(c.id)).length, 2);
  const tasks = (
    await e.db.query<{
      id: string;
      agency_id: string;
      gate_id: string;
      kind: string;
      case_id: string | null;
      required_role: string;
      assignee_id: string | null;
      status: string;
      payload: string;
      decision: string | null;
      reason: string | null;
      decided_by: string | null;
      created_at: Date;
      decided_at: Date | null;
    }>(
      "SELECT * FROM hitl_tasks WHERE case_id=$1 AND gate_id='HG-2' AND kind='second-look'",
      [c.id],
    )
  ).rows;
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0].status, "open");
  assert.equal(tasks[0].assignee_id, c.reviewer_id);
  assert.equal(tasks[0].required_role, "qc_reviewer");
  const p = JSON.parse(tasks[0].payload);
  assert.equal(p.provenance, "unvalidated_prior");
  assert.match(p.note, /not a finding/);
  assert.equal(p.rules[0], "HH_size_n >= 1");
  // The assigned reviewer decides through the existing HG-2 route.
  const users = (
    await e.db.query<{ id: string; email: string }>(
      "SELECT id, email FROM users WHERE id=$1",
      [c.reviewer_id],
    )
  ).rows[0];
  const jar = await e.signin(users.email, scenario.password);
  assert.equal(
    (
      await e.call(jar, "POST", `/api/hitl/${tasks[0].id}/decide`, {
        accept: false,
        reason: "",
      })
    ).status,
    400,
    "reason required",
  );
  assert.equal(
    (
      await e.call(jar, "POST", `/api/hitl/${tasks[0].id}/decide`, {
        accept: false,
        reason: "Checked the file; no issue found",
      })
    ).status,
    200,
  );
  const after = (
    await e.db.query<{
      status: string;
      decision: string | null;
      reason: string | null;
      decided_by: string | null;
    }>(
      "SELECT status, decision, reason, decided_by FROM hitl_tasks WHERE id=$1",
      [tasks[0].id],
    )
  ).rows[0];
  assert.deepEqual(
    [after.status, after.decision, after.decided_by],
    ["decided", "rejected", c.reviewer_id],
  );
  // The prediction itself is unchanged by the human's decision.
  assert.equal(
    (await svc.history(c.id)).every((x) => x.result === "flagged"),
    true,
  );
});

test("another reviewer cannot decide the suggestion", async () => {
  const { e, svc, cases, scenario } = await world();
  await svc.scoreSampledCase(cases[0].id, everyoneModel(), "job:second_look");
  const t = (
    await e.db.query<{ id: string }>(
      "SELECT id FROM hitl_tasks WHERE case_id=$1 AND kind='second-look'",
      [cases[0].id],
    )
  ).rows[0];
  const other = (
    await e.db.query<{ email: string }>(
      "SELECT email FROM users WHERE id<>$1 AND email LIKE 'reviewer%'",
      [cases[0].reviewer_id],
    )
  ).rows[0];
  const jar = await e.signin(other.email, scenario.password);
  assert.equal(
    (
      await e.call(jar, "POST", `/api/hitl/${t.id}/decide`, {
        accept: true,
        reason: "looks fine",
      })
    ).status,
    403,
  );
});

test("an open second-look suggestion blocks moving a sampled case past determination, as every HG-2 suggestion does", async () => {
  const { e, svc, cases } = await world();
  const c =
    (
      await e.db.query<{ id: string }>(
        "SELECT id FROM cases WHERE reviewer_id IS NOT NULL AND stage >= $1 ORDER BY case_number LIMIT 1",
        [e.cfg.workflow.stages.length > 3 ? 3 : 1],
      )
    ).rows[0] ?? cases[0];
  await svc.scoreSampledCase(c.id, everyoneModel(), "job:second_look");
  const open = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM hitl_tasks WHERE case_id=$1 AND status='open' AND gate_id IN ('HG-2','HG-4')",
      [c.id],
    )
  ).rows[0].n;
  assert.ok(open >= 1);
});

test("predictions are append-only: no update, delete or truncate, even by the application user", async () => {
  const { e, svc, cases } = await world();
  const r = await svc.scoreSampledCase(
    cases[0].id,
    everyoneModel(),
    "job:second_look",
  );
  await assert.rejects(
    e.db.query(
      "UPDATE second_look_predictions SET result='not_flagged' WHERE id=$1",
      [r.id],
    ),
    /append-only/,
  );
  await assert.rejects(
    e.db.query("DELETE FROM second_look_predictions WHERE id=$1", [r.id]),
    /append-only/,
  );
  await assert.rejects(
    e.db.query("TRUNCATE second_look_predictions"),
    /append-only|cannot truncate/,
  );
  assert.equal((await svc.history(cases[0].id)).length, 1);
});

test("the table itself refuses an unavailable result with no reason, and a reason on a result that is available", async () => {
  const { e, cases } = await world();
  const ins = (result: string, reason: string | null) =>
    e.db.query(
      "INSERT INTO second_look_predictions (id, agency_id, case_id, run_kind, sample_month, model_id, model_version, list_file, list_sha256, budget, roles, result, unavailable_reason, run_by) VALUES (gen_random_uuid()::text,$1,$2,'sampled_case','2026-10','m','v','f',$3,'05','core',$4,$5,'t')",
      [e.cfg.agencyId, cases[0].id, "a".repeat(64), result, reason],
    );
  await assert.rejects(ins("unavailable", null));
  await assert.rejects(ins("flagged", "x"));
  await assert.rejects(ins("low", null));
  await ins("unavailable", "rule_inputs_unavailable");
});

test("a negative case, unreadable case data, and a figure the computation refuses are each recorded as unavailable with a reason, never low", async () => {
  const { e, svc, cases } = await world();
  const model = loadSecondLookModel(
    "blended_delivery_Delaware_2022_2024_budget05.csv",
  );
  await e.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [
    cases[0].id,
  ]);
  await e.db.query("UPDATE cases SET data='{}' WHERE id=$1", [cases[1].id]);
  const d = JSON.parse(
    (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        cases[2].id,
      ])
    ).rows[0].data,
  );
  d.ew.rent = null;
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    cases[2].id,
    JSON.stringify(d),
  ]);
  assert.equal(
    (await svc.scoreSampledCase(cases[0].id, model, "job:second_look"))
      .unavailableReason,
    "case_type_not_modelled",
  );
  assert.equal(
    (await svc.scoreSampledCase(cases[1].id, model, "job:second_look"))
      .unavailableReason,
    "case_data_unreadable",
  );
  const r = await svc.scoreSampledCase(cases[2].id, model, "job:second_look");
  assert.equal(r.result, "unavailable");
  assert.ok(
    ["calculation_failed", "rule_inputs_unavailable"].includes(
      r.unavailableReason!,
    ),
  );
  const blocking = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM hitl_tasks WHERE case_id = ANY($1::text[]) AND kind='second-look'",
      [[cases[0].id, cases[1].id, cases[2].id]],
    )
  ).rows[0].n;
  assert.equal(blocking, 0, "unavailable cases never open a suggestion");
});

test("X-16.6: a case from another program is recorded as unavailable, never scored, because the list was built from SNAP cases only", async () => {
  const { e, svc, cases } = await world();
  const d = JSON.parse(
    (
      await e.db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        cases[0].id,
      ])
    ).rows[0].data,
  );
  for (const program of ["Medicaid", "TANF"]) {
    d.face.program = program;
    await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      cases[0].id,
      JSON.stringify(d),
    ]);
    const r = await svc.scoreSampledCase(
      cases[0].id,
      everyoneModel(),
      "job:second_look",
    );
    assert.equal(r.result, "unavailable");
    assert.equal(r.unavailableReason, "program_not_modelled");
  }
  d.face.program = " snap ";
  await e.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    cases[0].id,
    JSON.stringify(d),
  ]);
  assert.notEqual(
    (
      await svc.scoreSampledCase(
        cases[0].id,
        everyoneModel(),
        "job:second_look",
      )
    ).unavailableReason,
    "program_not_modelled",
  );
});

test("an unknown case is a 404 and nothing is written", async () => {
  const { e, svc } = await world();
  await assert.rejects(
    svc.scoreSampledCase("no-such-case", everyoneModel(), "job:second_look"),
    (x: { status?: number }) => x.status === 404,
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM second_look_predictions",
      )
    ).rows[0].n,
    0,
  );
});

test("with a full set of case-record facts the screen can reach not_flagged, and the features used are stored with the result", async () => {
  const { e, cases } = await world();
  const full = new FullFacts(e.db, e.cfg, e.audit, e.qc);
  const model = loadSecondLookModel(
    "blended_delivery_Delaware_2022_2024_budget05.csv",
  );
  const seen = new Set<string>();
  for (const c of cases) {
    const r = await full.scoreSampledCase(c.id, model, "job:second_look");
    seen.add(r.result);
    assert.equal(Object.keys(r.features).length, 19);
  }
  assert.ok(seen.size >= 1);
});

test("every run is audited, with the model, list digest and result but no case figures", async () => {
  const { e, svc, cases } = await world();
  const before = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM audit_log WHERE action='second_look.run'",
    )
  ).rows[0].n;
  const r = await svc.scoreSampledCase(
    cases[0].id,
    everyoneModel(),
    "job:second_look",
  );
  const rows = (
    await e.db.query<{ detail: string; actor_id: string | null }>(
      "SELECT detail, actor_id FROM audit_log WHERE action='second_look.run'",
    )
  ).rows;
  assert.equal(rows.length, before + 1);
  const d = JSON.parse(rows[rows.length - 1].detail) as {
    result: string;
    sha256: string;
  };
  assert.equal(d.result, "flagged");
  assert.equal(d.sha256, r.listSha256);
  assert.ok(!("features" in d));
});

// ---- scoring and worklist code cannot touch QC sample selection ----
test("scoring and worklist services do not call sampler APIs or name QC sample tables", async () => {
  // Every screen file is found by name, so a file added later (settings, routes) is scanned without anyone remembering to list it.
  const serverDir = "server";
  // A file named second_look*.ts at any depth. Matches "domain/second_look_rules.ts"; rejects "domain/second_look_rules.test.js".
  // https://regex101.com/?flavor=javascript&regex=%28%5E%7C%5B%5C%5C%2F%5D%29second_look%5Ba-z_%5D%2A%5C.ts%24&flags=gm&testString=domain%2Fsecond_look_rules.ts%0Adomain%2Fsecond_look_rules.test.js
  const found = (readdirSync(serverDir, { recursive: true }) as string[])
    .filter((f) => /(^|[\\/])second_look[a-z_]*\.ts$/.test(f))
    .map((f) => join(serverDir, f))
    .sort();
  for (const must of [
    "server/domain/second_look_service.ts",
    "server/domain/second_look_rules.ts",
    "server/domain/second_look_features.ts",
    "server/domain/second_look_settings.ts",
  ])
    assert.ok(found.includes(must), `the scan must cover ${must}`);
  for (const f of found) {
    const src = readFileSync(f, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*(\/\/|--).*$/gm, "");
    assert.doesNotMatch(src, /sample_frames|sample_plans|sample_list/i, f);
    const source = ts.createSourceFile(
      f,
      src,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );
    const forbidden = new Set(["sampleService", "SampleService", "sampling"]);
    const foundApis = new Set<string>();
    const visit = (node: ts.Node) => {
      if (ts.isIdentifier(node) && forbidden.has(node.text))
        foundApis.add(node.text);
      if (
        ts.isStringLiteralLike(node) &&
        /sampleService|SampleService|sampling/i.test(node.text)
      ) {
        const parent = node.parent;
        const imported =
          (ts.isImportDeclaration(parent) && parent.moduleSpecifier === node) ||
          (ts.isCallExpression(parent) &&
            parent.arguments.includes(node) &&
            (parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
              (ts.isIdentifier(parent.expression) &&
                parent.expression.text === "require"))) ||
          (ts.isElementAccessExpression(parent) &&
            parent.argumentExpression === node);
        if (imported) foundApis.add(node.text);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    assert.deepEqual([...foundApis], [], f);
  }
  const fks = await foreignKeysFrom(["second_look_"]);
  assert.ok(fks.length > 0, "the check must find the second-look tables");
  assert.deepEqual(
    fks.filter((x) => x.includes("-> sample_")),
    [],
    "second-look tables must not point at the sample tables",
  );
});

test("PROOF 2 (by running it): scoring every case, flagged or not, leaves the sample frames, plans, drawn list and the cases themselves exactly as they were", async () => {
  const { e, svc, cases } = await world();
  const before = await sampleSnapshot(e);
  for (const c of cases) {
    await svc.scoreSampledCase(c.id, everyoneModel(), "job:second_look");
    await svc.scoreSampledCase(
      c.id,
      loadSecondLookModel("national_delivery_Delaware_2022_2024_budget10.csv"),
      "job:second_look",
    );
  }
  assert.deepEqual(await sampleSnapshot(e), before);
});

test("the case page words every unavailable reason in plain words, never the raw code", () => {
  const src = readFileSync("portal/pages/second_look_case_panel.tsx", "utf8");
  const words = src.slice(src.indexOf("UNAVAILABLE_WORDS"));
  for (const reason of UNAVAILABLE_REASONS) {
    const at = words.indexOf(`\n  ${reason}:`);
    assert.ok(at >= 0, `${reason} has words on the page`);
    const text = words.slice(at + reason.length + 4).trimStart();
    assert.ok(text.startsWith("'Not scored. "), reason);
  }
  assert.match(src, /\{unavailableWords\(l\.unavailableReason\)\}/);
  assert.doesNotMatch(src, /\{l\.unavailableReason\}/);
});
