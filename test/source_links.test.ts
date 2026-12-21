// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that saved-source links on the Rules inventory page are built only from well-formed repository, revision and path values.
 * @module source_links.test
 * @see portal/pages/rules/source_links.ts
 * @remarks Data handled: fixed example names only.
 * Access: test only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { fileUrl, revisionUrl } from "../portal/pages/rules/source_links.js";

const REV = "a".repeat(40);

test("a well-formed saved source gets a revision link and a file link", () => {
  assert.equal(
    revisionUrl("Owner/repo-1", REV),
    `https://github.com/Owner/repo-1/tree/${REV}`,
  );
  assert.equal(
    fileUrl("Owner/repo-1", REV, "dir/a b.json"),
    `https://github.com/Owner/repo-1/blob/${REV}/dir/a%20b.json`,
  );
});

test("a repository, revision or path that could point elsewhere gets no link", () => {
  for (const repository of [
    "",
    "owner",
    "a/b/c",
    "../x",
    "a/..",
    "a b/c",
    "a/b?x=1",
  ])
    assert.equal(revisionUrl(repository, REV), null, repository);
  for (const revision of ["", "main", "A".repeat(40), "a".repeat(39)])
    assert.equal(revisionUrl("o/r", revision), null, revision);
  for (const path of ["", "/x", "a//b", "a/../b", "./a"])
    assert.equal(fileUrl("o/r", REV, path), null, path);
});
