// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Writes a learned second-look rule list into a delivery folder as a CSV, a model card and a manifest entry with SHA-256 digests of the list, the card and the scoring code that runs it (`codeSha256`), so the same loader, back-test and promotion gates that handle delivered lists handle it.
 * @module domain/second_look_publish
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: rule text and counts only; no case data.
 * Access: none - a release step run from the command line. Lists with seeded labels are refused for the live delivery folder.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import {
  elementListFile,
  isElementCode,
  type ElementModel,
} from "./second_look_elements.js";
import { runningCodeSha256, SECOND_LOOK_DIR } from "./second_look_rules.js";
import type { TrainResult } from "./second_look_train.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const NAME = /^learned_[a-z0-9_]{1,60}\.csv$/;
const sha = (b: string | Buffer) =>
  createHash("sha256").update(b).digest("hex");
const fixed = (n: number, d: number) => n.toFixed(d);
const cell = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function learnedCsv(r: TrainResult): string {
  const head = [
    "rank",
    "role",
    "rule",
    "hh",
    "pool",
    "precision_train",
    "precision_train_lcb",
    "dollars_per_flag_train",
    "n_flagged_state",
  ];
  const rows = r.list.rules.map((x) =>
    [
      x.rank,
      cell(x.role),
      cell(x.text),
      cell(x.stratum),
      cell(x.pool),
      fixed(x.precisionTrain, 6),
      fixed(x.precisionTrainLcb, 6),
      fixed(x.dollarsPerFlagTrain, 2),
      x.nFlaggedState,
    ].join(","),
  );
  return [head.map(cell).join(","), ...rows].join("\n") + "\n";
}

export interface PublishedLearned {
  file: string;
  csvSha256: string;
  cardSha256: string;
  codeSha256: string;
}

/**
 * Adds a learned list to a delivery folder. The manifest records the CSV digest, and a `learned` entry records the card file, its digest, the scoring code digest (`codeSha256`, from SCORING_CODE_FILES in second_look_rules.ts) and whether the labels were real.
 * Refuses: a name not shaped `learned_*.csv`, a list with no rules, and seeded labels written to the live delivery folder.
 */
export function publishLearned(
  dir: string,
  file: string,
  r: TrainResult,
  elementCode?: string,
): PublishedLearned {
  if (!NAME.test(file))
    throw new Error("learned list file names look like learned_name.csv");
  if (r.card.provenance === "public_reference")
    throw new Error(
      "Public-reference hypotheses cannot be published as agency candidates. Evaluate them on the agency’s own closed random QC reviews through the local training workflow.",
    );
  if (!r.list.rules.length)
    throw new Error("nothing to publish: the learner kept no rules");
  if (
    elementCode !== undefined &&
    (!isElementCode(elementCode) ||
      !new RegExp(`^learned_el${elementCode}_[a-f0-9]{32}\\.csv$`).test(file))
  )
    throw new Error(
      "element candidate file must identify its code and unique run",
    );
  if (
    r.card.provenance === "seeded" &&
    resolve(dir) === resolve(SECOND_LOOK_DIR)
  )
    throw new Error(
      "seeded labels cannot be published into the live delivery folder",
    );
  mkdirSync(join(dir, "lists"), { recursive: true });
  mkdirSync(join(dir, "cards"), { recursive: true });
  // Atomic mkdir is a cross-process exclusion primitive. A busy publisher is
  // reported explicitly; never delete someone else's lock or replace a manifest.
  const lock = join(dir, ".publish.lock");
  mkdirSync(lock);
  try {
    const code = runningCodeSha256();
    const csv = learnedCsv(r);
    const cardFile = file.replace(/\.csv$/, ".card.json");
    const card = JSON.stringify(r.card, null, 1) + "\n";
    const mp = join(dir, "MANIFEST.json");
    let m: {
      sha256?: Record<string, string>;
      learned?: Record<string, unknown>;
      elementCandidates?: Record<string, string>;
      [k: string]: unknown;
    } = {};
    if (existsSync(mp)) {
      m = JSON.parse(readFileSync(mp, "utf8"));
    }
    const prior = m.learned?.[file] as
      { cardSha256?: string; codeSha256?: string } | undefined;
    if (
      prior &&
      (m.sha256?.[file] !== sha(csv) ||
        prior.cardSha256 !== sha(card) ||
        prior.codeSha256 !== code)
    )
      throw new Error(
        `Published artifacts are immutable: choose a new candidate name for ${file}`,
      );
    for (const [path, bytes] of [
      [join(dir, "lists", file), csv],
      [join(dir, "cards", cardFile), card],
    ]) {
      if (existsSync(path)) {
        if (readFileSync(path, "utf8") !== bytes)
          throw new Error(
            `Published artifacts are immutable: choose a new candidate name for ${file}`,
          );
      } else writeFileSync(path, bytes, { flag: "wx" });
    }
    m.sha256 = { ...(m.sha256 ?? {}), [file]: sha(csv) };
    m.learned = {
      ...(m.learned ?? {}),
      [file]: {
        cardFile,
        cardSha256: sha(card),
        codeSha256: code,
        provenance: r.card.provenance,
        claimAllowed: r.card.claimAllowed,
      },
    };
    if (elementCode)
      m.elementCandidates = { ...m.elementCandidates, [file]: elementCode };
    writeFileSync(mp + ".tmp", JSON.stringify(m, null, 2) + "\n");
    renameSync(mp + ".tmp", mp);
    return {
      file,
      csvSha256: sha(csv),
      cardSha256: sha(card),
      codeSha256: code,
    };
  } finally {
    rmSync(lock, { recursive: true });
  }
}

/**
 * Publishes the per-element lists a trained element model kept, one list and one card per code, and records which codes have a list in the manifest's `elements` entry.
 * The manifest then names exactly this set. A code that has no list is simply absent, and the check before approval reports no rule for it.
 * Refuses a model with no list at all, and seeded labels in the live delivery folder (the same rule as any learned list).
 */
export function publishElementLists(
  dir: string,
  model: ElementModel,
): PublishedLearned[] {
  const codes = Object.keys(model.trained).sort(comparePaths);
  if (!codes.length)
    throw new Error("nothing to publish: no element code kept a rule");
  const out = codes.map((c) =>
    publishLearned(dir, elementListFile(c), model.trained[c]),
  );
  const mp = join(dir, "MANIFEST.json");
  const lock = join(dir, ".publish.lock");
  mkdirSync(lock);
  try {
    const m = JSON.parse(readFileSync(mp, "utf8")) as {
      elements?: Record<string, string>;
    };
    m.elements = {
      ...m.elements,
      ...Object.fromEntries(codes.map((c) => [c, elementListFile(c)])),
    };
    writeFileSync(mp + ".tmp", JSON.stringify(m, null, 2) + "\n");
    renameSync(mp + ".tmp", mp);
  } finally {
    rmSync(lock, { recursive: true });
  }
  return out;
}
