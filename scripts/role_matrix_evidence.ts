// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Determines whether recorded role-matrix test results cover the current source.
 * @module scripts/role_matrix_evidence
 * @remarks
 * Data handled: test coverage flags, source status and commit and evidence timestamps.
 * Access: none; a pure predicate used by the repository verification tooling.
 */
export interface RoleMatrixEvidence {
  completeShardedSet: boolean;
  singleFullMatrixRunPassed: boolean;
  hasUncommittedRoleSourceChanges: boolean;
  latestRoleSourceCommitAt: string | null;
  matrixEvidenceTime: number;
}

/** Accept either supported complete matrix shape, but reject stale or dirty-source evidence. */
export function currentRoleMatrixMatchesSource(
  evidence: RoleMatrixEvidence,
): boolean {
  const sourceCommitTime = evidence.latestRoleSourceCommitAt
    ? Date.parse(evidence.latestRoleSourceCommitAt)
    : Number.NaN;
  return (
    (evidence.completeShardedSet || evidence.singleFullMatrixRunPassed) &&
    !evidence.hasUncommittedRoleSourceChanges &&
    Number.isFinite(sourceCommitTime) &&
    sourceCommitTime <= evidence.matrixEvidenceTime
  );
}
