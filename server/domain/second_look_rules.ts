// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Loads the delivered second-look rule lists (Giannella snap_qc, public-data prior) into typed conditions with no eval, refuses a file, or a learned list's model card, whose SHA-256 differs from the manifest, refuses a learned list published by, or a delivered list checked against, scoring code other than the code running now (`codeSha256`, from the one list `SCORING_CODE_FILES`), and screens one case: flagged, not flagged, or unavailable with the inputs it lacked.
 * @module domain/second_look_rules
 * @see docs/SECOND_LOOK_DESIGN.md; settings/screening/giannella-snap-qc/UPSTREAM_LISTS_README.md; 7 CFR 275.11
 * @remarks
 * Data handled: rule lists and the numeric features of one case (no names, addresses or identifiers); nothing is stored here.
 * Access: none - pure computation and a read of vendored files and of the scoring code files; the caller decides who may screen a case.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FEATURE_NAMES,
  type FeatureName,
  type FeatureSet,
} from "./second_look_features.js";

export type Op = "<" | "<=" | ">" | ">=";
export interface Condition {
  feature: FeatureName;
  op: Op;
  value: number;
}
export type Stratum = "1" | "2-3" | "4+";
export const STRATA: readonly Stratum[] = ["1", "2-3", "4+"];
export interface SecondLookRule {
  rank: number;
  role: "core" | "buffer";
  stratum: Stratum;
  /** Where the rule was mined: the national pool or this State's own cases. */
  pool: "national" | "state";
  conditions: Condition[];
  /** The rule as written upstream, kept for display. */
  text: string;
  /** Upstream training evidence. Provenance only: it is the public-data prior, not Delaware evidence. */
  precisionTrain: number;
  precisionTrainLcb: number;
  dollarsPerFlagTrain: number;
  nFlaggedState: number;
}
export interface RuleList {
  fileSha256: string;
  rules: SecondLookRule[];
  /** Rules in the delivered file that were left out because they read a protected input (PROTECTED_INPUTS). Absent on a list built in memory. */
  withheld?: number;
}

/** Limits: a delivered list is about 40 KB; anything far larger is refused before it is read or parsed. */
export const LIMITS = {
  fileBytes: 1_048_576,
  rows: 10_000,
  columns: 60,
  fieldChars: 2_000,
  conditions: 12,
} as const;

const FEATURES: ReadonlySet<string> = new Set(FEATURE_NAMES);
/**
 * Inputs no screen may read: disability and age are protected under 7 CFR 272.6(a), which bars discrimination in any aspect of program administration.
 * This is a federal floor, not a jurisdiction setting, so no deployment can turn it off. A delivered rule that reads one is left out when the list loads,
 * and the number left out is kept in `RuleList.withheld`. The file and its digest stay as delivered.
 */
export const PROTECTED_INPUTS: readonly FeatureName[] = ["elderly_disabled_i"];
const PROTECTED: ReadonlySet<string> = new Set(PROTECTED_INPUTS);
const COND =
  /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*(<=|>=|<|>)\s*(-?\d+(?:\.\d+)?)\s*$/;
const PLAIN = /^-?\d+(?:\.\d+)?$/;

export class RuleListError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuleListError";
  }
}
/** Untrusted text goes into messages quoted and cut short. */
const q = (t: string) =>
  JSON.stringify(t.length > 80 ? t.slice(0, 80) + "..." : t);

/** A rule is a list of `feature op number` tests joined by `&`. Anything else is rejected, never interpreted. */
export function parseRule(text: string): Condition[] {
  if (text.length > LIMITS.fieldChars)
    throw new RuleListError("rule text is too long");
  const parts = text.split("&");
  if (!text.trim() || parts.length > LIMITS.conditions)
    throw new RuleListError(`rule has no conditions or too many: ${q(text)}`);
  return parts.map((p) => {
    const m = COND.exec(p);
    if (!m) throw new RuleListError(`condition not understood: ${q(p.trim())}`);
    const [, feature, op, n] = m;
    if (!FEATURES.has(feature))
      throw new RuleListError(`unknown feature ${q(feature)}`);
    const value = Number(n);
    if (!Number.isFinite(value))
      throw new RuleListError(`number not finite: ${q(n)}`);
    return { feature: feature as FeatureName, op: op as Op, value: value + 0 };
  });
}

