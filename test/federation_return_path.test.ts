// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies federated sign-in return paths remain inside the application.
 * @module federation_return_path.test
 * @remarks
 * Data handled: synthetic URL strings only.
 * Access: pure validation; no network, database, or authentication session.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { safeReturnTo } from "../server/auth/federation.js";

test("federated return paths accept only bounded app-local paths", () => {
  assert.equal(safeReturnTo("/manual?section=25-01"), "/manual?section=25-01");
  assert.equal(safeReturnTo("/" + "a".repeat(299)), "/" + "a".repeat(299));
  assert.equal(safeReturnTo("/" + "a".repeat(300)), undefined);

  for (const candidate of [
    "https://outside.example/",
    "//outside.example/",
    "/\\outside.example/",
    "/%2f%2foutside.example/",
    "/%252f%252foutside.example/",
    "/%5coutside.example/",
    "/%255coutside.example/",
    "javascript:alert(1)",
    "/manual\n//outside.example/",
    "/manual%0a//outside.example/",
    "/manual%250a//outside.example/",
    "/manual%0d%0aLocation:%20https://outside.example/",
    "/manual%ZZ",
    null,
    { toString: () => "/manual" },
  ]) {
    assert.equal(safeReturnTo(candidate), undefined, String(candidate));
  }
});
