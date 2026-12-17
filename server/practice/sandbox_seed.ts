// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file On-demand seeding and reset for a visitor's isolated practice:<userId> sandbox tenant.
 * @module practice/sandbox_seed
 * @remarks Data handled: invented SNAP QC example cases scoped exclusively to practice:<userId>.
 * Access: called only from authenticated practice workspace actions; never runs at startup.
 */
import {randomUUID} from 'node:crypto';
import type {Db} from '../db/client.js';
import type {AgencyConfig} from '../config.js';
import type {Audit} from '../audit/chain.js';
import type {PracticeSandboxRole} from '../../shared/practice.js';
import {
  practiceAgencyIdFor,
  runInPracticeSandbox,
} from './sandbox_context.js';
import {PRACTICE_CASES} from './case_content.js';

const SANDBOX_CASES = [
  {
    reviewNo: 'PRAC-2601',
    caseNumber: 'P-100101',
    caseType: 'Active' as const,
    sampleMonth: '2026-10',
    dueDate: '2027-02-15',
    stage: 1,
    face: {
      head: 'Practice Household A (Initial-month budget)',
      hh: 1,
      program: 'SNAP',
      participation: 'Active',
      address: '100 Example Ave, Practice City, ST 00001',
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
      initial: true,
      applicationDay: 16,
    },
    summary: PRACTICE_CASES[0].summary,
  },
  {
    reviewNo: 'PRAC-2602',
    caseNumber: 'P-100102',
    caseType: 'Active' as const,
    sampleMonth: '2026-10',
    dueDate: '2027-02-20',
    stage: 2,
    face: {
      head: 'Practice Household B (Wage evidence)',
      hh: 2,
      program: 'SNAP',
      participation: 'Active',
      address: '200 Example Blvd, Practice City, ST 00001',
    },
    ew: {
      hh: 2,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 95000,
      util: 15000,
      homeless: false,
      initial: false,
    },
    summary: PRACTICE_CASES[1].summary,
  },
  {
    reviewNo: 'PRAC-2603',
    caseNumber: 'P-100103',
    caseType: 'Active' as const,
    sampleMonth: '2026-10',
    dueDate: '2027-02-25',
    stage: 1,
    face: {
      head: 'Practice Household C (Residency follow-up)',
      hh: 3,
      program: 'SNAP',
      participation: 'Active',
      address: '300 Example Ct, Practice City, ST 00001',
    },
    ew: {
      hh: 3,
      ed: false,
      cat: false,
      earned: 110000,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 120000,
      util: 20000,
      homeless: false,
      initial: false,
    },
    summary: PRACTICE_CASES[2].summary,
  },
] as const;

/** Seeds invented example cases into the visitor's active isolated practice tenant. */
export async function seedPracticeSandbox(
  db: Db,
  cfg: AgencyConfig,
  audit: Audit,
  userId: string,
  activeRole: PracticeSandboxRole,
  epoch = 1,
): Promise<void> {
  const sandboxAgencyId = practiceAgencyIdFor(userId, epoch);
  await runInPracticeSandbox({userId, sandboxAgencyId, activeRole}, async () => {
    await db.transaction(async tx => {
      const existing = await tx.query<{review_no: string}>(
        'SELECT review_no FROM cases WHERE agency_id=$1',
        [sandboxAgencyId],
      );
      const present = new Set(existing.rows.map(r => r.review_no));
      for (const item of SANDBOX_CASES) {
        if (present.has(item.reviewNo)) continue;
        const data = {
          face: item.face,
          ew: item.ew,
          sq: {...item.ew},
          tasks: [
            {
              k: 'cert',
              label: 'Review certification and benefit history',
              st: 'Open',
              req: true,
            },
            {k: 'int', label: 'Client interview', st: 'Open', req: true},
          ],
          docs: [],
          results: {},
          findings: [],
          narrE: item.summary,
          narrF: '',
          compReviewed: false,
          negDone: false,
          history: [],
        };
        await tx.query(
          `INSERT INTO cases
             (id, agency_id, review_no, case_number, case_type, sample_month, office,
              stage, reviewer_id, assigned_date, due_date, data, kind)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,current_date,$10,$11,'qc')
           ON CONFLICT (agency_id, review_no) DO NOTHING`,
          [
            randomUUID(),
            sandboxAgencyId,
            item.reviewNo,
            item.caseNumber,
            item.caseType,
            item.sampleMonth,
            'Practice Unit',
            item.stage,
            userId,
            item.dueDate,
            JSON.stringify(data),
          ],
        );
      }
      await audit.appendIn(tx, {
        actorId: userId,
        actorRoles: [activeRole],
        action: 'practice.sandbox.seed',
        outcome: 'success',
        detail: {sandboxAgencyId, epoch, count: SANDBOX_CASES.length},
      });
    });
  });
  await db.query(
    'UPDATE practice_accounts SET sandbox_seeded_at=now() WHERE agency_id=$1 AND user_id=$2',
    [cfg.agencyId, userId],
  );
}

/** Advances the visitor's sandbox_epoch so PostgreSQL RLS isolates a fresh tenant without deleting append-only or FK-referenced child rows, then seeds fresh example cases. */
export async function resetPracticeSandbox(
  db: Db,
  cfg: AgencyConfig,
  audit: Audit,
  userId: string,
  activeRole: PracticeSandboxRole,
): Promise<number> {
  const bumped = await db.query<{sandbox_epoch: number}>(
    `UPDATE practice_accounts
        SET sandbox_epoch = sandbox_epoch + 1
      WHERE agency_id=$1 AND user_id=$2
      RETURNING sandbox_epoch`,
    [cfg.agencyId, userId],
  );
  const nextEpoch = Math.max(2, Number(bumped.rows[0]?.sandbox_epoch) || 2);
  await seedPracticeSandbox(db, cfg, audit, userId, activeRole, nextEpoch);
  return nextEpoch;
}