/** Strict CSV reader (RFC 4180): a quote may only open a field, a closing quote must be followed by a comma or a line end, and size limits apply. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let inQ = false;
  let afterQ = false;
  let atStart = true;
  const endField = () => {
    if (f.length > LIMITS.fieldChars) throw new RuleListError("field too long");
    row.push(f);
    if (row.length > LIMITS.columns)
      throw new RuleListError("too many columns");
    f = "";
    afterQ = false;
    atStart = true;
  };
  const endRow = () => {
    endField();
    if (row.length > 1 || row[0] !== "") {
      rows.push(row);
      if (rows.length > LIMITS.rows + 1)
        throw new RuleListError("too many rows");
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else {
          inQ = false;
          afterQ = true;
        }
      } else f += c;
      if (f.length > LIMITS.fieldChars)
        throw new RuleListError("field too long");
      continue;
    }
    if (c === ",") {
      endField();
      continue;
    }
    if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
      continue;
    }
    if (afterQ) throw new RuleListError("text after a closing quote");
    if (c === '"') {
      if (!atStart) throw new RuleListError("quote inside an unquoted field");
      inQ = true;
      atStart = false;
      continue;
    }
    atStart = false;
    f += c;
  }
  if (inQ) throw new RuleListError("unterminated quote in rule list file");
  if (f !== "" || row.length) endRow();
  return rows;
}

const REQUIRED = [
  "rank",
  "role",
  "rule",
  "hh",
  "pool",
  "precision_train",
  "precision_train_lcb",
  "dollars_per_flag_train",
  "n_flagged_state",
] as const;
const num = (s: string, what: string) => {
  if (!PLAIN.test(s))
    throw new RuleListError(`${what} is not a plain number: ${q(s)}`);
  return Number(s) + 0;
};
const int = (s: string, what: string) => {
  const n = num(s, what);
  if (!Number.isSafeInteger(n))
    throw new RuleListError(`${what} is not a whole number: ${q(s)}`);
  return n;
};
const unit = (s: string, what: string) => {
  const n = num(s, what);
  if (n < 0 || n > 1)
    throw new RuleListError(`${what} must be between 0 and 1: ${q(s)}`);
  return n;
};

/**
 * Parses list text that has ALREADY been checked against a trusted digest by `loadRuleList`. Not exported on purpose:
 * a caller-supplied digest would prove nothing. Throws RuleListError on anything unexpected; a half-loaded list is never returned.
 */
function parseRuleListText(
  csv: string,
  fileSha256: string,
  requireEveryBand: boolean,
): RuleList {
  const [head, ...body] = parseCsv(
    csv.charCodeAt(0) === 0xfeff ? csv.slice(1) : csv,
  );
  if (!head) throw new RuleListError("rule list file is empty");
  if (new Set(head).size !== head.length)
    throw new RuleListError("rule list has a repeated column name");
  const col = new Map(head.map((h, i) => [h, i] as const));
  for (const r of REQUIRED)
    if (!col.has(r))
      throw new RuleListError(`rule list is missing column ${q(r)}`);
  const seen = new Set<number>();
  const delivered = body
    .map((r, n) => {
      if (r.length !== head.length)
        throw new RuleListError(
          `row ${n + 2} has ${r.length} fields, expected ${head.length}`,
        );
      const get = (k: (typeof REQUIRED)[number]) => r[col.get(k)!];
      const rank = int(get("rank"), "rank");
      if (rank < 1 || seen.has(rank))
        throw new RuleListError(`rank ${rank} is repeated or below 1`);
      seen.add(rank);
      const role = get("role"),
        stratum = get("hh"),
        pool = get("pool");
      if (role !== "core" && role !== "buffer")
        throw new RuleListError(`unknown role ${q(role)}`);
      if (stratum !== "1" && stratum !== "2-3" && stratum !== "4+")
        throw new RuleListError(`unknown household stratum ${q(stratum)}`);
      if (pool !== "national" && pool !== "state")
        throw new RuleListError(`unknown pool ${q(pool)}`);
      const text = get("rule");
      const precisionTrain = unit(get("precision_train"), "precision_train"),
        precisionTrainLcb = unit(
          get("precision_train_lcb"),
          "precision_train_lcb",
        );
      if (precisionTrainLcb > precisionTrain)
        throw new RuleListError(
          `rank ${rank}: lower bound is above the precision`,
        );
      const dollarsPerFlagTrain = num(
        get("dollars_per_flag_train"),
        "dollars_per_flag_train",
      );
      if (dollarsPerFlagTrain < 0)
        throw new RuleListError(`rank ${rank}: dollars per flag is negative`);
      const nFlaggedState = int(get("n_flagged_state"), "n_flagged_state");
      if (nFlaggedState < 0)
        throw new RuleListError(`rank ${rank}: flagged count is negative`);
      return {
        rank,
        role,
        stratum,
        pool,
        conditions: parseRule(text),
        text,
        precisionTrain,
        precisionTrainLcb,
        dollarsPerFlagTrain,
        nFlaggedState,
      } satisfies SecondLookRule;
    })
    .sort((a, b) => a.rank - b.rank);
  const rules = delivered.filter(
    (r) => !r.conditions.some((c) => PROTECTED.has(c.feature)),
  );
  if (requireEveryBand)
    for (const st of STRATA)
      if (!rules.some((r) => r.stratum === st && r.role === "core"))
        throw new RuleListError(
          `rule list has no core rule for household stratum ${st}`,
        );
  return { fileSha256, rules, withheld: delivered.length - rules.length };
}

