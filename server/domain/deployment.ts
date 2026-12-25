// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists the decisions a State has not yet made for this deployment (state code, identity provider, holidays, and so on), with who decides and how each is set, read from the agency configuration; the emergency account names its roles from the settings. Used to show what still blocks go-live.
 * @module domain/deployment
 * @remarks
 * Data handled: none - reads configuration only; no personal data.
 * Access: none - pure computation. It reads which roles hold breakglass:approve and user:admin only to name them for the emergency account decision.
 */
import { type AgencyConfig, roleName } from "../config.js";

export interface OpenDecision {
  key: string;
  label: string;
  why: string;
  blocksGoLive: boolean;
  who: string;
  how: string;
  page?: string;
}

/** The display names of the roles that hold a permission, from the settings, as "A", "A or B" or "A, B or C". */
export function rolesHolding(cfg: AgencyConfig, permission: string): string {
  const n = Object.entries(cfg.roles)
    .filter(([, r]) => r.permissions.includes(permission))
    .map(([id]) => roleName(cfg, id));
  return n.length < 2
    ? (n[0] ?? "")
    : `${n.slice(0, -1).join(", ")} or ${n.at(-1)}`;
}

const TECH =
  "Your technical team sets it in the State settings once it is decided.";
/** What a State must still decide before this deployment can go live, read from the configuration itself, so the list cannot go stale.
 *  A value that is a demonstration placeholder counts as undecided. Each item names who decides and how it gets set; `page` is the screen where it is set, when there is one. */
export function openDecisions(cfg: AgencyConfig): OpenDecision[] {
  const out: OpenDecision[] = [];
  const add = (
    key: string,
    label: string,
    why: string,
    who: string,
    how = TECH,
    blocksGoLive = true,
    page?: string,
  ) =>
    out.push({
      key,
      label,
      why,
      blocksGoLive,
      who,
      how,
      ...(page ? { page } : {}),
    });
  if (!cfg.brand.jurisdictionId && !cfg.brand.federalOnly)
    add(
      "state_code",
      "State code",
      "Without it every State rule is ignored.",
      "State QC director",
    );
  if (!cfg.auth.oidc.providers.length && !cfg.auth.saml.providers.length)
    add(
      "identity_provider",
      "State sign-in service",
      "No single sign-on is set up, so people can only use accounts made in this system.",
      "State IT security office",
      "Your technical team connects the State sign-in service.",
    );
  if (!cfg.breakGlass)
    add(
      "break_glass",
      "Emergency sign-in account",
      "No emergency sign-in account or time limit is set.",
      rolesHolding(cfg, "breakglass:approve"),
      `The platform team adds the emergency account email and time limit to the agency settings. Then the ${rolesHolding(cfg, "user:admin")} creates the account on the Emergency access page.`,
      true,
      "emergency",
    );
  if (!cfg.workflow.returnedReopensAt)
    add(
      "returned_reopens_at",
      "Where a Regional Office return reopens a case",
      "The system cannot accept a return from the Regional Office until the State chooses the stage the case goes back to.",
      "State QC director",
    );
  if (cfg.documents?.keepDays === undefined)
    add(
      "retention",
      "How long records are kept",
      "With no period set, no document is ever scheduled for disposal.",
      "State records officer",
      TECH,
      false,
    );
  if (cfg.policyChat?.keepDays === undefined)
    add(
      "chat_keep_period",
      "How long policy chat records are kept",
      "With no period set, no policy chat question or answer is ever removed.",
      "State records officer",
      TECH,
      false,
    );
  if (!cfg.workflow.stateHolidays.length)
    add(
      "holidays",
      "State holidays",
      "Deadlines count every weekday as a working day until holidays are listed.",
      "State QC director",
    );
  if (!cfg.messageProvider || cfg.messageProvider === "console")
    add(
      "notification_provider",
      "Email and text message service",
      "Messages are saved but not sent.",
      "State IT office",
      "Your technical team connects the State email or text message service.",
    );
  if (cfg.letters && /demo/i.test(cfg.letters.returnAddress))
    add(
      "return_address",
      "Return address on letters",
      "The address is a sample value.",
      "State QC director",
    );
  if (cfg.environment !== "production")
    add(
      "environment",
      "Live system",
      `This system is set up for ${cfg.environment === "training" ? "training" : "testing"}, not for live work.`,
      "Technical team",
      "Your technical team sets this when the live system is built.",
      false,
    );
  return out;
}
