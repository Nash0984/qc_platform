// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Maps the State's named review stages to fixed workflow roles, validates the stage setup, and writes the stage positions to the workflow_marks table at start.
 * @module domain/stages
 * @remarks
 * Data handled: none - configuration and stage positions only.
 * Access: enforced by caller; sync runs at startup with database access.
 */
import type {AgencyConfig} from '../config.js';
import type {Db} from '../db/client.js';

/** The fixed points of the review workflow that the engine itself has to know about. A state names which of its stages plays each part. */
export const STAGE_KINDS = [
  'assignment',
  'field_work',
  'determination',
  'file_assembly',
  'supervisory_review',
  'cleared',
  'released',
] as const;
export type StageKind = (typeof STAGE_KINDS)[number];
export type StageMarks = Record<StageKind, number>;

/** Position of each named stage in the state's ordered stage list. Throws if the configuration does not name every one. */
export function stageMarks(cfg: Pick<AgencyConfig, 'workflow'>): StageMarks {
  const out = {} as StageMarks;
  for (const k of STAGE_KINDS) {
    const name = cfg.workflow.stageKinds[k];
    const i = cfg.workflow.stages.indexOf(name);
    if (i < 0)
      throw new Error(
        `workflow.stageKinds.${k} names "${name}", which is not one of the stages`,
      );
    out[k] = i;
  }
  return out;
}

/** Problems with the stage setup, for startup validation. */
export function stageProblems(cfg: Pick<AgencyConfig, 'workflow'>): string[] {
  const errs: string[] = [];
  if (new Set(cfg.workflow.stages).size !== cfg.workflow.stages.length)
    errs.push('workflow.stages has a repeated stage name');
  let last = -1;
  for (const k of STAGE_KINDS) {
    const i = cfg.workflow.stages.indexOf(cfg.workflow.stageKinds[k]);
    if (i < 0) {
      errs.push(
        `workflow.stageKinds.${k} names "${cfg.workflow.stageKinds[k]}", which is not one of the stages`,
      );
      continue;
    }
    if (i <= last)
      errs.push(
        `workflow.stageKinds.${k} ("${cfg.workflow.stageKinds[k]}") must come after the previous fixed stage`,
      );
    last = i;
  }
  return errs;
}

export const kindAt = (marks: StageMarks, idx: number): StageKind | null =>
  STAGE_KINDS.find(k => marks[k] === idx) ?? null;

/** Write the state's stage positions where the database protections can read them. Run at every start. */
export async function syncWorkflowMarks(
  db: Db,
  cfg: Pick<AgencyConfig, 'workflow'>,
): Promise<void> {
  const m = stageMarks(cfg);
  for (const k of STAGE_KINDS)
    await db.query(
      'INSERT INTO workflow_marks (kind, idx) VALUES ($1,$2) ON CONFLICT (kind) DO UPDATE SET idx=$2',
      [k, m[k]],
    );
}