/** Reads a list file once, refuses it if it is too large or not a regular file, then refuses it unless its SHA-256 equals the trusted digest. The digest must come from a separate, trusted source. */
export function loadRuleList(
  path: string,
  expectedSha256: string,
  opts: { requireEveryBand?: boolean } = {},
): RuleList {
  const fd = openSync(path, "r");
  let bytes: Buffer;
  try {
    const st = fstatSync(fd);
    if (!st.isFile())
      throw new RuleListError("rule list is not a regular file");
    if (st.size > LIMITS.fileBytes)
      throw new RuleListError("rule list file is too large");
    bytes = Buffer.alloc(st.size);
    let off = 0;
    while (off < st.size) {
      const n = readSync(fd, bytes, off, st.size - off, off);
      if (n === 0) break;
      off += n;
    }
    if (off !== st.size)
      throw new RuleListError("rule list changed while it was read");
  } finally {
    closeSync(fd);
  }
  const sha = createHash("sha256").update(bytes).digest("hex");
  if (
    !/^[0-9a-f]{64}$/i.test(expectedSha256) ||
    sha !== expectedSha256.toLowerCase()
  )
    throw new RuleListError(
      `rule list ${basename(path)} does not match its manifest digest. Restore the file from its delivery, or publish the list again, before it is used`,
    );
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new RuleListError("rule list is not valid UTF-8");
  }
  return parseRuleListText(text, sha, opts.requireEveryBand ?? true);
}

const loaded = new Map<
  string,
  { sig: string; manifestSig: string; cardPath?: string; list: RuleList }
>();
const fileSig = (path: string) => {
  try {
    const st = statSync(path);
    return `${st.ino}:${st.size}:${st.mtimeMs}`;
  } catch {
    throw new RuleListError(`${q(basename(path))} cannot be read`);
  }
};

/**
 * The scoring code of a rule list: the files that turn a certified case into features and run a list's rules on them.
 * This is the one list. second_look_publish.ts records its digest in the manifest as `learned[file].codeSha256`, the manifest's own
 * `codeSha256` records it for the delivered lists, and loadDeliveredList refuses a list whose recorded digest differs from the code running now.
 * Paths are from the repository root, in this fixed order. calc.ts is left out: the features read its result type only.
 */
export const SCORING_CODE_FILES = [
  "server/domain/second_look_features.ts",
  "server/domain/second_look_rules.ts",
  "server/domain/conformal_calibration.ts",
  "server/domain/second_look_voting.ts",
] as const;
/**
 * The package root: the nearest folder at or above `from` that holds package.json. The scoring files are named from there, so the
 * digest does not depend on how deep the running module sits (source run by tsx, or a compiled copy inside the package). A deployment
 * that ships no package root, or no scoring source, is refused by scoringCodeSha256 with the missing file named.
 */
export function packageRoot(from: string | URL = import.meta.url): string {
  let dir = dirname(fileURLToPath(from));
  for (;;) {
    if (existsSync(join(dir, "package.json"))) return dir;
    const up = dirname(dir);
    if (up === dir)
      throw new RuleListError(
        "no package.json was found above the running code, so the scoring code cannot be found to check a rule list. Deploy the release package with its package.json and server folder",
      );
    dir = up;
  }
}

