// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds labelled cases by planting errors in clean case rows from county detail files, then trains and back-tests a second-look rule list on them, so the whole learning path can be run without real labelled data.
 * @module tools/seeded-evidence
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: county detail files (synthetic person rows). Names, addresses, phone numbers and ID numbers are never read into the output; only household counts and income amounts are kept, plus a county name for the fairness split.
 * Access: none - local command line tool; writes only to the output path given.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import {
  backtest,
  wilson,
  type LabelledCase,
} from "../src/domain/secondLookBacktest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../src/domain/secondLookFeatures.js";
import { indexRules } from "../src/domain/secondLookRules.js";
import { learnRules } from "../src/domain/secondLookTrain.js";
import { ELEMENT_CODES, learnElementRules } from "../src/domain/secondLookElements.js";
import { publishLearned } from "../src/domain/secondLookPublish.js";

/** Monthly error rates by calendar month from the FFY2023 self-calculated report (October to September). */
const FFY23_MONTHLY: Record<string, number> = {
  "10": 0.1387,
  "11": 0.1924,
  "12": 0.1013,
  "01": 0.1233,
  "02": 0.1283,
  "03": 0.161,
  "04": 0.0633,
  "05": 0.1023,
  "06": 0.1649,
  "07": 0.2166,
  "08": 0.1852,
  "09": 0.2594,
};
/** Mean error dollars per error case: FFY2025 sampled $171,359 at 12.33% over 83 error cases. */
const MEAN_ERROR_DOLLARS = 255;

/** Reads CSV with quoted fields, quoted commas and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let f = "";
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          f += '"';
          i++;
        } else inQ = false;
      } else f += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ",") {
      row.push(f);
      f = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(f);
      f = "";
      if (row.length > 1) rows.push(row);
      row = [];
    } else f += ch;
  }
  if (f || row.length) {
    row.push(f);
    if (row.length > 1) rows.push(row);
  }
  return rows;
}
const money = (s: string) => {
  const n = Number(String(s ?? "").replace(/[$,\s]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
/** Deterministic number in [0,1) from text and a salt, so a run repeats exactly. */
const u = (key: string, salt: string) =>
  parseInt(
    createHash("sha256")
      .update(key + "|" + salt)
      .digest("hex")
      .slice(0, 8),
    16,
  ) / 4294967296;

interface Household {
  id: string;
  county: string;
  size: number;
  earned: number;
  unearned: number;
  children: boolean;
  married: boolean;
  elderlyDisabled: boolean;
}

export function households(files: string[]): Household[] {
  const by = new Map<string, Household>();
  for (const file of files) {
    const rows = parseCsv(readFileSync(file, "utf8"));
    const h = rows[0].map((x) => x.trim());
    const ix = (n: string) => h.indexOf(n);
    const [iAg, iCounty, iAge, iEarn, iUn, iMar, iDis, iProg] = [
      "AG ID",
      "Res Jurisdiction",
      "Age",
      "Gross Earned Income",
      "Gross Unearned Income",
      "Marital Status",
      "Disability Status",
      "Program",
    ].map(ix);
    if ([iAg, iAge, iEarn, iUn].some((x) => x < 0))
      throw new Error(`${file}: expected columns missing`);
    for (const r of rows.slice(1)) {
      if (iProg >= 0 && r[iProg] !== "SNAP") continue;
      const id = r[iAg];
      if (!id) continue;
      const age = Number(r[iAge]);
      const hh = by.get(id) ?? {
        id,
        county: r[iCounty] || "unknown",
        size: 0,
        earned: 0,
        unearned: 0,
        children: false,
        married: false,
        elderlyDisabled: false,
      };
      hh.size += 1;
      hh.earned += money(r[iEarn]);
      hh.unearned += money(r[iUn]);
      if (age < 18) hh.children = true;
      if (age >= 60 || (iDis >= 0 && /yes|disab/i.test(r[iDis] ?? "")))
        hh.elderlyDisabled = true;
      if (iMar >= 0 && /married/i.test(r[iMar] ?? "")) hh.married = true;
      by.set(id, hh);
    }
  }
  return [...by.values()];
}

/** Sample months FFY2023 to FFY2025 (Oct 2022 to Sep 2025). The detail files carry no sample month, so each household is assigned one by a fixed hash. */
const MONTHS = Array.from({ length: 36 }, (_, i) => {
  const m = (9 + i) % 12;
  const y = 2022 + Math.floor((9 + i) / 12);
  return `${y}-${String(m + 1).padStart(2, "0")}`;
});

