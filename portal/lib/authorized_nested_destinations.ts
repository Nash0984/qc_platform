// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Filters nested search destinations by the signed-in user's server-provided page and permission lists.
 * @module lib/authorized_nested_destinations
 * @remarks
 * Data handled: page labels, tab names and permission names only.
 * Access: discovery filtering only; each page and API remains authoritative.
 */
import { S } from "./api.js";
import {
  filterNestedDestinations,
  type NestedDestination,
} from "./nested_destinations.js";

export function nestedDestinations(): NestedDestination[] {
  return filterNestedDestinations(S.me?.pages ?? [], S.me?.permissions ?? []);
}

export function destinationHref(destination: NestedDestination): string {
  if (destination.caseTab) return "";
  const query = new URLSearchParams();
  if (destination.tab) query.set("tab", destination.tab);
  if (destination.section) query.set("section", destination.section);
  return `/${destination.page}${query.size ? `?${query}` : ""}`;
}

export function destinationLabelForLocation(
  page: string,
  params: URLSearchParams,
): string | null {
  const tab = params.get("tab");
  const section = params.get("section");
  if (page === "manual" && section) return `Section ${section}`;
  const target = nestedDestinations().find(
    (entry) =>
      entry.page === page &&
      (!tab || entry.tab === tab) &&
      (!section || entry.section === section) &&
      (Boolean(tab) || Boolean(section)),
  );
  if (!target) return null;
  if (page === "eligibility-system" && section === "renewal-review")
    return "Renewal review";
  if (page === "rules" && section === "sources")
    return "Staff source inventory";
  return target.label;
}
