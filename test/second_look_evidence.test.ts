// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that turning the Recheck flagged cases list on needs passing, stored evidence: none, failing, wrong-list, old, or self-prepared evidence is refused; turning it off needs none; the evidence table is append-only; uploaded labelled cases are checked field by field and only aggregates are stored.
 * @module second_look_evidence.test
 * @see docs/SECOND_LOOK_DESIGN.md (Labels, validation and promotion); HG-10; SOD-5
 * @remarks
 * Data handled: test-generated labelled cases and test users only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { apiEnv } from "./support.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import {
  parseLabelledCases,
  MAX_EVIDENCE_AGE_DAYS,
  warningSummary,
} from "../server/domain/second_look_evidence.js";
import {
  insertEvidence,
  syntheticCases,
} from "./second_look_evidence_fixture.js";
import type { Principal } from "../server/policy/permissions.js";

const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
const FILE10 = "blended_delivery_Delaware_2022_2024_budget10.csv";
const code = (c: string) => (x: { code?: string }) => x.code === c;

async function world() {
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
  const admin = await mk("adm-1", "system_admin"),
    director = await mk("dir-1", "qc_director"),
    admin2 = await mk("adm-2", "system_admin");
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit);
  const ev = (o = {}, by = admin.id, list = FILE) =>
    insertEvidence(e.db, agency, list, "core", by, o);
  const propose = (evidenceId?: string, enabled = true, list = FILE) =>
    settings.propose(admin, {
      enabled,
      listFile: list,
      roles: "core",
      reason: "Turn the screen on for the pilot",
      evidenceId,
    });
  return { e, agency, admin, admin2, director, settings, ev, propose, mk };
}

test("turning the screen on without evidence is refused; turning it off needs none", async () => {
  const { propose, settings, director, ev } = await world();
  await assert.rejects(() => propose(undefined), code("evidence_required"));
  await assert.rejects(() => propose("no-such-id"), code("not_found"));
  const off = await propose(undefined, false); // switching off is never held up by evidence
  assert.deepEqual(
    await settings.decide(director, off.id, {
      approve: true,
      note: "Switch off while we check",
    }),
    { status: "active", version: 1 },
  );
  const on = await propose(await ev());
  assert.equal(
    (
      await settings.decide(director, on.id, {
        approve: true,
        note: "Approved for the pilot",
      })
    ).version,
    2,
  );
});

test("evidence that fails a gate is refused at proposal, and every failing gate is named", async () => {
  const { propose, ev } = await world();
  await assert.rejects(
    async () => propose(await ev({ failAccuracy: true })),
    (x: { status?: number; code?: string; message?: string }) =>
      x.code === "evidence_failing" && x.message!.includes("accuracy"),
  );
  // A skewed group is reported to the approver and never blocks the proposal (Graham, 2026-10-16).
  assert.ok((await propose(await ev({ skewB: true }))).id);
});

test("evidence for another list, or older than the limit, cannot back a change", async () => {
  const { propose, ev } = await world();
  await assert.rejects(
    async () => propose(await ev({}, "adm-1", FILE10)),
    code("evidence_mismatch"),
  );
  const old = new Date(
    Date.now() - (MAX_EVIDENCE_AGE_DAYS + 1) * 86_400_000,
  ).toISOString();
  await assert.rejects(
    async () => propose(await ev({ preparedAt: old })),
    code("evidence_stale"),
  );
});

test("the director cannot approve evidence they prepared, even though a different person proposed", async () => {
  const { propose, settings, director, ev, admin } = await world();
  const { id } = await propose(await ev({}, director.id));
  await assert.rejects(
    () =>
      settings.decide(director, id, {
        approve: true,
        note: "Approving my own evidence",
      }),
    (x: { code: string; message: string; status: number }) =>
      x.status === 409 &&
      x.code === "evidence_failing" &&
      /separation|prepared/.test(x.message),
  );
  assert.equal(await settings.current(), null);
  const other = await ev({}, admin.id);
  const ok = await propose(other);
  assert.equal(
    (
      await settings.decide(director, ok.id, {
        approve: true,
        note: "Approved for the pilot",
      })
    ).status,
    "active",
  );
});

