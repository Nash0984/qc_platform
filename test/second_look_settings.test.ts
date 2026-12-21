// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the governed extra check settings: off until approved, turned on only while the list's source has an open model source record, proposed by the administrator, approved by a director with a fresh second factor who did not propose it, versioned, refused when stale, append-only, and the gate every screen run passes through.
 * @module second_look_settings.test
 * @see docs/SECOND_LOOK_DESIGN.md; HG-10; SOD-5
 * @remarks
 * Data handled: test-created case records and users only; no real household data.
 * Access: none - runs in an in-memory test database with test principals standing in for the administrator, director and others.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { apiEnv } from "./support.js";
import { SecondLookService } from "../server/domain/second_look_service.js";
import { SecondLookSettingsService } from "../server/domain/second_look_settings.js";
import type { Principal } from "../server/policy/permissions.js";
import { insertEvidence } from "./second_look_evidence_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
const FILE10 = "blended_delivery_Delaware_2022_2024_budget10.csv";
const MONTH = "2026-09";
const status = (n: number) => (x: { status?: number }) => x.status === n;

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-08",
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
  const admin = await mk("adm-1", "system_admin"),
    director = await mk("dir-1", "qc_director"),
    director2 = await mk("dir-2", "qc_director");
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit),
    svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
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
  for (let i = 0; i < 6; i++)
    await e.db.query(
      "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, stage, reviewer_id, due_date, data) VALUES ($1,$2,$3,$4,$5,$6,$7,0,$8,$9,$10)",
      [
        randomUUID(),
        t.agency_id,
        `ST-${i}`,
        `ST${1000 + i}`,
        "Active",
        MONTH,
        t.office,
        t.reviewer_id,
        t.due_date,
        t.data,
      ],
    );
  const evidence = (
    listFile = FILE,
    roles: "core" | "core,buffer" = "core",
    o = {},
  ) => insertEvidence(e.db, agency, listFile, roles, admin.id, o);
  const activate = async (
    enabled: boolean,
    listFile = FILE,
    roles = "core",
  ) => {
    const evidenceId = enabled
      ? await evidence(listFile, roles as "core" | "core,buffer")
      : undefined;
    const { id } = await settings.propose(admin, {
      enabled,
      listFile,
      roles,
      reason: "Turn the screen on for the pilot",
      evidenceId,
    });
    return settings.decide(director, id, {
      approve: true,
      note: "Approved for the pilot",
    });
  };
  return {
    e,
    agency,
    admin,
    director,
    director2,
    settings,
    svc,
    activate,
    mk,
    evidence,
  };
}

test("with nothing approved the screen is off, and neither a person nor the job can run it", async () => {
  const { svc, settings, director } = await world();
  assert.equal(await settings.current(), null);
  await assert.rejects(
    () => svc.runAs(director, MONTH),
    (x: { status?: number; code?: string; message?: string }) =>
      x.status === 409 &&
      x.code === "second_look_off" &&
      x.message ===
        "SNAP QC review prioritization is off. Settings must be approved and enabled before it can run",
  );
  await assert.rejects(
    () => svc.runJob(MONTH, "job:second_look"),
    (x: { status?: number }) => x.status === 409,
  );
});

test("the administrator proposes, a different director approves with a reason, the change is versioned, and the run records the version", async () => {
  const { e, svc, settings, admin, director, director2, evidence } =
    await world();
  const { id } = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Turn the screen on for the pilot",
    evidenceId: await evidence(),
  });
  assert.equal(await settings.current(), null, "a proposal changes nothing");
  await assert.rejects(
    () =>
      settings.decide(admin, id, {
        approve: true,
        note: "Approving my own proposal",
      }),
    (x: { status?: number }) => x.status === 403,
    "not the administrator",
  );
  await assert.rejects(
    () => settings.decide(director, id, { approve: true, note: "short" }),
    status(400),
  );
  const done = await settings.decide(director2, id, {
    approve: true,
    note: "Approved for the pilot",
  });
  assert.deepEqual(done, { status: "active", version: 1 });
  const cur = (await settings.current())!;
  assert.equal(cur.version, 1);
  assert.equal(cur.enabled, true);
  assert.equal(cur.listFile, FILE);
  assert.deepEqual(cur.roles, ["core"]);
  const run = await svc.runAs(director, MONTH);
  assert.equal(run.listFile, FILE);
  assert.equal(run.nCases, 6);
  assert.equal(
    (
      await e.db.query<{ settings_version: number | null }>(
        "SELECT settings_version FROM second_look_runs WHERE id=$1",
        [run.id],
      )
    ).rows[0].settings_version,
    1,
  );
  const job = await svc.runJob(MONTH, "job:second_look");
  assert.equal(job.runBy, "job:second_look");
});

