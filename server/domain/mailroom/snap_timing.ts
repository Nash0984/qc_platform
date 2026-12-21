// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Staff-confirmed SNAP filing and expedited delivery timeline.
 * @module domain/mailroom/snap_timing
 * @remarks Data handled: event dates and staff-confirmed screening provenance.
 * Access: called after mailroom authorization; never decides household eligibility.
 */
import type { Queryable } from "../../db/client.js";
import { q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import { RuleSet } from "../../rules/ruleset.js";
import type { RuleRecord } from "../../rules/types.js";
import { RuleError } from "../../rules/types.js";
import { assertSnippetsIntact } from "../../rules/integrity.js";
import { DomainError } from "../errors.js";
import type { MailDocument, Review } from "./manifest.js";

const ids = {
  filing: "snap.mail.filing",
  after_hours: "snap.mail.after_hours",
  institutional_release: "snap.mail.institutional_release",
  screen: "snap.mail.screen_at_filing",
  late: "snap.mail.late_discovery",
  days: "snap.exp.issue_days",
};
const addDays = (d: string, n: number) =>
  new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
const bad = (message: string): never => {
  throw new DomainError("mailroom_screening", message, 422);
};

export function agencyDate(cfg: AgencyConfig, at: string | Date) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: cfg.accountManagement.workHours.timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(at));
  return ["year", "month", "day"]
    .map((k) => parts.find((p) => p.type === k)!.value)
    .join("-");
}

export interface Screening {
  review: Omit<Review, "revision">;
  firstScreen: {
    at: string;
    outcome: Review["outcome"];
    reason: string;
  } | null;
  priorMiss: { at: string; reason: string } | null;
  timing: {
    filingDate: string;
    originalDeliveryDue: string | null;
    deliveryDue: string | null;
    lateDiscoveryDate: string | null;
    screeningDelayCalendarDays: number | null;
    sources: {
      id: string;
      citation: string;
      url?: string;
      effectiveFrom: string;
    }[];
  } | null;
}

export async function snapRules(
  tx: Queryable,
  cfg: AgencyConfig,
  date: string,
) {
  const scope = {
    jurisdiction: cfg.brand.jurisdictionId,
    rulesInForceOn: date,
  };
  if (!scope.jurisdiction && !cfg.brand.federalOnly) return null;
  const records = (
    await q<{ record: RuleRecord }>(
      tx,
      "SELECT record FROM rule_records WHERE program=$1 AND id=ANY($2)",
      ["SNAP", Object.values(ids)],
    )
  ).map((x) => x.record);
  assertSnippetsIntact(records);
  const rules = new RuleSet(records);
  return (id: string) => {
    try {
      const rule = rules.resolve(id, scope).rule;
      return rule.source.citation.trim() ? rule : null;
    } catch (error) {
      if (
        error instanceof RuleError &&
        ["no_rule", "unknown_jurisdiction"].includes(error.code)
      )
        return null;
      throw error;
    }
  };
}

