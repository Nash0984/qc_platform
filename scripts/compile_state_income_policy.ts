// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Compiles the state Medicaid and CHIP income-limit batch in reference_data into versioned rule records in settings/rules/state-income-policy.json.
 * @module scripts/compile_state_income_policy
 * @remarks
 * Data handled: published income-limit percentages and cited source excerpts; no personal data.
 * Access: explicit rules-data generation run by a developer; never writes to an application database.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

interface Group {
  code: string;
  label: string;
  maxPercent: number;
  snippet: string;
  snippetHash: string;
}

interface SourceAsset {
  jurisdiction: string;
  program: string;
  effective: { from: string; to?: string };
  notes: string;
  source: {
    citation: string;
    url: string;
    tier: 0 | 1 | 2 | 3;
    verifiedBy: string;
    verifiedAt: string;
    governing: unknown[];
  };
  groups: Group[];
}

interface BatchSource {
  path: string;
  activation: "active" | "draft";
  reason: string;
}

const root = resolve(import.meta.dirname, "..");
const readJson = (path: string) =>
  JSON.parse(readFileSync(resolve(root, path), "utf8")) as Record<
    string,
    unknown
  >;
const batch = readJson(
  "reference_data/state-income-rule-batch.json",
) as unknown as { sources: BatchSource[] };
const template = readJson(
  "reference_data/state-income-screen-template.json",
) as unknown as Omit<Record<string, unknown>, "expr" | "inputs"> & {
  expr: unknown;
  inputs: string[];
  notes: string;
};

if (
  !Array.isArray(batch.sources) ||
  new Set(batch.sources.map((source) => source.path)).size !==
    batch.sources.length
)
  throw new Error("State income sources must be present and unique.");

function replaceTemplate(
  value: unknown,
  substitutions: Record<string, string>,
): unknown {
  if (typeof value === "string")
    return value.replace(/\{\{([A-Z_]+)\}\}/g, (match, key: string) => {
      const replacement = substitutions[key];
      if (replacement === undefined)
        throw new Error(`No substitution was supplied for ${match}.`);
      return replacement;
    });
  if (Array.isArray(value))
    return value.map((item) => replaceTemplate(item, substitutions));
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        replaceTemplate(item, substitutions),
      ]),
    );
  return value;
}

const rules = batch.sources.flatMap((batchSource) => {
  const asset = readJson(batchSource.path) as unknown as SourceAsset;
  if (
    !/^[A-Z]{2}$/.test(asset.jurisdiction) ||
    !asset.program.trim() ||
    !asset.effective.from ||
    !asset.groups.length
  )
    throw new Error(`Incomplete state-income source: ${batchSource.path}`);

  return asset.groups.flatMap((group) => {
    if (
      !/^[a-z0-9_]+$/.test(group.code) ||
      !Number.isSafeInteger(group.maxPercent) ||
      group.maxPercent < 0 ||
      !group.snippet.trim()
    )
      throw new Error(
        `Invalid income group ${group.code} in ${batchSource.path}.`,
      );

    const program = asset.program.trim();
    const prefix = `${program.toLowerCase()}.${asset.jurisdiction.toLowerCase()}`;
    const limitId = `${prefix}.income_limit_percent.${group.code}`;
    const sourcePayloadSha256 = createHash("sha256")
      .update(JSON.stringify(asset))
      .digest("hex");
    const versionSha256 = createHash("sha256")
      .update(
        JSON.stringify({
          sourcePayloadSha256,
          group,
          effective: asset.effective,
          program,
          jurisdiction: asset.jurisdiction,
        }),
      )
      .digest("hex");
    const origin = {
      repository: "qc_platform",
      sourceId: batchSource.path,
      locator: asset.source.url,
      versionSha256,
      sourcePayloadSha256,
    };
    const source = {
      ...asset.source,
      snippet: group.snippet,
    };
    const common = {
      jurisdiction: asset.jurisdiction,
      program,
      effective: asset.effective,
      source,
      origin,
      status: batchSource.activation,
    };
    const parameter = {
      ...common,
      id: limitId,
      kind: "parameter",
      title: `${asset.jurisdiction} ${program} income ceiling: ${group.label}`,
      description: `Maximum countable income as a percentage of the federal poverty guideline for ${group.label}.`,
      unit: "percent",
      value: group.maxPercent,
      notes: `${asset.notes} ${batchSource.reason}`,
    };
    const screen = replaceTemplate(template, {
      GROUP_CODE: group.code,
      LIMIT_RULE_ID: limitId,
    }) as {
      kind: "test";
      unit: "bool";
      description: string;
      expr: unknown;
      inputs: string[];
      notes: string;
    };
    return [
      parameter,
      {
        ...common,
        ...screen,
        id: `${prefix}.income_screen.${group.code}`,
        title: `${asset.jurisdiction} ${program} income screen: ${group.label}`,
        description: template.description,
        expr: screen.expr,
        inputs: screen.inputs,
        notes: `${asset.notes} ${batchSource.reason} ${template.notes}`,
      },
    ];
  });
});

if (
  new Set(
    rules.map(
      (rule) => `${rule.id}|${rule.jurisdiction}|${rule.effective.from}`,
    ),
  ).size !== rules.length
)
  throw new Error(
    "State income source batch contains duplicate rule identities.",
  );

// Checked rules (tier 0 and 1) carry the hash of their quoted passage, so a later edit to the quote shows up (server/rules/integrity.ts).
for (const rule of rules) {
  const source = rule.source as unknown as {
    tier: number;
    snippet?: string;
    snippetHash?: string;
  };
  if (source.tier <= 1 && source.snippet && !source.snippetHash)
    source.snippetHash = createHash("sha256")
      .update(source.snippet, "utf8")
      .digest("hex");
}

const outputPath = resolve(root, "settings/rules/state-income-policy.json");
writeFileSync(outputPath, `${JSON.stringify({ rules }, null, 2)}\n`);
console.log(`Wrote ${rules.length} state income rule records to ${outputPath}`);
