// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file On-demand seeding and epoch-based reset for a visitor's isolated practice sandbox tenant.
 * @module practice/sandbox_seed
 * @remarks Data handled: invented SNAP QC example cases (example household names, addresses, and income figures), disputes, and corrective actions scoped exclusively to practice:<userId>[:v<epoch>].
 * Access: called only from authenticated practice sign-in or reset actions; never runs at startup.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { PracticeSandboxRole } from "../../shared/practice.js";
import { stageMarks, type StageKind } from "../domain/stages.js";
import {
  practiceAgencyIdFor,
  runInPracticeSandbox,
} from "./sandbox_context.js";
import { PRACTICE_CASES } from "./case_content.js";

interface SandboxCaseSeed {
  reviewNo: string;
  caseNumber: string;
  caseType: "Active" | "Negative";
  sampleMonth: string;
  dueDate: string;
  stage: StageKind;
  item8?: number | null;
  errorAmount?: number | null;
  cleared?: boolean;
  disposition?: "1" | "2" | "3" | "4" | null;
  face: {
    head: string;
    hh: number;
    program: string;
    participation: string;
    address: string;
  };
  ew: {
    hh: number;
    ed: boolean;
    cat: boolean;
    earned: number;
    unearned: number;
    medical: number;
    depcare: number;
    child: number;
    rent: number;
    util: number;
    homeless: boolean;
    initial: boolean;
    applicationDay?: number;
  };
  summary: string;
}

