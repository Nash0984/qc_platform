// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Builds one task list for a reviewer from their assigned cases.
 * @see DB-9
 * @module domain/reviewer_tasks
 * @remarks
 * Data handled: household head name and review number from the reviewer's own cases; nothing is stored.
 * Access: `case:work:assigned`; the list holds only cases assigned to the signed-in reviewer.
 */
/**
 * One task list for a reviewer, drawn from the cases assigned to them: review tasks not yet done, verification documents missing or
 * requested, and decisions waiting for them. Nothing is stored here; the list is read from the cases, so it cannot drift from them.
 */
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";

export interface ReviewerTask {
  /** Stable for one item, so the page can key rows. */
  key: string;
  caseId: string;
  reviewNo: string;
  head: string;
  kind: "review_task" | "document" | "decision";
  label: string;
  status: string;
  /** The task's own date when it has one, otherwise the case deadline. */
  due: string;
  /** The case deadline, kept distinct from an individual task's due date. */
  caseDue: string;
  dueFrom: "task" | "case";
  /** For a document: the date on the latest request letter printed for the case, if any, so the page does not ask for a second one. */
  letterOn?: string | null;
}
interface CaseTaskEntry {
  k: string;
  label: string;
  st?: string;
  due?: unknown;
}

interface CaseDocEntry {
  elem: string;
  label: string;
  st?: string;
}

interface CaseTaskData {
  face?: { head?: string };
  tasks?: CaseTaskEntry[];
  docs?: CaseDocEntry[];
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : null;
}

function parseCaseTaskData(raw: unknown): CaseTaskData {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  const rec = asRecord(parsed);
  if (!rec) return {};
  const faceRec = asRecord(rec.face);
  const face =
    typeof faceRec?.head === "string" ? { head: faceRec.head } : undefined;
  const tasks = Array.isArray(rec.tasks)
    ? rec.tasks.flatMap((item): CaseTaskEntry[] => {
        const t = asRecord(item);
        if (!t) return [];
        return [
          {
            k:
              typeof t.k === "string" || typeof t.k === "number"
                ? String(t.k)
                : "",
            label: typeof t.label === "string" ? t.label : "",
            st: typeof t.st === "string" ? t.st : undefined,
            due: t.due,
          },
        ];
      })
    : undefined;
  const docs = Array.isArray(rec.docs)
    ? rec.docs.flatMap((item): CaseDocEntry[] => {
        const x = asRecord(item);
        if (!x) return [];
        return [
          {
            elem:
              typeof x.elem === "string" || typeof x.elem === "number"
                ? String(x.elem)
                : "",
            label: typeof x.label === "string" ? x.label : "",
            st: typeof x.st === "string" ? x.st : undefined,
          },
        ];
      })
    : undefined;
  return { face, tasks, docs };
}

const ymd = (d: unknown) =>
  (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);

export class ReviewerTaskService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  async mine(p: Principal): Promise<ReviewerTask[]> {
    if (p.kind !== "human" || !this.policy.has(p, "case:work:assigned")) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "tasks.list",
        resourceType: "task_list",
        outcome: "deny",
        detail: { reason: "role cannot work cases" },
      });
      throw new DomainError(
        "forbidden",
        "Only a reviewer who works cases has a task list",
        403,
      );
    }
    const cases = await q<{
      id: string;
      review_no: string;
      due_date: Date;
      data: unknown;
    }>(
      this.db,
      "SELECT id, review_no, due_date, data FROM cases WHERE agency_id=$1 AND reviewer_id=$2 AND transmitted_at IS NULL",
      [this.cfg.agencyId, p.id],
    );
    const byId = new Map(cases.map((c) => [c.id, c]));
    // A letter counts once it is in a print batch. One that came back undelivered does not.
    const letters = await q<{ case_id: string; sent_on: Date }>(
      this.db,
      "SELECT case_id, max(sent_on) AS sent_on FROM letters WHERE agency_id=$1 AND case_id = ANY($2) AND kind='verification_request' AND status='batched' GROUP BY case_id",
      [this.cfg.agencyId, cases.map((c) => c.id)],
    );
    const letterOn = new Map(letters.map((l) => [l.case_id, ymd(l.sent_on)]));
    const out: ReviewerTask[] = [];
    for (const c of cases) {
      const d = parseCaseTaskData(c.data);
      const base = {
        caseId: c.id,
        reviewNo: c.review_no,
        head: d.face?.head ?? "",
        caseDue: ymd(c.due_date),
      };
      for (const t of d.tasks ?? [])
        if (t.st === "Open" || t.st === "Scheduled")
          out.push({
            ...base,
            key: `${c.id}:task:${t.k}`,
            kind: "review_task",
            label: t.label,
            status: t.st,
            due: t.due ? ymd(t.due) : ymd(c.due_date),
            dueFrom: t.due ? "task" : "case",
          });
      for (const x of d.docs ?? [])
        if (x.st === "Missing" || x.st === "Requested")
          out.push({
            ...base,
            key: `${c.id}:doc:${x.elem}`,
            kind: "document",
            label: x.label,
            status: x.st,
            due: ymd(c.due_date),
            dueFrom: "case",
            letterOn: letterOn.get(c.id) ?? null,
          });
    }
    const waiting = await q<{
      id: string;
      case_id: string;
      gate_id: string;
      kind: string;
    }>(
      this.db,
      "SELECT id, case_id, gate_id, kind FROM hitl_tasks WHERE agency_id=$1 AND status='open' AND assignee_id=$2 AND case_id IS NOT NULL AND gate_id IN ('HG-2','HG-4')",
      [this.cfg.agencyId, p.id],
    );
    for (const w of waiting) {
      const c = byId.get(w.case_id);
      if (!c) continue;
      const d = parseCaseTaskData(c.data);
      out.push({
        caseId: c.id,
        reviewNo: c.review_no,
        head: d.face?.head ?? "",
        caseDue: ymd(c.due_date),
        key: `${c.id}:hitl:${w.id}`,
        kind: "decision",
        label:
          w.gate_id === "HG-4"
            ? "Decide on the intake exception"
            : "Decide on the model suggestion",
        status: "Waiting",
        due: ymd(c.due_date),
        dueFrom: "case",
      });
    }
    out.sort(
      (a, b) =>
        a.due.localeCompare(b.due) || a.reviewNo.localeCompare(b.reviewNo),
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "tasks.list",
      resourceType: "task_list",
      outcome: "success",
      detail: { count: out.length },
    });
    return out;
  }
}
