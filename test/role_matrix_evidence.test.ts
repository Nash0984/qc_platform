// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks which full or sharded role-matrix runs count as current verification evidence.
 * @module role_matrix_evidence.test
 * @remarks
 * Data handled: fabricated test states and timestamps.
 * Access: local tests only.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { currentRoleMatrixMatchesSource } from "../scripts/role_matrix_evidence.js";

const current = {
  completeShardedSet: false,
  singleFullMatrixRunPassed: true,
  hasUncommittedRoleSourceChanges: false,
  latestRoleSourceCommitAt: "2026-11-17T08:38:51.000Z",
  matrixEvidenceTime: Date.parse("2026-11-20T05:04:43.621Z"),
};

test("a fresh passing single-run matrix verifies the current role source", () => {
  assert.equal(currentRoleMatrixMatchesSource(current), true);
});

test("a fresh passing sharded matrix verifies the current role source", () => {
  assert.equal(
    currentRoleMatrixMatchesSource({
      ...current,
      completeShardedSet: true,
      singleFullMatrixRunPassed: false,
    }),
    true,
  );
});

test("incomplete evidence does not verify the current role source", () => {
  assert.equal(
    currentRoleMatrixMatchesSource({
      ...current,
      singleFullMatrixRunPassed: false,
    }),
    false,
  );
});

test("uncommitted role source changes invalidate matrix evidence", () => {
  assert.equal(
    currentRoleMatrixMatchesSource({
      ...current,
      hasUncommittedRoleSourceChanges: true,
    }),
    false,
  );
});

test("matrix evidence older than the source change is historical", () => {
  assert.equal(
    currentRoleMatrixMatchesSource({
      ...current,
      latestRoleSourceCommitAt: "2026-11-21T05:04:43.621Z",
    }),
    false,
  );
});

test("invalid source timestamps cannot verify matrix evidence", () => {
  assert.equal(
    currentRoleMatrixMatchesSource({
      ...current,
      latestRoleSourceCommitAt: "not-a-date",
    }),
    false,
  );
});
