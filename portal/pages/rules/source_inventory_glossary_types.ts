// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

export interface InventoryGlossaryEntry {
  key: string;
  domain:
    | 'field'
    | 'program'
    | 'jurisdiction'
    | 'kind'
    | 'representation'
    | 'status'
    | 'inspection'
    | 'classification'
    | 'extraction'
    | 'freshness'
    | 'asset_kind'
    | 'product'
    | 'concept';
  term: string;
  aliases: string[];
  definition: string;
  definitionBasis: 'curated_common_vocabulary' | 'source_label_only';
}
