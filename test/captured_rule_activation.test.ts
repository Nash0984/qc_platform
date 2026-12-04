// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests signed-in rule activation and captured-version accounting.
 * @module captured_rule_activation.test
 * @remarks
 * Data handled: public policy captures and isolated test accounts and case facts.
 * Access: test-only database and server-created sessions; no hosted records.
 */
import assert from 'node:assert/strict';
import {test, after} from 'node:test';
import {apiEnv, jsonObject, jsonString} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {jawnarchAllZ3Axioms} from '../server/rules/jawnarch_all_z3.js';
import {loadRuleRecords} from '../server/rules/store.js';
import {executeCapturedAxioms} from '../server/rules/captured_axioms.js';
import {stopSolver} from '../server/rules/solve.js';
import {readRuleFiles} from '../server/rules/store.js';
import {readJurisdictionFile} from '../server/rules/jurisdictions.js';
import {installRuleFixture} from './rule_fixture.js';
import {jawnarchPolicyPackage} from '../server/rules/jawnarch_policy_package.js';
import {
  installPolicyPackage,
  validatedPolicyPackage,
} from '../server/domain/policy_package.js';
import {calculateProgramRules} from '../server/domain/case_eligibility.js';
import {RuleSet} from '../server/rules/ruleset.js';

after(stopSolver);

