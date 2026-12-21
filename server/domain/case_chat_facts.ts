// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Holds facts proposed from the case chat and applies each to the case record only after the reviewer confirms it. Lists the facts the rules read with plain names and marks the money facts, which must be whole cents.
 * @see X-19.5; X-19.6
 * @module domain/case_chat_facts
 * @remarks
 * Data handled: household and member eligibility facts, contact notes and the reviewer's own words (Social Security numbers are replaced before storage); stored in case_chat_facts, which a decided row cannot change.
 * Access: reading and proposing need read access to the case; confirming needs the right to work the case, checked by the case service when it applies the fact.
 */
/**
 * Facts the reviewer states in the case chat. The chat only proposes; the reviewer who works the case confirms each fact, and only then
 * does it reach the case record (a contact, or a household or member fact in the eligibility block). A rejected fact changes nothing.
 * The chat itself never edits findings, computations or stages (X-19.6): the change is the reviewer's own confirmed act, made through the
 * case service, so its permission, version and audit checks apply unchanged.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import { loadRuleRecords } from "../rules/index.js";
import { DomainError } from "./errors.js";
import type { CaseService } from "./cases.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const Propose = z
  .object({
    caseId: z.string().min(1).max(80),
    exchangeId: z.string().max(80).optional(),
    kind: z.enum(["note", "contact", "household", "member"]),
    factKey: z.string().max(120).default(""),
    memberId: z.string().max(80).optional(),
    value: z.union([z.boolean(), z.number().finite(), z.string().max(1000)]),
    statement: z.string().trim().min(3).max(1000),
  })
  .strict();
/** Plain names for the household and member facts the eligibility rules read. A fact not listed shows its key in words. */
const FACT_LABEL: Record<string, string> = {
  "hh.all_members_receive_qualifying_tanf_services":
    "Every member gets TANF-funded services that make the household eligible",
  "hh.all_members_receive_ssi": "Every member gets SSI",
  "hh.all_members_receive_tanf_cash": "Every member gets TANF cash",
  "hh.categorically_eligible": "Household is categorically eligible",
  "hh.entire_household_institutionalized_or_disqualified":
    "Every member lives in an institution or is disqualified",
  "hh.in_asset_transfer_period":
    "Household gave away resources to qualify (transfer period)",
  "hh.liquid_resources": "Cash and money in the bank",
  "hh.lives_in_state": "Household lives in the State",
  "hh.migrant_or_seasonal_farmworker_destitute":
    "Destitute migrant or seasonal farmworker household",
  "hh.monthly_gross_income": "Monthly gross income",
  "hh.monthly_rent_or_mortgage_and_utilities":
    "Monthly rent or mortgage and utilities",
  "hh.refuses_to_cooperate": "Household refuses to cooperate",
  "hh.single_game_cash_prize_share_cents":
    "Share of one lottery or gambling prize",
  "hh.substantial_winnings_bar_active":
    "Still barred for large lottery or gambling winnings",
  "m.acted_to_avoid_arrest": "Acted to avoid arrest",
  "m.age": "Age in years",
  "m.age_16_17_not_head_or_in_school":
    "Age 16 or 17, not the head of household and not in school",
  "m.aware_or_should_expect_warrant":
    "Knows of a warrant, or should expect one",
  "m.bona_fide_student_half_time": "Student at least half time",
  "m.california_indian": "California Indian",
  "m.cares_for_child_under_6_or_incapacitated_person":
    "Cares for a child under 6 or a person who cannot care for themselves",
  "m.child_under18_under_parental_control_of_member":
    "Child under 18 in the care of another member",
  "m.citizen_or_national": "U.S. citizen or national",
  "m.cofa_resident":
    "Citizen of a Compact of Free Association country living in the U.S.",
  "m.commercial_boarding_house_resident":
    "Lives in a commercial boarding house",
  "m.complying_with_tanf_or_ui_work_registration":
    "Meets TANF or unemployment work registration",
  "m.conduct_after_1996_08_22": "Offense happened after August 22, 1996",
  "m.convicted_listed_offense": "Convicted of a listed offense",
  "m.countable_months_in_window": "Months counted toward the time limit",
  "m.cuban_haitian_entrant": "Cuban or Haitian entrant",
  "m.deeming_exempt": "Sponsor's income and resources are not counted",
  "m.disabled_or_blind_in_group_living_arrangement":
    "Disabled or blind and in a group living arrangement",
  "m.drug_felony_conviction": "Drug felony conviction",
  "m.eligible_sponsored_alien": "Sponsored noncitizen who is eligible",
  "m.employed_20_hours_or_work_study":
    "Works 20 hours a week or has work study",
  "m.enrolled_half_time_higher_ed":
    "Enrolled at least half time in higher education",
  "m.enrolled_through_work_incentive_program":
    "Enrolled through a work incentive program",
  "m.exempt_under_general_work_rules": "Exempt from the general work rules",
  "m.fails_sec_2029_requirements":
    "Does not meet the section 2029 work program rules",
  "m.fleeing_felon": "Fleeing felon",
  "m.in_battered_women_shelter":
    "Lives in a shelter for battered women and children",
  "m.in_compliance_with_sentence_and_restrictions":
    "Meets the terms of the sentence",
  "m.in_drug_alcohol_treatment": "In drug or alcohol treatment",
  "m.in_drug_alcohol_treatment_facility":
    "Lives in a drug or alcohol treatment center",
  "m.in_federally_subsidized_elderly_housing":
    "Lives in federally subsidized housing for the elderly",
  "m.in_homeless_shelter": "Lives in a homeless shelter",
  "m.in_other_household_same_month":
    "Got benefits in another household this month",
  "m.indian_or_urban_indian": "American Indian or urban Indian",
  "m.institution_provides_majority_of_meals":
    "An institution gives most of the meals",
  "m.is_spouse_of_member": "Spouse of another member",
  "m.law_enforcement_actively_seeking":
    "Police are actively looking for the person",
  "m.lawful_permanent_resident": "Lawful permanent resident",
  "m.medicaid_only": "Gets Medicaid only",
  "m.medically_certified_unfit": "Medically certified as unable to work",
  "m.meets_abawd_work_or_program":
    "Meets the work rule for able-bodied adults without dependents",
  "m.not_physically_mentally_fit": "Not physically or mentally fit to work",
  "m.outstanding_felony_warrant": "Has an open felony warrant",
  "m.parent_of_child_6_to_11_without_child_care":
    "Parent of a child 6 to 11 with no child care",
  "m.parent_of_child_under_6": "Parent of a child under 6",
  "m.physically_mentally_fit": "Physically and mentally fit to work",
  "m.placed_in_school_by_qualifying_program":
    "Placed in school by a qualifying program",
  "m.pregnant": "Pregnant",
  "m.quit_job_without_good_cause": "Quit a job without good cause",
  "m.receives_ssi_or_pa": "Gets SSI or public assistance",
  "m.receives_tanf": "Gets TANF",
  "m.reduced_work_below_30_hours_without_good_cause":
    "Cut work below 30 hours a week without good cause",
  "m.refuses_employment_information": "Refuses to give job information",
  "m.refuses_employment_training": "Refuses job training",
  "m.refuses_suitable_job_offer": "Refuses a suitable job offer",
  "m.refuses_to_register": "Refuses to register for work",
  "m.responsible_for_dependent_child": "Responsible for a dependent child",
  "m.serving_ipv_disqualification":
    "Serving a disqualification for an intentional program violation",
  "m.single_parent_full_time_student_child_under_12":
    "Single parent and full-time student with a child under 12",
  "m.ssn_applied": "Applied for a Social Security number",
  "m.ssn_good_cause": "Good cause for having no Social Security number",
  "m.ssn_provided": "Gave a Social Security number",
  "m.state_exempts_or_limits_period_elapsed":
    "State exemption used, or the limit period has passed",
  "m.under22_with_parent_or_stepparent":
    "Under 22 and lives with a parent or stepparent",
  "m.us_resident": "Lives in the U.S.",
  "m.violating_probation_or_parole": "Violating probation or parole",
  "m.works_30_hours_or_equivalent":
    "Works 30 hours a week, or earns as much as that",
  "m.youngest_dependent_child_age": "Age of the youngest dependent child",
};
/** The facts that are money. The rules hold them in whole cents; staff type and read them in dollars. */
const MONEY_FACTS = new Set([
  "hh.liquid_resources",
  "hh.monthly_gross_income",
  "hh.monthly_rent_or_mortgage_and_utilities",
  "hh.single_game_cash_prize_share_cents",
]);
const SSN = /\b\d{3}-\d{2}-\d{4}\b|\b\d{9}\b/g;

