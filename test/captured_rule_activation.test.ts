// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests signed-in rule activation and captured-version accounting.
 * @module captured_rule_activation.test
 * @remarks
 * Data handled: public policy captures and isolated test accounts and case facts.
 * Access: test-only database and server-created sessions; no hosted records.
 */
import assert from "node:assert/strict";
import { test, after } from "node:test";
import { apiEnv, jsonObject, jsonString } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { jawnarchAllZ3Axioms } from "../server/rules/jawnarch_all_z3.js";
import { loadRuleRecords, ruleKey } from "../server/rules/store.js";
import { executeCapturedAxioms } from "../server/rules/captured_axioms.js";
import { stopSolver } from "../server/rules/solve.js";
import { readRuleFiles } from "../server/rules/store.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";
import { installRuleFixture } from "./rule_fixture.js";
import { jawnarchPolicyPackage } from "../server/rules/jawnarch_policy_package.js";
import {
  installPolicyPackage,
  validatedPolicyPackage,
} from "../server/domain/policy_package.js";
import { calculateProgramRules } from "../server/domain/case_eligibility.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { jawnarchCapturedAxioms } from "../server/rules/jawnarch_capture.js";

after(stopSolver);

const medicaidWorkRuleId = "fr_fed_medicaid_work_req_4001";
const medicaidExclusionRuleId = "fr_fed_medicaid_work_req_exemption_4001";

test("corrected federal sources activate through actual owner sign-in and preserve both source copies", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({ rule }) => rule),
      readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
    );
    const account = await createTestActor(e, {
      name: "Federal correction owner",
      roles: ["system_admin"],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, account.email);
    const owner = await account.signIn();
    await e.stepUp(account.email, owner);
    const federalCorrectionIds = new Set([
      medicaidWorkRuleId,
      medicaidExclusionRuleId,
      "fr_fed_snap_state_cost_sharing_hr1",
      "fr_fed_abawd_3month_limit",
      "fr_fed_snap_sua_internet_exclusion_10104",
      "snap.validation.state_benefit_cost_share",
    ]);
    const corrections = jawnarchPolicyPackage()
      .rules.filter(
        (rule) =>
          federalCorrectionIds.has(rule.id) &&
          /^(Replit Agent|Claude Code session)/.test(
            rule.source.verifiedBy ?? "",
          ),
      )
      .sort(
        (a, b) =>
          Number(b.kind === "computation") - Number(a.kind === "computation"),
      );
    assert.equal(corrections.length, 6);
    for (const correction of corrections) {
      const sources = jawnarchAllZ3Axioms().rules.filter(
        (source) =>
          source.proposal.available &&
          ruleKey(source.proposal.record) === ruleKey(correction),
      );
      assert.equal(sources.length, 2);
      for (const [index, source] of sources.entries()) {
        const result = await e.call(
          owner,
          "POST",
          `/api/rule-changes/captured/${source.captureId}/activate`,
          {
            reason:
              "Exercise explicitly selected federal correction through governed approval",
          },
        );
        assert.equal(result.status, 200, JSON.stringify(result.json));
        assert.equal(
          jsonObject(result.json).status,
          index === 0 ? "activated" : "already_active",
        );
      }
      const stored = (await loadRuleRecords(e.db)).find(
        (rule) => ruleKey(rule) === ruleKey(correction),
      );
      assert.ok(stored);
      assert.equal(stored.status, "active");
      assert.deepEqual(stored.origin, correction.origin);
    }
    const approved = await e.db.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM rule_changes WHERE status='approved'",
    );
    assert.equal(
      approved.rows[0].count,
      "6",
      "only isolated, signed-in test actions create human approval records",
    );
    assert.equal((await e.audit.verify()).ok, true);
    const answer = await e.call(owner, "POST", "/api/policy-chat/ask", {
      question:
        "Medicaid community engagement half-time education and monthly earnings",
      rulesInForceOn: "2027-01-01",
    });
    assert.equal(answer.status, 200, JSON.stringify(answer.json));
    const passages = (
      answer.json as { passages: { citation: string; text: string }[] }
    ).passages;
    assert.ok(
      passages.some((passage) => /1396a\(xx\)/i.test(passage.citation)),
    );
    assert.ok(!passages.some((passage) => /1396o-1/i.test(passage.citation)));

    const isolated = await apiEnv();
    try {
      const otherAgency = await createTestActor(isolated, {
        name: "Separate agency policy reviewer",
        roles: ["policy_staff"],
      });
      const otherSession = await otherAgency.signIn();
      const notShared = await isolated.call(
        otherSession,
        "POST",
        "/api/policy-chat/ask",
        {
          question:
            "Medicaid community engagement half-time education and monthly earnings",
          rulesInForceOn: "2027-01-01",
        },
      );
      assert.equal(notShared.status, 200, JSON.stringify(notShared.json));
      const otherPassages = (
        notShared.json as { passages: { id: string; citation: string }[] }
      ).passages;
      assert.ok(
        !otherPassages.some((passage) =>
          [medicaidWorkRuleId, medicaidExclusionRuleId].includes(passage.id),
        ),
        "a separately signed-in agency cannot retrieve the first agency’s installed correction",
      );
    } finally {
      await isolated.app.close();
    }
  } finally {
    await e.app.close();
  }
});

