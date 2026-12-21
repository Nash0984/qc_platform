// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the mapping registry: per-State separation, who may propose and decide, stale and rejected proposals, loading only under the approved mapping, and append-only storage.
 * @module iee_mappings.test
 * @see docs/IEE_ADAPTERS_DESIGN.md; HG-11; SOD-6
 * @remarks
 * Data handled: test-created accounts and mapping proposals only.
 * Access: tests pass explicit principals; no default accounts are loaded.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiEnv } from "./support.js";
import { MappingRegistry } from "../server/iee/field_mapping_approvals.js";
import { IeeExtractStore } from "../server/iee/saved_extracts.js";
import { mappingSchema, mapExtract } from "../server/iee/mapping.js";
import { readDelimited, readJsonLines } from "../server/iee/readers.js";
import { generate, CASE_COLUMNS, MEMBER_COLUMNS } from "./iee/composite.js";
import type { Principal } from "../server/policy/permissions.js";

const base = JSON.parse(
  readFileSync(
    new URL("../settings/iee/composite-test.json", import.meta.url),
    "utf8",
  ),
);
const forState = (state: string, v = 1) => ({
  ...base,
  id: `${state.toLowerCase()}-x`,
  version: v,
  state,
  testOnly: false,
});

async function world() {
  const e = await apiEnv();
  const mk = async (
    id: string,
    role: string,
    fresh = true,
  ): Promise<Principal> => {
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
      ...(fresh ? { mfaAt: new Date() } : {}),
    };
  };
  const admin = await mk("m-adm", "system_admin"),
    dir = await mk("m-dir", "qc_director"),
    dir2 = await mk("m-dir2", "qc_director"),
    stale = await mk("m-dir3", "qc_director", false),
    rev = await mk("m-rev", "qc_reviewer");
  const reg = new MappingRegistry(e.db, e.cfg, e.audit),
    store = new IeeExtractStore(e.db, e.cfg, e.audit);
  const approve = async (state: string, v = 1, who = dir) => {
    const { id } = await reg.propose(admin, {
      stateCode: state,
      mapping: forState(state, v),
      reason: "Mapping for the State extract layout",
    });
    await reg.decide(who, id, {
      approve: true,
      note: "Checked against the layout document",
    });
    return id;
  };
  return { e, admin, dir, dir2, stale, rev, reg, store, approve };
}

test("a State with no approved mapping has none; the registry never falls back to another State", async () => {
  const { reg, approve } = await world();
  assert.equal(await reg.active("PA"), null);
  await approve("DE");
  assert.equal((await reg.active("DE"))?.version, 1);
  assert.equal(await reg.active("PA"), null);
});

test("an approved mapping that no longer passes the mapping check is refused with what to do, not a raw parse error", async () => {
  const { e, reg, approve } = await world();
  await approve("DE");
  // A stored mapping from before a rule tightened. The table is append-only, so the test lifts that guard to stand in for a code change.
  await e.db.query("ALTER TABLE iee_mappings DISABLE TRIGGER USER");
  await e.db.query(
    "UPDATE iee_mappings SET mapping=$1 WHERE state_code='DE' AND status='active'",
    [JSON.stringify({ not: "a mapping" })],
  );
  await e.db.query("ALTER TABLE iee_mappings ENABLE TRIGGER USER");
  await assert.rejects(
    reg.active("DE"),
    (x: { code?: string; status?: number; message?: string }) =>
      x.code === "bad_mapping" &&
      x.status === 409 &&
      (x.message ?? "").includes(
        "version 1) no longer passes the mapping check",
      ) &&
      (x.message ?? "").includes("Propose a corrected mapping"),
  );
});

test("only an agency administrator proposes; only the QC director decides, with a fresh second factor, and never their own proposal", async () => {
  const { reg, admin, dir, dir2, stale, rev } = await world();
  await assert.rejects(
    reg.propose(dir, {
      stateCode: "PA",
      mapping: forState("PA"),
      reason: "Mapping for the PA layout",
    }),
    /no permission/,
  );
  await assert.rejects(
    reg.propose(rev, {
      stateCode: "PA",
      mapping: forState("PA"),
      reason: "Mapping for the PA layout",
    }),
    /no permission/,
  );
  const { id } = await reg.propose(admin, {
    stateCode: "PA",
    mapping: forState("PA"),
    reason: "Mapping for the PA layout",
  });
  await assert.rejects(
    reg.decide(admin, id, { approve: true, note: "I proposed this myself" }),
    /requires role/,
  );
  await assert.rejects(
    reg.decide(stale, id, { approve: true, note: "No fresh second factor" }),
    /confirmation/,
  );
  await assert.rejects(
    reg.decide(dir, id, { approve: true, note: "short" }),
    /at least 10/,
  );
  assert.deepEqual(
    await reg.decide(dir2, id, {
      approve: true,
      note: "Checked against the layout",
    }),
    { status: "active", version: 1 },
  );
  await assert.rejects(
    reg.decide(dir, id, { approve: true, note: "Already decided once" }),
    /already been decided/,
  );
});

