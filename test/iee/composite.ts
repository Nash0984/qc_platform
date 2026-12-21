// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Deterministic generator for the composite example eligibility system used in tests: invented households as a pipe-delimited case file and a JSON-lines member file, the same for the same seed.
 * @module iee/composite
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: Synthetic test data only; nothing here resembles a real case.
 * Access: none - pure computation.
 */
import { createHash } from "node:crypto";

export const CASE_COLUMNS = [
  "CASE_NO",
  "HH_SIZE",
  "EARNED",
  "UNEARNED",
  "MEDICAL",
  "DEPCARE",
  "CHILDSUP",
  "RENT",
  "UTIL",
  "HOMELESS",
  "CAT_ELIG",
  "ALLOT",
];
export const MEMBER_COLUMNS = ["case_no", "seq", "age", "disabled", "abawd"];

/** Deterministic number stream from a seed: the same seed gives the same file on every run. */
function stream(seed: string) {
  let i = 0;
  return (n: number) =>
    Number.parseInt(
      createHash("sha256").update(`${seed}:${i++}`).digest("hex").slice(0, 8),
      16,
    ) % n;
}
const d = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

export interface Generated {
  cases: string;
  members: string;
  n: number;
}
/** `n` invented households. Volume cases only: hand-worked golden cases live in the tests, never here. */
export function generate(seed: string, n: number): Generated {
  const r = stream(seed);
  const cs: string[] = [CASE_COLUMNS.join("|")];
  const ms: string[] = [];
  for (let k = 0; k < n; k++) {
    const no = `C${String(k + 1).padStart(6, "0")}`;
    const hh = 1 + r(5);
    cs.push(
      [
        no,
        hh,
        d(r(300000)),
        d(r(100000)),
        d(r(20000)),
        d(r(30000)),
        d(r(10000)),
        d(r(150000)),
        d(r(40000)),
        r(20) === 0 ? "Y" : "N",
        r(2) ? "Y" : "N",
        d(r(100000)),
      ].join("|"),
    );
    for (let s = 1; s <= hh; s++)
      ms.push(
        JSON.stringify({
          case_no: no,
          seq: s,
          age: 1 + r(90),
          disabled: r(10) === 0 ? 1 : 0,
          abawd: r(8) === 0 ? 1 : 0,
        }),
      );
  }
  return { cases: cs.join("\n") + "\n", members: ms.join("\n") + "\n", n };
}
