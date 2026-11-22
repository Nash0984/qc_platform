// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/** Lists follow-up references from the frozen reviews in one released upload. */
import {q, type Queryable} from '../db/client.js';
import {DISP_COMPLETE} from './codes.js';
import {paymentReviewFromFrozen} from './snap_payment_correction.js';

export async function transmittalFollowUp(
  db: Queryable,
  agencyId: string,
  releaseId: string,
) {
  const rows = await q<
    Parameters<typeof paymentReviewFromFrozen>[0] & {
      id: string;
      review_no: string;
      case_number: string;
      regional_return: boolean;
    }
  >(
    db,
    `SELECT c.id,c.review_no,c.case_number,c.sample_month,r.round,r.allotment_cents,r.error_amount_cents,r.item8,r.rule_trace,
        returned.present AS regional_return
      FROM transmittals t
      JOIN cases c ON c.agency_id=t.agency_id AND t.case_ids::jsonb @> jsonb_build_array(c.id)
      LEFT JOIN transmittal_review_reservations rr
        ON rr.agency_id=c.agency_id AND rr.case_id=c.id AND rr.transmittal_id=t.id
      CROSS JOIN LATERAL (SELECT EXISTS (
        SELECT 1 FROM regional_outcomes o WHERE o.agency_id=c.agency_id AND o.case_id=c.id
          AND o.outcome='returned' AND o.at>=t.approved_at
      ) AS present) returned
      JOIN LATERAL (
        SELECT round,allotment_cents,error_amount_cents,item8,rule_trace FROM case_results f
        WHERE f.agency_id=c.agency_id AND f.case_id=c.id AND f.frozen_at<=t.approved_at
          AND (rr.review_round IS NULL OR f.round=rr.review_round)
        ORDER BY f.round DESC LIMIT 1
      ) r ON TRUE
      WHERE t.agency_id=$1 AND t.id=$2 AND t.status='released'
        AND c.kind='qc' AND c.case_type='Active'
        AND (returned.present OR (c.disposition=$3 AND t.approved_at<=c.transmitted_at))
        AND r.item8=3
      ORDER BY c.review_no,c.id`,
    [agencyId, releaseId, DISP_COMPLETE],
  );
  return rows.flatMap(row =>
    paymentReviewFromFrozen(row)
      ? [
          {
            review: row.review_no,
            caseNumber: row.case_number,
            month: row.sample_month,
            reference: `${row.id}.${releaseId}`,
            regionalReturn: row.regional_return,
          },
        ]
      : [],
  );
}

/** The integration is optional and never sends a case to a user-supplied URL. */
export function eligibilityFollowUpUrl(
  origin: string | undefined,
): string | null {
  if (!origin) return null;
  try {
    const site = new URL(origin);
    if (
      site.protocol !== 'https:' ||
      site.username ||
      site.password ||
      site.pathname !== '/' ||
      site.search ||
      site.hash
    )
      return null;
    return new URL('/eligibility-qc-releases.html', site).href;
  } catch {
    return null;
  }
}
