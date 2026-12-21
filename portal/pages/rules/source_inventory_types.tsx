// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Types for the source-inventory API response and its traceability assets.
 * @module pages/rules/source_inventory_types
 * @remarks
 * Data handled: read-only rule, source, capture, and structural-extraction metadata.
 * Access: consumed by the sign-in-gated Rules coverage page; API access is enforced server-side.
 */
import type { InventoryGlossaryEntry } from "./source_inventory_glossary_types.js";
export type { InventoryGlossaryEntry } from "./source_inventory_glossary_types.js";

export interface InventorySource {
  id: string;
  locator: string;
  origin: string;
  sha256: string | null;
  inspection: string;
  classification: string;
  recordCount: number | null;
  countsAs: string;
  note: string;
  extraction: "parsed" | "bytes_hashed" | "not_read";
  bytes: number | null;
  reviewFreshness: "not_reviewed" | "current" | "changed_since_review";
  upstream: SourceCapture | null;
  provenanceFreshness: "not_recorded" | "current" | "changed_since_capture";
}

export interface SourceCapture {
  locator: string;
  repository: string;
  revision: string;
  path: string;
  blobSha: string;
  sha256: string;
  bytes?: number;
}

export interface CapturedRecord {
  id: string;
  program: string;
  canonicalProgram: string;
  mappingStatus: "mapped" | "unresolved";
  mappingBasis: string;
  jurisdiction: string;
  kind: string;
  status: string;
  effective: { from: string | null; to?: string };
  declaredTaxYear: string | number | null;
  sourceDeclaredProduct: string | null;
  representation: string;
  termKeys: {
    program: string;
    jurisdiction: string;
    kind: string;
    status: string;
    representation: string;
    product: string | null;
  };
  identity: string;
  occurrenceId: string;
  contentSha256: string;
  capturedValueSha256?: string;
  capturedValueJsonPointer?: string;
  sourceId: string;
  locator: string;
  jsonPointer: string;
  matchesInstalledPayload: boolean;
  inspection: string;
  authorityVerified: false;
  interpretation: string;
}

export interface CapturedRuleSourceField {
  path: string;
  key: string;
  termKey: string;
  value: unknown;
}

export interface CapturedRuleSourceDetail {
  occurrenceId: string;
  sourceId: string;
  locator: string;
  sourceSha256: string | null;
  jsonPointer: string;
  capturedValueJsonPointer: string;
  contentSha256: string;
  capturedValueSha256: string;
  capturedValueIsSourceRecord: boolean;
  policyPayloadIsCapturedValue: boolean;
  sourceDocumentMetadata: Record<string, unknown> | null;
  sourceRecord: unknown;
  capturedValue: unknown;
  policyPayload: unknown;
  citationFields: CapturedRuleSourceField[];
  logicFields: CapturedRuleSourceField[];
}

export interface CapturedRuleTestRule {
  ruleId: string;
  title: string;
  program: string;
  jurisdiction: string;
  citation: string;
  sourceEffectiveFrom: string | null;
  sourceEffectiveTo: string | null;
  inputTypes: Record<string, "number" | "boolean">;
  sourceId: string;
  locator: string;
  jsonPointer: string;
  contentSha256: string;
}

export type CapturedRuleTestInfo =
  | {
      testable: true;
      rule: CapturedRuleTestRule;
      proposal:
        | {
            available: true;
            record: Record<string, unknown>;
            programMapping: {
              canonicalProgram: string;
              mappingStatus: "mapped" | "unresolved";
              mappingBasis: string;
            };
          }
        | {
            available: false;
            reason: string;
            programMapping: {
              canonicalProgram: string;
              mappingStatus: "mapped" | "unresolved";
              mappingBasis: string;
            };
          };
    }
  | { testable: false; reason: string };

export interface CapturedRuleTestEvidence {
  sourceId: string;
  locator: string;
  jsonPointer: string;
  contentSha256: string;
  sourceEffectiveFrom: string | null;
  sourceEffectiveTo: string | null;
}

export interface CapturedRuleTestResponse {
  testOnly: true;
  installed: false;
  testDate: string;
  testDateBasis: "source_effective_date" | "user_selected_test_date";
  result: unknown;
  agreement: "expression_evaluator_and_z3";
  ruleId: string;
  program: string;
  jurisdiction: string;
  citation: string;
  trace: unknown;
  proof: {
    ruleSetHash: string;
    scriptSha256: string;
    rulesUsed: string[];
  };
  evidence: CapturedRuleTestEvidence;
  limitation: string;
}

export interface HistoricalDatabaseSchemaCapture {
  schemaVersion: 2;
  sourceLocator: string;
  sourceSha256: string;
  registerDate: string | null;
  queryObservedAt: string | null;
  inspection: "metadata_read";
  tableCount: number;
  columnRows: number;
  distinctColumnIdentities: number;
  duplicateColumnOccurrences: number;
  limitation: string;
  schemas: {
    schema: string;
    tableCount: number;
    columnRows: number;
  }[];
  matchesSourceBytes: boolean;
}

