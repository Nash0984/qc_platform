// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Named shapes of database rows and account input that more than one server module reads.
 * @module db/rows
 * @remarks
 * Data handled: type declarations only; the shapes name staff account fields and case fields. No data passes through.
 * Access: none of its own. Each module that reads these rows enforces its permission.
 */
import type { Queryable } from "./client.js";

export interface NewAccountInput {
  email: string;
  name: string;
  password?: string;
  roles: string[];
  kind?: "human" | "service";
  office?: string;
  staffRef?: string;
  mustChange?: boolean;
  actorId?: string;
  supervisorId?: string;
  viaIdp?: boolean;
  /** Where the account came from. "scim" and "sign_in" accounts belong to the agency's identity provider: no platform password, roles from provider groups. */
  provisionedBy?: "admin" | "sign_in" | "scim";
  givenName?: string;
  familyName?: string;
  /** True only where another two-person control already covers the grant: the break-glass account is turned on only after two other people approve (server/auth/break_glass.ts). */
  twoPersonControl?: boolean;
  /** Create the account turned off, in the same INSERT, so it is never active before its own approval flow turns it on (the break-glass account). */
  disabled?: boolean;
  /** Runs first inside the account's transaction, for a check that must hold when the row is written (scripts/create_admin.ts locks and counts here). Throwing rolls the account back. */
  guard?: (tx: Queryable) => Promise<void>;
  /** What the user.create audit row names as the way the account came, when it is not `provisionedBy` (scripts/create_admin.ts: "create_admin"). */
  auditVia?: string;
}

export interface UserRow {
  id: string;
  agency_id: string;
  email: string;
  display_name: string;
  kind: "human" | "service";
  password_hash: string | null;
  status: "active" | "disabled" | "pending";
  failed_attempts: number;
  locked_until: Date | null;
  must_change_password: boolean;
  idp_issuer: string | null;
  idp_subject: string | null;
  office: string | null;
  staff_ref: string | null;
  staff_manager_ref: string | null;
  supervisor_id: string | null;
  grade: string | null;
  given_name: string | null;
  family_name: string | null;
  provisioned_by: "admin" | "sign_in" | "scim" | "seed";
  scim_external_id: string | null;
  last_active_at: Date | null;
  updated_at: Date;
  created_at: Date;
}

export interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  office: string | null;
  status: "active" | "disabled" | "pending";
  /** The person signed in with a password an administrator set and must choose their own before anything else. */
  must_change_password: boolean;
}

export interface StoredCaseRow {
  id: string;
  agency_id: string;
  review_no: string;
  case_number: string;
  household_id: string | null;
  client_id: string | null;
  case_type: "Active" | "Negative";
  sample_month: string;
  office: string;
  stage: number;
  reviewer_id: string | null;
  ew_ref: string | null;
  assigned_date: Date | null;
  due_date: Date;
  data: string;
  item8: number | null;
  error_amount: string | null;
  cleared_by: string | null;
  cleared_at: Date | null;
  transmitted_at: Date | null;
  version: number;
  created_at: Date;
  stage_entered_at: Date;
  kind: "qc" | "qa";
}

export interface DocumentRequirementRow {
  id: string;
  agency_id: string;
  code: string;
  kind:
    | "exemption"
    | "income"
    | "identity"
    | "residence"
    | "expense"
    | "resource"
    | "other";
  title: string;
  plain_language: string;
  accepted_types: string[];
  max_age_days: number | null;
  basis: string | null;
  basis_source_id: string | null;
  basis_quote: string | null;
  rule_id: string | null;
  status: "candidate" | "approved" | "retired";
  origin: string;
  authored_by: string;
  approved_by: string | null;
  approved_at: Date | null;
  created_at: Date;
}

export interface CaseDocumentRow {
  id: string;
  agency_id: string;
  case_id: string;
  doc_type: string;
  category: string;
  title: string;
  period_start: Date | null;
  period_end: Date | null;
  state:
    | "received"
    | "under_review"
    | "accepted"
    | "rejected"
    | "superseded"
    | "disposed";
  retention_category: string;
  keep_until: Date | null;
  hold: boolean;
  hold_reason: string | null;
  scheduled_for_disposal: boolean;
  uploaded_by: string;
  created_at: Date;
}
