// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Names the brand fields and optional product modules an agency may change, with each module's label and description. The server and the web app both read this list.
 * @module shared/white_label
 * @remarks
 * Data handled: none - field names and module labels only.
 * Access: none - pure data.
 */
/** Agency-editable presentation fields. Policy, permissions, providers and destinations are deliberately absent. */
export const TENANT_BRAND_FIELDS = [
  'agency',
  'product',
  'returnAddress',
  'accent',
  'legalFooter',
  'helpPhone',
  'helpEmail',
  'languageAccessNotice',
] as const;

export type TenantBrandField = (typeof TENANT_BRAND_FIELDS)[number];

export const OPTIONAL_PRODUCT_MODULE_IDS = [
  'policy-chat',
  'call-center',
] as const;

/** Only optional product surfaces with existing runtime controls may be enabled or disabled by an agency. */
export const OPTIONAL_PRODUCT_MODULES = [
  {
    id: 'policy-chat',
    label: 'Policy chat',
    description:
      'A question-and-answer view beside the shared, cited policy manual.',
  },
  {
    id: 'call-center',
    label: 'Call center',
    description:
      'The staff call-handling workspace; requires its deployment-managed provider and key.',
  },
] as const satisfies readonly {
  id: (typeof OPTIONAL_PRODUCT_MODULE_IDS)[number];
  label: string;
  description: string;
}[];

export type OptionalProductModule =
  (typeof OPTIONAL_PRODUCT_MODULES)[number]['id'];
