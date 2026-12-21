// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the recompute of every loaded case: every case gets a result, runs are append-only and a rerun adds a new run, the agency figure is only compared and never feeds the recompute, and only the QC director may run it.
 * @module iee_recompute.test
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: deterministic test households and test users only.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiEnv } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { IeeExtractStore } from "../server/iee/saved_extracts.js";
import { IeeRecompute } from "../server/iee/recompute.js";
import { mappingSchema } from "../server/iee/mapping.js";
import { prepareLoad } from "../server/iee/load_extract.js";
import { generate } from "./iee/composite.js";
import type { Principal } from "../server/policy/permissions.js";

const base = JSON.parse(
  readFileSync(
    new URL("../settings/iee/composite-test.json", import.meta.url),
    "utf8",
  ),
);
const KEY = "22".repeat(32);

async function world() {
  const e = await apiEnv();
  await installRuleFixture(
    e,
    readRuleFiles().map(({ rule }) => rule),
    ["DE"],
  );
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
  const dir = await mk("r-dir", "qc_director"),
    rev = await mk("r-rev", "qc_reviewer"),
    admin = await mk("r-adm", "system_admin");
  const store = new IeeExtractStore(e.db, e.cfg, e.audit),
    rc = new IeeRecompute(e.db, e.cfg, e.audit);
  const load = async (label: string, cases: string, members: string) =>
    store.record(
      dir,
      prepareLoad(
        mappingSchema.parse({ ...base, testOnly: true }),
        { cases, members },
        label,
        KEY,
      ),
    );
  return { e, dir, rev, admin, store, rc, load };
}

test("every loaded case gets a result, and a rerun adds a new run without touching the old one", async () => {
  const { e, dir, rc, load } = await world();
  const g = generate("rc1", 30);
  const x = await load("rc1", g.cases, g.members);
  const run = await rc.start(dir, x.id, "DE", "2026-10");
  assert.equal(run.nCases, 30);
  assert.equal(run.done, 30);
  assert.equal(run.complete, true);
  assert.equal(
    Object.values(run.counts).reduce((a, b) => a + b, 0),
    30,
    "no case is left without a status",
  );
  assert.equal(
    run.counts.error ?? 0,
    0,
    `no case may fail to compute: ${JSON.stringify(run.counts)}`,
  );
  const again = await rc.start(dir, x.id, "DE", "2026-10");
  assert.notEqual(again.id, run.id);
  assert.equal((await rc.runs(dir, x.id)).length, 2);
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM iee_recompute_results WHERE run_id=$1",
        [run.id],
      )
    ).rows[0].n,
    30,
  );
  await assert.rejects(
    () => e.db.query("UPDATE iee_recompute_results SET status=$1", ["match"]),
    /append-only/,
  );
  await assert.rejects(
    () => e.db.query("DELETE FROM iee_recompute_runs"),
    /append-only/,
  );
});

test("resuming a finished run adds nothing", async () => {
  const { e, dir, rc, load } = await world();
  const g = generate("rc2", 12);
  const x = await load("rc2", g.cases, g.members);
  const run = await rc.start(dir, x.id, "DE", "2026-10");
  await rc.resume(dir, run.id);
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM iee_recompute_results WHERE run_id=$1",
        [run.id],
      )
    ).rows[0].n,
    12,
  );
});

test("two resumes of one run at the same time save each case once and neither fails", async () => {
  const { e, dir, rc, load } = await world();
  const g = generate("rc2b", 12);
  const x = await load("rc2b", g.cases, g.members);
  const done = await rc.start(dir, x.id, "DE", "2026-10");
  // A second run over the same extract that nothing has resumed yet, so both calls below read the same cases.
  const fresh = "resume-race-run";
  await e.db.query(
    "INSERT INTO iee_recompute_runs (id, agency_id, extract_id, state_code, sample_month, n_cases, run_by) SELECT $1, agency_id, extract_id, state_code, sample_month, n_cases, run_by FROM iee_recompute_runs WHERE id=$2",
    [fresh, done.id],
  );
  await Promise.all([rc.resume(dir, fresh), rc.resume(dir, fresh)]);
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM iee_recompute_results WHERE run_id=$1",
        [fresh],
      )
    ).rows[0].n,
    12,
  );
});

test("the agency figure is only compared: changing it changes the difference, never the recompute", async () => {
  const { e, dir, rc, load } = await world();
  const g = generate("rc3", 15);
  const lines = g.cases.split("\n");
  const bumped = lines
    .map((l, i) => {
      if (i === 0 || !l) return l;
      const f = l.split("|");
      f[11] = "123.45";
      return f.join("|");
    })
    .join("\n");
  const a = await rc.start(
    dir,
    (await load("rc3a", g.cases, g.members)).id,
    "DE",
    "2026-10",
  );
  const b = await rc.start(
    dir,
    (await load("rc3b", bumped, g.members)).id,
    "DE",
    "2026-10",
  );
  const rows = async (id: string) =>
    (
      await e.db.query<{
        case_key: string;
        recomputed_cents: number | null;
        status: string;
      }>(
        "SELECT case_key, recomputed_cents, status FROM iee_recompute_results WHERE run_id=$1 ORDER BY case_key",
        [id],
      )
    ).rows;
  assert.deepEqual(
    (await rows(a.id)).map((r) => [r.case_key, r.recomputed_cents]),
    (await rows(b.id)).map((r) => [r.case_key, r.recomputed_cents]),
  );
});

test("only the QC director runs a recompute; the reviewer and administrator are refused and audited, and inputs are checked", async () => {
  const { e, dir, rev, admin, rc, load } = await world();
  const g = generate("rc4", 3);
  const x = await load("rc4", g.cases, g.members);
  await assert.rejects(rc.start(rev, x.id, "DE", "2026-10"), /no permission/);
  await assert.rejects(rc.start(admin, x.id, "DE", "2026-10"), /no permission/);
  await assert.rejects(
    rc.start(dir, x.id, "Delaware", "2026-10"),
    /two-letter/,
  );
  await assert.rejects(rc.start(dir, x.id, "DE", "2026-13"), /YYYY-MM/);
  await assert.rejects(
    rc.start(dir, "nope", "DE", "2026-10"),
    /No such extract/,
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM audit_log WHERE action='iee.recompute' AND outcome='deny'",
      )
    ).rows[0].n,
    2,
  );
  await assert.rejects(rc.runs(admin, x.id), /no permission/);
});

test("with no rules in force for the State and month the run is refused loudly: nothing computed, no run recorded, refusal audited", async () => {
  const { e, dir, rc, load } = await world();
  const g = generate("rc5", 3);
  const x = await load("rc5", g.cases, g.members);
  await assert.rejects(
    rc.start(dir, x.id, "DE", "2001-01"),
    (er: { code: string; message: string; status: number }) =>
      er.code === "no_rules_in_force" &&
      er.status === 409 &&
      er.message.includes("federal benefit rules"),
  );
  await assert.rejects(
    rc.start(dir, x.id, "ZZ", "2026-10"),
    (er: { code: string; message: string }) =>
      er.code === "no_rules_in_force" && er.message.includes("ZZ State rules"),
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM iee_recompute_runs",
      )
    ).rows[0].n,
    0,
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM audit_log WHERE action='iee.recompute.start' AND outcome='deny'",
      )
    ).rows[0].n,
    2,
  );
});
