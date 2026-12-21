// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pure checklist logic that works out each requirement's status (verified, awaiting verification, reverify, stale, needs period, not acceptable, missing) from the documents and human verifications on file. It produces no wording.
 * @module domain/documents/checklist
 * @remarks
 * Data handled: document ids, types, period dates and verification outcomes only; no document content or names.
 * Access: none - pure computation.
 */
export type ReqStatus =
  | "verified"
  | "awaiting_verification"
  | "reverify"
  | "stale"
  | "needs_period"
  | "not_acceptable"
  | "missing";
export interface ReqRow {
  code: string;
  title: string;
  plain_language: string;
  accepted_types: string[];
  max_age_days: number | null;
}
export interface DocRow {
  id: string;
  doc_type: string;
  state: string;
  period_end: string | null;
  latest_version: number;
}
export interface VerRow {
  requirement_code: string;
  document_id: string;
  version: number;
  outcome: "verified" | "not_acceptable";
  verified_at: string;
}
export interface CheckItem {
  code: string;
  title: string;
  plainLanguage: string;
  status: ReqStatus;
  documentId: string | null;
  detail: {
    ageDays?: number;
    maxAgeDays?: number;
    verifiedVersion?: number;
    latestVersion?: number;
  };
}

const RANK: Record<ReqStatus, number> = {
  verified: 6,
  awaiting_verification: 5,
  reverify: 4,
  stale: 3,
  needs_period: 2,
  not_acceptable: 1,
  missing: 0,
};
const day = (ymd: string) =>
  Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) /
  86_400_000;

export function checklist(
  reqs: ReqRow[],
  docs: DocRow[],
  vers: VerRow[],
  rulesInForceOn: string,
): CheckItem[] {
  return reqs.map((r) => {
    let best: CheckItem = {
      code: r.code,
      title: r.title,
      plainLanguage: r.plain_language,
      status: "missing",
      documentId: null,
      detail: {},
    };
    for (const d of docs) {
      if (
        !r.accepted_types.includes(d.doc_type) ||
        d.state === "disposed" ||
        d.state === "superseded"
      )
        continue;
      // The newest verification decision for this document and requirement is the one that counts.
      const mine = vers
        .filter((v) => v.requirement_code === r.code && v.document_id === d.id)
        .sort((a, b) => (a.verified_at < b.verified_at ? 1 : -1));
      const v = mine[0];
      let item: CheckItem = {
        ...best,
        status: "awaiting_verification",
        documentId: d.id,
        detail: {},
      };
      if (v) {
        if (v.outcome === "not_acceptable")
          item = { ...item, status: "not_acceptable" };
        else if (v.version < d.latest_version)
          item = {
            ...item,
            status: "reverify",
            detail: {
              verifiedVersion: v.version,
              latestVersion: d.latest_version,
            },
          };
        else if (r.max_age_days !== null && r.max_age_days !== undefined) {
          // Staleness is measured from the period the document covers, never from the day it was uploaded.
          if (!d.period_end)
            item = {
              ...item,
              status: "needs_period",
              detail: { maxAgeDays: r.max_age_days },
            };
          else {
            const age = day(rulesInForceOn) - day(d.period_end);
            item =
              age > r.max_age_days
                ? {
                    ...item,
                    status: "stale",
                    detail: { ageDays: age, maxAgeDays: r.max_age_days },
                  }
                : {
                    ...item,
                    status: "verified",
                    detail: { ageDays: age, maxAgeDays: r.max_age_days },
                  };
          }
        } else item = { ...item, status: "verified" };
      }
      if (RANK[item.status] > RANK[best.status]) best = item;
    }
    return best;
  });
}
