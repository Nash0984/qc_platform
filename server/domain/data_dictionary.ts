// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The State's data dictionary for case identifiers: for the case number, household identifier and client identifier it lists the format and the field in the State's own system. Loading a sample list checks each identifier against it.
 * @module domain/data_dictionary
 * @see X-20.7; X-20.1
 * @remarks
 * Data handled: identifier formats and the names of State system fields; no case data. Every change is audited with the old and new format.
 * Access: `param:propose` to set an entry; `config:read` or `param:propose` to read. Reading the format for a check needs no permission because the check runs inside another service.
 */
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";

export const IDENTIFIERS = [
  "case_number",
  "household_id",
  "client_id",
] as const;
export type IdentifierName = (typeof IDENTIFIERS)[number];
const CHARSETS = {
  digits: /^[0-9]+$/,
  letters_digits: /^[A-Za-z0-9]+$/,
  letters_digits_dash: /^[A-Za-z0-9-]+$/,
} as const;
const CHARSET_WORDS = {
  digits: "digits only",
  letters_digits: "letters and digits",
  letters_digits_dash: "letters, digits and dashes",
} as const;

export const EntrySchema = z
  .object({
    identifier: z.enum(IDENTIFIERS),
    charset: z.enum(["digits", "letters_digits", "letters_digits_dash"]),
    minLength: z.number().int().min(1).max(40),
    maxLength: z.number().int().min(1).max(40),
    prefix: z
      .string()
      .regex(/^[A-Za-z0-9-]{1,10}$/)
      .optional(),
    stateField: z.string().trim().min(2).max(120),
    description: z.string().trim().max(300).optional(),
  })
  .strict()
  .refine(
    (e) => e.minLength <= e.maxLength,
    "The shortest length cannot be longer than the longest",
  );

export interface Entry {
  identifier: IdentifierName;
  charset: keyof typeof CHARSETS;
  minLength: number;
  maxLength: number;
  prefix: string | null;
  stateField: string;
  description: string | null;
}

/** Checks one value against an entry. Returns a plain sentence when it does not fit, otherwise null. The value is never changed. */
export function checkIdentifier(
  e: Pick<Entry, "charset" | "minLength" | "maxLength" | "prefix">,
  value: string,
): string | null {
  if (!CHARSETS[e.charset].test(value))
    return `must use ${CHARSET_WORDS[e.charset]}`;
  if (value.length < e.minLength || value.length > e.maxLength)
    return `must be ${e.minLength === e.maxLength ? e.minLength : `${e.minLength} to ${e.maxLength}`} characters long`;
  if (e.prefix && !value.startsWith(e.prefix))
    return `must start with ${e.prefix}`;
  return null;
}

export class DataDictionaryService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "data_dictionary",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  async entries(): Promise<Entry[]> {
    return q<Entry>(
      this.db,
      'SELECT identifier, charset, min_length AS "minLength", max_length AS "maxLength", prefix, state_field AS "stateField", description FROM data_dictionary WHERE agency_id=$1 ORDER BY identifier',
      [this.cfg.agencyId],
    );
  }
  async entry(name: IdentifierName): Promise<Entry | null> {
    return (
      (await one<Entry>(
        this.db,
        'SELECT identifier, charset, min_length AS "minLength", max_length AS "maxLength", prefix, state_field AS "stateField", description FROM data_dictionary WHERE agency_id=$1 AND identifier=$2',
        [this.cfg.agencyId, name],
      )) ?? null
    );
  }

  async list(p: Principal) {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "config:read") || this.policy.has(p, "param:propose")
      )
    )
      return this.deny(
        p,
        "data_dictionary.list",
        "no permission to view the data dictionary",
      );
    const have = new Map((await this.entries()).map((e) => [e.identifier, e]));
    return IDENTIFIERS.map(
      (id) =>
        have.get(id) ?? {
          identifier: id,
          charset: null,
          minLength: null,
          maxLength: null,
          prefix: null,
          stateField: null,
          description: null,
          set: false,
        },
    );
  }

  async set(p: Principal, input: unknown): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "data_dictionary.set",
        "no permission to change the data dictionary",
      );
    const b = EntrySchema.parse(input);
    const old = await this.entry(b.identifier);
    await this.db.query(
      `INSERT INTO data_dictionary (agency_id,identifier,charset,min_length,max_length,prefix,state_field,description,set_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (agency_id,identifier) DO UPDATE SET charset=$3, min_length=$4, max_length=$5, prefix=$6, state_field=$7, description=$8, set_by=$9, set_at=now()`,
      [
        this.cfg.agencyId,
        b.identifier,
        b.charset,
        b.minLength,
        b.maxLength,
        b.prefix ?? null,
        b.stateField,
        b.description ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "data_dictionary.set",
      resourceType: "data_dictionary",
      resourceId: b.identifier,
      outcome: "success",
      detail: {
        before: old,
        after: {
          charset: b.charset,
          minLength: b.minLength,
          maxLength: b.maxLength,
          prefix: b.prefix ?? null,
          stateField: b.stateField,
        },
      },
    });
  }

  /** Lists every problem found in the identifiers of a file. An identifier with no entry is not checked, because the State has not said what it looks like. */
  async problems(
    rows: {
      reviewNo?: string;
      caseNumber?: string;
      householdId?: string;
      clientId?: string;
    }[],
  ): Promise<string[]> {
    const dict = new Map((await this.entries()).map((e) => [e.identifier, e]));
    const out: string[] = [];
    const pairs: [
      IdentifierName,
      "caseNumber" | "householdId" | "clientId",
      string,
    ][] = [
      ["case_number", "caseNumber", "Case number"],
      ["household_id", "householdId", "Household identifier"],
      ["client_id", "clientId", "Client identifier"],
    ];
    rows.forEach((r, i) => {
      for (const [name, key, label] of pairs) {
        const e = dict.get(name),
          v = r[key];
        if (!e || v === undefined) continue;
        const bad = checkIdentifier(e, v);
        if (bad)
          out.push(
            `Row ${i + 1}${r.reviewNo ? ` (review ${r.reviewNo})` : ""}: ${label} ${bad}`,
          );
      }
    });
    return out.slice(0, 50);
  }
}
