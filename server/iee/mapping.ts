// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Maps extract rows into canonical cases using a declarative per-State mapping: money needs a declared unit, an unmapped code is unavailable with a reason, duplicates and orphans are rejected, the case number is replaced by a keyed digest, a mapping may fill only the fact fields of the canonical case, and a mapping column that is not in the file reads as missing.
 * @module iee/mapping
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: Household amounts, yes/no facts and member age in years; the case number is reduced to a keyed digest (key from configuration) and is not kept; no names or dates of birth.
 * Access: none - pure computation; the caller decides who loads.
 */
import { z } from "zod";
import { createHmac } from "node:crypto";
import {
  MAPPABLE_CASE_FIELDS,
  caseSchema,
  emptyCase,
  has,
  lack,
  type CanonicalCase,
  type Fact,
  type Member,
} from "./canonical.js";
import type { Row } from "./readers.js";

const colRule = z
  .object({
    col: z.string(),
    as: z.enum(["int", "bool", "cents"]),
    unit: z.enum(["dollars", "cents"]).optional(),
    trueValues: z.array(z.string()).optional(),
    falseValues: z.array(z.string()).optional(),
    prov: z.enum(["S", "J", "R"]),
  })
  .refine((r) => r.as !== "cents" || r.unit !== undefined, {
    message: "a money column must declare its unit (dollars or cents)",
  });
const layout = z.discriminatedUnion("format", [
  z.object({
    format: z.literal("delimited"),
    delimiter: z.string().length(1),
    columns: z.array(z.string().min(1)).min(1).max(200),
    trailerCount: z.number().int().nonnegative().optional(),
  }),
  z.object({
    format: z.literal("fixed"),
    width: z.number().int().positive().max(5000),
    fields: z
      .array(
        z.tuple([
          z.string().min(1),
          z.number().int().nonnegative(),
          z.number().int().positive(),
        ]),
      )
      .min(1)
      .max(200),
  }),
  z.object({
    format: z.literal("jsonl"),
    columns: z.array(z.string().min(1)).min(1).max(200),
  }),
]);
export type FileLayout = z.infer<typeof layout>;
export const mappingSchema = z.object({
  /** How each of the two extract files is laid out. */
  files: z.object({ cases: layout, members: layout }),
  id: z.string(),
  version: z.number().int().positive(),
  state: z.string(),
  testOnly: z.boolean().default(false),
  caseKeyCol: z.string(),
  memberCaseKeyCol: z.string(),
  memberSeqCol: z.string(),
  /** Optional: the column that names the eligibility worker, used to draw pre-sample QA reviews per worker. */
  workerCol: z.string().optional(),
  /** Case fields to fill, each a fact of the canonical case. zod 4 leaves a "__proto__" key out of the parsed record. */
  case: z.record(
    z.string().refine((k) => MAPPABLE_CASE_FIELDS.has(k), {
      message:
        "Each case field must be a fact of the canonical case (server/iee/canonical.ts). Remove or rename the others.",
    }),
    colRule,
  ),
  member: z.record(z.string(), colRule),
});
export type Mapping = z.infer<typeof mappingSchema>;

type Rule = z.infer<typeof colRule>;
/** Whole cents from a decimal dollar string without floating point. */
export function dollarsToCents(s: string): number | null {
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s.trim());
  return m
    ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0")
    : null;
}
function convert(raw: string | undefined, r: Rule): Fact<number | boolean> {
  if (raw === undefined || raw.trim() === "") return lack("blank");
  const v = raw.trim();
  if (r.as === "int")
    return /^\d{1,9}$/.test(v) ? has(Number(v)) : lack("unmapped_value");
  if (r.as === "bool") {
    if (r.trueValues?.includes(v)) return has(true);
    if (r.falseValues?.includes(v)) return has(false);
    return lack("unmapped_code");
  }
  if (!r.unit) return lack("unit_not_declared");
  if (r.unit === "cents")
    return /^\d{1,12}$/.test(v) ? has(Number(v)) : lack("unmapped_value");
  const c = dollarsToCents(v);
  return c === null ? lack("unmapped_value") : has(c);
}

/** Keyed digest of the IEE case number: the number itself is never kept. The key comes from configuration, never from code. */
export const caseKeyOf = (key: string, source: string) =>
  createHmac("sha256", key).update(source).digest("hex");

/** One cell of a row by a column name from the mapping. Rows are plain objects, so a name that is not a column of the file, such as `constructor`, reads as missing and never as an inherited value. */
const cell = (r: Row, col: string): string | undefined =>
  Object.hasOwn(r, col) ? r[col] : undefined;

export interface MapResult {
  cases: CanonicalCase[];
  rejects: { source: string; reason: string }[];
}
/** Rows in, canonical cases out. An unmapped value is unavailable with a reason, never a guess; a member row for an unknown case is rejected. */
export function mapExtract(
  m: Mapping,
  files: { cases: Row[]; members: Row[] },
  hmacKey: string,
): MapResult {
  if (!hmacKey) throw new Error("case key is not configured");
  const out = new Map<string, CanonicalCase>();
  const rejects: MapResult["rejects"] = [];
  for (const r of files.cases) {
    const num = cell(r, m.caseKeyCol)?.trim();
    if (!num) {
      rejects.push({ source: "cases", reason: "missing_case_number" });
      continue;
    }
    const key = caseKeyOf(hmacKey, num);
    if (out.has(key)) {
      rejects.push({ source: "cases", reason: "duplicate_case" });
      continue;
    }
    const c = emptyCase(key);
    const fields = c as unknown as Record<string, unknown>;
    const worker = m.workerCol ? cell(r, m.workerCol)?.trim() : "";
    if (worker) c.workerRef = worker.slice(0, 80);
    for (const [field, rule] of Object.entries(m.case)) {
      if (!MAPPABLE_CASE_FIELDS.has(field))
        throw new Error(`case field ${field} is not a canonical case fact`);
      fields[field] = convert(cell(r, rule.col), rule);
      c.provenance[field] = rule.prov;
    }
    out.set(key, c);
  }
  for (const r of files.members) {
    const c = out.get(
      caseKeyOf(hmacKey, cell(r, m.memberCaseKeyCol)?.trim() ?? ""),
    );
    const seq = /^\d{1,3}$/.test(cell(r, m.memberSeqCol) ?? "")
      ? Number(cell(r, m.memberSeqCol))
      : 0;
    if (!c || !seq) {
      rejects.push({
        source: "members",
        reason: c ? "bad_member_seq" : "unknown_case",
      });
      continue;
    }
    if (c.members.some((x) => x.seq === seq)) {
      rejects.push({ source: "members", reason: "duplicate_member" });
      continue;
    }
    const mem: Record<string, unknown> = { seq };
    for (const f of ["ageYears", "disabled", "abawd"])
      mem[f] = m.member[f]
        ? convert(cell(r, m.member[f].col), m.member[f])
        : lack("not_mapped");
    c.members.push(mem as unknown as Member);
  }
  const cases = [...out.values()].map((c) => caseSchema.parse(c));
  return { cases, rejects };
}
