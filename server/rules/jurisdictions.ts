// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The jurisdiction tree: every governing unit that can issue a rule (federal, State, territory, tribal nation, county, city), with its parents as data. Gives the chain of jurisdictions above one jurisdiction, nearest first, which rule resolution walks.
 * @module rules/jurisdictions
 * @see docs/rules-layout.md; reference_data/jurisdictions.json
 * @remarks
 * Data handled: none - jurisdiction names and parent links only.
 * Access: none - pure computation; the loader reads one local file, and the database copy is read in rules/store.
 */
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

/** One governing unit. `type` is a label for people (federal, state, territory, tribal, county, city); no logic reads it, so a new kind of unit needs no code change. */
export interface Jurisdiction {
  id: string;
  name: string;
  type: string;
  /** Jurisdictions this one sits under. Empty for a root. More than one is allowed (a body that spans several States). */
  parents: string[];
}

/** Thrown for a tree that cannot be trusted (unknown parent, cycle, duplicate id) or a lookup of a jurisdiction that is not in it. */
export class JurisdictionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JurisdictionError";
  }
}

export interface ChainLink {
  id: string;
  /** Steps from the starting jurisdiction: 0 for itself, 1 for a parent, and so on. A jurisdiction reachable by two paths takes the shorter. */
  distance: number;
}

export class JurisdictionTree {
  private byId = new Map<string, Jurisdiction>();

  constructor(list: Jurisdiction[]) {
    for (const j of list) {
      if (!j.id.trim())
        throw new JurisdictionError("A jurisdiction needs an id");
      if (!j.name.trim() || !j.type.trim())
        throw new JurisdictionError(
          `Jurisdiction ${j.id} needs a name and a type`,
        );
      if (this.byId.has(j.id))
        throw new JurisdictionError(`Jurisdiction ${j.id} is listed twice`);
      this.byId.set(j.id, j);
    }
    for (const j of list)
      for (const p of j.parents)
        if (!this.byId.has(p))
          throw new JurisdictionError(
            `Jurisdiction ${j.id} names parent ${p}, which is not in the list`,
          );
    for (const j of list) this.assertNoCycle(j.id);
  }

  private assertNoCycle(start: string): void {
    const seen = new Set<string>();
    const walk = (id: string): void => {
      for (const p of this.byId.get(id)!.parents) {
        if (p === start)
          throw new JurisdictionError(
            `Jurisdiction ${start} is its own ancestor`,
          );
        if (!seen.has(p)) {
          seen.add(p);
          walk(p);
        }
      }
    };
    walk(start);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }
  get(id: string): Jurisdiction {
    const j = this.byId.get(id);
    if (!j)
      throw new JurisdictionError(`Jurisdiction ${id} is not in the tree`);
    return j;
  }
  all(): Jurisdiction[] {
    return [...this.byId.values()];
  }
  /** Jurisdictions with no parent. */
  roots(): string[] {
    return this.all()
      .filter((j) => !j.parents.length)
      .map((j) => j.id);
  }

  /** Steps from the jurisdiction to its farthest root. A root is 0. Used to list rule versions from the top of the tree down. */
  depth(id: string): number {
    return Math.max(...this.chain(id).map((l) => l.distance));
  }

  /** The jurisdiction itself, then everything above it, nearest first. Jurisdictions at the same distance keep the order their children listed their parents. */
  chain(id: string): ChainLink[] {
    this.get(id);
    const out: ChainLink[] = [];
    const seen = new Set<string>([id]);
    let level = [id];
    for (let distance = 0; level.length; distance++) {
      const next: string[] = [];
      for (const at of level) {
        out.push({ id: at, distance });
        for (const p of this.byId.get(at)!.parents)
          if (!seen.has(p)) {
            seen.add(p);
            next.push(p);
          }
      }
      level = next;
    }
    return out;
  }
}

/** Whether a rule jurisdiction is in the tenant's editable scope (the tenant unit and its descendants). A top jurisdiction is never in it: only the software owner changes those rules. */
export function isRuleJurisdictionInAgencyScope(
  tree: JurisdictionTree,
  ruleJurisdictionId: string,
  agencyJurisdictionId?: string | null,
): boolean {
  const target = tree.get(ruleJurisdictionId);
  if (!target.parents.length) return false;
  return Boolean(
    agencyJurisdictionId &&
    tree
      .chain(ruleJurisdictionId)
      .some((link) => link.id === agencyJurisdictionId),
  );
}

/** The starting rows delivered with the product: reference_data/jurisdictions.json. */
export function readJurisdictionFile(
  file = new URL("../../reference_data/jurisdictions.json", import.meta.url),
): Jurisdiction[] {
  const j = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(j.jurisdictions))
    throw new JurisdictionError('Expected a "jurisdictions" array');
  return j.jurisdictions as Jurisdiction[];
}

/** The tree delivered with the product, built from the starting rows. */
export function loadJurisdictions(
  file = new URL("../../reference_data/jurisdictions.json", import.meta.url),
): JurisdictionTree {
  return new JurisdictionTree(readJurisdictionFile(file));
}

let delivered: JurisdictionTree | undefined;
/** The delivered tree, read once. */
export function deliveredJurisdictions(): JurisdictionTree {
  return (delivered ??= loadJurisdictions());
}

/** Whether work done with the delivered tree also holds for `tree`: every delivered jurisdiction is there with the same parents, and none of `ids` was added to it. */
export function matchesDelivered(
  tree: JurisdictionTree,
  ids: Iterable<string>,
): boolean {
  const start = deliveredJurisdictions();
  return (
    start
      .all()
      .every(
        ({ id, parents }) =>
          tree.has(id) && isDeepStrictEqual(tree.get(id).parents, parents),
      ) && [...ids].every((id) => start.has(id) || !tree.has(id))
  );
}

let current: JurisdictionTree | undefined;
/** Sets the tree the application uses, read from the database at start (and again after a jurisdiction is added). */
export function useJurisdictions(tree: JurisdictionTree): void {
  current = tree;
}
/** The tree in use: the one read from the database, or the delivered starting rows before the database has been read. */
export function currentJurisdictions(): JurisdictionTree {
  return current ?? deliveredJurisdictions();
}
