// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The public benefits glossary addresses and permitted response fields.
 * @module shared/public_policy_glossary
 * @remarks
 * Data handled: the public product name, term keys, display terms, definitions, and official links.
 * Access: public. This contract does not accept source inventory records.
 */
export const PUBLIC_POLICY_GLOSSARY_PATH = "/benefits-glossary";
export const PUBLIC_POLICY_GLOSSARY_API = "/api/rules/public-glossary";

export interface PublicPolicyGlossary {
  brand: {
    agency: string;
    product: string;
    accent: string;
    logoUrl?: string;
    legalFooter?: string;
    helpPhone?: string;
    helpEmail?: string;
    languageAccessNotice?: string;
    accessibilityUrl?: string;
    privacyUrl?: string;
    webAddress?: string;
  };
  terms: {
    key: string;
    term: string;
    definition: string;
    sources: { label: string; url: string }[];
    jurisdiction?: string;
    program?: string;
  }[];
}
