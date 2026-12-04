// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/** Shared source-provenance data for rule storage and the review interface. */
export interface RuleSourceOccurrence {
  sourceKey?: string;
  sourceId: string;
  sourcePath: string;
  exportName?: string;
  sourcePointer?: string | {sheet: string; row: number};
  revision?: string;
  revisions?: string[];
  branches: string[];
  sourceBodySha256: string;
  sourceRegistryBodySha256?: string;
  recordSha256: string;
}

export interface RuleSourceCopy {
  family: 'registry_z3' | 'workbook_z3';
  sourceKey: string;
  sourceId: string;
  sourcePath: string;
  sourcePointer?: string | {sheet: string; row: number};
  sourcePayloadSha256: string;
  captureRecordSha256: string;
  payloadJson: string;
}

/** Provenance does not establish legal authority, applicability, or approval. */
export interface RuleOrigin {
  repository: string;
  sourceId: string;
  locator: string;
  versionSha256: string;
  sourceTaxYear?: number;
  effectiveDateBasis?: 'source_date' | 'source_tax_year';
  sourcePayloadSha256?: string;
  captureSourceRecordSha256?: string;
  sourceRecordJson?: string;
  sourceRecordCopies?: RuleSourceCopy[];
  sourceOccurrences?: RuleSourceOccurrence[];
}
