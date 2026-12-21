// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The optional second-party review (FNS Handbook 310 section 154.6), off unless the agency sets `workflow.secondPartyReview.enabled`. Records the second-party reviewer's outcome on a selected case, applies any change to the review through the case service so the Determination checks and the evaluator and Z3 agreement run again, writes the change to the review record and the case history, and reports selected cases, reviews, changes and the error split of reviewed cases against all cases. A report counts cases, never people.
 * @module domain/second_party_reviews
 * @see FNS Handbook 310 sections 154.6 and 623
 * @remarks
 * Data handled: case id, staff ids and names of the reviewers, the old and new value of each changed item (which can hold review findings and narratives), and free text that gives the reason; no direct identifiers are added; every write is audited and added to the case history.
 * Access: `case:second_party_review` to record; any case read permission for the case to read it; `coaching:read:state`, `coaching:read:unit`, `analytics:read:state` or `analytics:read:unit` for the report, limited to the cases the person may read. Staff accounts only.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import {
  CaseAccessService,
  mustReadCase,
  readableCaseIds,
  type Principal,
} from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { CaseService } from "./cases.js";
import { secondPartyDecision } from "./second_party_selection.js";
import { kindAt, stageMarks, type StageMarks } from "./stages.js";

export type SecondPartyOutcome = "agrees" | "changes";

const MIN_REASON = 5;
const MAX_TEXT = 2000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
/** The report states what it counts and what it does not show. */
export const SECOND_PARTY_REPORT_LIMIT =
  "Counts of cases, never of people. It shows whether second-party reviews cover cases found in error and cases not found in error alike. Not for ranking, comparing or disciplining reviewers.";

const ChangeInput = z
  .object({
    item: z.string({ error: "Name the item that changed." }).min(1),
    from: z.unknown(),
    to: z.unknown(),
  })
  .strict()
  .refine((c) => "from" in c && "to" in c, {
    message: "Give the old value and the new value of each changed item.",
  });
const RecordInput = z
  .object({
    outcome: z.enum(["agrees", "changes"], {
      error: 'Choose "agrees" or "changes".',
    }),
    changes: z.array(ChangeInput).max(20).optional(),
    reason: z
      .string()
      .trim()
      .max(
        MAX_TEXT,
        `The reason is too long. Use at most ${MAX_TEXT} characters.`,
      )
      .optional(),
    version: z.number().int().optional(),
  })
  .strict();

interface ReviewRow {
  id: string;
  reviewer_id: string;
  reviewer_name: string | null;
  outcome: SecondPartyOutcome;
  changes: { item: string; from: unknown; to: unknown }[];
  reason: string | null;
  case_version_before: number;
  case_version_after: number;
  recorded_at: Date;
}

const share = (hit: number, rated: number): number | null =>
  rated ? Math.round((hit / rated) * 1000) / 10 : null;

