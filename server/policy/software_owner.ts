// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The reserved software-owner role, distinct from an agency administrator.
 * @module policy/software_owner
 * @remarks
 * Data handled: role identifiers only.
 * Access: ownership is granted only by the trusted operator bootstrap, never by signup, provider groups or an account-management API.
 */
export const SOFTWARE_OWNER_ROLE = "software_owner";