/**
 * SHA-256 of the scoring code under `root`: the digest of the `sha256sum` lines (`<hex>  <path>`, one per file in SCORING_CODE_FILES order).
 * The same value as `sha256sum server/domain/second_look_features.ts server/domain/second_look_rules.ts server/domain/conformal_calibration.ts server/domain/second_look_voting.ts | sha256sum` run from the repository root.
 */
export function scoringCodeSha256(root: string = packageRoot()): string {
  const lines = SCORING_CODE_FILES.map((f) => {
    let bytes: Buffer;
    try {
      bytes = readFileSync(join(root, f));
    } catch {
      throw new RuleListError(
        `the scoring code file ${q(f)} cannot be read, so no rule list can be checked against it. Restore the file from the release package`,
      );
    }
    return `${createHash("sha256").update(bytes).digest("hex")}  ${f}\n`;
  }).join("");
  return createHash("sha256").update(lines).digest("hex");
}

/** Read once when this module loads, so it is the code this process runs. A file that could not be read is reported at each use. */
const RUNNING_CODE: { sha256: string } | { error: RuleListError } = (() => {
  try {
    return { sha256: scoringCodeSha256() };
  } catch (e) {
    return { error: e as RuleListError };
  }
})();
/** The scoring code digest of this process. Throws RuleListError when a scoring code file could not be read at start. */
export function runningCodeSha256(): string {
  if ("error" in RUNNING_CODE) throw RUNNING_CODE.error;
  return RUNNING_CODE.sha256;
}

/**
 * Refuses a list whose recorded scoring code digest is missing or is not the running code's.
 * A learned list's digest is in its `learned` entry, written by publish. A delivered list's digest is the manifest's own `codeSha256`:
 * the code the delivered lists were last checked against (test/second_look_rules.independent.test.ts reads them apart from this code).
 */
function checkCode(file: string, entry: unknown, learned: boolean): void {
  const e = (entry ?? {}) as { codeSha256?: unknown };
  const where = learned
    ? `the manifest entry for ${q(file)}`
    : "the manifest of the delivered lists";
  const redo = learned
    ? `Publish ${q(file)} again with the code running now, prepare new evidence for it, then approve it again`
    : `Check the delivered lists against the code running now, record that code's digest as codeSha256 in MANIFEST.json, prepare new evidence for ${q(file)}, then approve it again`;
  if (typeof e.codeSha256 !== "string" || !SHA256_HEX.test(e.codeSha256))
    throw new RuleListError(`${where} names no scoring code digest. ${redo}`);
  if (e.codeSha256 !== runningCodeSha256())
    throw new RuleListError(
      `${q(file)} was ${learned ? "published by" : "checked against"} scoring code that differs from the code running now. ${redo}`,
    );
}

/** The card file name and digest that second_look_publish.ts writes for a learned list. */
const CARD_FILE = /^learned_[a-z0-9_]{1,60}\.card\.json$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * Checks a learned list's model card against the digest its manifest entry records, so a card edited after publishing (provenance, claim, training counts) is refused like an edited list.
 * Returns the card path, whose file signature then joins the cache key.
 */
function checkCard(dir: string, file: string, entry: unknown): string {
  const e = (entry ?? {}) as { cardFile?: unknown; cardSha256?: unknown };
  const redo = `Publish ${q(file)} again, which writes the list, its card and the manifest together, then prepare new evidence for it`;
  if (
    typeof e.cardFile !== "string" ||
    !CARD_FILE.test(e.cardFile) ||
    typeof e.cardSha256 !== "string" ||
    !SHA256_HEX.test(e.cardSha256)
  )
    throw new RuleListError(
      `the manifest entry for ${q(file)} names no model card digest. ${redo}`,
    );
  const cardPath = join(dir, "cards", e.cardFile);
  let bytes: Buffer;
  try {
    bytes = readFileSync(cardPath);
  } catch {
    throw new RuleListError(
      `the model card of ${q(file)} cannot be read. ${redo}`,
    );
  }
  if (createHash("sha256").update(bytes).digest("hex") !== e.cardSha256)
    throw new RuleListError(
      `the model card of ${q(file)} does not match its manifest digest. ${redo}`,
    );
  return cardPath;
}