export const SANDBOX_CASES: readonly SandboxCaseSeed[] = [
  {
    reviewNo: "PRAC-2601",
    caseNumber: "P-100101",
    caseType: "Active",
    sampleMonth: "2026-10",
    dueDate: "2027-02-15",
    stage: "field_work",
    face: {
      head: "Practice Household A (Initial-month budget)",
      hh: 1,
      program: "SNAP",
      participation: "Active",
      address: "100 Example Ave, Practice City, ST 00001",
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
    reviewNo: "PRAC-2602",
    caseNumber: "P-100102",
    caseType: "Active",
    sampleMonth: "2026-10",
    dueDate: "2027-02-20",
    stage: "determination",
    face: {
      head: "Practice Household B (Wage evidence)",
      hh: 2,
      program: "SNAP",
      participation: "Active",
      address: "200 Example Blvd, Practice City, ST 00001",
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
    reviewNo: "PRAC-2603",
    caseNumber: "P-100103",
    caseType: "Active",
    sampleMonth: "2026-10",
    dueDate: "2027-02-23",
    stage: "field_work",
    face: {
      head: "Practice Household C (Residency follow-up)",
      hh: 3,
      program: "SNAP",
      participation: "Active",
      address: "300 Example Ct, Practice City, ST 00001",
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
  {
    reviewNo: "PRAC-2604",
    caseNumber: "P-100104",
    caseType: "Active",
    sampleMonth: "2026-10",
    dueDate: "2027-02-10",
    stage: "file_assembly",
    face: {
      head: "Practice Household D (Supervisory review — shelter variance)",
      hh: 2,
      program: "SNAP",
      participation: "Active",
      address: "400 Example Ln, Practice City, ST 00001",
    },
    ew: {
      hh: 2,
      ed: false,
      cat: false,
      earned: 145000,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 135000,
      util: 18000,
      homeless: false,
      initial: false,
    },
    summary:
      "Submitted for supervisory review: verified rent receipt is $1,150/mo versus $1,350/mo budgeted at certification.",
  },
  {
    reviewNo: "PRAC-2605",
    caseNumber: "P-100105",
    caseType: "Negative",
    sampleMonth: "2026-10",
    dueDate: "2027-02-18",
    stage: "determination",
    face: {
      head: "Practice Household E (Negative review — missed interview denial)",
      hh: 1,
      program: "SNAP",
      participation: "Negative",
      address: "500 Example Way, Practice City, ST 00001",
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
    },
    summary:
      "Negative case review (FNS-245): verify whether timely Notice of Missed Interview was sent before procedural denial.",
  },
  {
    reviewNo: "PRAC-2606",
    caseNumber: "P-100106",
    caseType: "Active",
    sampleMonth: "2026-10",
    dueDate: "2027-01-30",
    stage: "cleared",
    item8: 2,
    errorAmount: 84,
    cleared: true,
    disposition: "1",
    face: {
      head: "Practice Household F (Cleared — overissuance finding)",
      hh: 4,
      program: "SNAP",
      participation: "Active",
      address: "600 Example Dr, Practice City, ST 00001",
    },
    ew: {
      hh: 4,
      ed: false,
      cat: false,
      earned: 185000,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 110000,
      util: 15000,
      homeless: false,
      initial: false,
    },
    summary:
      "Cleared active review with $84 overissuance variance tied to unverified overtime wages; linked to sample dispute and corrective action.",
  },
];

/** Seeds realistic invented SNAP QC cases, a dispute, and a corrective action into the visitor's active isolated practice tenant. */
export async function seedPracticeSandbox(
  db: Db,
  cfg: AgencyConfig,
  audit: Audit,
  userId: string,
  activeRole: PracticeSandboxRole,
  epoch = 1,
): Promise<void> {
  const sandboxAgencyId = practiceAgencyIdFor(userId, epoch);
  const marks = stageMarks(cfg);
  await runInPracticeSandbox(
    { userId, sandboxAgencyId, activeRole },
    async () => {
      await db.transaction(async (tx) => {
        const existing = await tx.query<{ review_no: string; id: string }>(
          "SELECT review_no, id FROM cases WHERE agency_id=$1",
          [sandboxAgencyId],
        );
        const present = new Map(existing.rows.map((r) => [r.review_no, r.id]));
        for (const item of SANDBOX_CASES) {
          if (present.has(item.reviewNo)) continue;
          const caseId = randomUUID();
          const data = {
            face: item.face,
            ew: item.ew,
            sq: { ...item.ew },
            tasks: [
              {
                k: "cert",
                label: "Review certification and benefit history",
                st: item.cleared ? "Done" : "Open",
                req: true,
              },
              {
                k: "int",
                label: "Client interview",
                st: item.cleared ? "Done" : "Open",
                req: true,
              },
            ],
            docs: [],
            results: {},
            findings: [],
            narrE: item.summary,
            narrF: "",
            compReviewed: !!item.cleared,
            negDone: false,
            history: [],
          };
          await tx.query(
            `INSERT INTO cases
             (id, agency_id, review_no, case_number, case_type, sample_month, office,
              stage, reviewer_id, assigned_date, due_date, data, item8, error_amount,
              cleared_by, cleared_at, disposition, kind)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,current_date,$10,$11,$12,$13,$14,$15,$16,'qc')
           ON CONFLICT (agency_id, review_no) DO NOTHING`,
            [
              caseId,
              sandboxAgencyId,
              item.reviewNo,
              item.caseNumber,
              item.caseType,
              item.sampleMonth,
              "Practice Unit",
              marks[item.stage],
              userId,
              item.dueDate,
              JSON.stringify(data),
              item.item8 ?? null,
              item.errorAmount ?? null,
              item.cleared ? userId : null,
              item.cleared ? new Date().toISOString() : null,
              item.disposition ?? null,
            ],
          );
          present.set(item.reviewNo, caseId);
        }

        const clearedCaseId = present.get("PRAC-2606");
        if (clearedCaseId) {
          const existingDisputes = await tx.query(
            "SELECT 1 FROM disputes WHERE agency_id=$1 AND case_id=$2 LIMIT 1",
            [sandboxAgencyId, clearedCaseId],
          );
          if (!existingDisputes.rows.length) {
            await tx.query(
              `INSERT INTO disputes
               (id, agency_id, case_id, status, letter_received, finding, disposed_on, days_late, last_day, window_open, created_by)
             VALUES ($1,$2,$3,'Informal resolution',current_date - 5,'Regional Office finds a $126 overissuance on earned income. The agency review found $84.',current_date - 10,0,current_date + 15,true,$4)`,
              [randomUUID(), sandboxAgencyId, clearedCaseId, userId],
            );
          }
          const existingCaps = await tx.query(
            "SELECT 1 FROM corrective_actions WHERE agency_id=$1 AND case_id=$2 LIMIT 1",
            [sandboxAgencyId, clearedCaseId],
          );
          if (!existingCaps.rows.length) {
            await tx.query(
              `INSERT INTO corrective_actions
               (id, agency_id, office, element, title, owner, due, status, description, owner_user_id, case_id, created_by)
             VALUES ($1,$2,'Practice Unit','311','Refresh wage-averaging verification checklist','Practice Unit Lead',current_date + 45,'in_progress','Example corrective action tied to earned-income verification errors in the practice sandbox.',$3,$4,$3)`,
              [randomUUID(), sandboxAgencyId, userId, clearedCaseId],
            );
          }
        }

        await audit.appendIn(tx, {
          actorId: userId,
          actorRoles: [activeRole],
          action: "practice.sandbox.seed",
          outcome: "success",
          detail: { sandboxAgencyId, epoch, count: SANDBOX_CASES.length },
        });
      });
    },
  );
  await db.query(
    "UPDATE practice_accounts SET sandbox_seeded_at=now() WHERE agency_id=$1 AND user_id=$2",
    [cfg.agencyId, userId],
  );
}

/** Ensures a signed-in practice visitor's isolated sandbox is populated on first use (never runs at server startup). */
export async function ensurePracticeSandboxSeeded(
  db: Db,
  cfg: AgencyConfig,
  audit: Audit,
  userId: string,
  activeRole: PracticeSandboxRole,
  epoch = 1,
): Promise<boolean> {
  const row = (
    await db.query<{ sandbox_seeded_at: Date | null }>(
      "SELECT sandbox_seeded_at FROM practice_accounts WHERE agency_id=$1 AND user_id=$2",
      [cfg.agencyId, userId],
    )
  ).rows[0];
  if (!row) return false;
  if (row.sandbox_seeded_at) return true;
  await seedPracticeSandbox(db, cfg, audit, userId, activeRole, epoch);
  return true;
}

/** Advances the visitor's sandbox_epoch so PostgreSQL RLS isolates a fresh tenant without deleting append-only or FK-referenced child rows, then seeds fresh example cases. */
export async function resetPracticeSandbox(
  db: Db,
  cfg: AgencyConfig,
  audit: Audit,
  userId: string,
  activeRole: PracticeSandboxRole,
): Promise<number> {
  const bumped = await db.query<{ sandbox_epoch: number }>(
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
