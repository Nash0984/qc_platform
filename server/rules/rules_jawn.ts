// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the rules jawn records pinned in settings/rules-jawn/release-lock.json, checks each file against its SHA-256, and sets the figure of every matching settings/rules parameter from the pinned record, so rules jawn is the one source of each shared figure.
 * @module rules/rules_jawn
 * @see settings/rules-jawn/release-lock.json; scripts/pin_rules_jawn.ts
 * @remarks
 * Data handled: none - public rule records only.
 * Access: none - reads local files.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { RuleRecord } from "./types.js";

/** The folder that holds the pinned rules jawn records and their lock. */
export const RULES_JAWN_DIR = new URL(
  "../../settings/rules-jawn/",
  import.meta.url,
);

/** One pinned record: its path in rules jawn and the SHA-256 of its bytes at the pinned commit. */
export interface PinnedRecord {
  path: string;
  id: string;
  sha256: string;
}

/** The pin: which rules jawn commit the records were copied from, and every record copied. */
export interface ReleaseLock {
  repository: string;
  commit: string;
  records: PinnedRecord[];
}

/** One dated version of a rules jawn rule, reduced to what a figure needs. */
interface PinnedVersion {
  effective: { from?: string; to?: string };
  status?: string;
  value?: unknown;
  legal_basis?: {
    citation?: string;
    role?: string;
    url?: string;
    quote?: string;
    quote_sha256?: string;
  }[];
  evidence?: { verified_by?: string; verified_at?: string };
}

interface PinnedRule {
  path: string;
  id: string;
  former_ids?: string[];
  jurisdiction: string;
  versions: PinnedVersion[];
}

/** The figure a pinned rules jawn record gives for one settings/rules parameter. */
export interface PinnedFigure {
  value: unknown;
  quoteSha256: string[];
  path: string;
}

/** Reads the lock. */
export function readReleaseLock(dir = RULES_JAWN_DIR): ReleaseLock {
  return JSON.parse(
    readFileSync(new URL("release-lock.json", dir), "utf8"),
  ) as ReleaseLock;
}