test("replacing a live list also needs a healthy record from production", async () => {
  const { propose, settings, director, ev } = await world();
  await settings.decide(director, (await propose(await ev())).id, {
    approve: true,
    note: "Approved for the pilot",
  });
  await assert.rejects(
    async () => propose(await ev({ health: null }, "adm-1", FILE)),
    (x: { status?: number; code?: string; message?: string }) =>
      x.code === "evidence_failing" && x.message!.includes("health"),
  );
  await assert.rejects(
    async () =>
      propose(await ev({ health: { labelled: 400, rollingPrecision: 0.2 } })),
    code("evidence_failing"),
  );
  assert.ok(
    (
      await propose(
        await ev({ health: { labelled: 400, rollingPrecision: 0.58 } }),
      )
    ).id,
  );
});

test("evidence rows cannot be changed, and a proposal cannot be repointed to other evidence", async () => {
  const { e, propose, ev } = await world();
  const id = await ev();
  const { id: pid } = await propose(id);
  for (const sql of [
    "UPDATE second_look_evidence SET n_cases = 1",
    "DELETE FROM second_look_evidence",
    "TRUNCATE second_look_evidence",
  ])
    await assert.rejects(() => e.db.query(sql), /append-only|cannot truncate/);
  const other = await ev();
  await assert.rejects(
    () =>
      e.db.query("UPDATE second_look_settings SET evidence_id=$1 WHERE id=$2", [
        other,
        pid,
      ]),
    /append-only/,
  );
});

test("labelled cases are checked field by field; a bad file is refused whole", () => {
  const good = syntheticCases({ perGroup: 2 });
  assert.equal(
    parseLabelledCases(JSON.parse(JSON.stringify(good))).length,
    good.length,
  );
  interface Bad {
    key: unknown;
    month: unknown;
    error: unknown;
    errorDollars: unknown;
    features: Record<string, unknown>;
    groups: Record<string, unknown>;
  }
  const clone = () => JSON.parse(JSON.stringify(good));
  const bads: ((c: Bad[]) => void)[] = [
    (c) => {
      c[0].month = "2024-13";
    },
    (c) => {
      c[0].error = "yes";
    },
    (c) => {
      c[1].key = c[0].key;
    },
    (c) => {
      c[0].errorDollars = -1;
    },
    (c) => {
      const i = c.findIndex((x) => !x.error);
      c[i].errorDollars = 5;
    },
    (c) => {
      delete c[0].features.HH_size_n;
    },
    (c) => {
      c[0].features.HH_size_n = { ok: true, value: "x" };
    },
    (c) => {
      c[0].groups = { g: 7 };
    },
  ];
  for (const f of bads) {
    const c = clone();
    f(c);
    assert.throws(() => parseLabelledCases(c), code("bad_cases"));
  }
  assert.throws(() => parseLabelledCases([]), code("bad_cases"));
  assert.throws(() => parseLabelledCases("x"), code("bad_cases"));
});

test("a group key named __proto__ or constructor stays plain data and changes no prototype", () => {
  const c = JSON.parse(JSON.stringify(syntheticCases({ perGroup: 1 }))) as {
    groups: Record<string, unknown>;
  }[];
  c[0].groups = JSON.parse('{"__proto__":"a","constructor":"b"}') as Record<
    string,
    unknown
  >;
  const g = parseLabelledCases(c)[0].groups!;
  assert.equal(Object.getPrototypeOf(g), Object.prototype);
  assert.equal(Object.getOwnPropertyDescriptor(g, "__proto__")?.value, "a");
  assert.equal(Object.getOwnPropertyDescriptor(g, "constructor")?.value, "b");
});