test("the installer refuses to replace previously installed uncorrected sources and leaves their bytes unchanged", async () => {
  const e = await apiEnv();
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({ rule }) => rule),
      readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
    );
    const pkg = jawnarchPolicyPackage();
    const federalCorrectionIds = new Set([
      medicaidWorkRuleId,
      medicaidExclusionRuleId,
      "fr_fed_snap_state_cost_sharing_hr1",
      "fr_fed_abawd_3month_limit",
      "fr_fed_snap_sua_internet_exclusion_10104",
      "snap.validation.state_benefit_cost_share",
    ]);
    const correctedSourceIds = new Set(
      pkg.rules
        .filter(
          (rule) =>
            federalCorrectionIds.has(rule.id) &&
            /^(Replit Agent|Claude Code session)/.test(
              rule.source.verifiedBy ?? "",
            ),
        )
        .flatMap((rule) => [rule.id, "fr_fed_snap_work_verification_hr1"]),
    );
    const originals = jawnarchCapturedAxioms().rules.flatMap((source) =>
      source.proposal.available && correctedSourceIds.has(source.ruleId!)
        ? [source.proposal.record]
        : [],
    );
    assert.equal(originals.length, 6);
    const prior = validatedPolicyPackage(originals, readJurisdictionFile());
    const installed = await e.db.transaction((tx) =>
      installPolicyPackage(tx, e.audit, {}, prior.digest, "deployment", prior),
    );
    installed.notify();
    const before = JSON.stringify(await loadRuleRecords(e.db));
    await assert.rejects(
      e.db.transaction((tx) =>
        installPolicyPackage(tx, e.audit, {}, pkg.digest, "deployment", pkg),
      ),
      (error) =>
        error instanceof Error &&
        "code" in error &&
        error.code === "policy_package_conflict",
    );
    assert.equal(JSON.stringify(await loadRuleRecords(e.db)), before);
    assert.equal((await e.audit.verify()).ok, true);
  } finally {
    await e.app.close();
  }
});

