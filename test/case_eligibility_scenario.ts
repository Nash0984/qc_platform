// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates explicitly requested staff and case records for isolated tests.
 * @module case_eligibility_scenario
 * @remarks
 * Data handled: generated credentials and fabricated households in a disposable test database.
 * Access: test-only fixture; never used by application startup or deployment.
 */
import {randomBytes} from 'node:crypto';
import {readRuleFiles} from '../server/rules/store.js';
import {apiEnv} from './support.js';
import {installRuleFixture} from './rule_fixture.js';

type Environment = Awaited<ReturnType<typeof apiEnv>>;

async function loadPolicyFixtures(e: Environment) {
  await installRuleFixture(
    e,
    readRuleFiles().map(({rule}) => rule),
  );
}

export async function createCaseEligibilityScenario(
  e: Environment,
  {
    reviewerRole = 'qc_reviewer',
    includeStaffReferences = false,
    caseCount = 3,
    sampleMonth = '2026-10',
    localAgencyCode,
  }: {
    reviewerRole?: string;
    includeStaffReferences?: boolean;
    caseCount?: number;
    sampleMonth?: string;
    localAgencyCode?: string | null;
  } = {},
) {
  if (!Number.isInteger(caseCount) || caseCount < 1)
    throw new Error('A test scenario requires at least one case.');
  await loadPolicyFixtures(e);
  const password = randomBytes(32).toString('base64url');
  const identities = [
    {
      key: 'reviewerOne',
      email: 'reviewer.one@example.test',
      name: 'Test Reviewer One',
      roles: [reviewerRole],
      office: 'Test County',
      ...(includeStaffReferences ? {staffRef: 'REVIEWER-001'} : {}),
    },
    {
      key: 'reviewerTwo',
      email: 'reviewer.two@example.test',
      name: 'Test Reviewer Two',
      roles: [reviewerRole],
      office: 'Test County',
      ...(includeStaffReferences ? {staffRef: 'REVIEWER-002'} : {}),
    },
    {
      key: 'supervisor',
      email: 'supervisor@example.test',
      name: 'Test Supervisor',
      roles: ['qc_supervisor'],
      office: 'Test QC Unit',
      ...(includeStaffReferences ? {staffRef: 'SUPERVISOR-001'} : {}),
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
      ...('staffRef' in person ? {staffRef: person.staffRef} : {}),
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
  const caseReviewers = Array.from(
    {length: caseCount},
    (_, index) => (index % 2 === 0 ? ids.reviewerOne : ids.reviewerTwo),
  );

  for (let index = 0; index < caseReviewers.length; index++) {
    const id = await e.svc.intake(adapter, {
      reviewNo: String(990001 + index),
      caseNumber: `TST-ELIG-${index + 1}`,
      type: 'Active',
      sampleMonth,
      office: 'Test County',
      ...(localAgencyCode !== undefined ? {localAgencyCode} : {}),
      face: {
        head: `Test household ${index + 1}`,
        program: 'SNAP',
        hh: 1,
        participation: 'Participating',
        address: `${100 + index} Test Avenue, Test City`,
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
