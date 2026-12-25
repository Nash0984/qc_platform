// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/** Human roles that may open policy manuals, read their pages and follow cited rules. */
export const MANUAL_READ = [
  "case:read:assigned",
  "config:read",
  "param:propose",
] as const;