/** Relative risk by exposure, from the element mix in the reports: wages and salaries 21% of errors, unearned income and household composition next. */
function relativeRisk(h: Household): number {
  return (
    (h.earned > 0 ? 1.8 : 1) *
    (h.unearned > 0 ? 1.4 : 1) *
    (h.size >= 4 ? 1.3 : 1) *
    (h.children ? 1.15 : 1)
  );
}

/** County names become County 01, County 02 and so on, in alphabetical order of the real names, so no output names a real county. */
export function abstractCounties(hhs: readonly Household[]): Map<string, string> {
  const names = [...new Set(hhs.map((h) => h.county))].sort();
  return new Map(names.map((n, i) => [n, `County ${String(i + 1).padStart(2, '0')}`]));
}

/** States become State A, State B and so on. Every file read so far covers one state, so the lookup is empty and all counties are State A; a second state's counties would be listed here. */
const STATE_OF_COUNTY: Record<string, string> = {};
export const stateLabel = (county: string): string => STATE_OF_COUNTY[county] ?? 'State A';

/**
 * Planted exposure per element code: how much more likely a household is to carry an error in that element. Codes not listed here get no link to any input on hand (shelter, utilities, reporting and the like need inputs the detail files lack), so a learner should find no rule for them.
 */
function elementWeight(code: string, h: Household): number {
  const kids = h.children, un = h.unearned > 0, earn = h.earned > 0;
  switch (code) {
    case '311': return earn ? 6 : 0.3;
    case '312': return earn && h.size <= 2 ? 5 : 0.3;
    case '314': return earn ? 2 : 0.3;
    case '331': case '333': return un && h.elderlyDisabled ? 6 : 0.3;
    case '344': return un && kids ? 5 : 0.3;
    case '350': return un && kids && !h.married ? 6 : 0.3;
    case '150': return h.size >= 4 ? 4 : kids ? 2.5 : 1;
    default: return 1;
  }
}
/** Picks the element codes of one planted error, from the household and a fixed hash. */
function pickElement(h: Household): string[] {
  const w = ELEMENT_CODES.map((e) => elementWeight(e.code, h));
  const total = w.reduce((a, b) => a + b, 0);
  let t = u(h.id, 'element') * total;
  for (let i = 0; i < w.length; i++) { t -= w[i]!; if (t < 0) return [ELEMENT_CODES[i]!.code]; }
  return [ELEMENT_CODES[ELEMENT_CODES.length - 1]!.code];
}
/** More synthetic households by resampling the real-shaped ones with new ids and incomes moved by up to 15 percent, so a run can reach a target number of errors per code. */
export function expandHouseholds(base: readonly Household[], target: number): Household[] {
  const out = [...base];
  for (let k = 0; out.length < target; k++) {
    const b = base[Math.floor(u(String(k), 'pick') * base.length)]!;
    const f = 0.85 + 0.3 * u(String(k), 'jit');
    out.push({ ...b, id: `${b.id}~${k}`, earned: Math.round(b.earned * f), unearned: Math.round(b.unearned * f) });
  }
  return out;
}

