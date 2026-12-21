// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the jurisdiction tree: the delivered file loads, chains run nearest first, a jurisdiction with two parents is handled, and a broken tree is refused.
 * @module jurisdictions.test
 * @remarks
 * Data handled: none (jurisdiction names and parent links only).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  JurisdictionError,
  JurisdictionTree,
  loadJurisdictions,
} from "../server/rules/jurisdictions.js";

const J = (id: string, parents: string[] = [], type = "test") => ({
  id,
  name: `Name ${id}`,
  type,
  parents,
});

test("the delivered tree loads and a city sits under its State under the federal root", () => {
  const t = loadJurisdictions();
  assert.deepEqual(t.roots(), ["US"]);
  assert.deepEqual(t.chain("NYC"), [
    { id: "NYC", distance: 0 },
    { id: "NY", distance: 1 },
    { id: "US", distance: 2 },
  ]);
  assert.deepEqual(t.chain("US"), [{ id: "US", distance: 0 }]);
});

test("a jurisdiction with two parents lists both at one step and the shared root once", () => {
  const t = new JurisdictionTree([
    J("ROOT"),
    J("P1", ["ROOT"]),
    J("P2", ["ROOT"]),
    J("KID", ["P1", "P2"]),
  ]);
  assert.deepEqual(t.chain("KID"), [
    { id: "KID", distance: 0 },
    { id: "P1", distance: 1 },
    { id: "P2", distance: 1 },
    { id: "ROOT", distance: 2 },
  ]);
});

test("a jurisdiction reachable by a short and a long path takes the short distance", () => {
  const t = new JurisdictionTree([
    J("ROOT"),
    J("MID", ["ROOT"]),
    J("KID", ["MID", "ROOT"]),
  ]);
  assert.equal(t.chain("KID").find((l) => l.id === "ROOT")!.distance, 1);
});

test("a broken tree is refused: unknown parent, cycle, duplicate id, empty type", () => {
  assert.throws(
    () => new JurisdictionTree([J("A", ["MISSING"])]),
    JurisdictionError,
  );
  assert.throws(
    () => new JurisdictionTree([J("A", ["B"]), J("B", ["A"])]),
    /own ancestor/,
  );
  assert.throws(() => new JurisdictionTree([J("A"), J("A")]), /listed twice/);
  assert.throws(
    () => new JurisdictionTree([J("A", [], " ")]),
    /name and a type/,
  );
});

test("asking for a jurisdiction that is not in the tree fails instead of guessing", () => {
  const t = new JurisdictionTree([J("A")]);
  assert.throws(() => t.chain("ZZ"), /not in the tree/);
});
