// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared, stable glossary keys and plain-language rule-inventory terms.
 * @module rules/inventory_glossary
 * @remarks
 * Data handled: inventory vocabulary and source-preserved labels only.
 * Access: pure helpers used by the authenticated source inventory.
 */
import { createHash } from "node:crypto";

export type InventoryTermDomain =
  | "field"
  | "program"
  | "jurisdiction"
  | "kind"
  | "representation"
  | "status"
  | "inspection"
  | "classification"
  | "extraction"
  | "freshness"
  | "asset_kind"
  | "product"
  | "concept";

export interface InventoryGlossaryEntry {
  /** Stable shared identity. Same normalized term and domain always yield this key. */
  key: string;
  domain: InventoryTermDomain;
  term: string;
  aliases: string[];
  definition: string;
  definitionBasis: "curated_common_vocabulary" | "source_label_only";
}

const normalizedTerm = (value: string) =>
  value.normalize("NFKC").trim().toLocaleLowerCase("en-US");

/**
 * Stable across records and products that use this glossary convention.
 * The readable slug helps people; the digest prevents slug collisions.
 */
export function inventoryTermKey(
  domain: InventoryTermDomain,
  value: string,
): string {
  const normalized = normalizedTerm(value);
  const slug =
    normalized
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "term";
  const digest = createHash("sha256")
    .update(normalized)
    .digest("hex")
    .slice(0, 12);
  return `qcp:rules:${domain}:${slug}:${digest}`;
}

const fieldDefinitions: Record<string, string> = {
  id: "The identifier the source assigns to this rule or record.",
  ruleid: "The identifier the source assigns to this rule.",
  program: "The program label associated with this rule in the source.",
  programcode: "The program code associated with this rule in the source.",
  jurisdiction:
    "The jurisdiction label associated with this rule in the source.",
  jurisdictioncode:
    "The jurisdiction code associated with this rule in the source.",
  kind: "The source’s category for the type of rule or policy item.",
  ruletype: "The source’s category for the type of rule or policy item.",
  status:
    "The lifecycle or review label recorded by the source; it is not independently verified here.",
  effective: "The period during which the source says this rule applies.",
  effectivedate: "The date the source says this rule begins to apply.",
  expirationdate: "The date the source says this rule stops applying.",
  taxyear: "The tax year explicitly associated with this source record.",
  ownerproduct: "The product name the source associates with this record.",
  representation:
    "The format or method used to express this source rule or policy item.",
  payload: "The source’s stored rule content or data for this record.",
  record: "A nested source record containing the original captured fields.",
  rules: "A source collection of rule records.",
  records: "A source collection of records.",
  citation:
    "A source reference identifying an authority or supporting material.",
  statutorycitation: "A source reference to a statute.",
  regulatorycitation: "A source reference to a regulation.",
  authority: "The authority or source basis recorded for this policy item.",
  source: "The source or provenance information recorded for this item.",
  logic: "The source’s stated conditions or operations for this rule.",
  z3logic: "A rule expression written for the Z3 logic solver.",
  expression: "A source expression describing a condition or calculation.",
  axiom: "A statement treated as a foundational premise by the source system.",
  predicate: "A logical statement that can be evaluated as true or false.",
  condition: "A requirement that must be checked for the stated rule.",
  parameter: "A value used to configure or calculate a policy rule.",
  value: "The value recorded by the source for this field.",
  unit: "The measurement unit associated with a source value.",
  from: "The beginning of a date range, when recorded.",
  to: "The end of a date range, when recorded.",
  startdate: "The beginning date recorded by the source.",
  enddate: "The ending date recorded by the source.",
  start_date: "The beginning date recorded by the source.",
  end_date: "The ending date recorded by the source.",
  value_cents:
    "A monetary amount stored in cents. Do not interpret it as dollars because of a parameter’s name.",
  value_percent:
    "A percentage in the source’s recorded units, not automatically a decimal fraction.",
  value_text:
    "A text-valued parameter. Preserve its text and consult the enclosing definition for its units.",
  statutory_citation:
    "The statutory or regulatory reference claimed by the source; the citation has not itself been independently validated here.",
  source_publication:
    "The publication named by the source as support for this value or rule.",
  jurisdiction_code:
    "The exact jurisdiction identifier recorded by the source; its boundaries are not inferred.",
  jurisdiction_layer:
    "The source’s jurisdiction category, such as federal, state or local.",
  description: "The source’s explanation of this item.",
  hitpolicy:
    "How a decision table selects matching rows. A first-hit policy selects the first matching row.",
  inputs: "The declared inputs to a source rule, table or model.",
  outputs: "The declared outputs of a source rule, table or model.",
  field: "The data field to which a source input or output is bound.",
  type: "The data type or component type declared by the source.",
  content: "The original structured content of a source component.",
  name: "The name assigned to this item by the source.",
  result:
    "The source’s output value or expression, not necessarily a final eligibility decision.",
  position: "Layout coordinates in the source model, not policy logic.",
  _desc:
    "A source description or annotation; actual expressions take precedence.",
  _meta:
    "Source-declared metadata, including possible historical counts; not verified coverage.",
  sourcepath: "The original source file path recorded in the capture.",
  sourcepointer: "The recorded location within the original source document.",
  sourcesha256:
    "The exact-byte SHA-256 recorded for the referenced source file.",
  definition:
    "A captured source declaration or expression; this inventory does not execute it.",
  definitionsha256:
    "The SHA-256 recorded for the exact captured definition text.",
  claimedrepresentation:
    "The representation label claimed by the source capture.",
  sourceevidencelimit: "The source capture’s stated limits on its evidence.",
  workbook: "The workbook and sheet provenance recorded for a captured item.",
  rows: "Source row locations or records; their meaning depends on the enclosing source.",
  total_rows:
    "A count declared by the source, not a mechanically verified inventory total.",
  programs:
    "Program labels recorded by the source, not verified complete program coverage.",
};