test("a second change supersedes the first; turning the screen off stops runs; the old row stays", async () => {
  const { e, svc, settings, activate, admin, director } = await world();
  await activate(true, FILE, "core");
  const v2 = await activate(true, FILE10, "core,buffer");
  assert.equal(v2.version, 2);
  const cur = (await settings.current())!;
  assert.equal(cur.listFile, FILE10);
  assert.deepEqual(cur.roles, ["core", "buffer"]);
  assert.equal((await svc.runAs(director, MONTH)).budget, "10");
  await activate(false, FILE10);
  await assert.rejects(
    () => svc.runAs(director, MONTH),
    (x: { code?: string }) => x.code === "second_look_off",
  );
  const rows = (
    await e.db.query<{ version: number | null; status: string }>(
      "SELECT version, status FROM second_look_settings ORDER BY version",
    )
  ).rows;
  assert.deepEqual(
    rows.map((r) => `${r.version}:${r.status}`),
    ["1:superseded", "2:superseded", "3:active"],
  );
  const l = await settings.list(admin);
  assert.equal(l.changes.length, 3);
  assert.equal(l.current!.version, 3);
});

test("a proposal is refused if the list is not a delivered list, the roles are odd, or the reason is thin; and only the administrator may propose", async () => {
  const { settings, admin, director, svc, evidence } = await world();
  const ok = {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Turn the screen on for the pilot",
    evidenceId: await evidence(),
  };
  await assert.rejects(
    () => settings.propose(admin, { ...ok, listFile: "nope_budget05.csv" }),
    status(400),
  );
  await assert.rejects(
    () => settings.propose(admin, { ...ok, listFile: "../MANIFEST.json" }),
    status(400),
  );
  await assert.rejects(
    () => settings.propose(admin, { ...ok, listFile: "x/../budget05.csv" }),
    status(400),
  );
  await assert.rejects(
    () => settings.propose(admin, { ...ok, roles: "buffer" }),
    status(400),
  );
  await assert.rejects(
    () => settings.propose(admin, { ...ok, reason: "because" }),
    status(400),
  );
  await assert.rejects(
    () => settings.propose(admin, { ...ok, enabled: "yes" as never }),
    status(400),
  );
  for (const p of [
    director,
    { ...admin, id: "x", roles: ["qc_supervisor"] },
    { ...admin, id: "y", roles: ["qc_reviewer"] },
  ])
    await assert.rejects(() => settings.propose(p, ok), status(403));
  await assert.rejects(
    () => svc.runAs({ ...admin, id: "z", roles: ["qc_supervisor"] }, MONTH),
    status(403),
  );
});

test("approval needs a director who is human, at AAL2, with a fresh second factor; a rejection is kept and changes nothing", async () => {
  const { e, settings, admin, director, evidence } = await world();
  const { id } = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    reason: "Turn the screen on for the pilot",
    evidenceId: await evidence(),
  });
  await assert.rejects(
    () =>
      settings.decide({ ...director, aal: 1 }, id, {
        approve: true,
        note: "Approved for the pilot",
      }),
    status(403),
  );
  await assert.rejects(
    () =>
      settings.decide(
        { ...director, mfaAt: new Date(Date.now() - 3_600_000) },
        id,
        { approve: true, note: "Approved for the pilot" },
      ),
    status(401),
  );
  await assert.rejects(
    () =>
      settings.decide({ ...director, roles: ["qc_supervisor"] }, id, {
        approve: true,
        note: "Approved for the pilot",
      }),
    status(403),
  );
  assert.deepEqual(
    await settings.decide(director, id, {
      approve: false,
      note: "Not until the back-test is done",
    }),
    { status: "rejected" },
  );
  assert.equal(await settings.current(), null);
  await assert.rejects(
    () =>
      settings.decide(director, id, {
        approve: true,
        note: "Approved for the pilot",
      }),
    status(409),
    "a decided change cannot be decided again",
  );
  assert.equal(
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int n FROM audit_log WHERE action LIKE 'second_look.settings.%' AND outcome='deny'",
      )
    ).rows[0].n,
    3,
    "refusals are on the audit trail",
  );
});