/**
 * Loads a list by file name from a directory whose MANIFEST.json records the trusted digests.
 * Every list's scoring code digest is checked against the running code (checkCode), and a learned list's model card against its recorded digest (checkCard).
 * The running code is fixed for the life of the process, so a cached load needs no new code check.
 * A list already read and checked is reused only while the file, its card and the manifest are byte-for-byte the same files
 * (same inode, size and modification time); any change reads and checks the digests again.
 */
export function loadDeliveredList(dir: string, file: string): RuleList {
  if (basename(file) !== file)
    throw new RuleListError("list file name must not contain a path");
  const manifestPath = join(dir, "MANIFEST.json"),
    listPath = join(dir, "lists", file);
  const key = `${manifestPath}|${file}`;
  const listSig = fileSig(listPath),
    manifestSig = fileSig(manifestPath);
  const hit = loaded.get(key);
  // The card path comes from the manifest, so it is the same path while the manifest is unchanged.
  if (
    hit &&
    hit.manifestSig === manifestSig &&
    hit.sig === listSig + (hit.cardPath ? `|${fileSig(hit.cardPath)}` : "")
  )
    return hit.list;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    sha256?: Record<string, string>;
    learned?: Record<string, unknown>;
    codeSha256?: unknown;
  };
  const sha =
    manifest.sha256 && Object.hasOwn(manifest.sha256, file)
      ? manifest.sha256[file]
      : undefined;
  if (!sha) throw new RuleListError(`${q(file)} is not in the manifest`);
  // A learned list may cover only some household bands; a band with no rule then reports "no rules for band" instead of refusing the whole list.
  const learned =
    manifest.learned !== undefined && Object.hasOwn(manifest.learned, file);
  checkCode(file, learned ? manifest.learned![file] : manifest, learned);
  const cardPath = learned
    ? checkCard(dir, file, manifest.learned![file])
    : undefined;
  const sig = listSig + (cardPath ? `|${fileSig(cardPath)}` : "");
  const list = loadRuleList(listPath, sha, { requireEveryBand: !learned });
  loaded.set(key, { sig, manifestSig, cardPath, list });
  return list;
}

/** File names in the manifest, sorted; the lists a setting may choose from. */
export function deliveredListNames(dir: string): string[] {
  const m = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as {
    sha256?: Record<string, string>;
  };
  return Object.keys(m.sha256 ?? {}).sort((a, b) => a.localeCompare(b));
}

/** Where the delivered rule lists and their manifest live. */
export const SECOND_LOOK_DIR = "settings/screening/giannella-snap-qc";

/**
 * Each agency gets its own manifest and learned-list directory. Shared delivered
 * lists are copied from the product bundle; agency-trained artifacts never share
 * a filesystem namespace or list inventory with another agency.
 */
export function agencySecondLookDir(agencyId: string): string {
  const suffix = createHash("sha256")
    .update(agencyId)
    .digest("hex")
    .slice(0, 24);
  const dir = join(SECOND_LOOK_DIR, "agencies", suffix);
  // Startup must not rewrite approved artifacts or discard candidate scope entries.
  // New deliveries are an explicit publication, not a side effect of constructing a service.
  if (existsSync(join(dir, "MANIFEST.json"))) return dir;
  mkdirSync(join(dir, "lists"), { recursive: true });
  mkdirSync(join(dir, "cards"), { recursive: true });
  const base = JSON.parse(
    readFileSync(join(SECOND_LOOK_DIR, "MANIFEST.json"), "utf8"),
  ) as {
    sha256?: Record<string, string>;
    [key: string]: unknown;
  };
  const manifestPath = join(dir, "MANIFEST.json");
  const previous = existsSync(manifestPath)
    ? (JSON.parse(readFileSync(manifestPath, "utf8")) as {
        sha256?: Record<string, string>;
        learned?: Record<string, { cardFile?: string }>;
      })
    : {};
  for (const file of Object.keys(base.sha256 ?? {})) {
    const target = join(dir, "lists", file);
    const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
    copyFileSync(join(SECOND_LOOK_DIR, "lists", file), temporary);
    renameSync(temporary, target);
  }
  const learned = previous.learned ?? {};
  const learnedDigests = Object.fromEntries(
    Object.keys(learned)
      .filter((file) => previous.sha256?.[file])
      .map((file) => [file, previous.sha256![file]]),
  );
  const merged = {
    ...base,
    sha256: { ...base.sha256, ...learnedDigests },
    ...(Object.keys(learned).length ? { learned } : {}),
  };
  const tmp = `${manifestPath}.${process.pid}.${randomUUID()}.tmp`;
  writeFileSync(tmp, JSON.stringify(merged, null, 2) + "\n");
  renameSync(tmp, manifestPath);
  return dir;
}

