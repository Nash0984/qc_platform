// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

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
