// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The one list of legal and handbook citations that screens quote beside a figure or a rule. A screen asks for a citation by id and never types the citation itself.
 * @module domain/citations
 * @remarks
 * Data handled: none - public citations only.
 * Access: sent to every signed-in user inside /api/reference. The rule records keep their own source citations; this list is only for wording that explains a screen.
 */

export const CITES = {
  payment_error_rate: "7 CFR 275.23",
  heating_cooling_standard: "7 CFR 273.9(d)(6)(iii)",
  review_steps: "Handbook steps 211-214",
  post_transmission_results: "Handbook 623, 1240; QC Policy Memo 16-02",
  dispute_request: "Handbook 310 section 1421",
  dispute_arbitration: "Handbook 310 section 1440",
  review_date_month: "7 CFR 275.12(a)",
  regional_agreement: "7 CFR 275.3(d)",
} as const;

export type CiteId = keyof typeof CITES;
