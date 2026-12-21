// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Draws pre-sample QA reviews: cases not chosen for the QC sample, a set number per eligibility worker each month, kept apart from QC counts and exports.
 * @module domain/qa_sampling
 * @see X-2.1; X-2.2
 * @remarks
 * Data handled: case numbers from an uploaded list (stored for the month) and keyed digests of extract case numbers; no names or other personal data. Reads the QC sample list only through domain/sampleWall.
 * Access: sample:manage (people only; denials are audited).
 */
/**
 * Pre-sample QA sampling. A QA review is a review of a case that was not drawn for the QC sample, kept in its own tables so QC counts and
 * SNAP-QCS exports cannot read it. The State sets how many reviews each eligibility worker gets each month; a draw takes that many cases for
 * each worker from the loaded eligibility-system extract or from a list the QA lead uploads, never a case in the QC sample list (any sample month, checked again at the draw).
 * Each draw keeps its seed and the count it used, so it can be repeated and audited. Changing the count changes the next draw only.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { caseKeyOf } from "../iee/mapping.js";
import { DomainError } from "./errors.js";
import { stageMarks } from "./stages.js";
import { sampledCaseKeys } from "./sample_wall.js";

const Period = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use year-month, for example 2026-10");
const Row = z
  .object({
    caseNumber: z.string().trim().min(1).max(40),
    workerRef: z.string().trim().max(80).optional(),
    office: z.string().trim().max(80).optional(),
  })
  .strict();
const UNASSIGNED = "unassigned";

/** A small seeded random generator (mulberry32), so one seed always gives one draw. */
function rng(seed: string): () => number {
  let a = createHash("sha256").update(seed).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Take `n` items at random without repeats. The input is sorted by `keyOf` first, so the result depends only on the seed and the items, never on the order they arrived in. */
export function pick<T>(
  items: T[],
  n: number,
  seed: string,
  keyOf: (item: T) => string,
): T[] {
  const a = [...items].sort((x, y) => keyOf(x).localeCompare(keyOf(y)));
  const r = rng(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, Math.max(0, n));
}

export class QaSamplingService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private caseKey: () => string,
  ) {
    this.policy = new Policy(cfg);
  }

  /** Keyed digests of every case in the QC sample list, over the window the State set (domain/sampleWall). */
  private sampled(): Promise<Set<string>> {
    return sampledCaseKeys(
      this.db,
      this.cfg.agencyId,
      this.caseKey(),
      this.cfg.accountManagement.workHours.timeZone,
      this.cfg.qcSafeguards?.sampleWallMonths,
    );
  }

  private async need(p: Principal, action: string): Promise<void> {
    if (p.kind === "human" && this.policy.has(p, "sample:manage")) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "qa",
      outcome: "deny",
      detail: { reason: "no permission to manage pre-sample QA" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to manage pre-sample QA",
      403,
    );
  }

  async settings(p: Principal): Promise<{ perWorkerCount: number | null }> {
    await this.need(p, "qa.settings.read");
    const r = await one<{ per_worker_count: number }>(
      this.db,
      "SELECT per_worker_count FROM qa_settings WHERE agency_id=$1",
      [this.cfg.agencyId],
    );
    return { perWorkerCount: r ? r.per_worker_count : null };
  }

  /** X-2.2: the number of QA reviews each worker gets each month. Applies to the next draw; past draws keep the count they used. */
  async setCount(p: Principal, count: unknown): Promise<void> {
    await this.need(p, "qa.settings.write");
    const n = z.number().int().min(0).max(50).parse(count);
    await this.db.query(
      "INSERT INTO qa_settings (agency_id, per_worker_count, updated_by) VALUES ($1,$2,$3) ON CONFLICT (agency_id) DO UPDATE SET per_worker_count=$2, updated_by=$3, updated_at=now()",
      [this.cfg.agencyId, n, p.id],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.settings.write",
      resourceType: "qa",
      outcome: "success",
      detail: { perWorkerCount: n },
    });
  }

  /** Replace the uploaded list for one month. Case numbers in the QC sample for that month are refused here, not silently dropped. */
  async loadPool(p: Principal, input: unknown): Promise<{ loaded: number }> {
    await this.need(p, "qa.pool.load");
    const b = z
      .object({ period: Period, rows: z.array(Row).min(1).max(20000) })
      .strict()
      .parse(input);
    const qc = await this.sampled();
    const clash = b.rows
      .filter((r) => qc.has(caseKeyOf(this.caseKey(), r.caseNumber.trim())))
      .map((r) => r.caseNumber);
    if (clash.length)
      throw new DomainError(
        "in_qc_sample",
        `${clash.length} case number(s) are in the QC sample and cannot be QA cases. Remove them from the list and upload it again. First: ${clash[0]}`,
        409,
      );
    if (
      await one(
        this.db,
        "SELECT 1 FROM qa_draws WHERE agency_id=$1 AND period=$2 AND source='upload'",
        [this.cfg.agencyId, b.period],
      )
    )
      throw new DomainError(
        "already_drawn",
        `The ${b.period} upload has already been drawn from`,
        409,
      );
    await this.db.transaction(async (tx) => {
      await tx.query(
        "DELETE FROM qa_pool_rows WHERE agency_id=$1 AND period=$2",
        [this.cfg.agencyId, b.period],
      );
      for (const r of b.rows)
        await tx.query(
          "INSERT INTO qa_pool_rows (id,agency_id,period,case_number,worker_ref,office,loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
          [
            randomUUID(),
            this.cfg.agencyId,
            b.period,
            r.caseNumber,
            r.workerRef ?? null,
            r.office ?? null,
            p.id,
          ],
        );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.pool.load",
      resourceType: "qa",
      outcome: "success",
      detail: { period: b.period, rows: b.rows.length },
    });
    return { loaded: b.rows.length };
  }

  /** X-2.1 and X-2.2: draw each worker's QA reviews for a month. One draw per month and source. */
  async draw(
    p: Principal,
    input: unknown,
  ): Promise<{
    id: string;
    drawn: number;
    workers: number;
    excludedQc: number;
  }> {
    await this.need(p, "qa.draw");
    const b = z
      .object({ period: Period, source: z.enum(["extract", "upload"]) })
      .strict()
      .parse(input);
    const cfgRow = await one<{ per_worker_count: number }>(
      this.db,
      "SELECT per_worker_count FROM qa_settings WHERE agency_id=$1",
      [this.cfg.agencyId],
    );
    if (!cfgRow)
      throw new DomainError(
        "count_not_set",
        "Set how many QA reviews each worker gets before drawing",
        409,
      );
    if (
      await one(
        this.db,
        "SELECT 1 FROM qa_draws WHERE agency_id=$1 AND period=$2 AND source=$3",
        [this.cfg.agencyId, b.period, b.source],
      )
    )
      throw new DomainError(
        "already_drawn",
        `${b.period} has already been drawn from the ${b.source === "extract" ? "extract" : "uploaded list"}`,
        409,
      );
    const count: number = cfgRow.per_worker_count;
    // Every case in the QC sample list is left out, whatever month it was sampled in and whenever it was loaded (domain/sampleWall).
    const qcKeys = await this.sampled();
    const pool: { ref: string; worker: string; office: string | null }[] = [];
    let excluded = 0;
    let extractId: string | null = null;
    if (b.source === "upload") {
      const rows = await q<{
        case_number: string;
        worker_ref: string | null;
        office: string | null;
      }>(
        this.db,
        "SELECT case_number, worker_ref, office FROM qa_pool_rows WHERE agency_id=$1 AND period=$2 ORDER BY case_number",
        [this.cfg.agencyId, b.period],
      );
      if (!rows.length)
        throw new DomainError(
          "no_pool",
          `No list has been uploaded for ${b.period}`,
          409,
        );
      for (const r of rows) {
        if (qcKeys.has(caseKeyOf(this.caseKey(), r.case_number.trim()))) {
          excluded++;
          continue;
        }
        pool.push({
          ref: r.case_number,
          worker: r.worker_ref || UNASSIGNED,
          office: r.office,
        });
      }
    } else {
      const ex = await one<{ id: string }>(
        this.db,
        "SELECT id FROM iee_extracts WHERE agency_id=$1 ORDER BY loaded_at DESC, id LIMIT 1",
        [this.cfg.agencyId],
      );
      if (!ex)
        throw new DomainError(
          "no_pool",
          "No eligibility-system extract has been loaded",
          409,
        );
      extractId = ex.id;
      const rows = await q<{ case_key: string; canonical: string }>(
        this.db,
        "SELECT case_key, canonical FROM iee_cases WHERE extract_id=$1 AND agency_id=$2 ORDER BY case_key",
        [ex.id, this.cfg.agencyId],
      );
      for (const r of rows) {
        if (qcKeys.has(r.case_key)) {
          excluded++;
          continue;
        }
        pool.push({
          ref: r.case_key,
          worker:
            (JSON.parse(r.canonical).workerRef as string | undefined) ||
            UNASSIGNED,
          office: null,
        });
      }
    }
    if (!pool.length)
      throw new DomainError(
        "no_pool",
        "Every case in the pool is in the QC sample, so nothing is left to draw",
        409,
      );
    const seed = randomBytes(16).toString("hex");
    const byWorker = new Map<string, typeof pool>();
    for (const c of pool)
      byWorker.set(c.worker, [...(byWorker.get(c.worker) ?? []), c]);
    const id = randomUUID();
    let drawn = 0;
    await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO qa_draws (id,agency_id,period,source,extract_id,seed,per_worker_count,pool_size,excluded_qc,drawn_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
        [
          id,
          this.cfg.agencyId,
          b.period,
          b.source,
          extractId,
          seed,
          count,
          pool.length,
          excluded,
          p.id,
        ],
      );
      for (const [worker, cases] of [...byWorker.entries()].sort(([a], [c]) =>
        a.localeCompare(c),
      )) {
        for (const c of pick(cases, count, `${seed}:${worker}`, (x) => x.ref)) {
          await tx.query(
            "INSERT INTO qa_reviews (id,agency_id,draw_id,period,case_ref,worker_ref,office) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
            [
              randomUUID(),
              this.cfg.agencyId,
              id,
              b.period,
              c.ref,
              worker,
              c.office,
            ],
          );
          drawn++;
        }
      }
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "qa.draw",
      resourceType: "qa",
      resourceId: id,
      outcome: "success",
      detail: {
        period: b.period,
        source: b.source,
        perWorkerCount: count,
        poolSize: pool.length,
        excludedQc: excluded,
        drawn,
        workers: byWorker.size,
      },
    });
    return { id, drawn, workers: byWorker.size, excludedQc: excluded };
  }

  async draws(p: Principal) {
    await this.need(p, "qa.draws.read");
    return q(
      this.db,
      `SELECT d.id, d.period, d.source, d.seed, d.per_worker_count AS "perWorkerCount", d.pool_size AS "poolSize", d.excluded_qc AS "excludedQc", d.drawn_at AS "drawnAt",
      (SELECT count(*)::int FROM qa_reviews r WHERE r.draw_id=d.id) AS drawn FROM qa_draws d WHERE d.agency_id=$1 ORDER BY d.period DESC, d.source`,
      [this.cfg.agencyId],
    );
  }

  /** Reviews drawn for a month, with each worker's count against the target in force when it was drawn. Status follows the case's stage once the review is started. */
  async reviews(p: Principal, period: string) {
    await this.need(p, "qa.reviews.read");
    Period.parse(period);
    const m = stageMarks(this.cfg);
    const rows = await q<{
      id: string;
      workerRef: string;
      office: string | null;
      caseRef: string;
      caseId: string | null;
      reviewerId: string | null;
      stage: number | null;
      reviewNo: string | null;
      source: "extract" | "upload";
      target: number;
    }>(
      this.db,
      `SELECT r.id, r.worker_ref AS "workerRef", r.office, r.case_ref AS "caseRef", r.case_id AS "caseId", r.reviewer_id AS "reviewerId", c.stage, c.review_no AS "reviewNo", d.source, d.per_worker_count AS target
      FROM qa_reviews r JOIN qa_draws d ON d.id=r.draw_id LEFT JOIN cases c ON c.id=r.case_id WHERE r.agency_id=$1 AND r.period=$2 ORDER BY r.worker_ref, r.case_ref`,
      [this.cfg.agencyId, period],
    );
    const status = (r: (typeof rows)[number]) =>
      r.caseId === null || r.caseId === undefined
        ? "drawn"
        : r.stage! >= m.cleared
          ? "done"
          : r.stage! > m.assignment
            ? "in_review"
            : "assigned";
    const reviews = rows.map((r) => ({
      ...r,
      status: status(r),
      stage: undefined,
    }));
    const workers = new Map<
      string,
      { workerRef: string; target: number; drawn: number; done: number }
    >();
    for (const r of reviews) {
      const w = workers.get(r.workerRef) ?? {
        workerRef: r.workerRef,
        target: r.target,
        drawn: 0,
        done: 0,
      };
      w.drawn++;
      if (r.status === "done") w.done++;
      workers.set(r.workerRef, w);
    }
    return { reviews, workers: [...workers.values()] };
  }
}
