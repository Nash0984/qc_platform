// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Installs explicitly selected source rules into one disposable test database.
 * @module rule_fixture
 * @remarks
 * Data handled: selected rule records and their required jurisdiction chain.
 * Access: test code only; never called by application startup or deployment.
 */
import { isDeepStrictEqual } from "node:util";
import type { apiEnv } from "./support.js";
import { assertSnippetsIntact } from "../server/rules/integrity.js";
import { loadJurisdictionTree, ruleKey } from "../server/rules/store.js";
import {
  readJurisdictionFile,
  useJurisdictions,
  type Jurisdiction,
} from "../server/rules/jurisdictions.js";
import type { RuleRecord } from "../server/rules/types.js";

type TestEnvironment = Pick<Awaited<ReturnType<typeof apiEnv>>, "db" | "qc">;

/** Install only rules selected by the calling test, plus their jurisdiction ancestry. */
export async function installRuleFixture(
  env: TestEnvironment,
  rules: readonly RuleRecord[],
  additionalJurisdictionIds: readonly string[] = [],
): Promise<void> {
  if (!rules.length)
    throw new Error("A rule fixture must name its rule records.");
  assertSnippetsIntact([...rules]);
  const uniqueRules = new Map<string, RuleRecord>();
  for (const rule of rules) {
    const key = ruleKey(rule);
    const existing = uniqueRules.get(key);
    if (existing && !isDeepStrictEqual(existing, rule))
      throw new Error(`Conflicting source records share rule key "${key}".`);
    uniqueRules.set(key, rule);
  }

  const jurisdictions = new Map(
    readJurisdictionFile().map((item) => [item.id, item]),
  );
  const required = new Map<string, Jurisdiction>();
  const include = (id: string): void => {
    if (required.has(id)) return;
    const jurisdiction = jurisdictions.get(id);
    if (!jurisdiction)
      throw new Error(`Rule fixture refers to unknown jurisdiction "${id}".`);
    required.set(id, jurisdiction);
    for (const parent of jurisdiction.parents) include(parent);
  };
  for (const id of [
    ...[...uniqueRules.values()].map((rule) => rule.jurisdiction),
    ...additionalJurisdictionIds,
  ])
    include(id);

  await env.db.transaction(async (tx) => {
    await tx.query(
      `INSERT INTO jurisdictions (id,name,type,parents)
       SELECT id,name,type,parents
       FROM jsonb_to_recordset($1::jsonb)
         AS row(id text,name text,type text,parents text[])`,
      [JSON.stringify([...required.values()])],
    );
    await tx.query(
      `INSERT INTO rule_records
         (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
       SELECT rule_key,id,jurisdiction,program,kind,status,tier,
         effective_from::date,effective_to::date,record
       FROM jsonb_to_recordset($1::jsonb) AS row(
         rule_key text,id text,jurisdiction text,program text,kind text,status text,
         tier integer,effective_from text,effective_to text,record jsonb
       )`,
      [
        JSON.stringify(
          [...uniqueRules.values()].map((rule) => ({
            rule_key: ruleKey(rule),
            id: rule.id,
            jurisdiction: rule.jurisdiction,
            program: rule.program,
            kind: rule.kind,
            status: rule.status,
            tier: rule.source.tier,
            effective_from: rule.effective.from,
            effective_to: rule.effective.to ?? null,
            record: rule,
          })),
        ),
      ],
    );
  });
  useJurisdictions(await loadJurisdictionTree(env.db));
  await env.qc.reload(env.db);
}