const kindDefinitions: Record<string, string> = {
  adjunct_eligibility:
    "An additional eligibility check applied alongside other program requirements.",
  benefit_calculation:
    "A rule that calculates a benefit amount from stated inputs.",
  benefit_cap: "A limit on the benefit amount described by the source.",
  bounds_check:
    "A check that a value stays within the limits stated by the source.",
  categorical_eligibility:
    "A rule that treats membership in a stated category as an eligibility basis.",
  categorical_test:
    "A check of whether a person, household, or case belongs to a stated category.",
  computation: "A rule that calculates an output from stated inputs.",
  cost_sharing: "A rule describing a person’s share of a covered cost.",
  cross_match_threshold:
    "A threshold used when comparing information from different sources.",
  earned_income_disregard:
    "A rule that excludes some earned income from a stated calculation.",
  eligibility_test: "A condition used to assess program eligibility.",
  exclusion:
    "A rule that leaves a stated item or situation out of consideration.",
  exemption:
    "A rule that removes a stated requirement or amount from application.",
  expedited_service:
    "A rule for identifying cases that may receive faster service.",
  expiry_check: "A check that a date or time limit has not expired.",
  lifetime_limit:
    "A limit on use or receipt over a person’s or case’s lifetime.",
  manual_review_required:
    "A rule that requires a person to review the case or result.",
  ontology_predicate:
    "A logical relationship or condition represented in the source ontology.",
  parameter: "A value used to configure or calculate a policy rule.",
  preference_rule:
    "A rule that gives priority to a stated person, case, or condition.",
  recency_check:
    "A check that information is recent enough for the stated use.",
  renewal_condition:
    "A condition that applies when renewing or continuing a case.",
  sanction: "A consequence or restriction represented by the source rule.",
  statutory_exclusion:
    "An exclusion the source identifies as based on a statute.",
  test: "A test or fixture record; its presence does not establish an operative policy rule.",
  threshold_constant:
    "A fixed threshold value used by another rule or calculation.",
  time_limit: "A rule that sets a duration, deadline, or time-based limit.",
  validation: "A check that information or a result meets stated requirements.",
  verification_requirement:
    "A requirement to confirm a stated fact using evidence.",
  verification_rule: "A rule describing how a stated fact is to be confirmed.",
  work_requirement:
    "A requirement related to work or work activities, as labeled by the source.",
  work_verification: "A check of evidence about work or work activities.",
};