export class CaseChatFactService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: CaseService,
  ) {}

  /** The household and member facts the eligibility rules read, taken from the stored rules so the list cannot drift. */
  async catalogue() {
    const keys = new Set<string>();
    for (const r of await loadRuleRecords(this.db))
      for (const i of r.inputs ?? [])
        if (i.startsWith("fact:hh.") || i.startsWith("fact:m."))
          keys.add(i.slice(5));
    keys.delete("hh.countable_resources"); // computed from resources and vehicles, never typed
    return [...keys].sort(comparePaths).map((key) => ({
      key,
      scope: key.startsWith("hh.") ? "household" : "member",
      label:
        FACT_LABEL[key] ??
        key
          .replace(/^(hh|m)\./, "")
          .replace(/_cents$/, "")
          .replace(/_/g, " "),
      money: MONEY_FACTS.has(key),
    }));
  }

  async propose(p: Principal, input: unknown) {
    const b = Propose.parse(input);
    if (p.kind !== "human")
      throw new DomainError("forbidden", "Only people can propose facts", 403);
    await this.cases.requireCaseRead(p, b.caseId);
    if (
      b.exchangeId &&
      !(await one(
        this.db,
        "SELECT id FROM policy_chat_exchanges WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND asked_by=$4",
        [b.exchangeId, this.cfg.agencyId, b.caseId, p.id],
      ))
    )
      throw new DomainError(
        "not_found",
        "Conversation answer not found for this case.",
        404,
      );
    if (b.kind === "household" || b.kind === "member") {
      const known = await this.catalogue();
      const want = b.kind === "household" ? "hh." : "m.";
      if (
        !b.factKey.startsWith(want) ||
        !known.some((k) => k.key === b.factKey)
      )
        throw new DomainError(
          "unknown_fact",
          "That is not a fact the eligibility rules read. Pick one from the list.",
          400,
        );
      if (
        MONEY_FACTS.has(b.factKey) &&
        !(
          typeof b.value === "number" &&
          Number.isInteger(b.value) &&
          b.value >= 0
        )
      )
        throw new DomainError(
          "bad_value",
          "Enter the amount in dollars and cents, such as 250.50.",
          400,
        );
      if (b.kind === "member" && !b.memberId)
        throw new DomainError(
          "member_required",
          "Say which household member this is about",
          400,
        );
    }
    if (
      b.kind === "contact" &&
      !(
        [
          "Phone call",
          "Email",
          "Interview",
          "Collateral contact",
          "Data match",
        ] as string[]
      ).includes(b.factKey)
    )
      throw new DomainError("bad_kind", "Pick the type of contact", 400);
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO case_chat_facts (id,agency_id,case_id,exchange_id,kind,fact_key,member_id,value,statement,proposed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.cfg.agencyId,
        b.caseId,
        b.exchangeId ?? null,
        b.kind,
        b.factKey,
        b.memberId ?? null,
        JSON.stringify(b.value),
        b.statement.replace(SSN, "[number removed]"),
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.chat_fact.propose",
      resourceType: "case",
      resourceId: b.caseId,
      outcome: "success",
      detail: { id, kind: b.kind, factKey: b.factKey },
    });
    return { id };
  }

  async list(p: Principal, caseId: string) {
    await this.cases.requireCaseRead(p, caseId);
    return q(
      this.db,
      `SELECT f.id, f.kind, f.fact_key AS "factKey", f.member_id AS "memberId", f.value, f.statement, f.status, f.proposed_at AS "proposedAt", f.decided_at AS "decidedAt", f.decision_note AS "decisionNote",
      u.display_name AS "proposedBy", d.display_name AS "decidedBy"
      FROM case_chat_facts f JOIN users u ON u.id=f.proposed_by LEFT JOIN users d ON d.id=f.decided_by WHERE f.case_id=$1 AND f.agency_id=$2 ORDER BY f.proposed_at DESC`,
      [caseId, this.cfg.agencyId],
    );
  }

  /** Confirm applies the fact through the case service, then marks it confirmed. Reject only marks it. */
  async decide(p: Principal, id: string, accept: boolean, note: string) {
    const f = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      exchange_id: string | null;
      kind: "note" | "contact" | "household" | "member";
      fact_key: string;
      member_id: string | null;
      value: string;
      statement: string;
      status: "proposed" | "confirmed" | "rejected";
      proposed_by: string;
      proposed_at: Date;
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
    }>(this.db, "SELECT * FROM case_chat_facts WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!f) throw new DomainError("not_found", "Fact not found", 404);
    await this.cases.requireCaseWorker(p, f.case_id);
    if (f.status !== "proposed")
      throw new DomainError(
        "already_decided",
        "This fact was already decided",
        409,
      );
    const value = JSON.parse(f.value);
    if (accept) {
      if (f.kind === "contact")
        await this.cases.addContact(p, f.case_id, f.fact_key, String(value));
      else if (f.kind === "household" || f.kind === "member") {
        const c = await this.cases.get(p, f.case_id);
        const elig = c.data.sq.elig;
        if (!elig)
          throw new DomainError(
            "no_eligibility_block",
            "This case has no household facts recorded yet, so this fact has nowhere to go. Add the household facts on the case page first.",
            409,
          );
        const next = structuredClone(elig);
        if (f.kind === "household") next.household[f.fact_key] = value;
        else {
          const m = next.members.find((x) => x.id === f.member_id);
          if (!m)
            throw new DomainError(
              "no_member",
              "That household member is not on this case",
              409,
            );
          m.facts[f.fact_key] = value;
        }
        await this.cases.update(
          p,
          f.case_id,
          { sq: { ...c.data.sq, elig: next } },
          c.summary.version,
        );
      }
    }
    await this.db.query(
      "UPDATE case_chat_facts SET status=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1",
      [id, accept ? "confirmed" : "rejected", p.id, note.slice(0, 300)],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: accept ? "case.chat_fact.confirm" : "case.chat_fact.reject",
      resourceType: "case",
      resourceId: f.case_id,
      outcome: "success",
      detail: { id, kind: f.kind, factKey: f.fact_key },
    });
  }
}