test("the explicit installer persists every compilable version, activates unopposed rules, and preserves conflicts as drafts", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({ rule }) => rule),
      readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
    );
    const existingRulesBeforeImport = await loadRuleRecords(e.db);
    const ownerAccount = await createTestActor(e, {
      name: "Captured policy owner",
      roles: ["system_admin"],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerAccount.email);
    const owner = await ownerAccount.signIn();
    await e.stepUp(ownerAccount.email, owner);
    const rules = jawnarchAllZ3Axioms().rules;
    const ready = rules.filter((rule) => rule.proposal.available);
    const readyRecords = [
      ...new Map(
        ready.flatMap((source) =>
          source.proposal.available
            ? [
                [
                  ruleKey(source.proposal.record),
                  source.proposal.record,
                ] as const,
              ]
            : [],
        ),
      ).values(),
    ];
    const blocked = rules.filter((rule) => !rule.proposal.available);
    const pkg = jawnarchPolicyPackage();
    assert.equal(ready.length + blocked.length, rules.length);
    assert.ok(new Set(ready.map((rule) => rule.canonicalProgram)).size > 3);
    assert.ok(
      new Set(ready.map((rule) => rule.canonicalJurisdiction)).size > 10,
    );
    // A confirmed sign-in lasts 5 minutes and the loops below can take longer on a slow machine, so the owner confirms again on the way.
    let activations = 0;
    const activate = async (captureId: string) => {
      if (++activations % 50 === 0)
        assert.equal(await e.stepUp(ownerAccount.email, owner), 200);
      return e.call(
        owner,
        "POST",
        `/api/rule-changes/captured/${captureId}/activate`,
        {
          reason:
            "Owner approved incorporation of all captured program and jurisdiction rules",
        },
      );
    };
    const previouslySupported = pkg.rules.filter((rule) => {
      const sourceRecord = rule.origin?.sourceRecordJson;
      return (
        !sourceRecord ||
        !/^ccdf_[a-z]{2}$/i.test(
          jsonString(jsonObject(JSON.parse(sourceRecord)).programCode ?? ""),
        )
      );
    });
    const previouslySupportedCaptured = previouslySupported.filter(
      (rule) => rule.origin?.sourceRecordJson,
    );
    const priorPackage = validatedPolicyPackage(
      previouslySupported,
      readJurisdictionFile(),
    );
    const prior = await e.db.transaction((tx) =>
      installPolicyPackage(
        tx,
        e.audit,
        {},
        priorPackage.digest,
        "deployment",
        priorPackage,
      ),
    );
    prior.notify();
    assert.equal(prior.inserted, previouslySupportedCaptured.length);
    const first = await e.db.transaction((tx) =>
      installPolicyPackage(tx, e.audit, {}, pkg.digest, "deployment", pkg),
    );
    first.notify();
    assert.equal(
      first.inserted,
      readyRecords.length - previouslySupportedCaptured.length,
    );
    assert.ok(
      first.inserted > 0,
      "format normalization adds real source records",
    );
    await e.qc.reload(e.db);
    const allInstalled = await loadRuleRecords(e.db);
    const installed = allInstalled.filter(
      (rule) => rule.origin?.repository === "Nash0984/jawnarch",
    );
    const installedCaptured = installed.filter(
      (rule) => rule.origin?.sourceId !== "seedEducationCreditConfig",
    );
    const installedEducationCredits = installed.filter(
      (rule) => rule.origin?.sourceId === "seedEducationCreditConfig",
    );
    assert.equal(installedCaptured.length, readyRecords.length);
    assert.equal(installedEducationCredits.length, 16);
    const installedByKey = new Map(
      allInstalled.map((rule) => [ruleKey(rule), rule]),
    );
    for (const existing of existingRulesBeforeImport) {
      assert.deepEqual(
        installedByKey.get(ruleKey(existing)),
        existing,
        `package installation preserves pre-existing rule ${ruleKey(existing)}`,
      );
    }
    assert.deepEqual(
      new Set(installedCaptured.map((rule) => rule.origin!.versionSha256)),
      new Set(readyRecords.map((rule) => rule.origin!.versionSha256)),
    );
    assert.equal(
      installed.filter((rule) => rule.status === "active").length,
      pkg.accounting.active,
    );
    assert.equal(
      installed.filter((rule) => rule.status === "draft").length,
      pkg.accounting.draft,
    );
    assert.ok(pkg.accounting.active > 0 && pkg.accounting.draft > 0);
    const again = await e.db.transaction((tx) =>
      installPolicyPackage(tx, e.audit, {}, pkg.digest, "deployment", pkg),
    );
    again.notify();
    assert.equal(again.inserted, 0);
    for (const rule of ready) {
      const repeated = await activate(rule.captureId);
      const stored = installed.find(
        (record) =>
          rule.proposal.available &&
          ruleKey(record) === ruleKey(rule.proposal.record),
      )!;
      if (stored.status === "active") {
        assert.equal(
          repeated.status,
          200,
          `${rule.sourceKey}: ${JSON.stringify(repeated.json)}`,
        );
        assert.equal(jsonObject(repeated.json).status, "already_active");
      } else {
        assert.equal(repeated.status, 409, rule.sourceKey);
        assert.equal(
          jsonObject(repeated.json).error,
          "installed_version_differs",
        );
      }
    }
    for (const rule of blocked) {
      const result = await activate(rule.captureId);
      assert.equal(result.status, 422, rule.sourceKey);
      assert.equal(jsonObject(result.json).error, "source_incomplete");
      if (!rule.proposal.available)
        assert.equal(jsonObject(result.json).message, rule.proposal.reason);
    }
    const durable = await e.db.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM rule_changes",
    );
    assert.equal(
      Number(durable.rows[0].count),
      0,
      "explicit operator installation must not fabricate human proposal approvals",
    );
    assert.equal((await e.audit.verify()).ok, true);
    const execution = await executeCapturedAxioms({
      rules: installed,
      program: "TANF",
      scope: { jurisdiction: "WA", rulesInForceOn: "2026-10-01" },
      timeoutMs: 2000,
      factsFor: () => ({
        facts: { workFirstCountableMonths: 60 },
        units: { workFirstCountableMonths: "countable TANF months" },
      }),
    });
    assert.ok(
      execution.checks.some(
        (check) =>
          check.status === "verified" &&
          check.result === true &&
          check.proof?.scriptSha256,
      ),
    );
    assert.ok(execution.checks.every((check) => check.program === "TANF"));
    const childCare = await calculateProgramRules(
      {
        rules: new RuleSet(await loadRuleRecords(e.db)),
        scope: { jurisdiction: "AZ", rulesInForceOn: "2026-10-01" },
        solverTimeoutMs: 2000,
      },
      "CCDF",
      {
        monthlyGrossIncome: { value: 10000, unit: "cents per month" },
        federalPovertyLevel: { value: 10000, unit: "cents per month" },
      },
    );
    const importedCheck = childCare.result.sourceAxioms.find(
      (check) => check.ruleId === "fr_az_ccdf_100fpl",
    );
    assert.equal(importedCheck?.status, "verified");
    assert.equal(importedCheck?.result, true);
    assert.ok(importedCheck?.proof?.scriptSha256);
    const storedChildCare = installed.find(
      (rule) => rule.id === importedCheck.ruleId,
    )!;
    assert.equal(
      importedCheck.source.versionSha256,
      storedChildCare.origin!.versionSha256,
    );
    assert.equal(
      jsonObject(JSON.parse(storedChildCare.origin!.sourceRecordJson!))
        .programCode,
      "ccdf_az",
    );
    const reloadedRules = new RuleSet(await loadRuleRecords(e.db));
    const newlySupported = installedCaptured.filter((rule) =>
      /^ccdf_[a-z]{2}$/i.test(
        jsonString(
          jsonObject(JSON.parse(rule.origin!.sourceRecordJson!)).programCode ??
            "",
        ),
      ),
    );
    assert.equal(newlySupported.length, first.inserted);
    for (const rule of newlySupported) {
      const original = jsonObject(JSON.parse(rule.origin!.sourceRecordJson!));
      const expression =
        /^\(assert \(<= \(\* 100 monthlyGrossIncome\) \(\* ([0-9]+) (federalPovertyLevel|stateMedianIncome)\)\)\)$/.exec(
          jsonString(original.z3Logic),
        );
      assert.ok(
        expression,
        `${rule.id}: check the original expression before constructing its boundary case`,
      );
      const ceiling = Number(expression[1]) * 100;
      for (const delta of [0, 1]) {
        const reviewed = await calculateProgramRules(
          {
            rules: reloadedRules,
            scope: {
              jurisdiction: rule.jurisdiction,
              rulesInForceOn: rule.effective.from,
            },
            solverTimeoutMs: 2000,
          },
          "CCDF",
          {
            monthlyGrossIncome: {
              value: ceiling + delta,
              unit: "cents per month",
            },
            [expression[2]]: { value: 10000, unit: "cents per month" },
          },
        );
        const check = reviewed.result.sourceAxioms.find(
          (check) => check.ruleId === rule.id,
        );
        assert.equal(check?.status, "verified", rule.id);
        assert.equal(check?.result, delta === 0, rule.id);
        assert.ok(check?.proof?.scriptSha256, rule.id);
        assert.equal(check.source.versionSha256, rule.origin!.versionSha256);
        assert.equal(
          reviewed.result.elig,
          undefined,
          "an imported predicate is not a final eligibility decision",
        );
      }
    }
  } finally {
    await e.app.close();
  }
});