const representationDefinitions: Record<string, string> = {
  ontology_predicate:
    "A logical condition represented as an ontology predicate.",
  qc_database_snapshot_record:
    "A rule-shaped record captured from a QC database snapshot.",
  qc_rule_record: "A rule record using the QC Platform rule-record format.",
  z3: "A logical expression intended for the Z3 satisfiability solver.",
};

const statusDefinitions: Record<string, string> = {
  active:
    "The source labels this record active; this inventory does not verify legal force.",
  approved:
    "The source labels this record approved; this inventory does not verify who approved it or whether approval is current.",
  candidate: "The source labels this record as a candidate for further review.",
  draft: "The source labels this record as a draft.",
  retired:
    "The source labels this record retired; the inventory preserves it as source evidence.",
  not_recorded_in_source:
    "The source did not provide a status value in the captured record.",
};

const conceptDefinitions: Record<string, string> = {
  rule: "A statement or structured instruction that represents a policy condition, calculation, limit, or required process.",
  "rule shape":
    "A record that matches the inventory’s structural pattern for a rule; this does not prove it is correct, unique, or legally authoritative.",
  occurrence:
    "One appearance of a record in a particular source location and version.",
  identity:
    "The inventory’s grouping of records that share the same program, jurisdiction, identifier, effective period, and tax year.",
  payload:
    "The captured policy content of a record, compared separately from where the record was found.",
  citation:
    "A reference that points to legal authority or source material; it must be checked against the cited source.",
  logic: "The conditions or calculations that express how a policy rule works.",
  parameter:
    "A value that a policy rule uses, such as a limit, rate, or threshold.",
  axiom: "A foundational statement the logic system treats as a premise.",
  jurisdiction: "A government area or authority whose policy rules may apply.",
  program:
    "A public benefit, tax, or related service governed by policy rules.",
  "effective period":
    "The dates during which a policy rule is intended to apply.",
  "tax year": "The tax year explicitly associated with a tax-related record.",
  "source record":
    "The original record as captured from its source, with its source fields preserved.",
  "installed rule":
    "A rule present in the QC Platform runtime; it is distinct from a rule found only in source material.",
  "human review":
    "A review performed by a person; a machine-generated label or extraction is not human approval.",
};

const commonDefinitions: Partial<
  Record<InventoryTermDomain, Record<string, string>>
> = {
  field: fieldDefinitions,
  kind: kindDefinitions,
  representation: representationDefinitions,
  status: statusDefinitions,
  inspection: {
    discovered_unread:
      "The source was found, but its content has not been read.",
    content_read_partial:
      "Some source content was read, but the full content was not.",
    content_read_complete:
      "The full source content was read; semantic correctness is a separate review.",
    content_reviewed:
      "The source content has a recorded review; check its revision and review scope.",
    classified_after_review:
      "The source was assigned a classification after a recorded review.",
    unreadable:
      "The source content could not be read from the current checkout.",
    metadata_read:
      "Source metadata was read; this does not mean the underlying content was read.",
  },
  classification: {
    unclassified:
      "The source has not yet been assigned a reviewed content classification.",
  },
  extraction: {
    parsed: "The source was parsed as structured data.",
    bytes_hashed:
      "The source bytes were hashed, but structured content was not parsed.",
    not_read: "The source content was not available to read.",
  },
  freshness: {
    not_reviewed: "No content review is recorded for this source.",
    current: "The source hash matches the recorded review evidence.",
    changed_since_review: "The source changed after its recorded review.",
    not_recorded: "No earlier capture or review is recorded.",
    changed_since_capture:
      "The source differs from its earlier captured version.",
  },
  asset_kind: {
    parameter_value: "A stored value used to configure or calculate policy.",
    database_definition: "A captured definition of a database object.",
    decision_graph_node: "A node in a source decision graph.",
    decision_table_row:
      "One row of literal conditions and outputs in a source decision table. It remains part of its parent table, not an independently approved rule.",
    portfolio_architecture_model:
      "A captured model of product responsibilities, handoffs and design intent. It is not proof of implemented functionality or an executable eligibility rule.",
    source_index_metadata:
      "A source’s own description or declared counts. These declarations are not verified coverage or completed inspection.",
  },
  concept: conceptDefinitions,
};