test("a change proposed against old settings is refused when the settings have moved; only the proposer may withdraw", async () => {
  const { settings, activate, admin, director, mk, evidence } = await world();
  const a = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    reason: "Turn the screen on for the pilot",
    evidenceId: await evidence(),
  });
  const b = await settings.propose(admin, {
    enabled: true,
    listFile: FILE10,
    reason: "Use the larger budget instead",
    evidenceId: await evidence(FILE10),
  });
  await settings.decide(director, a.id, {
    approve: true,
    note: "Approved for the pilot",
  });
  await assert.rejects(
    () =>
      settings.decide(director, b.id, {
        approve: true,
        note: "Approved for the pilot",
      }),
    (x: { code?: string }) => x.code === "stale",
  );
  const other = await mk("adm-2", "system_admin");
  await assert.rejects(() => settings.withdraw(other, b.id), status(403));
  await settings.withdraw(admin, b.id);
  await assert.rejects(() => settings.withdraw(admin, b.id), status(409));
  await activate(true, FILE10); // a fresh proposal from the current version goes through
  assert.equal((await settings.current())!.version, 2);
});

test("settings rows cannot be edited, deleted or truncated, and a decided change cannot be reopened", async () => {
  const { e, activate, settings, admin } = await world();
  await activate(true);
  const { id } = await settings.propose(admin, {
    enabled: false,
    listFile: FILE,
    reason: "Pause the screen for a month",
  });
  for (const sql of [
    "UPDATE second_look_settings SET enabled = NOT enabled",
    "UPDATE second_look_settings SET list_file='x_budget05.csv'",
    "UPDATE second_look_settings SET reason='a rewritten reason here'",
    "DELETE FROM second_look_settings",
    "TRUNCATE second_look_settings",
  ])
    await assert.rejects(() => e.db.query(sql), /append-only|cannot truncate/);
  await assert.rejects(
    () =>
      e.db.query(
        "UPDATE second_look_settings SET status='proposed' WHERE version=1",
      ),
    /append-only/,
  );
  await assert.rejects(
    () =>
      e.db
        .query(
          "UPDATE second_look_settings SET status='active', version=9 WHERE id=$1 AND 1=1",
          [id],
        )
        .then(() =>
          e.db.query(
            "UPDATE second_look_settings SET status='proposed' WHERE id=$1",
            [id],
          ),
        ),
    /append-only/,
  );
});

test("the audit entries record the settings and the people, not any case data", async () => {
  const { e, activate } = await world();
  await activate(true);
  const rows = (
    await e.db.query<{
      action: string;
      actor_id: string | null;
      detail: string;
    }>(
      "SELECT action, actor_id, detail FROM audit_log WHERE action LIKE 'second_look.settings.%' ORDER BY seq",
    )
  ).rows;
  assert.deepEqual(
    rows.map((r) => r.action),
    ["second_look.settings.propose", "second_look.settings.approve"],
  );
  assert.deepEqual(
    rows.map((r) => r.actor_id),
    ["adm-1", "dir-1"],
  );
  const d =
    typeof rows[1].detail === "string"
      ? JSON.parse(rows[1].detail)
      : rows[1].detail;
  assert.equal(d.version, 1);
  assert.equal(d.proposedBy, "adm-1");
  assert.equal(d.list, FILE);
});

