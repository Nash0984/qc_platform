// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates and explicitly installs the delivered policy package without overwriting agency rules.
 * @module domain/policy_package
 * @remarks Data handled: public policy records, jurisdiction metadata and an import audit entry.
 * Access: callers enforce software ownership or trusted deployment access; no startup caller.
 */
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Queryable } from "../db/client.js";
import type { Audit, AuditEntry } from "../audit/chain.js";
import { loadRuleFiles } from "../rules/load.js";
import {
  readJurisdictionFile,
  JurisdictionTree,
} from "../rules/jurisdictions.js";
import { RuleSet } from "../rules/ruleset.js";
import { lintRule, overlaps } from "../rules/lint.js";
import { installedPayloadHash } from "../rules/inventory_installed.js";
import { loadRuleHashes, ruleKey } from "../rules/store.js";
import type { RuleRecord } from "../rules/types.js";
import type { Jurisdiction } from "../rules/jurisdictions.js";
import { DomainError } from "./errors.js";

/** The installed release is identified by its content, not a manually maintained version number. */
export function deliveredPolicyPackage() {
  const rules = loadRuleFiles();
  const jurisdictions = readJurisdictionFile();
  return validatedPolicyPackage(rules, jurisdictions);
}

/** Builds a content-addressed package for the existing explicit installer. */
export function validatedPolicyPackage(
  rules: RuleRecord[],
  jurisdictions: Jurisdiction[],
) {
  const set = new RuleSet(rules, new JurisdictionTree(jurisdictions));
  const problems = rules.flatMap((rule) =>
    lintRule(rule, set).map((problem) => `${ruleKey(rule)}: ${problem}`),
  );
  if (new Set(rules.map(ruleKey)).size !== rules.length)
    problems.push("Duplicate rule identities");
  problems.push(...overlaps(set).map((overlap) => JSON.stringify(overlap)));
  if (!rules.length || problems.length)
    throw new DomainError(
      "invalid_policy_package",
      "The delivered policy package failed validation.",
      422,
      { problems },
    );
  const digest = createHash("sha256")
    .update(JSON.stringify({ jurisdictions, rules }))
    .digest("hex");
  return { digest, rules, jurisdictions };
}

/** What a preview needs from a package: its digest, and the key and content hash of each rule. */
export interface PackageContents {
  digest: string;
  rules: [key: string, sha256: string][];
}

export const packageContents = (pkg: {
  digest: string;
  rules: RuleRecord[];
}): PackageContents => ({
  digest: pkg.digest,
  rules: pkg.rules.map((rule) => [ruleKey(rule), installedPayloadHash(rule)]),
});

export async function policyPackagePreview(
  db: Queryable,
  pkg: PackageContents = packageContents(deliveredPolicyPackage()),
) {
  const stored = await loadRuleHashes(
    db,
    pkg.rules.map(([key]) => key),
  );
  const conflicts = pkg.rules
    .filter(([key, sha256]) => stored.has(key) && stored.get(key) !== sha256)
    .map(([key]) => key);
  return {
    digest: pkg.digest,
    total: pkg.rules.length,
    missing: pkg.rules.filter(([key]) => !stored.has(key)).length,
    conflicts,
  };
}

/**
 * For the named rule ids, the active stored versions the package replaces (`retire`) and the package
 * versions not stored yet (`add`). A version is replaced when the package holds the same id for the same
 * jurisdiction under another key, such as after a start date moved. Reads only.
 */
export async function checkRuleReplacement(
  db: Queryable,
  ids: string[],
  pkg = deliveredPolicyPackage(),
) {
  const unknown = ids.filter((id) => !pkg.rules.some((rule) => rule.id === id));
  if (unknown.length)
    throw new DomainError(
      "not_in_policy_package",
      `The package has no rule named ${unknown.join(", ")}. Check the rule names and try again.`,
      422,
    );
  const stored = (
    await db.query<{ rule_key: string; record: RuleRecord }>(
      "SELECT rule_key,record FROM rule_records WHERE id=ANY($1) ORDER BY id,effective_from",
      [ids],
    )
  ).rows;
  const incoming = pkg.rules.filter((rule) => ids.includes(rule.id));
  const incomingKeys = new Set(incoming.map(ruleKey));
  const storedKeys = new Set(stored.map((row) => row.rule_key));
  const replaced = stored.filter(
    ({ rule_key, record }) =>
      record.status === "active" &&
      !incomingKeys.has(rule_key) &&
      incoming.some(
        (rule) =>
          rule.id === record.id && rule.jurisdiction === record.jurisdiction,
      ),
  );
  return {
    stored: stored.map(({ rule_key, record }) => ({
      key: rule_key,
      status: record.status,
      effective: record.effective,
    })),
    retire: replaced.map((row) => row.rule_key),
    add: [...incomingKeys].filter((key) => !storedKeys.has(key)),
    replaced,
  };
}