const sha256 = (bytes: Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

const figureKey = (id: string, jurisdiction: string, from = "", to = "") =>
  [id, jurisdiction, from, to].join("|");

/** Every pinned rules jawn rule. Throws when a pinned file's bytes no longer match the lock, so a hand-edited copy is never read. */
export function readPinnedRules(dir = RULES_JAWN_DIR): PinnedRule[] {
  return readReleaseLock(dir).records.map((record) => {
    const bytes = readFileSync(new URL(`rules/${record.path}`, dir));
    if (sha256(bytes) !== record.sha256)
      throw new Error(
        `settings/rules-jawn/rules/${record.path} does not match its SHA-256 in release-lock.json. Copy it again with npm run rules:jawn:pin.`,
      );
    return {
      ...(JSON.parse(bytes.toString("utf8")) as PinnedRule),
      path: record.path,
    };
  });
}

const idsOf = (rule: PinnedRule): string[] => [
  rule.id,
  ...(rule.former_ids ?? []),
];

/** Every pinned figure, keyed by settings/rules id, jurisdiction and effective dates. */
export function readPinnedFigures(
  rules: PinnedRule[] = readPinnedRules(),
): Map<string, PinnedFigure> {
  return new Map(
    rules.flatMap((rule) =>
      rule.versions
        .filter((version) => version.value !== undefined)
        .flatMap((version) =>
          idsOf(rule).map((id): [string, PinnedFigure] => [
            figureKey(
              id,
              rule.jurisdiction,
              version.effective.from,
              version.effective.to,
            ),
            {
              value: version.value,
              quoteSha256: (version.legal_basis ?? [])
                .map((x) => x.quote_sha256)
                .filter((x): x is string => typeof x === "string"),
              path: rule.path,
            },
          ]),
        ),
    ),
  );
}

/** The pinned figure for one settings/rules parameter, or undefined when rules jawn has no record for its id, jurisdiction and dates. */
export function pinnedFigureFor(
  rule: RuleRecord,
  figures: Map<string, PinnedFigure>,
): PinnedFigure | undefined {
  return figures.get(
    figureKey(
      rule.id,
      rule.jurisdiction,
      rule.effective.from,
      rule.effective.to,
    ),
  );
}

const LAST_DAY = "9999-12-31";

/** True when rules jawn names a person, not Claude, as the one who checked the quote. */
const checkedByPerson = (verifiedBy?: string): boolean =>
  Boolean(verifiedBy?.trim()) && !verifiedBy!.trim().startsWith("Claude");

const overlaps = (
  a: { from?: string; to?: string },
  b: { from?: string; to?: string },
): boolean =>
  (a.from ?? "") <= (b.to ?? LAST_DAY) && (b.from ?? "") <= (a.to ?? LAST_DAY);

/**
 * A settings/rules record for a dated rules jawn figure that settings/rules has no version for, copied from the newest settings/rules version of the same rule.
 * It is evidence tier 2 (taken from rules jawn, whose quote this project has not checked against a stored copy of the document). It is signed only when rules jawn names a person as the checker, so a quote only Claude read stays provisional until a person signs it (domain/qc_rules unsignedWeakRules).
 */
function recordFromPinnedVersion(
  template: RuleRecord,
  rule: PinnedRule,
  version: PinnedVersion,
  commit: string,
): RuleRecord {
  const basis =
    (version.legal_basis ?? []).find((b) => b.role === "sets" && b.quote) ??
    (version.legal_basis ?? []).find((b) => b.quote);
  return {
    ...template,
    effective: {
      from: version.effective.from ?? template.effective.from,
      ...(version.effective.to ? { to: version.effective.to } : {}),
    },
    value: version.value,
    status: "active",
    source: {
      citation: basis?.citation ?? template.source.citation,
      snippet: basis?.quote,
      snippetHash: basis?.quote_sha256,
      url: basis?.url,
      tier: 2,
      ...(checkedByPerson(version.evidence?.verified_by)
        ? {
            verifiedBy: version.evidence?.verified_by,
            verifiedAt: version.evidence?.verified_at,
          }
        : {}),
    },
    notes: `From rules jawn ${rule.path} at commit ${commit.slice(0, 8)}. Rules jawn records the check as: ${version.evidence?.verified_by ?? "none"}.`,
  };
}

/**
 * Sets each parameter's figure from its pinned rules jawn record, and adds the dated figures rules jawn has for a rule that settings/rules has no version for (such as a new federal fiscal year). A parameter rules jawn has no record for keeps its own figure.
 */
export function applyPinnedFigures(
  rules: RuleRecord[],
  pinnedRules: PinnedRule[] = readPinnedRules(),
  commit: string = readReleaseLock().commit,
): RuleRecord[] {
  const figures = readPinnedFigures(pinnedRules);
  const updated = rules.map((rule) => {
    if (rule.value === undefined) return rule;
    const pinned = pinnedFigureFor(rule, figures);
    return pinned ? { ...rule, value: pinned.value } : rule;
  });
  const added = pinnedRules.flatMap((pinned) => {
    const versions = updated
      .filter(
        (r) =>
          r.value !== undefined &&
          r.jurisdiction === pinned.jurisdiction &&
          idsOf(pinned).includes(r.id),
      )
      .sort((a, b) => a.effective.from.localeCompare(b.effective.from));
    const template = versions.at(-1);
    if (!template) return [];
    return pinned.versions
      .filter(
        (v) =>
          v.value !== undefined &&
          v.status === "active" &&
          versions.every((r) => !overlaps(r.effective, v.effective)),
      )
      .map((v) => recordFromPinnedVersion(template, pinned, v, commit));
  });
  return [...updated, ...added];
}