test("a proposal must name the State it is for, in two letters, and match its own mapping", async () => {
  const { reg, admin } = await world();
  const r = (state: string, mapping: unknown) =>
    reg.propose(admin, {
      stateCode: state,
      mapping,
      reason: "Mapping for the State layout",
    });
  await assert.rejects(r("Pennsylvania", forState("PA")), /two-letter/);
  await assert.rejects(r("PA", forState("DE")), /different State/);
  await assert.rejects(r("PA", { id: "x" }), /does not match/);
});

test("a second approved mapping supersedes the first and a stale proposal is refused", async () => {
  const { reg, admin, dir, approve } = await world();
  await approve("MD", 1);
  const a = (
    await reg.propose(admin, {
      stateCode: "MD",
      mapping: forState("MD", 2),
      reason: "Second version of the layout",
    })
  ).id;
  const b = (
    await reg.propose(admin, {
      stateCode: "MD",
      mapping: forState("MD", 3),
      reason: "Another competing version",
    })
  ).id;
  assert.equal(
    (
      await reg.decide(dir, a, {
        approve: true,
        note: "Version two is correct",
      })
    ).version,
    2,
  );
  await assert.rejects(
    reg.decide(dir, b, { approve: true, note: "Should be refused as stale" }),
    /changed since/,
  );
  assert.equal((await reg.active("MD"))?.mapping.version, 2);
  const statuses = (await reg.list(dir, "MD")).map((c) => c.status).sort();
  assert.deepEqual(statuses, ["active", "proposed", "superseded"]);
});

test("a rejected or withdrawn proposal never becomes active, and only its proposer can withdraw it", async () => {
  const { reg, admin, dir, dir2 } = await world();
  const a = (
    await reg.propose(admin, {
      stateCode: "NJ",
      mapping: forState("NJ"),
      reason: "Mapping for the NJ layout",
    })
  ).id;
  await reg.decide(dir, a, { approve: false, note: "Unit of income is wrong" });
  assert.equal(await reg.active("NJ"), null);
  const b = (
    await reg.propose(admin, {
      stateCode: "NJ",
      mapping: forState("NJ", 2),
      reason: "Corrected NJ layout mapping",
    })
  ).id;
  await assert.rejects(reg.withdraw(dir2, b), /only the person who proposed/);
  await reg.withdraw(admin, b);
  assert.equal(await reg.active("NJ"), null);
});

test("an extract can only be loaded under the mapping approved for its State", async () => {
  const { e, dir, store, approve, reg, admin } = await world();
  const g = generate("reg", 4);
  const load = (m: unknown) => {
    const mp = mappingSchema.parse(m);
    const c = readDelimited(g.cases, { delimiter: "|", columns: CASE_COLUMNS }),
      mm = readJsonLines(g.members, { columns: MEMBER_COLUMNS });
    return {
      sourceLabel: "reg",
      mapping: mp,
      fileTexts: [g.cases, g.members],
      mapped: mapExtract(mp, { cases: c.rows, members: mm.rows }, "k"),
      readRejects: [],
    };
  };
  await assert.rejects(
    store.record(dir, load(forState("VA"))),
    /not the one approved/,
  );
  await approve("VA");
  assert.equal((await store.record(dir, load(forState("VA")))).nCases, 4);
  const changed = forState("VA");
  changed.case.householdSize = {
    ...changed.case.householdSize,
    col: "HH_SIZE ",
  };
  await assert.rejects(
    store.record(dir, load(changed)),
    /not the one approved/,
  );
  assert.ok(
    Number(
      (
        await e.db.query<{ n: number }>(
          "SELECT count(*)::int n FROM audit_log WHERE action='iee.mapping.approve'",
        )
      ).rows[0].n,
    ) >= 1,
  );
  void reg;
  void admin;
});

test("mapping rows are append-only and a test-only mapping cannot be proposed in production", async () => {
  const { e, reg, admin, approve } = await world();
  await approve("OH");
  for (const sql of [
    "UPDATE iee_mappings SET mapping='{}'",
    "DELETE FROM iee_mappings",
    "TRUNCATE iee_mappings",
  ])
    await assert.rejects(e.db.query(sql), /append-only/, sql);
  const prod = new MappingRegistry(
    e.db,
    { ...e.cfg, environment: "production" },
    e.audit,
  );
  await assert.rejects(
    prod.propose(admin, {
      stateCode: "COMPOSITE",
      mapping: base,
      reason: "Test mapping in production",
    }),
    /test-only/,
  );
  void reg;
});

test("a mapping whose money column does not declare dollars or cents is refused", async () => {
  const m = JSON.parse(
    JSON.stringify(
      mappingSchema.parse(
        JSON.parse(readFileSync("settings/iee/composite-test.json", "utf8")),
      ),
    ),
  );
  const k = Object.keys(m.case).find((x) => m.case[x].as === "cents")!;
  delete m.case[k].unit;
  assert.equal(mappingSchema.safeParse(m).success, false);
});