test('the explicit installer persists every compilable version, activates unopposed rules, and preserves conflicts as drafts', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({rule}) => rule),
      readJurisdictionFile().map(jurisdiction => jurisdiction.id),
    );
    const nativeBefore = (await loadRuleRecords(e.db))
      .filter(rule => rule.origin?.sourceId !== 'seedEducationCreditConfig')
      .map(rule => JSON.stringify(rule))
      .sort();
    const ownerAccount = await createTestActor(e, {
      name: 'Captured policy owner',
      roles: ['system_admin'],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerAccount.email);
    const owner = await ownerAccount.signIn();
    await e.stepUp(ownerAccount.email, owner);
    const rules = jawnarchAllZ3Axioms().rules;
    const ready = rules.filter(rule => rule.proposal.available);
    const blocked = rules.filter(rule => !rule.proposal.available);
    const pkg = jawnarchPolicyPackage();
    assert.equal(ready.length + blocked.length, rules.length);
    assert.ok(new Set(ready.map(rule => rule.canonicalProgram)).size > 3);
    assert.ok(new Set(ready.map(rule => rule.canonicalJurisdiction)).size > 10);
    const activate = (captureId: string) =>
      e.call(
        owner,
        'POST',
        `/api/rule-changes/captured/${captureId}/activate`,
        {
          reason:
            'Owner approved incorporation of all captured program and jurisdiction rules',
        },
      );
    const previouslySupported = pkg.rules.filter(rule => {
      const sourceRecord = rule.origin?.sourceRecordJson;
      return (
        !sourceRecord ||
        !/^ccdf_[a-z]{2}$/i.test(
          jsonString(jsonObject(JSON.parse(sourceRecord)).programCode ?? ''),
        )
      );
    });
    const previouslySupportedCaptured = previouslySupported.filter(
      rule => rule.origin?.sourceRecordJson,
    );
    const priorPackage = validatedPolicyPackage(
      previouslySupported,
      readJurisdictionFile(),
    );
    const prior = await e.db.transaction(tx =>
      installPolicyPackage(
        tx,
        e.audit,
        {},
        priorPackage.digest,
        'deployment',
        priorPackage,
      ),
    );
    prior.notify();
    assert.equal(prior.inserted, previouslySupportedCaptured.length);
    const first = await e.db.transaction(tx =>
      installPolicyPackage(tx, e.audit, {}, pkg.digest, 'deployment', pkg),
    );
    first.notify();
    assert.equal(
      first.inserted,
      ready.length - previouslySupportedCaptured.length,
    );
    assert.ok(
      first.inserted > 0,
      'format normalization adds real source records',
    );
    await e.qc.reload(e.db);
    const installed = (await loadRuleRecords(e.db)).filter(
      rule => rule.origin?.repository === 'Nash0984/jawnarch',
    );
    const installedCaptured = installed.filter(
      rule => rule.origin?.sourceId !== 'seedEducationCreditConfig',
    );
    const installedEducationCredits = installed.filter(
      rule => rule.origin?.sourceId === 'seedEducationCreditConfig',
    );
    assert.equal(installedCaptured.length, ready.length);
    assert.equal(installedEducationCredits.length, 16);
    assert.deepEqual(
      new Set(installedCaptured.map(rule => rule.origin!.versionSha256)),
      new Set(ready.map(rule => rule.versionSha256)),
    );
    assert.equal(
      installed.filter(rule => rule.status === 'active').length,
      pkg.accounting.active,
    );
    assert.equal(
      installed.filter(rule => rule.status === 'draft').length,
      pkg.accounting.draft,
    );
    assert.deepEqual(
      (await loadRuleRecords(e.db))
        .filter(rule => rule.origin?.repository !== 'Nash0984/jawnarch')
        .map(rule => JSON.stringify(rule))
        .sort(),
      nativeBefore,
      'upgrading the captured package does not change existing native rules',
    );
    assert.ok(pkg.accounting.active > 0 && pkg.accounting.draft > 0);
    const again = await e.db.transaction(tx =>
      installPolicyPackage(tx, e.audit, {}, pkg.digest, 'deployment', pkg),
    );
    again.notify();
    assert.equal(again.inserted, 0);
    for (const rule of ready) {
      const repeated = await activate(rule.captureId);
      const stored = installed.find(
        record => record.origin!.versionSha256 === rule.versionSha256,
      )!;
      if (stored.status === 'active') {
        assert.equal(
          repeated.status,
          200,
          `${rule.sourceKey}: ${JSON.stringify(repeated.json)}`,
        );
        assert.equal(jsonObject(repeated.json).status, 'already_active');
      } else {
        assert.equal(repeated.status, 409, rule.sourceKey);
        assert.equal(
          jsonObject(repeated.json).error,
          'installed_version_differs',
        );
      }
    }
    for (const rule of blocked) {
      const result = await activate(rule.captureId);
      assert.equal(result.status, 422, rule.sourceKey);
      assert.equal(jsonObject(result.json).error, 'source_incomplete');
      if (!rule.proposal.available)
        assert.equal(jsonObject(result.json).message, rule.proposal.reason);
    }
    const durable = await e.db.query<{count: string}>(
      'SELECT count(*)::text AS count FROM rule_changes',
    );
    assert.equal(
      Number(durable.rows[0].count),
      0,
      'explicit operator installation must not fabricate human proposal approvals',
    );
    assert.equal((await e.audit.verify()).ok, true);
    const execution = await executeCapturedAxioms({
      rules: installed,
      program: 'TANF',
      scope: {jurisdiction: 'WA', rulesInForceOn: '2026-10-01'},
      timeoutMs: 2000,
      factsFor: () => ({
        facts: {workFirstCountableMonths: 60},
        units: {workFirstCountableMonths: 'countable TANF months'},
      }),
    });
    assert.ok(
      execution.checks.some(
        check =>
          check.status === 'verified' &&
          check.result === true &&
          check.proof?.scriptSha256,
      ),
    );
    assert.ok(execution.checks.every(check => check.program === 'TANF'));
    const childCare = await calculateProgramRules(
      {
        rules: new RuleSet(await loadRuleRecords(e.db)),
        scope: {jurisdiction: 'AZ', rulesInForceOn: '2026-10-01'},
        solverTimeoutMs: 2000,
      },
      'CCDF',
      {
        monthlyGrossIncome: {value: 10000, unit: 'cents per month'},
        federalPovertyLevel: {value: 10000, unit: 'cents per month'},
      },
    );
    const importedCheck = childCare.result.sourceAxioms.find(
      check => check.ruleId === 'fr_az_ccdf_100fpl',
    );
    assert.equal(importedCheck?.status, 'verified');
    assert.equal(importedCheck?.result, true);
    assert.ok(importedCheck?.proof?.scriptSha256);
    const storedChildCare = installed.find(
      rule => rule.id === importedCheck.ruleId,
    )!;
    assert.equal(
      importedCheck.source.versionSha256,
      storedChildCare.origin!.versionSha256,
    );
    assert.equal(
      jsonObject(JSON.parse(storedChildCare.origin!.sourceRecordJson!))
        .programCode,
      'ccdf_az',
    );
    const reloadedRules = new RuleSet(await loadRuleRecords(e.db));
    const newlySupported = installedCaptured.filter(rule =>
      /^ccdf_[a-z]{2}$/i.test(
        jsonString(
          jsonObject(JSON.parse(rule.origin!.sourceRecordJson!)).programCode ??
            '',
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
          'CCDF',
          {
            monthlyGrossIncome: {
              value: ceiling + delta,
              unit: 'cents per month',
            },
            [expression[2]]: {value: 10000, unit: 'cents per month'},
          },
        );
        const check = reviewed.result.sourceAxioms.find(
          check => check.ruleId === rule.id,
        );
        assert.equal(check?.status, 'verified', rule.id);
        assert.equal(check?.result, delta === 0, rule.id);
        assert.ok(check?.proof?.scriptSha256, rule.id);
        assert.equal(check.source.versionSha256, rule.origin!.versionSha256);
        assert.equal(
          reviewed.result.elig,
          undefined,
          'an imported predicate is not a final eligibility decision',
        );
      }
    }
  } finally {
    await e.app.close();
  }
});