export class SecondPartyReviewService extends CaseAccessService {
  private marks: StageMarks;
  constructor(
    db: Db,
    cfg: AgencyConfig,
    audit: Audit,
    private caseService: CaseService,
  ) {
    super(db, cfg, audit);
    this.marks = stageMarks(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    caseId: string | undefined,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: caseId ? "case" : undefined,
      resourceId: caseId,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  /** The case's second-party status and its record. The panel on the case page reads this; a case with no decision yet reads as not decided. It writes nothing. */
  async get(p: Principal, caseId: string) {
    await mustReadCase(this.cases, p, caseId, "second_party_review.read", {
      review: true,
    });
    const sp = this.cfg.workflow.secondPartyReview;
    const d = await one<{
      selected: boolean;
      coverage: "all" | "percent";
      percent: number | null;
      decided_at: Date;
    }>(
      this.db,
      "SELECT selected, coverage, percent, decided_at FROM second_party_selections WHERE case_id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    const reviews = await q<ReviewRow>(
      this.db,
      "SELECT r.id, r.reviewer_id, u.display_name AS reviewer_name, r.outcome, r.changes, r.reason, r.case_version_before, r.case_version_after, r.recorded_at FROM second_party_reviews r LEFT JOIN users u ON u.id=r.reviewer_id WHERE r.case_id=$1 AND r.agency_id=$2 ORDER BY r.recorded_at",
      [caseId, this.cfg.agencyId],
    );
    return {
      enabled: sp.enabled,
      decided: !!d,
      selected: d?.selected ?? false,
      coverage: d?.coverage ?? null,
      percent: d?.percent ?? null,
      decidedAt: d ? new Date(d.decided_at).toISOString() : null,
      required: !!d?.selected && !reviews.length,
      canRecord: this.policy.has(p, "case:second_party_review"),
      reviews: reviews.map((r) => ({
        id: r.id,
        reviewerId: r.reviewer_id,
        reviewerName: r.reviewer_name,
        outcome: r.outcome,
        changes: r.changes,
        reason: r.reason,
        caseVersionBefore: r.case_version_before,
        caseVersionAfter: r.case_version_after,
        recordedAt: new Date(r.recorded_at).toISOString(),
      })),
    };
  }

  /** Records the second-party review of a selected case that is in the reporting stage. A review that changes the case needs the case version the reviewer read. */
  async record(
    p: Principal,
    caseId: string,
    input: unknown,
  ): Promise<{ id: string; caseVersion: number }> {
    const action = "second_party_review.record";
    if (p.kind !== "human" || !this.policy.has(p, "case:second_party_review"))
      return this.deny(
        p,
        action,
        caseId,
        "You do not have permission to record a second-party review.",
      );
    await mustReadCase(this.cases, p, caseId, action, { review: true });
    const b = RecordInput.parse(input);
    const reason = b.reason?.length ? b.reason : null;
    const changes = b.changes ?? [];
    if (b.outcome === "agrees" && changes.length)
      throw new DomainError(
        "changes_with_agrees",
        'You chose "agrees", so list no changes. Choose "changes" to record what you changed.',
        400,
      );
    if (b.outcome === "changes" && !changes.length)
      throw new DomainError(
        "changes_needed",
        "List each item you changed, with its old value and its new value.",
        400,
      );
    if (b.outcome === "changes" && (reason?.length ?? 0) < MIN_REASON)
      throw new DomainError(
        "reason_needed",
        `Say why you changed it, in at least ${MIN_REASON} characters.`,
        400,
      );
    if (reason !== null && reason.length < MIN_REASON)
      throw new DomainError(
        "reason_needed",
        `A reason needs at least ${MIN_REASON} characters.`,
        400,
      );
    if (b.outcome === "changes" && b.version === undefined)
      throw new DomainError(
        "version_needed",
        "Send the case version you read, so a change made by someone else is not overwritten.",
        400,
      );
    const c = await one<{
      reviewer_id: string | null;
      kind: "qc" | "qa";
      stage: number;
      version: number;
    }>(
      this.db,
      "SELECT reviewer_id, kind, stage, version FROM cases WHERE id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (!c) throw new DomainError("not_found", "Case not found", 404);
    const decision =
      c.kind === "qc"
        ? await secondPartyDecision(this.db, this.cfg, caseId)
        : null;
    if (!decision?.selected)
      throw new DomainError(
        "not_selected",
        this.cfg.workflow.secondPartyReview.enabled
          ? "This case was not chosen for a second-party review."
          : "This agency has not turned on second-party review.",
        409,
      );
    if (kindAt(this.marks, c.stage) !== "file_assembly")
      throw new DomainError(
        "wrong_stage",
        "A second-party review is recorded while the case is in the reporting stage. Refresh the page to see its stage.",
        409,
      );
    if (!c.reviewer_id || c.reviewer_id === p.id)
      return this.deny(
        p,
        action,
        caseId,
        "The second-party review must come from someone other than the reviewer of the case.",
      );
    const done = await one(
      this.db,
      "SELECT 1 AS done FROM second_party_reviews WHERE case_id=$1 AND agency_id=$2",
      [caseId, this.cfg.agencyId],
    );
    if (done)
      throw new DomainError(
        "already_reviewed",
        "This case already has its second-party review. A review cannot be changed. Ask the supervisor to return the case if the findings need more work.",
        409,
      );
    const id = randomUUID();
    const insert = async (
      tx: Queryable,
      versionAfter: number,
    ): Promise<void> => {
      await tx.query(
        "INSERT INTO second_party_reviews (id,agency_id,case_id,reviewer_id,first_reviewer_id,outcome,changes,reason,case_version_before,case_version_after) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)",
        [
          id,
          this.cfg.agencyId,
          caseId,
          p.id,
          c.reviewer_id,
          b.outcome,
          JSON.stringify(
            changes.map((x) => ({
              item: x.item,
              from: x.from ?? null,
              to: x.to ?? null,
            })),
          ),
          reason,
          c.version,
          versionAfter,
        ],
      );
      await tx.query(
        "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,reason,by_user) VALUES ($1,$2,'second_party_review',NULL,$3,'normal',$4,$5)",
        [
          this.cfg.agencyId,
          caseId,
          b.outcome,
          b.outcome === "agrees"
            ? `Second-party review: agrees with the findings${reason ? `. ${reason}` : ""}`
            : `Second-party review changed ${changes.map((x) => x.item).join(", ")}: ${reason}`,
          p.id,
        ],
      );
    };
    let caseVersion = c.version;
    try {
      if (b.outcome === "changes")
        caseVersion = await this.caseService.reviseAtSecondParty(
          p,
          caseId,
          b.version!,
          changes.map((x) => ({ item: x.item, from: x.from, to: x.to })),
          insert,
        );
      else await this.db.transaction((tx) => insert(tx, c.version));
    } catch (e) {
      // A refused change leaves a trace without the old or new values.
      if (e instanceof DomainError)
        await this.audit.append({
          actorId: p.id,
          actorRoles: p.roles,
          action,
          resourceType: "case",
          resourceId: caseId,
          outcome: "failure",
          detail: { code: e.code, items: changes.map((x) => x.item) },
        });
      throw e;
    }
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "case",
      resourceId: caseId,
      outcome: "success",
      detail: {
        reviewId: id,
        outcome: b.outcome,
        items: changes.map((x) => x.item),
        caseVersionBefore: c.version,
        caseVersionAfter: caseVersion,
        coverage: decision.coverage,
      },
    });
    return { id, caseVersion };
  }

  /**
   * Per period: the cases whose draw was made in it (the day they entered Determination), how many were selected, the reviews done and how many changed a finding, and the error split.
   * The split sets the second-party reviewed cases beside all cases of the period, so a supervisor can see whether reviews concentrate on cases found in error. A case counts only once it has reached supervisory review, because that is when its result is stored.
   * It limits the counts to the cases the person may read. It names no reviewer.
   */
  async report(p: Principal, from: string, to: string) {
    const action = "second_party_review.report";
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, [
        "coaching:read:state",
        "coaching:read:unit",
        "analytics:read:state",
        "analytics:read:unit",
      ])
    )
      return this.deny(
        p,
        action,
        undefined,
        "You do not have permission to read second-party review reports.",
      );
    if (!YMD.test(from) || !YMD.test(to) || from > to)
      throw new DomainError(
        "bad_period",
        "Enter the first and last day as year-month-day, with the first day not after the last.",
        400,
      );
    const readable = await readableCaseIds(this.cases, p, { review: true });
    const rows = await q<{
      case_id: string;
      selected: boolean;
      reviews: number;
      changed: number;
    }>(
      this.db,
      `SELECT s.case_id, s.selected,
         (SELECT count(*) FROM second_party_reviews r WHERE r.case_id=s.case_id)::int AS reviews,
         (SELECT count(*) FROM second_party_reviews r WHERE r.case_id=s.case_id AND r.outcome='changes')::int AS changed
       FROM second_party_selections s
       WHERE s.agency_id=$1
         AND to_char(s.decided_at AT TIME ZONE $2,'YYYY-MM-DD') BETWEEN $3 AND $4
         AND ($5::text[] IS NULL OR s.case_id = ANY($5::text[]))`,
      [
        this.cfg.agencyId,
        this.cfg.accountManagement.workHours.timeZone,
        from,
        to,
        readable,
      ],
    );
    const errors = await this.caseService.foundInError(
      rows.map((r) => r.case_id),
    );
    const tally = (subset: typeof rows) => {
      let inError = 0;
      let notInError = 0;
      let notYetRated = 0;
      for (const r of subset) {
        const e = errors.get(r.case_id);
        if (e === true) inError++;
        else if (e === false) notInError++;
        else notYetRated++;
      }
      return {
        inError,
        notInError,
        notYetRated,
        percentInError: share(inError, inError + notInError),
      };
    };
    const reviewed = rows.filter((r) => r.reviews > 0);
    const sp = this.cfg.workflow.secondPartyReview;
    const out = {
      from,
      to,
      enabled: sp.enabled,
      coverage: sp.coverage,
      percent: sp.coverage === "percent" ? (sp.percent ?? null) : null,
      cases: rows.length,
      selected: rows.filter((r) => r.selected).length,
      selectedNotYetReviewed: rows.filter((r) => r.selected && !r.reviews)
        .length,
      reviewsDone: rows.reduce((n, r) => n + r.reviews, 0),
      reviewsThatChangedAFinding: rows.reduce((n, r) => n + r.changed, 0),
      errorSplit: {
        allCases: tally(rows),
        secondPartyReviewed: tally(reviewed),
      },
      limit: SECOND_PARTY_REPORT_LIMIT,
    };
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      outcome: "success",
      detail: { from, to, cases: out.cases, reviewsDone: out.reviewsDone },
    });
    return out;
  }
}
