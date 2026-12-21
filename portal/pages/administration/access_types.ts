// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Describes the agency access explanation returned to administrative screens.
 * @module pages/administration/access_types
 * @remarks Data handled: signed-in account and agency access information.
 * Access: server-authorized pages; audit verification additionally requires audit:verify.
 */

export interface HowRole {
  label?: string;
  kind?: string;
  postTransmissionOnly?: boolean;
  readOnly?: boolean;
  /** Given by hand only when the role of gate HG-14 approves it (accountManagement.privilegedRoles). */
  privileged?: boolean;
  permissions: string[];
  duties: { text: string; source: string }[];
}

export interface HowItWorks {
  roles: Record<string, HowRole>;
  gates: {
    id: string;
    name: string;
    decides: string;
    requiredRole: string;
    stepUp?: boolean;
  }[];
  sod: { id: string; text: string }[];
  exclusions: string[][];
  params: Record<string, { verified?: boolean }>;
}
