// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the manifest of a release package (X-21.3): app version, commit, change notes, and every rule edition in config/rules with its effective dates, source hash and record hash, plus a hash of each rule file. The same input always gives the same manifest.
 * @module domain/releasePackage
 * @see X-21.3; config/rules; docs/CHANGELOG.md
 * @remarks
 * Data handled: none - rule records and change notes only.
 * Access: none - pure computation; run by the release script, not by any route.
 */
import { createHash } from "node:crypto";
import { hashSnippet } from "../rules/integrity.js";
import type { RuleRecord } from "../rules/types.js";

const sha256 = (text: string): string =>
  createHash("sha256").update(text, "utf8").digest("hex");

/** One rule edition the release carries: one rule record for one effective period. */
export type ReleaseEdition = {
  id: string;
  layer: string;
  jurisdiction: string;
  office: string | null;
  file: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  /** SHA-256 of the quoted source passage (source.snippetHash, or the hash of the snippet when none is recorded). Null when the rule quotes no passage. */
  sourceHash: string | null;
  /** SHA-256 of the whole rule record as written in the file, so any change to the edition changes this value. */
  recordHash: string;
};

export type ReleasePackage = {
  format: "qcp-release/1";
  version: string;
  commit: string;
  /** True when the build had changes not in the commit. Such a package is for testing only. */
  uncommitted: boolean;
  changeNotes: { file: string; sha256: string; latest: string | null };
  ruleFiles: { file: string; sha256: string; editions: number }[];
  editions: ReleaseEdition[];
};

export type ReleaseInput = {
  version: string;
  commit: string;
  uncommitted?: boolean;
  /** Each file under config/rules, by name, with its exact text. */
  ruleFiles: { file: string; text: string }[];
  /** The change notes file (docs/CHANGELOG.md) by name, with its text. */
  changeNotes: { file: string; text: string };
};

/**
 * X-21.3: the manifest of a release package. It names the app version and commit, the change notes, and every rule edition with its effective dates and source hash.
 * The same input always gives the same manifest. The State applies a package on its own schedule; nothing here fetches or installs anything.
 */
export function buildReleasePackage(input: ReleaseInput): ReleasePackage {
  if (!/^\d+\.\d+\.\d+([-+][\w.-]+)?$/.test(input.version))
    throw new Error(
      `"${input.version}" is not a version. Use the package.json version, such as 1.2.0`,
    );
  if (!/^[0-9a-f]{40}$/.test(input.commit))
    throw new Error(
      `"${input.commit}" is not a full commit id. Use the 40-character id from git`,
    );
  const editions: ReleaseEdition[] = [];
  const ruleFiles = [...input.ruleFiles]
    .sort((a, b) => a.file.localeCompare(b.file))
    .map(({ file, text }) => {
      const j = JSON.parse(text) as { rules?: RuleRecord[] };
      if (!Array.isArray(j.rules))
        throw new Error(`${file}: expected a "rules" array`);
      for (const r of j.rules) {
        const snippet = r.source?.snippet;
        editions.push({
          id: r.id,
          layer: r.layer,
          jurisdiction: r.jurisdiction,
          office: r.office ?? null,
          file,
          effectiveFrom: r.effective.from,
          effectiveTo: r.effective.to ?? null,
          sourceHash:
            r.source?.snippetHash ?? (snippet ? hashSnippet(snippet) : null),
          recordHash: sha256(JSON.stringify(r)),
        });
      }
      return { file, sha256: sha256(text), editions: j.rules.length };
    });
  const key = (e: ReleaseEdition) =>
    [e.id, e.layer, e.jurisdiction, e.office ?? "", e.effectiveFrom].join("|");
  editions.sort((a, b) => key(a).localeCompare(key(b)));
  for (let i = 1; i < editions.length; i++)
    if (key(editions[i]) === key(editions[i - 1]))
      throw new Error(
        `Two rule editions share ${key(editions[i])} (${editions[i - 1].file}, ${editions[i].file}). Give each edition its own start date`,
      );
  const latest =
    /^##\s+(.+)$/m.exec(input.changeNotes.text)?.[1]?.trim() ?? null;
  return {
    format: "qcp-release/1",
    version: input.version,
    commit: input.commit,
    uncommitted: input.uncommitted ?? false,
    changeNotes: {
      file: input.changeNotes.file,
      sha256: sha256(input.changeNotes.text),
      latest,
    },
    ruleFiles,
    editions,
  };
}