test("concurrent approvals based on one version cannot activate two settings", async () => {
  const { e, admin, director, director2, settings } = await world();
  const propose = () =>
    settings.propose(admin, {
      enabled: false,
      listFile: FILE,
      roles: "core",
      reason: "Keep the extra check list off",
    });
  const [first, second] = await Promise.all([propose(), propose()]);
  const outcomes = await Promise.allSettled([
    settings.decide(director, first.id, {
      approve: true,
      note: "Approve the first off-state proposal",
    }),
    settings.decide(director2, second.id, {
      approve: true,
      note: "Approve the second off-state proposal",
    }),
  ]);
  assert.equal(outcomes.filter((x) => x.status === "fulfilled").length, 1);
  const rejected = outcomes.find((x) => x.status === "rejected");
  assert.ok(rejected?.status === "rejected");
  assert.equal((rejected.reason as { code?: string }).code, "stale");
  const active = await e.db.query<{ count: number; version: number }>(
    "SELECT count(*)::int AS count, max(version)::int AS version FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NULL",
    [e.cfg.agencyId],
  );
  assert.deepEqual(active.rows[0], { count: 1, version: 1 });
});

test("an emergency shutoff and competing approval leave one active disabled version", async () => {
  const { e, admin, director, director2, settings, activate, evidence } =
    await world();
  await activate(true);
  const proposal = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: "core",
    reason: "Continue the approved list with refreshed evidence",
    evidenceId: await evidence(),
  });
  const [approval, shutoff] = await Promise.allSettled([
    settings.decide(director, proposal.id, {
      approve: true,
      note: "Approve the refreshed evidence for the current list",
    }),
    settings.emergencyOff(
      director2,
      "Synthetic emergency requires the list to stop now",
    ),
  ]);
  assert.equal(
    shutoff.status,
    "fulfilled",
    "emergency shutoff must not lose to a version collision",
  );
  if (approval.status === "rejected")
    assert.equal((approval.reason as { code?: string }).code, "stale");
  const active = await e.db.query<{ count: number; enabled: boolean }>(
    "SELECT count(*)::int AS count, bool_or(enabled) AS enabled FROM second_look_settings WHERE agency_id=$1 AND status='active' AND element_code IS NULL",
    [e.cfg.agencyId],
  );
  assert.deepEqual(active.rows[0], { count: 1, enabled: false });
  const versions = (
    await e.db.query<{ version: number }>(
      "SELECT version FROM second_look_settings WHERE agency_id=$1 AND element_code IS NULL AND version IS NOT NULL",
      [e.cfg.agencyId],
    )
  ).rows.map((r) => r.version);
  assert.equal(new Set(versions).size, versions.length);
});

test("turning a list on needs an open record for its source in the model source register, at proposal and again at approval", async () => {
  const { e, admin, director, settings, evidence } = await world();
  const evidenceId = await evidence();
  const n = await e.db.query<{ n: number }>(
    "SELECT count(*)::int n FROM model_sources WHERE ended_at IS NULL",
  );
  assert.equal(n.rows[0].n, 1, "the fixture recorded the source");
  const propose = () =>
    settings.propose(admin, {
      enabled: true,
      listFile: FILE,
      roles: "core",
      reason: "Turn the screen on for the pilot",
      evidenceId,
    });
  const { id } = await propose();
  // The record is ended between proposal and approval, as ModelSourceService.end does.
  await e.db.query(
    "UPDATE model_sources SET ended_by=$1, ended_at=now() WHERE ended_at IS NULL",
    [admin.id],
  );
  const unrecorded = (x: { status?: number; code?: string }) =>
    x.status === 409 && x.code === "source_not_recorded";
  await assert.rejects(
    () =>
      settings.decide(director, id, {
        approve: true,
        note: "Approved for the pilot",
      }),
    unrecorded,
  );
  assert.equal(await settings.current(), null, "nothing was turned on");
  await assert.rejects(propose, unrecorded);
  // Turning the screen off needs no source record.
  const off = await settings.propose(admin, {
    enabled: false,
    listFile: FILE,
    reason: "Keep the screen off for now",
  });
  assert.equal(
    (
      await settings.decide(director, off.id, {
        approve: true,
        note: "Agreed, keep it off",
      })
    ).status,
    "active",
  );
});
