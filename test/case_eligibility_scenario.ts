// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates only the staff and SNAP cases needed by eligibility replay tests.
 * @module case_eligibility_scenario
 * @remarks
 * Data handled: generated credentials and fabricated households in a disposable test database.
 * Access: test-only fixture; never used by application startup or deployment.
 */
import {randomBytes} from 'node:crypto';
import {assertSnippetsIntact} from '../server/rules/integrity.js';
import {
  readJurisdictionFile,
  useJurisdictions,
} from '../server/rules/jurisdictions.js';
import {
  loadJurisdictionTree,
  readRuleFiles,
  ruleKey,
} from '../server/rules/store.js';
import {apiEnv} from './support.js';

type Environment = Awaited<ReturnType<typeof apiEnv>>;

async function loadPolicyFixtures(e: Environment) {
  const jurisdictions = readJurisdictionFile();
  const rules = readRuleFiles();
  assertSnippetsIntact(rules.map(({rule}) => rule));
  await e.db.transaction(async tx => {
    await tx.query(
      `INSERT INTO jurisdictions (id,name,type,parents)
       SELECT id,name,type,parents
       FROM jsonb_to_recordset($1::jsonb) AS row(id text,name text,type text,parents text[])
       ON CONFLICT (id) DO NOTHING`,
      [JSON.stringify(jurisdictions)],
    );
    await tx.query(
      `INSERT INTO rule_records
         (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record,seeded_from)
       SELECT rule_key,id,jurisdiction,program,kind,status,tier,effective_from::date,effective_to::date,record,seeded_from
       FROM jsonb_to_recordset($1::jsonb) AS row(
         rule_key text,id text,jurisdiction text,program text,kind text,status text,
         tier integer,effective_from text,effective_to text,record jsonb,seeded_from text
       )
       ON CONFLICT (rule_key) DO NOTHING`,
      [
        JSON.stringify(
          rules.map(({file, rule}) => ({
            rule_key: ruleKey(rule),
            id: rule.id,
            jurisdiction: rule.jurisdiction,
            program: rule.program,
            kind: rule.kind,
            status: rule.status,
            tier: rule.source.tier,
            effective_from: rule.effective.from,
            effective_to: rule.effective.to ?? null,
            record: rule,
            seeded_from: file,
          })),
        ),
      ],
    );
  });
  useJurisdictions(await loadJurisdictionTree(e.db));
  await e.svc.qc.reload(e.db);
}

export async function createCaseEligibilityScenario(e: Environment) {
  await loadPolicyFixtures(e);
  const password = randomBytes(32).toString('base64url');
  const identities = [
    {
      key: 'reviewerOne',
      email: 'reviewer.one@example.test',
      name: 'Test Reviewer One',
      roles: ['qc_reviewer'],
      office: 'Test County',
    },
    {
      key: 'reviewerTwo',
      email: 'reviewer.two@example.test',
      name: 'Test Reviewer Two',
      roles: ['qc_reviewer'],
      office: 'Test County',
    },
    {
      key: 'supervisor',
      email: 'supervisor@example.test',
      name: 'Test Supervisor',
      roles: ['qc_supervisor'],
      office: 'Test QC Unit',
    },
    {
      key: 'director',
      email: 'director@example.test',
      name: 'Test Director',
      roles: ['qc_director'],
      office: 'Test QC Unit',
    },
  ] as const;
  const ids: Record<(typeof identities)[number]['key'], string> = {
    reviewerOne: '',
    reviewerTwo: '',
    supervisor: '',
    director: '',
  };

  for (const person of [
    identities[2],
    identities[0],
    identities[1],
    identities[3],
  ]) {
    ids[person.key] = await e.auth.createUser({
      email: person.email,
      name: person.name,
      password,
      roles: [...person.roles],
      office: person.office,
      ...(person.key === 'reviewerOne' || person.key === 'reviewerTwo'
        ? {supervisorId: ids.supervisor}
        : {}),
    });
  }

  const adapterId = await e.auth.createUser({
    email: 'extract-adapter@example.test',
    name: 'Test eligibility extract',
    kind: 'service',
    roles: ['service_adapter'],
  });
  const adapter = await e.auth.principalOf(adapterId);
  const supervisor = await e.auth.principalOf(ids.supervisor, 2, new Date());
  const caseIds: string[] = [];
  const caseReviewers = [ids.reviewerOne, ids.reviewerTwo, ids.reviewerOne];

  for (let index = 0; index < caseReviewers.length; index++) {
    const id = await e.svc.intake(adapter, {
      reviewNo: String(990001 + index),
      caseNumber: `TEST-ELIG-${index + 1}`,
      type: 'Active',
      sampleMonth: '2026-10',
      office: 'Test County',
      face: {
        head: `Test household ${index + 1}`,
        program: 'SNAP',
        hh: 1,
        participation: 'Participating',
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: {cents: 0},
    });
    await e.svc.assign(supervisor, id, caseReviewers[index]);
    caseIds.push(id);
  }

  const emails = Object.fromEntries(
    identities.map(({key, email}) => [key, email]),
  ) as Record<(typeof identities)[number]['key'], string>;

  return {password, ids, emails, adapterId, caseIds};
}