export async function recordScreening(
  tx: Queryable,
  cfg: AgencyConfig,
  doc: MailDocument,
  input: Review,
  previous: Screening | null,
  now: Date,
): Promise<Screening> {
  const { revision: _revision, ...review } = input;
  const { filing, lateDiscovery, screenedAt, outcome, reason } = review;
  const screenDay = agencyDate(cfg, screenedAt);
  if (Date.parse(screenedAt) > now.getTime())
    bad("The screening event cannot be in the future.");
  const isSnap = review.program === "SNAP" && review.kind === "application";
  const knownReceipt =
    doc.receipt.kind === "agency" ? doc.receipt.receivedAt : undefined;
  if (knownReceipt && Date.parse(screenedAt) < Date.parse(knownReceipt))
    bad("Review cannot be dated before the recorded agency receipt.");
  if (!isSnap && (filing || lateDiscovery || outcome === "not_identified"))
    bad(
      "SNAP filing and expedited prescreen entries are only for SNAP applications.",
    );
  if (isSnap && outcome === "no_urgency_identified")
    bad(
      "Record the SNAP prescreen result, or keep screening open if fields are unreadable.",
    );
  if (
    (review.program === "unknown" || review.kind === "unknown") &&
    outcome !== "needs_screening" &&
    outcome !== "urgent"
  )
    bad("Unknown program or document type still needs screening.");
  const completedSnap =
    isSnap && (outcome === "not_identified" || outcome === "urgent");
  const firstScreen =
    previous?.firstScreen ??
    (completedSnap ? { at: screenedAt, outcome, reason } : null);
  const priorMiss =
    previous?.priorMiss ??
    (isSnap && outcome === "not_identified"
      ? { at: screenedAt, reason }
      : null);
  const out: Screening = { review, firstScreen, priorMiss, timing: null };
  if (!filing) {
    if (lateDiscovery)
      bad("Confirm the original filing date before recording late discovery.");
    return out;
  }
  const eventDay = agencyDate(cfg, filing.controllingEventAt);
  if (
    Date.parse(filing.controllingEventAt) > now.getTime() ||
    (knownReceipt &&
      Date.parse(filing.controllingEventAt) < Date.parse(knownReceipt)) ||
    filing.date > agencyDate(cfg, now) ||
    (filing.mode === "after_hours"
      ? filing.date <= eventDay
      : filing.date !== eventDay)
  )
    bad(
      "The confirmed filing date does not fit the dated controlling event and screening timeline.",
    );
  if (
    !knownReceipt &&
    filing.mode !== "institutional_release" &&
    doc.receipt.kind === "carrier" &&
    Date.parse(doc.receipt.receivedAt!) ===
      Date.parse(filing.controllingEventAt)
  )
    bad(
      "Carrier events are not agency receipt. Enter independently observed designated-office receipt.",
    );
  const inForce = await snapRules(tx, cfg, filing.date);
  const basis = inForce?.(ids.filing);
  const screen = inForce?.(ids.screen);
  const mode =
    filing.mode === "designated_receipt" ? basis : inForce?.(ids[filing.mode]);
  const days = inForce?.(ids.days);
  if (
    !basis ||
    !screen ||
    !mode ||
    !days ||
    basis.value !== true ||
    screen.value !== true ||
    mode.value !== true ||
    typeof days.value !== "number" ||
    !Number.isSafeInteger(days.value) ||
    days.value <= 0
  )
    throw new DomainError(
      "mailroom_rule_unavailable",
      "No verified filing and delivery rule applies to this jurisdiction and date. Keep manual screening open; no deadline was inferred.",
      422,
    );
  const originalDeliveryDue =
    outcome === "urgent" || previous?.timing?.originalDeliveryDue
      ? addDays(filing.date, days.value)
      : null;
  let deliveryDue = outcome === "urgent" ? originalDeliveryDue : null;
  let lateDiscoveryDate: string | null = null;
  const rules = new Set([basis, mode, screen, days]);
  if (lateDiscovery) {
    const late = inForce?.(ids.late);
    lateDiscoveryDate = agencyDate(cfg, lateDiscovery.discoveredAt);
    if (
      late?.value !== true ||
      outcome !== "urgent" ||
      !previous?.priorMiss ||
      previous.timing?.filingDate !== filing.date ||
      Date.parse(previous.priorMiss.at) >=
        Date.parse(lateDiscovery.discoveredAt) ||
      Date.parse(lateDiscovery.discoveredAt) > Date.parse(screenedAt) ||
      lateDiscoveryDate < filing.date ||
      lateDiscoveryDate > screenDay
    )
      bad(
        "Late discovery needs a prior documented unsuccessful SNAP prescreen, the same confirmed filing date, and a later documented discovery.",
      );
    rules.add(late!);
    deliveryDue = addDays(lateDiscoveryDate, days.value);
  } else if (previous?.review.lateDiscovery && outcome === "urgent") {
    bad(
      "Keep the previously documented late discovery or record a different screening outcome with the reason.",
    );
  }
  const first = firstScreen ? agencyDate(cfg, firstScreen.at) : null;
  out.timing = {
    filingDate: filing.date,
    originalDeliveryDue,
    deliveryDue,
    lateDiscoveryDate,
    screeningDelayCalendarDays: first
      ? Math.max(0, (Date.parse(first) - Date.parse(filing.date)) / 86_400_000)
      : null,
    sources: [...rules].map((r) => ({
      id: r.id,
      citation: r.source.citation,
      url: r.source.url,
      effectiveFrom: r.effective.from,
    })),
  };
  return out;
}