export const strataOf = (hh: number): Stratum => {
  if (!Number.isInteger(hh) || hh < 1)
    throw new RuleListError(
      "household size must be a whole number of at least 1",
    );
  return hh === 1 ? "1" : hh <= 3 ? "2-3" : "4+";
};

export type Tri = true | false | "unknown";
export type CaseSecondLook =
  | { status: "flagged"; firedRanks: number[]; topRank: number }
  | { status: "not_flagged" }
  | {
      status: "unavailable";
      reason:
        | "household_size_unavailable"
        | "rule_inputs_unavailable"
        | "no_rules_for_band";
      needs: string[];
    };

const test = (c: Condition, f: FeatureSet): Tri => {
  const x = f[c.feature];
  if (!x.ok) return "unknown";
  switch (c.op) {
    case "<":
      return x.value < c.value;
    case "<=":
      return x.value <= c.value;
    case ">":
      return x.value > c.value;
    default:
      return x.value >= c.value;
  }
};
/** Three-valued AND: one false condition settles the rule as false even when another input is missing. */
export const ruleResult = (r: SecondLookRule, f: FeatureSet): Tri => {
  let unknown = false;
  for (const c of r.conditions) {
    const t = test(c, f);
    if (t === false) return false;
    if (t === "unknown") unknown = true;
  }
  return unknown ? "unknown" : true;
};

/** A list's active rules grouped by household band, built once so a whole monthly file does not rescan every rule for every case. */
export interface RuleIndex {
  byStratum: Map<Stratum, SecondLookRule[]>;
}
export function indexRules(
  list: RuleList,
  roles: ("core" | "buffer")[] = ["core"],
): RuleIndex {
  if (!roles.length) throw new RuleListError("no rule roles are active");
  const byStratum = new Map<Stratum, SecondLookRule[]>(
    STRATA.map((s) => [s, []]),
  );
  for (const r of list.rules)
    if (roles.includes(r.role)) byStratum.get(r.stratum)!.push(r);
  return { byStratum };
}

/**
 * Flagged when any active rule for the household's size band fires (a rule that fired is certain, whatever else is missing).
 * Not flagged only when at least one active rule exists for the band, every one could be checked, and none fired.
 * Otherwise unavailable, naming the inputs: a missing fact, or a list with nothing for this band, never reads as "not flagged".
 */
export function secondLookIndexed(
  idx: RuleIndex,
  f: FeatureSet,
): CaseSecondLook {
  const hh = f.HH_size_n;
  if (!hh.ok)
    return {
      status: "unavailable",
      reason: "household_size_unavailable",
      needs: hh.needs,
    };
  const rules = idx.byStratum.get(strataOf(hh.value))!;
  const fired: number[] = [];
  const needs = new Set<string>();
  let anyUnknown = false;
  for (const r of rules) {
    const t = ruleResult(r, f);
    if (t === true) fired.push(r.rank);
    else if (t === "unknown") {
      anyUnknown = true;
      for (const c of r.conditions) {
        const x = f[c.feature];
        if (!x.ok) x.needs.forEach((n) => needs.add(n));
      }
    }
  }
  if (fired.length)
    return { status: "flagged", firedRanks: fired, topRank: fired[0] };
  if (!rules.length)
    return { status: "unavailable", reason: "no_rules_for_band", needs: [] };
  if (anyUnknown)
    return {
      status: "unavailable",
      reason: "rule_inputs_unavailable",
      needs: [...needs].sort((a, b) => a.localeCompare(b)),
    };
  return { status: "not_flagged" };
}

/** Screens one case: the same result as `secondLookIndexed`, for callers that have only one case. */
export function secondLookCase(
  list: RuleList,
  f: FeatureSet,
  opts: { roles?: ("core" | "buffer")[] } = {},
): CaseSecondLook {
  return secondLookIndexed(indexRules(list, opts.roles ?? ["core"]), f);
}
