// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies explicit policy installation, authorization, conflicts, replay safety and atomic auditing.
 * @module policy_package.test
 * @remarks Data handled: public delivered rules and disposable test accounts only.
 * Access: real application sessions, including MFA, in isolated databases.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { configureAgencyDatabase } from "../server/configure_agency.js";
import {
  checkRuleReplacement,
  deliveredPolicyPackage,
  installPolicyPackage,
} from "../server/domain/policy_package.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";
import { ruleKey } from "../server/rules/store.js";
import type { RuleRecord } from "../server/rules/types.js";

async function ownerWorld() {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
  });
  const actor = await createTestActor(e, {
    name: "Policy import owner",
    roles: ["system_admin"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, actor.email);
  const jar = await actor.signIn();
  return { e, actor, jar };
}

test("normal startup and metadata configuration do not install policy; explicit deployment installation is repeatable and audited", async () => {
  const e = await apiEnv();
  try {
    assert.equal(
      (await e.db.query("SELECT id FROM rule_records")).rows.length,
      0,
    );
    await configureAgencyDatabase(e.db, e.cfg, { installPolicy: true });
    const first = (await e.db.query("SELECT id FROM rule_records")).rows.length;
    assert.equal(first, deliveredPolicyPackage().rules.length);
    await configureAgencyDatabase(e.db, e.cfg, { installPolicy: true });
    assert.equal(
      (await e.db.query("SELECT id FROM rule_records")).rows.length,
      first,
    );
    assert.equal((await e.db.query("SELECT id FROM users")).rows.length, 0);
    assert.equal((await e.db.query("SELECT id FROM cases")).rows.length, 0);
    const entries = (
      await e.db.query<{ path: string; inserted: number }>(
        "SELECT detail::jsonb->>'path' AS path, (detail::jsonb->>'inserted')::int AS inserted FROM audit_log WHERE action='policy.package.import' ORDER BY seq",
      )
    ).rows;
    assert.deepEqual(
      entries.map((entry) => [entry.path, entry.inserted]),
      [
        ["deployment", first],
        ["deployment", 0],
      ],
    );
    assert.equal((await e.audit.verify()).ok, true);
  } finally {
    await e.app.close();
  }
});

test("only a signed-in owner with CSRF can import; malformed and stale package fingerprints do not write rules", async () => {
  const { e, jar } = await ownerWorld();
  try {
    const pkg = deliveredPolicyPackage();
    assert.equal((await e.call({}, "GET", "/api/policy-package")).status, 401);
    const admin = await createTestActor(e, {
      name: "Non-owner administrator",
      roles: ["system_admin"],
    });
    const other = await admin.signIn();
    assert.equal(
      (await e.call(other, "GET", "/api/policy-package")).status,
      403,
    );
    assert.equal(
      (
        await e.call(other, "POST", "/api/policy-package/import", {
          digest: pkg.digest,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await e.call(
          { cookie: jar.cookie },
          "POST",
          "/api/policy-package/import",
          { digest: pkg.digest },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await e.call(jar, "POST", "/api/policy-package/import", {
          digest: "not-a-digest",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await e.call(jar, "POST", "/api/policy-package/import", {
          digest: "0".repeat(64),
        })
      ).status,
      409,
    );
    assert.equal(
      (await e.db.query("SELECT id FROM rule_records")).rows.length,
      0,
    );
  } finally {
    await e.app.close();
  }
});

test("owner import activates source rules, refreshes QC calculations, and never overwrites agency changes", async () => {
  const { e, jar } = await ownerWorld();
  try {
    assert.equal((await e.call(jar, "GET", "/api/reference")).status, 409);
    const preview = await e.call(jar, "GET", "/api/policy-package");
    assert.equal(preview.status, 200);
    const body = preview.json as {
      digest: string;
      total: number;
      missing: number;
    };
    assert.equal(body.missing, body.total);
    const result = await e.call(jar, "POST", "/api/policy-package/import", {
      digest: body.digest,
    });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    assert.equal(e.qc.dispositionDays("2026-12"), 115);
    assert.equal((await e.call(jar, "GET", "/api/reference")).status, 200);
    assert.equal(
      (
        await e.call(jar, "POST", "/api/policy-package/import", {
          digest: body.digest,
        })
      ).status,
      200,
    );
    await e.db.query(
      "UPDATE rule_records SET record=jsonb_set(record,'{notes}',to_jsonb($1::text)) WHERE id=$2",
      ["Agency reviewed annotation", "qc.disposition_days"],
    );
    const blocked = await e.call(jar, "POST", "/api/policy-package/import", {
      digest: body.digest,
    });
    assert.equal(blocked.status, 409);
    assert.equal(
      (
        await e.db.query<{ note: string }>(
          "SELECT record->>'notes' AS note FROM rule_records WHERE id=$1",
          ["qc.disposition_days"],
        )
      ).rows[0].note,
      "Agency reviewed annotation",
    );
    assert.equal((await e.audit.verify()).ok, true);
  } finally {
    await e.app.close();
  }
});

test("a failed audit write rolls back the complete policy installation", async () => {
  const e = await apiEnv();
  try {
    const pkg = deliveredPolicyPackage();
    const audit = {
      appendInWithHash: () => Promise.reject(new Error("audit unavailable")),
    } as unknown as typeof e.audit;
    await assert.rejects(
      e.db.transaction((tx) =>
        installPolicyPackage(tx, audit, {}, pkg.digest, "deployment"),
      ),
      /audit unavailable/,
    );
    assert.equal(
      (await e.db.query("SELECT id FROM rule_records")).rows.length,
      0,
    );
    assert.equal(
      (await e.db.query("SELECT id FROM jurisdictions")).rows.length,
      0,
    );
  } finally {
    await e.app.close();
  }
});

test("the captured corpus package is owner-reviewed, audited, and excludes unresolved versions", async () => {
  const { e, jar } = await ownerWorld();
  try {
    const pkg = jawnarchPolicyPackage();
    assert.equal(
      (await e.call({}, "GET", "/api/captured-policy-package")).status,
      401,
    );
    const preview = await e.call(jar, "GET", "/api/captured-policy-package");
    assert.equal(preview.status, 200);
    assert.deepEqual(preview.json, {
      digest: pkg.digest,
      total: pkg.rules.length,
      missing: pkg.rules.length,
      conflicts: [],
      active: pkg.accounting.active,
      draft: pkg.accounting.draft,
      unresolved: pkg.accounting.unresolved.length,
      sourceVersionsResolved: pkg.accounting.resolvedSourceVersions,
      reusedEducationRules: pkg.accounting.reusedEducationRules,
    });

    const imported = await e.call(
      jar,
      "POST",
      "/api/captured-policy-package/import",
      { digest: pkg.digest },
    );
    assert.equal(imported.status, 200, JSON.stringify(imported.json));
    assert.deepEqual(
      (
        await e.db.query<{ status: string; count: number }>(
          "SELECT status,count(*)::int AS count FROM rule_records GROUP BY status ORDER BY status",
        )
      ).rows,
      [
        { status: "active", count: pkg.accounting.active },
        { status: "draft", count: pkg.accounting.draft },
      ],
    );
    assert.equal(
      (
        await e.db.query<{ source: string }>(
          "SELECT detail::jsonb->>'source' AS source FROM audit_log WHERE action='policy.package.import'",
        )
      ).rows[0].source,
      "captured_corpus",
    );
    assert.equal((await e.audit.verify()).ok, true);
  } finally {
    await e.app.close();
  }
});

test("replacing a named rule retires the old active version, loads the new one and records the old record in the audit log", async () => {
  const e = await apiEnv();
  try {
    const delivered = deliveredPolicyPackage();
    const id = "snap.cost_share.tiers";
    const current = delivered.rules.find((rule) => rule.id === id)!;
    const old = { ...current, effective: { from: "2027-10-01" } };
    // An installation made before the start date moved holds the open-ended 2027 version.
    await installOld(e, old);
    await assert.rejects(
      () => configureAgencyDatabase(e.db, e.cfg, { installPolicy: true }),
      /conflicts with agency rule dates/,
    );
    const before = await checkRuleReplacement(e.db, [id]);
    assert.deepEqual(before.retire, [ruleKey(old)]);
    assert.deepEqual(before.add, [ruleKey(current)]);

    await configureAgencyDatabase(e.db, e.cfg, {
      installPolicy: true,
      replaceRules: [id],
    });

    const stored = (
      await e.db.query<{ rule_key: string; status: string; inner: string }>(
        "SELECT rule_key,status,record->>'status' AS inner FROM rule_records WHERE id=$1 ORDER BY effective_from",
        [id],
      )
    ).rows;
    assert.deepEqual(stored, [
      { rule_key: ruleKey(old), status: "retired", inner: "retired" },
      { rule_key: ruleKey(current), status: "active", inner: "active" },
    ]);
    const entry = (
      await e.db.query<{ retired: unknown }>(
        "SELECT detail::jsonb->'retired' AS retired FROM audit_log WHERE action='policy.package.import' ORDER BY seq DESC LIMIT 1",
      )
    ).rows[0];
    assert.deepEqual(entry.retired, [{ key: ruleKey(old), record: old }]);
    assert.equal((await e.audit.verify()).ok, true);
    const again = await checkRuleReplacement(e.db, [id]);
    assert.deepEqual([again.retire, again.add], [[], []]);
  } finally {
    await e.app.close();
  }
});

test("replacing a rule that the package does not hold is refused and writes nothing", async () => {
  const e = await apiEnv();
  try {
    await assert.rejects(
      () =>
        configureAgencyDatabase(e.db, e.cfg, {
          installPolicy: true,
          replaceRules: ["snap.no_such_rule"],
        }),
      /snap\.no_such_rule/,
    );
    assert.equal(
      (await e.db.query("SELECT id FROM rule_records")).rows.length,
      0,
    );
  } finally {
    await e.app.close();
  }
});

/** Stores one rule the way an earlier install left it. */
async function installOld(
  e: Awaited<ReturnType<typeof apiEnv>>,
  rule: RuleRecord,
) {
  await e.db.query(
    `INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,record)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      ruleKey(rule),
      rule.id,
      rule.jurisdiction,
      rule.program,
      rule.kind,
      rule.status,
      rule.source.tier,
      rule.effective.from,
      JSON.stringify(rule),
    ],
  );
}

test("a stored jurisdiction that differs stops the import", async () => {
  const e = await apiEnv();
  try {
    const { id } = deliveredPolicyPackage().jurisdictions[0];
    await e.db.query(
      "INSERT INTO jurisdictions (id,name,type,parents) VALUES ($1,'Changed name','federal','{}') ON CONFLICT (id) DO UPDATE SET name='Changed name'",
      [id],
    );
    await assert.rejects(
      configureAgencyDatabase(e.db, e.cfg, { installPolicy: true }),
      { code: "policy_package_conflict" },
    );
  } finally {
    await e.app.close();
  }
});
test("replacing a rule leaves another jurisdiction's rule with the same id active", async () => {
  const e = await apiEnv();
  try {
    const id = "snap.cost_share.tiers";
    const rule = deliveredPolicyPackage().rules.find((r) => r.id === id)!;
    await installOld(e, { ...rule, jurisdiction: "DE" });
    assert.deepEqual((await checkRuleReplacement(e.db, [id])).retire, []);
  } finally {
    await e.app.close();
  }
});

test("a package whose records do not match its own digest is refused", async () => {
  const e = await apiEnv();
  const digest = "0".repeat(64);
  try {
    await assert.rejects(
      e.db.transaction((tx) =>
        installPolicyPackage(tx, e.audit, {}, digest, "deployment", {
          ...deliveredPolicyPackage(),
          digest,
        }),
      ),
      /fingerprint does not match its records/,
    );
  } finally {
    await e.app.close();
  }
});
