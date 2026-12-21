// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared helpers for the independent second-look rule tests: the upstream list paths and MANIFEST digests, an RFC-4180 CSV reader and raw-row reader written apart from the implementation, and builders for rule rows, small rule lists and feature sets.
 * @module second_look_independent
 * @remarks
 * Data handled: none; it reads the public upstream rule lists and builds synthetic feature values.
 * Access: none - test helpers; reads config files and writes only to a temp directory.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  loadRuleList,
  type RuleList,
} from "../server/domain/second_look_rules.js";
import {
  FEATURE_NAMES,
  type Feature,
  type FeatureName,
  type FeatureSet,
} from "../server/domain/second_look_features.js";

// ---------------------------------------------------------------------------------------------
// Expectations come only from the upstream README, the data dictionary, the four CSVs, the
// MANIFEST and the behaviour spec. The CSV reader and rule evaluator below are written here on
// purpose so the implementation is compared with an independent reading of the upstream files.
// ---------------------------------------------------------------------------------------------

/** The module no longer exports a parser that trusts a caller-supplied digest, so these tests write the text to a temp file and load it with its true digest. */
export const parseRuleList = (text: string, _ignored?: string): RuleList => {
  const d = mkdtempSync(join(tmpdir(), "rl-"));
  const f = join(d, "l.csv");
  writeFileSync(f, text);
  return loadRuleList(
    f,
    createHash("sha256").update(Buffer.from(text, "utf8")).digest("hex"),
    { requireEveryBand: false },
  );
};

const HERE = dirname(fileURLToPath(import.meta.url));
const UP = join(HERE, "..", "settings", "screening", "giannella-snap-qc");
export const LISTS = join(UP, "lists");
export const MANIFEST: { sha256: Record<string, string> } = JSON.parse(
  readFileSync(join(UP, "MANIFEST.json"), "utf8"),
);

export const FILES = {
  "blended_delivery_Delaware_2022_2024_budget05.csv": 65,
  "blended_delivery_Delaware_2022_2024_budget10.csv": 153,
  "national_delivery_Delaware_2022_2024_budget05.csv": 107,
  "national_delivery_Delaware_2022_2024_budget10.csv": 214,
} as const;
export const FILE_NAMES = Object.keys(FILES) as (keyof typeof FILES)[];

export const UPSTREAM_HEADER = [
  "rank",
  "role",
  "rule",
  "hh",
  "pool",
  "engines",
  "mined_frames",
  "n_flagged_train",
  "precision_train",
  "precision_train_lcb",
  "dollars_per_flag_train",
  "mm_share_flags",
  "mm_share_errors",
  "mm_inflation",
  "n_flagged_state",
  "n_new_at_rank",
  "n_error_cases_national",
  "element_groups_to_75",
  "nature_groups_to_75",
  "found_in_case_record",
  "share_overissuance",
  "timing_at_certification",
  "cause_agency",
];

/** Minimal independent RFC-4180 reader (quotes, doubled quotes, CRLF). */
export function readCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cur);
      cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

interface RawRow {
  rank: number;
  role: string;
  rule: string;
  hh: string;
  pool: string;
  precision: number;
  lcb: number;
  dollars: number;
  nState: number;
}
export function rawRows(file: string): RawRow[] {
  const [head, ...body] = readCsv(readFileSync(join(LISTS, file), "utf8"));
  assert.deepEqual(head, UPSTREAM_HEADER);
  const ix = (n: string) => head.indexOf(n);
  return body.map((r) => ({
    rank: Number(r[ix("rank")]),
    role: r[ix("role")],
    rule: r[ix("rule")],
    hh: r[ix("hh")],
    pool: r[ix("pool")],
    precision: Number(r[ix("precision_train")]),
    lcb: Number(r[ix("precision_train_lcb")]),
    dollars: Number(r[ix("dollars_per_flag_train")]),
    nState: Number(r[ix("n_flagged_state")]),
  }));
}

interface RawTerm {
  feature: string;
  op: string;
  value: number;
}
export const rawTerms = (rule: string): RawTerm[] =>
  rule.split(" & ").map((t) => {
    const [feature, op, v] = t.split(" ");
    return { feature: feature, op: op, value: Number(v) };
  });

// ---- builders -------------------------------------------------------------------------------
export const q = (s: string | number) => `"${String(s).replace(/"/g, '""')}"`;
export function csvRow(
  rank: number | string,
  role: string,
  rule: string,
  hh: string,
  over: Record<string, string> = {},
): string {
  const base: Record<string, string> = {
    rank: String(rank),
    role,
    rule,
    hh,
    pool: "national",
    engines: "xgboost",
    mined_frames: "any_error",
    n_flagged_train: "10",
    precision_train: "0.5",
    precision_train_lcb: "0.4",
    dollars_per_flag_train: "1.5",
    mm_share_flags: "0",
    mm_share_errors: "0",
    mm_inflation: "0",
    n_flagged_state: "3",
    n_new_at_rank: "2",
    n_error_cases_national: "5",
    element_groups_to_75: "a",
    nature_groups_to_75: "b",
    found_in_case_record: "0.1",
    share_overissuance: "0.2",
    timing_at_certification: "0.3",
    cause_agency: "0.4",
    ...over,
  };
  return UPSTREAM_HEADER.map((c) => q(base[c])).join(",");
}
export const csvOf = (...rows: string[]) =>
  [UPSTREAM_HEADER.map(q).join(","), ...rows].join("\n") + "\n";
export const ZERO_SHA = "0".repeat(64);
export const mini = (...rows: string[]): RuleList =>
  parseRuleList(csvOf(...rows), ZERO_SHA);

export const ok = (value: number): Feature => ({ ok: true, value });
export const no = (...needs: string[]): Feature => ({ ok: false, needs });
export function feats(
  over: Partial<Record<FeatureName, Feature | number>> = {},
): FeatureSet {
  const out = {} as Record<FeatureName, Feature>;
  for (const n of FEATURE_NAMES) {
    const o = over[n];
    out[n] = o === undefined ? ok(0) : typeof o === "number" ? ok(o) : o;
  }
  return out;
}
export const ruleOf = (text: string, hh = "1", role = "core") =>
  mini(csvRow(1, role, text, hh)).rules[0];
export const sha256 = (b: Buffer | string) =>
  createHash("sha256").update(b).digest("hex");