test("a failed audit write rolls back every captured record", async () => {
  const e = await apiEnv();
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({ rule }) => rule),
      readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
    );
    const pkg = jawnarchPolicyPackage();
    const audit = {
      appendInWithHash: () => Promise.reject(new Error("audit unavailable")),
    } as unknown as typeof e.audit;
    await assert.rejects(
      e.db.transaction((tx) =>
        installPolicyPackage(tx, audit, {}, pkg.digest, "deployment", pkg),
      ),
      /audit unavailable/,
    );
    const imported = (await loadRuleRecords(e.db)).filter(
      (rule) => rule.origin?.repository === "Nash0984/jawnarch",
    );
    assert.equal(
      imported.filter(
        (rule) => rule.origin?.sourceId !== "seedEducationCreditConfig",
      ).length,
      0,
    );
    assert.equal(
      imported.filter(
        (rule) => rule.origin?.sourceId === "seedEducationCreditConfig",
      ).length,
      16,
    );
  } finally {
    await e.app.close();
  }
});

test("activation rejects ordinary staff and unconfigured solo authority before creating proposals", async () => {
  const e = await apiEnv((cfg) => {
    cfg.softwareOwnership.soloApproval = false;
  });
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({ rule }) => rule),
      readJurisdictionFile().map((jurisdiction) => jurisdiction.id),
    );
    const account = await createTestActor(e, {
      name: "Policy staff",
      roles: ["policy_staff"],
    });
    const jar = await account.signIn();
    const rule = jawnarchAllZ3Axioms().rules.find(
      (rule) => rule.proposal.available,
    )!;
    const path = `/api/rule-changes/captured/${rule.captureId}/activate`;
    assert.equal(
      (
        await e.call(jar, "POST", path, {
          reason: "Staff cannot self-activate",
        })
      ).status,
      403,
    );
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, account.email);
    const owner = await account.signIn();
    assert.equal(
      (
        await e.call(owner, "POST", path, {
          reason: "Solo approval is not enabled",
        })
      ).status,
      403,
    );
    const count = await e.db.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM rule_changes",
    );
    assert.equal(count.rows[0].count, "0");
  } finally {
    await e.app.close();
  }
});