export function seedCases(hhs: Household[], withElements = false): LabelledCase[] {
  const label = abstractCounties(hhs);
  const withMonth = hhs.map((h) => ({
    h,
    month: MONTHS[Math.floor(u(h.id, "month") * MONTHS.length)],
  }));
  const meanRisk = new Map<string, number>();
  for (const m of MONTHS) {
    const hs = withMonth.filter((x) => x.month === m);
    meanRisk.set(
      m,
      hs.length ? hs.reduce((s, x) => s + relativeRisk(x.h), 0) / hs.length : 1,
    );
  }
  return withMonth.map(({ h, month }) => {
    const p = Math.min(
      0.95,
      (FFY23_MONTHLY[month.slice(5)] * relativeRisk(h)) /
        (meanRisk.get(month) || 1),
    );
    const error = u(h.id, "error") < p;
    const dollars = error
      ? Math.max(
          1,
          Math.round(-Math.log(1 - u(h.id, "amt")) * MEAN_ERROR_DOLLARS),
        )
      : 0;
    const need = (n: string) => ({
      ok: false as const,
      needs: ["detail." + n],
    });
    const v = (value: number) => ({ ok: true as const, value });
    const f: Record<string, ReturnType<typeof v> | ReturnType<typeof need>> =
      {};
    for (const n of FEATURE_NAMES) f[n] = need(n);
    f.HH_size_n = v(h.size);
    f.earned_by_hh_size = v(h.earned / h.size);
    f.unearned_by_hh_size = v(h.unearned / h.size);
    f.gross_by_hh_size = v((h.earned + h.unearned) / h.size);
    f.children_i = v(h.children ? 1 : 0);
    f.married = v(h.married ? 1 : 0);
    f.elderly_disabled_i = v(h.elderlyDisabled ? 1 : 0);
    return {
      key: createHash("sha256").update(h.id).digest("hex").slice(0, 16),
      month,
      features: f as unknown as FeatureSet,
      error,
      errorDollars: dollars,
      groups: { county: label.get(h.county) ?? 'County ??', state: stateLabel(h.county) },
      ...(withElements && error ? { elements: pickElement(h) } : {}),
    };
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const pi = args.indexOf('--publish-to');
  const publishDir = pi >= 0 ? args.splice(pi, 2)[1] : null;
  const ei = args.indexOf("--elements");
  const perCode = ei >= 0 ? Number(args.splice(ei, 2)[1]) : 0;
  const [out, ...files] = args;
  if (!out || !files.length) {
    console.error("usage: tsx tools/seeded-evidence.ts <out.json> [--elements <errors per code>] [--publish-to <dir>] <detail.csv>...");
    process.exit(2);
  }
  const base = households(files);
  // 15 percent planted error rate on average, so this many households give about perCode errors for each code.
  const hhs = perCode ? expandHouseholds(base, Math.ceil((ELEMENT_CODES.length * perCode) / 0.15)) : base;
  const cases = seedCases(hhs, perCode > 0);
  // One federal fiscal year each: train FFY2023, check on FFY2024, hold out FFY2025 untouched until the final score.
  const train = cases.filter((c) => c.month < "2023-10");
  const val = cases.filter((c) => c.month >= "2023-10" && c.month < "2024-10");
  const hold = cases.filter((c) => c.month >= "2024-10");
  const { list, card } = learnRules({
    train,
    validation: val,
    provenance: "seeded",
  });
  const bt = backtest(hold, indexRules(list, ["core"]));
  const pct = (x: number | null) =>
    x === null ? "n/a" : (100 * x).toFixed(1) + "%";
  const iv = (i: {
    estimate: number | null;
    low: number | null;
    high: number | null;
    n: number;
  }) => `${pct(i.estimate)} (${pct(i.low)} to ${pct(i.high)}, n=${i.n})`;
  writeFileSync(
    out,
    JSON.stringify({ provenance: "seeded", cases, card }, null, 1),
  );
  console.log(
    `SEEDED labels, not real accuracy. ${cases.length} households, ${wilson(cases.filter((c) => c.error).length, cases.length).estimate?.toFixed(3)} planted error rate.`,
  );
  console.log(
    `train ${train.length}, validation ${val.length}, hold-out ${hold.length}; rules kept ${list.rules.length} of ${card.rules.length} tried`,
  );
  for (const r of card.rules)
    console.log(
      `  ${r.kept ? "keep" : "drop"} [${r.stratum}] ${r.text} | train ${r.train.n} ${(100 * r.train.precision).toFixed(0)}% | later ${r.validation.n} | ${r.reason}`,
    );
  console.log(
    `hold-out: base rate ${iv(bt.baseRate)}; flagged ${bt.nFlagged}; precision ${iv(bt.precision)}; recall ${iv(bt.recall)}; lift ${bt.lift?.toFixed(2) ?? "n/a"}`,
  );
  if (perCode) {
    const em = learnElementRules({ train, validation: val, provenance: "seeded" });
    console.log(`element codes: ${em.coverage.withRule} of ${em.coverage.codes} have a rule that held on later cases`);
    for (const r of em.results) console.log(`  ${r.code} ${r.name.slice(0, 40).padEnd(40)} ${String(r.nTrain).padStart(4)}/${String(r.nLater).padStart(4)} ${r.status === "rule" ? "RULE   " : "no rule"} ${r.reason}`);
  }
  if (publishDir && list.rules.length) console.log('published', JSON.stringify(publishLearned(publishDir, 'learned_seeded_demo.csv', { list, card })));
  for (const w of card.warnings) console.log("  note: " + w);
}