export interface Inventory {
  portableCorpus?: {
    evidenceOccurrences: number;
    distinctContentNodes: number;
    sourceSnapshots: number;
    sourceBodyFiles?: number;
    sharedDefinitions: number;
    byEvidenceKind: Record<string, number>;
    scope: string;
  } | null;
  portfolioCapture?: {
    completePortfolioInspection: false;
    repositories: {
      repository: string;
      revision: string;
      filesCaptured: number;
      filesExpected: number;
      commitTree: string;
      verifiedAt?: string | null;
      evidenceState: string;
      blobHashesReverifiedInRuntime: false;
    }[];
    databases: {
      projectId: string;
      branchId: string;
      database: string;
      capturedDefinitions: number;
      captureConsistency:
        "single_statement_snapshot" | "separate_statement_observations";
      completeDatabaseInspection: false;
    }[];
    workbooks: {
      knownNativeWorkbooks: number;
      capturedNativeWorkbooks: number;
      versionBoundNativeWorkbooks: number;
    };
    notion: {
      capturedRepresentations: number;
      reviewedRepresentations: number;
      reviewFreshness: string;
    };
  } | null;
  schemaVersion: 1;
  scope: string;
  generatedAt: string;
  limitations: string[];
  glossary: InventoryGlossaryEntry[];
  installed: {
    totalRecords: number;
    byProgram: {
      program: string;
      records: number;
      kinds: Record<string, number>;
      statuses: Record<string, number>;
      termKeys: {
        program: string;
        kinds: Record<string, string>;
        statuses: Record<string, string>;
      };
    }[];
  };
  captured: {
    records: CapturedRecord[];
    canonicalByProgram: {
      canonicalProgram: string;
      mappingStatus: "mapped" | "unresolved";
      occurrences: number;
      distinctPayloads: number;
      rawAliases: string[];
      jurisdictions: string[];
      effectivePeriods: string[];
      taxYears: string[];
      ruleShapes: Record<string, number>;
      installedRecords: number;
      installedRuleIds: string[];
      installedRuleShapes: Record<string, number>;
      installedStatuses: Record<string, number>;
      exactInstalledPayloadMatches: number;
      runtimeSupportStatus: "not_assessed";
      exercisedTestTraceStatus: "not_linked";
      substantiveBodyStatus: "not_semantically_deduplicated";
    }[];
    byProgram: {
      program: string;
      termKey: string;
      occurrences: number;
      distinctPayloads: number;
      jurisdictions: number;
      undated: number;
    }[];
    extractionCoverage: {
      sourceId: string;
      locator: string;
      structuredItems: number;
      projectedItems: number;
      unmappedItems: number;
      note: string;
    }[];
    totalOccurrences: number;
    distinctPayloads: number;
    identitiesWithDifferentPayloads: string[];
    limitation: string;
  };
  supplemental: {
    records: {
      occurrenceId: string;
      kind: string;
      termKeys: {
        kind: string;
        representation: string;
        program: string | null;
        jurisdiction: string | null;
        status: string | null;
        inspection: string;
      };
      name: string;
      representation: string;
      programNamespace: string | null;
      jurisdiction: string | null;
      effectiveFrom: string | null;
      effectiveTo: string | null;
      sourceStatus: string | null;
      sourceDatabase: string | null;
      sourceId: string;
      locator: string;
      jsonPointer: string;
      contentSha256: string;
      inspection: string;
      authorityVerified: false;
      installed: false;
    }[];
    totalOccurrences: number;
    byKind: Record<string, number>;
    limitation: string;
  };
  sourceCaptures: SourceCapture[];
  workbookCapture: {
    schemaVersion: 1;
    limitation: string;
    workbooks: {
      name: string;
      sha256: string;
      gridSha256: string;
      inspection: string;
      sheets: {
        name: string;
        state: string;
        dataRows: number;
        cells: number;
        formulaCells: number;
      }[];
    }[];
  } | null;
  databaseSchemaCapture: HistoricalDatabaseSchemaCapture | null;
  priorRegisters: {
    locator: string;
    sourceDate: string;
    completion: string;
    reportedFindings: number;
    reportedDecisionEvidenceEntries: number;
    sourceFamilies: {
      name: string;
      path: string;
      kind: string;
      content: string;
      inspectionOfReferencedSource: string;
      authority: string;
    }[];
    unresolved: string[];
  };
  discovery: {
    github: {
      observedAt: string;
      repositories: {
        repository: string;
        revision?: string;
        files?: number;
        recursiveTreeTruncated?: boolean;
        status: string;
        inspection: string;
      }[];
    };
    drive: {
      observedAt: string;
      pages: number;
      count: number;
      censusComplete: boolean;
      contentInspection: string;
      types: Record<string, number>;
    };
  };
  sources: InventorySource[];
  externalCatalog: {
    schemaVersion: 1;
    observedAt: string;
    projects: number;
    branches: number;
    databases: number;
    entries: {
      projectId: string;
      projectName: string;
      branchId: string;
      branchName: string;
      database: string;
      state: string;
      inspection: string;
      tableCount: number | null;
      tables: {
        table_schema: string;
        table_name: string;
        table_type: string;
      }[];
      note: string;
    }[];
  };
  summary: {
    sources: number;
    contentReviewed: number;
    contentReadComplete: number;
    discoveredUnread: number;
  };
}