test("prepare scores the delivered list, keeps only aggregates, needs the attestation and the right person", async () => {
  const { e, settings, admin, director } = await world();
  const cases = syntheticCases({ perGroup: 40 });
  const base = {
    listFile: FILE,
    roles: "core",
    cases,
    groupName: "g",
    attestRandomSample: true,
  };
  await assert.rejects(
    () =>
      settings.evidence.prepare(admin, {
        ...base,
        attestRandomSample: false,
      }),
    code("attestation_required"),
  );
  await assert.rejects(
    () => settings.evidence.prepare(director, base),
    (x: { status?: number }) => x.status === 403,
  );
  await assert.rejects(
    () =>
      settings.evidence.prepare(admin, {
        ...base,
        listFile: "nope_budget05.csv",
      }),
    code("bad_list"),
  );
  const r = await settings.evidence.prepare(admin, base);
  assert.equal(r.pass, false, "a tiny file cannot pass the sample gate");
  assert.ok(r.gates.find((g) => g.id === "sample" && !g.pass));
  const stored = JSON.stringify(
    (
      await e.db.query<{
        id: string;
        agency_id: string;
        list_file: string;
        roles: string;
        cases_sha256: string;
        n_cases: number;
        group_name: string;
        policy: unknown;
        backtest: unknown;
        holdout: unknown;
        fairness: unknown;
        health: unknown;
        prepared_by: string;
        prepared_at: Date;
      }>("SELECT * FROM second_look_evidence WHERE id=$1", [r.id])
    ).rows[0],
  );
  assert.equal(stored.includes('"k0"'), false, "no case key is stored");
  assert.equal((await settings.evidence.list(admin)).length, 1);
  await assert.rejects(
    () => settings.evidence.list({ ...admin, id: "z", roles: ["qc_reviewer"] }),
    (x: { status?: number }) => x.status === 403,
  );
  const audit = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='second_look.evidence.prepare' AND outcome='success'",
    )
  ).rows;
  assert.equal(audit.length, 1);
});

test("the digest of the labelled cases does not depend on the row order or the host language, and matches the plain sort", async () => {
  const { e, settings, admin } = await world();
  // Keys that a locale order puts in another place than code unit order ("a1" before "B2").
  const cases = syntheticCases({ perGroup: 40 }).map((c, i) =>
    i < 4 ? { ...c, key: ["B2", "a1", "B1", "a2"][i] } : c,
  );
  const run = async (rows: typeof cases) => {
    const r = await settings.evidence.prepare(admin, {
      listFile: FILE,
      roles: "core",
      cases: rows,
      groupName: "g",
      attestRandomSample: true,
    });
    return (
      await e.db.query<{ cases_sha256: string }>(
        "SELECT cases_sha256 FROM second_look_evidence WHERE id=$1",
        [r.id],
      )
    ).rows[0].cases_sha256;
  };
  // The digest as the code had it before 2026-12-18: the rows as text, in the default `Array.sort` order.
  const expected = createHash("sha256")
    .update(
      JSON.stringify(
        cases.map((c) => [c.key, c.month, c.error, c.errorDollars]).sort(),
      ),
    )
    .digest("hex");
  assert.equal(await run(cases), expected);
  assert.equal(await run([...cases].reverse()), expected);
});

test("warningSummary: one line per kind of warning, however many inputs", () => {
  const inputs = [{ name: "a" }, { name: "b" }, { name: "c" }];
  assert.deepEqual(warningSummary({ nearPerfect: true, inputs }, 2), [
    "Check that these inputs were not filled in after the QC review: a, b, c.",
    "These cases already scored 2 other rule lists. Confirm with newer cases.",
  ]);
  assert.deepEqual(warningSummary({ nearPerfect: true, inputs: [] }, 0), [
    "The result is almost perfect. Check that no input was filled in after the QC review.",
  ]);
  assert.deepEqual(
    warningSummary({ nearPerfect: false, inputs: [{ name: "a" }] }, 1),
    [
      "Check that this input was not filled in after the QC review: a.",
      "These cases already scored 1 other rule list. Confirm with newer cases.",
    ],
  );
  assert.deepEqual(warningSummary({ nearPerfect: false, inputs: [] }, 0), []);
});

test("warningSummary: shows plain input names to reviewers", () => {
  assert.deepEqual(
    warningSummary(
      {
        nearPerfect: false,
        inputs: [{ name: "HH_size_n" }, { name: "earned_by_hh_size" }],
      },
      0,
    ),
    [
      "Check that these inputs were not filled in after the QC review: household size, earned income per person.",
    ],
  );
});