test('a failed audit write rolls back every captured record', async () => {
  const e = await apiEnv();
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({rule}) => rule),
      readJurisdictionFile().map(jurisdiction => jurisdiction.id),
    );
    const pkg = jawnarchPolicyPackage();
    const audit = {
      appendInWithHash: () => Promise.reject(new Error('audit unavailable')),
    } as unknown as typeof e.audit;
    await assert.rejects(
      e.db.transaction(tx =>
        installPolicyPackage(tx, audit, {}, pkg.digest, 'deployment', pkg),
      ),
      /audit unavailable/,
    );
    const imported = (await loadRuleRecords(e.db)).filter(
      rule => rule.origin?.repository === 'Nash0984/jawnarch',
    );
    assert.equal(
      imported.filter(
        rule => rule.origin?.sourceId !== 'seedEducationCreditConfig',
      ).length,
      0,
    );
    assert.equal(
      imported.filter(
        rule => rule.origin?.sourceId === 'seedEducationCreditConfig',
      ).length,
      16,
    );
  } finally {
    await e.app.close();
  }
});

test('activation rejects ordinary staff and unconfigured solo authority before creating proposals', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = false;
  });
  try {
    await installRuleFixture(
      e,
      readRuleFiles().map(({rule}) => rule),
      readJurisdictionFile().map(jurisdiction => jurisdiction.id),
    );
    const account = await createTestActor(e, {
      name: 'Policy staff',
      roles: ['policy_staff'],
    });
    const jar = await account.signIn();
    const rule = jawnarchAllZ3Axioms().rules.find(
      rule => rule.proposal.available,
    )!;
    const path = `/api/rule-changes/captured/${rule.captureId}/activate`;
    assert.equal(
      (await e.call(jar, 'POST', path, {reason: 'Staff cannot self-activate'}))
        .status,
      403,
    );
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, account.email);
    const owner = await account.signIn();
    assert.equal(
      (
        await e.call(owner, 'POST', path, {
          reason: 'Solo approval is not enabled',
        })
      ).status,
      403,
    );
    const count = await e.db.query<{count: string}>(
      'SELECT count(*)::text AS count FROM rule_changes',
    );
    assert.equal(count.rows[0].count, '0');
  } finally {
    await e.app.close();
  }
});
