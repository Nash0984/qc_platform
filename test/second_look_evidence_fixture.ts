// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Test helper that stores a piece of second-look evidence directly in the test database: by default one that passes every promotion gate, or a variant that fails one, without needing a labelled file scored against a real delivered list. The evidence records the digest of the named list as it loads from the delivery folder now, and the running scoring code digest unless the test names another. It also records the folder's source in the model source register, as turning a list on needs.
 * @module second_look_evidence_fixture
 * @see docs/SECOND_LOOK_DESIGN.md (slice 7)
 * @remarks
 * Data handled: synthetic counts built from invented cases; no real data.
 * Access: none - test support only.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../server/db/client.js";
import {
  backtest,
  type LabelledCase,
} from "../server/domain/second_look_backtest.js";
import { defaultPolicy } from "../server/domain/second_look_evidence.js";
import { fairnessReport } from "../server/domain/second_look_fairness.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import {
  loadDeliveredList,
  runningCodeSha256,
  SECOND_LOOK_DIR,
  STRATA,
  type RuleIndex,
  type SecondLookRule,
} from "../server/domain/second_look_rules.js";

const v = (value: number) => ({ ok: true as const, value });
const feats = (kids: number): FeatureSet =>
  Object.fromEntries(
    FEATURE_NAMES.map((n) => [
      n,
      n === "HH_size_n"
        ? v(2)
        : n === "children_i"
          ? v(kids)
          : { ok: false, needs: ["x." + n] },
    ]),
  ) as FeatureSet;
const rule = (stratum: (typeof STRATA)[number]): SecondLookRule => ({
  rank: 1,
  role: "core",
  stratum,
  pool: "national",
  conditions: [{ feature: "children_i", op: ">=", value: 1 }],
  text: "children_i >= 1",
  precisionTrain: 0.5,
  precisionTrainLcb: 0.4,
  dollarsPerFlagTrain: 100,
  nFlaggedState: 10,
});
const idx: RuleIndex = {
  byStratum: new Map(STRATA.map((s) => [s, [rule(s)]])),
};

export function syntheticCases(
  opts: { perGroup?: number; flaggedPrecision?: number; skewB?: boolean } = {},
): LabelledCase[] {
  const n = opts.perGroup ?? 1000;
  const out: LabelledCase[] = [];
  let k = 0;
  for (const [g, year] of [
    ["A", "2023"],
    ["B", "2024"],
    ["A", "2024"],
    ["B", "2023"],
  ] as const) {
    const flagged =
      g === "B" && opts.skewB ? Math.floor(n * 0.6) : Math.floor(n * 0.2);
    for (let i = 0; i < n; i++) {
      const f = i < flagged;
      const err = f
        ? i < Math.round(flagged * (opts.flaggedPrecision ?? 0.6))
        : i - flagged < Math.floor((n - flagged) * 0.05);
      out.push({
        key: `k${k++}`,
        month: `${year}-05`,
        features: feats(f ? 1 : 0),
        error: err,
        errorDollars: err ? 20 : 0,
        groups: { g },
      });
    }
  }
  return out;
}

/** Inserts evidence for the given list and roles, with the list's digest from `dir` (the live delivery folder unless named). Returns its id. Variants: `failAccuracy` makes the list no better than chance. */
export async function insertEvidence(
  db: Db,
  agencyId: string,
  listFile: string,
  roles: "core" | "core,buffer",
  preparedBy: string,
  o: {
    failAccuracy?: boolean;
    skewB?: boolean;
    requireHealth?: boolean;
    health?: { labelled: number; rollingPrecision: number | null } | null;
    preparedAt?: string;
    dir?: string;
    /** The scoring code digest to record; the running code's when left out. */
    codeSha256?: string;
  } = {},
): Promise<string> {
  const rulesSha256 = loadDeliveredList(
    o.dir ?? SECOND_LOOK_DIR,
    listFile,
  ).fileSha256;
  const cases = syntheticCases({
    flaggedPrecision: o.failAccuracy ? 0.05 : 0.6,
    skewB: o.skewB,
  });
  const hold = cases.filter((c) => c.month.startsWith("2024"));
  await recordSource(db, agencyId, preparedBy, o.dir ?? SECOND_LOOK_DIR);
  const id = randomUUID();
  await db.query(
    "INSERT INTO second_look_evidence (id, agency_id, list_file, roles, rules_sha256, code_sha256, cases_sha256, n_cases, group_name, policy, backtest, holdout, fairness, health, prepared_by, prepared_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,COALESCE($16::timestamptz, now()))",
    [
      id,
      agencyId,
      listFile,
      roles,
      rulesSha256,
      o.codeSha256 ?? runningCodeSha256(),
      "a".repeat(64),
      cases.length,
      "g",
      JSON.stringify(defaultPolicy(o.requireHealth === true)),
      JSON.stringify(backtest(cases, idx)),
      JSON.stringify(backtest(hold, idx)),
      JSON.stringify(fairnessReport(cases, idx, "g")),
      JSON.stringify(
        o.health === undefined
          ? { labelled: 300, rollingPrecision: 0.6 }
          : o.health,
      ),
      preparedBy,
      o.preparedAt ?? null,
    ],
  );
  return id;
}

/** Records the source the folder's manifest names in the model source register, once, so a list from that folder can be turned on. A folder with no source needs none. */
export async function recordSource(
  db: Db,
  agencyId: string,
  by: string,
  dir: string = SECOND_LOOK_DIR,
): Promise<void> {
  let source: unknown;
  try {
    source = (
      JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as {
        source?: unknown;
      }
    ).source;
  } catch {
    return;
  }
  if (typeof source !== "string") return;
  await db.query(
    "INSERT INTO model_sources (id,agency_id,name,basis,note,recorded_by) VALUES ($1,$2,$3,'own_work','test record',$4) ON CONFLICT DO NOTHING",
    [randomUUID(), agencyId, source, by],
  );
}
