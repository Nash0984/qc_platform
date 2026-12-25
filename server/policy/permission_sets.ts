// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Names the permissions that let a person open the policy manuals, read their pages and follow cited rules, so the routes, the page list and the tests share one list.
 * @module policy/permission_sets
 * @remarks
 * Data handled: none - permission ids only.
 * Access: defines the set case:read:assigned, config:read and param:propose; callers do the check.
 */

/** Permissions that may open policy manuals, read their pages and follow cited rules. */
export const MANUAL_READ = [
  "case:read:assigned",
  "config:read",
  "param:propose",
] as const;
