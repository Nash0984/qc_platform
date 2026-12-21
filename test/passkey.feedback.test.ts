// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks actionable passkey feedback without accessing an account or key.
 * @module passkey.feedback.test
 * @remarks Synthetic browser errors only; no credentials are read.
 * Data handled: In-memory browser error objects only; no account, passkey, or user data.
 * Access: developer test only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { passkeyProblem } from "../portal/lib/passkey_problem.js";

test("embedded passkey failures explain the full-tab retry without claiming cancellation", () => {
  for (const name of ["NotAllowedError", "AbortError"]) {
    const error = Object.assign(new Error("synthetic"), { name });
    assert.match(passkeyProblem(error, true).message, /new tab/);
    assert.match(passkeyProblem(error, true).message, /password manager/);
    assert.doesNotMatch(passkeyProblem(error, true).message, /was cancelled/);
  }
});

test("full-tab passkey failures explain device and origin requirements", () => {
  const error = Object.assign(new Error("synthetic"), {
    name: "NotAllowedError",
  });
  assert.match(passkeyProblem(error, false).message, /no matching passkey/);
  assert.match(passkeyProblem(error, false).message, /same app address/);
  assert.doesNotMatch(passkeyProblem(error, false).message, /Embedded/);
});

test("existing duplicate-key and invalid-origin guidance stays specific", () => {
  assert.match(
    passkeyProblem(
      Object.assign(new Error(), { name: "InvalidStateError" }),
      true,
    ).message,
    /already set up/,
  );
  assert.match(
    passkeyProblem(Object.assign(new Error(), { name: "SecurityError" }), true)
      .message,
    /web address/,
  );
});
