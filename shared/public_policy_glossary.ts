// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The public benefits glossary addresses and permitted response fields.
 * @module shared/public_policy_glossary
 * @remarks
 * Data handled: the public product name, term keys, display terms, definitions, and official links.
 * Access: public. This contract does not accept source inventory records.
 */
export const PUBLIC_POLICY_GLOSSARY_PATH = '/benefits-glossary';
export const PUBLIC_POLICY_GLOSSARY_API = '/api/rules/public-glossary';

export interface PublicPolicyGlossary {
  productName: string;
  terms: {
    key: string;
    term: string;
    definition: string;
    sources: {label: string; url: string}[];
  }[];
}