/** Caller owns the transaction; all data and its audit entry commit together. */
export async function installPolicyPackage(
  tx: Queryable,
  audit: Audit,
  actor: Pick<AuditEntry, "actorId" | "actorRoles">,
  digest: string,
  path: "deployment" | "owner",
  pkg = deliveredPolicyPackage(),
  source: "delivered" | "captured_corpus" = "delivered",
  replaceRules: string[] = [],
): Promise<{ inserted: number; digest: string; notify: () => void }> {
  // Revalidate an internal supplied package too; a digest is not validation.
  const checked = validatedPolicyPackage(pkg.rules, pkg.jurisdictions);
  if (checked.digest !== pkg.digest)
    throw new DomainError(
      "invalid_policy_package",
      "The package fingerprint does not match its records.",
      422,
    );
  if (digest !== pkg.digest)
    throw new DomainError(
      "stale_policy_package",
      "The package changed. Review it again before importing.",
      409,
    );
  await tx.query(
    "LOCK TABLE rule_records, jurisdictions IN SHARE ROW EXCLUSIVE MODE",
  );
  const preview = await policyPackagePreview(tx, packageContents(pkg));
  if (preview.conflicts.length)
    throw new DomainError(
      "policy_package_conflict",
      "Existing agency rules differ. Use the rule-change review instead; nothing was overwritten.",
      409,
      { conflicts: preview.conflicts },
    );
  const current = (
    await tx.query<{
      id: string;
      name: string;
      type: string;
      parents: string[];
    }>("SELECT id,name,type,parents FROM jurisdictions")
  ).rows;
  const byId = new Map(current.map((row) => [row.id, row]));
  for (const jurisdiction of pkg.jurisdictions) {
    const stored = byId.get(jurisdiction.id);
    if (stored && !isDeepStrictEqual(stored, jurisdiction))
      throw new DomainError(
        "policy_package_conflict",
        `Jurisdiction ${jurisdiction.id} differs from the package. Nothing was imported.`,
        409,
      );
  }
  const retired = replaceRules.length
    ? (await checkRuleReplacement(tx, replaceRules, pkg)).replaced
    : [];
  const existing = (
    await tx.query<{ record: RuleRecord }>("SELECT record FROM rule_records")
  ).rows.map((row) => row.record);
  const merged = new Map(existing.map((rule) => [ruleKey(rule), rule]));
  for (const { rule_key, record } of retired)
    merged.set(rule_key, { ...record, status: "retired" });
  for (const rule of pkg.rules) merged.set(ruleKey(rule), rule);
  const tree = new JurisdictionTree([
    ...current,
    ...pkg.jurisdictions.filter((item) => !byId.has(item.id)),
  ]);
  const set = new RuleSet([...merged.values()], tree);
  const problems = [
    ...pkg.rules.flatMap((rule) => lintRule(rule, set)),
    ...overlaps(set).map((overlap) => JSON.stringify(overlap)),
  ];
  if (problems.length)
    throw new DomainError(
      "policy_package_conflict",
      "The package conflicts with agency rule dates or dependencies. Nothing was imported.",
      409,
      { problems },
    );
  await tx.query(
    `INSERT INTO jurisdictions (id,name,type,parents)
     SELECT id,name,type,parents FROM jsonb_to_recordset($1::jsonb)
     AS r(id text,name text,type text,parents text[])
     ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(pkg.jurisdictions)],
  );
  // The row stays as history. The audit entry below keeps the record as it was.
  await tx.query(
    `UPDATE rule_records SET status='retired',
       record=jsonb_set(record,'{status}','"retired"'), updated_at=now()
     WHERE rule_key=ANY($1)`,
    [retired.map((row) => row.rule_key)],
  );
  const added = await tx.query(
    `INSERT INTO rule_records
       (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,effective_to,record)
     SELECT rule_key,id,jurisdiction,program,kind,status,tier,
       effective_from::date,effective_to::date,record
     FROM jsonb_to_recordset($1::jsonb) AS r(
       rule_key text,id text,jurisdiction text,program text,kind text,status text,
       tier integer,effective_from text,effective_to text,record jsonb)
     ON CONFLICT (rule_key) DO NOTHING RETURNING rule_key`,
    [
      JSON.stringify(
        pkg.rules.map((rule) => ({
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
  const entry = await audit.appendInWithHash(tx, {
    ...actor,
    action: "policy.package.import",
    resourceType: "policy_package",
    resourceId: pkg.digest,
    outcome: "success",
    detail: {
      path,
      source,
      inserted: added.rows.length,
      total: pkg.rules.length,
      ...(retired.length
        ? {
            retired: retired.map((row) => ({
              key: row.rule_key,
              record: row.record,
            })),
          }
        : {}),
    },
  });
  return {
    inserted: added.rows.length,
    digest: pkg.digest,
    notify: entry.notify,
  };
}