function fallbackDefinition(domain: InventoryTermDomain, term: string): string {
  const quoted = `“${term}”`;
  switch (domain) {
    case "program":
      return `The program identifier recorded by the source is ${quoted}. Its official expansion and scope have not been independently verified in this glossary.`;
    case "jurisdiction":
      return `The jurisdiction identifier recorded by the source is ${quoted}. Its formal name and boundaries have not been independently verified in this glossary.`;
    case "kind":
      return `The source uses ${quoted} as the category for this rule-shaped record. Its policy meaning has not been independently normalized.`;
    case "representation":
      return `The source uses ${quoted} to name the format of this record. The exact content remains available in the source record.`;
    case "status":
      return `The source records the status ${quoted}. Its operational or legal effect has not been independently verified.`;
    case "field":
      return `This is a field name used by the source: ${quoted}. The inventory preserves the field and its value without assigning an unverified policy meaning.`;
    case "inspection":
      return `The source register uses ${quoted} as an inspection label. Check the linked review evidence for the exact scope.`;
    case "classification":
      return `The source register uses ${quoted} as a content classification.`;
    case "extraction":
      return `The inventory uses ${quoted} to describe how source content was captured.`;
    case "freshness":
      return `The inventory uses ${quoted} to describe whether captured source content matches its review or capture evidence.`;
    case "asset_kind":
      return `The inventory uses ${quoted} as the source asset category. Its full content remains linked to the source.`;
    case "product":
      return `The source associates this record with product ${quoted}. This does not mean the record is installed in that product.`;
    case "concept":
      return `A rules-inventory concept labeled ${quoted}.`;
  }
}

export function inventoryTermDefinition(
  domain: InventoryTermDomain,
  term: string,
): {
  definition: string;
  definitionBasis: InventoryGlossaryEntry["definitionBasis"];
} {
  const normalized = normalizedTerm(term);
  const curated = commonDefinitions[domain]?.[normalized];
  return curated
    ? { definition: curated, definitionBasis: "curated_common_vocabulary" }
    : {
        definition: fallbackDefinition(domain, term),
        definitionBasis: "source_label_only",
      };
}

export function buildInventoryGlossary(
  terms: { domain: InventoryTermDomain; term: string }[],
): InventoryGlossaryEntry[] {
  type MutableEntry = Omit<InventoryGlossaryEntry, "aliases"> & {
    aliases: Set<string>;
  };
  const entries = new Map<string, MutableEntry>();
  const allTerms = [
    ...Object.keys(conceptDefinitions).map((term) => ({
      domain: "concept" as const,
      term,
    })),
    ...terms,
  ];
  for (const { domain, term } of allTerms) {
    if (!term.trim()) continue;
    const key = inventoryTermKey(domain, term);
    let entry = entries.get(key);
    if (!entry) {
      const explanation = inventoryTermDefinition(domain, term);
      const created: MutableEntry = {
        key,
        domain,
        term: term.trim(),
        aliases: new Set(),
        ...explanation,
      };
      entries.set(key, created);
      entry = created;
    }
    entry.aliases.add(term.trim());
  }
  return [...entries.values()]
    .map(({ aliases, ...entry }) => ({
      ...entry,
      aliases: [...aliases].sort((a, b) => a.localeCompare(b)),
    }))
    .sort(
      (a, b) =>
        a.domain.localeCompare(b.domain) ||
        a.term.localeCompare(b.term) ||
        a.key.localeCompare(b.key),
    );
}
