// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the extra check list's emergency switch-off: one QC Director with a fresh second factor and a written reason turns the screen off at once; the administrator, a stale second factor, a thin reason or an already-off screen are refused; runs stop; the row is flagged and audited; turning the screen back on still needs evidence and a second person.
 * @module second_look_emergency_off.test
 * @see docs/SECOND_LOOK_DESIGN.md; HG-10
 * @remarks
 * Data handled: demo-agency cases and test users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {SecondLookService} from '../server/domain/second_look_service.js';
import {SecondLookSettingsService} from '../server/domain/second_look_settings.js';
import type {Principal} from '../server/policy/permissions.js';
import {insertEvidence} from './second_look_evidence_fixture.js';

const FILE = 'blended_delivery_Delaware_2022_2024_budget05.csv';

async function world() {
  const e = await apiEnv();
  const agency = (
    await e.db.query<{agency_id: string}>('SELECT agency_id FROM cases LIMIT 1')
  ).rows[0].agency_id as string;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      'INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)',
      [id, role],
    );
    return {
      id,
      kind: 'human',
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk('adm-1', 'system_admin'),
    director = await mk('dir-1', 'qc_director'),
    director2 = await mk('dir-2', 'qc_director');
  const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit),
    svc = new SecondLookService(e.db, e.cfg, e.audit, e.qc);
  const on = async () => {
    const {id} = await settings.propose(admin, {
      enabled: true,
      listFile: FILE,
      roles: 'core',
      reason: 'Turn the screen on for the pilot',
      evidenceId: await insertEvidence(e.db, agency, FILE, 'core', admin.id),
    });
    await settings.decide(director, id, {
      approve: true,
      note: 'Approved for the pilot',
    });
  };
  return {e, agency, admin, director, director2, settings, svc, on};
}

test('one director switches the screen off at once; the row is flagged, audited and runs stop', async () => {
  const {e, settings, svc, director, on} = await world();
  await on();
  const r = await settings.emergencyOff(
    director,
    'Fault found in the extract; stop now',
  );
  assert.equal(r.version, 2);
  const cur = (await settings.current())!;
  assert.equal(cur.enabled, false);
  assert.equal(cur.version, 2);
  const row = (
    await e.db.query<{
      emergency: boolean;
      status: string;
      proposed_by: string;
      decided_by: string | null;
    }>(
      'SELECT emergency, status, proposed_by, decided_by FROM second_look_settings WHERE version=2',
    )
  ).rows[0];
  assert.deepEqual(
    {...row},
    {
      emergency: true,
      status: 'active',
      proposed_by: 'dir-1',
      decided_by: 'dir-1',
    },
  );
  assert.equal(
    (
      await e.db.query<{n: number}>(
        "SELECT count(*)::int n FROM audit_log WHERE action='second_look.settings.emergency_off' AND outcome='success'",
      )
    ).rows[0].n,
    1,
  );
  await assert.rejects(
    () => svc.runAs(director, '2026-09'),
    (x: {status?: number; code?: string; message?: string}) =>
      x.status === 409 && x.code === 'second_look_off',
  );
  assert.equal(
    (await settings.list(director)).changes.find(c => c.version === 2)!
      .emergency,
    true,
  );
});

test('the administrator, a stale second factor, a thin reason and an already-off screen are refused', async () => {
  const {settings, admin, director, on} = await world();
  await assert.rejects(
    () =>
      settings.emergencyOff(director, 'Nothing is on yet, so nothing to stop'),
    (x: {status?: number; code?: string; message?: string}) =>
      x.status === 409 && x.code === 'already_off',
  );
  await on();
  await assert.rejects(
    () => settings.emergencyOff(admin, 'Administrator tries the fast off'),
    (x: {status?: number}) => x.status === 403,
  );
  await assert.rejects(
    () =>
      settings.emergencyOff(
        {...director, mfaAt: new Date(Date.now() - 3 * 3_600_000)},
        'Second factor is out of date',
      ),
    (x: {status?: number; code?: string; message?: string}) =>
      x.status === 401 && x.code === 'step_up_required',
  );
  await assert.rejects(
    () => settings.emergencyOff(director, 'short'),
    (x: {status?: number}) => x.status === 400,
  );
  assert.equal(
    (await settings.current())!.enabled,
    true,
    'every refusal left the screen on',
  );
});

test('turning the screen back on after an emergency off still needs evidence and a second person', async () => {
  const {e, agency, settings, admin, director, director2, on} = await world();
  await on();
  await settings.emergencyOff(director, 'Fault found in the extract; stop now');
  await assert.rejects(
    () =>
      settings.propose(admin, {
        enabled: true,
        listFile: FILE,
        roles: 'core',
        reason: 'Turn it back on please',
      }),
    (x: {error?: string; code?: string}) =>
      x.error === 'evidence_required' || x.code === 'evidence_required',
  );
  const {id} = await settings.propose(admin, {
    enabled: true,
    listFile: FILE,
    roles: 'core',
    reason: 'Fault fixed; turn it back on',
    evidenceId: await insertEvidence(e.db, agency, FILE, 'core', admin.id),
  });
  assert.equal(
    (
      await settings.decide(director2, id, {
        approve: true,
        note: 'Fault fixed and checked',
      })
    ).status,
    'active',
  );
  assert.equal((await settings.current())!.enabled, true);
});

test('the emergency off works over the API for the director only', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example'),
    dir = await e.signin('director@demo.example');
  assert.equal(
    (
      await e.call(admin, 'POST', '/api/second-look/settings/emergency-off', {
        reason: 'Administrator tries the fast off',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(dir, 'POST', '/api/second-look/settings/emergency-off', {
        reason: 'Nothing on, nothing to stop',
      })
    ).json.error,
    'already_off',
  );
});
