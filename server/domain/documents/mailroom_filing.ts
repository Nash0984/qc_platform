// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Document custody during a mailroom filing correction.
 * @module domain/documents/mailroom_filing
 * @remarks
 * Data handled: scanned mail documents, which may show names, SSN, date of birth, income and addresses. They are moved by id, version and SHA-256 hash inside the caller's database transaction. Content is copied unchanged and is never logged. Disposal proposals for a withdrawn scan are rejected with the staff user id.
 * Access: none checked here. The caller (domain/mailroom/service) checks `mailroom:withdraw` and `mailroom:reassign` before it calls these functions.
 */
import { randomUUID } from "node:crypto";
import { one, type Queryable } from "../../db/client.js";
import type { Principal } from "../../policy/permissions.js";
import { DomainError } from "../errors.js";
import { documentHash, type DocumentService } from "./service.js";

export async function withdrawMailDocument(
  tx: Queryable,
  agency: string,
  caseId: string,
  documentId: string,
) {
  const removed = await one<{ withdrawn_at: Date }>(
    tx,
    `UPDATE case_documents SET mailroom_withdrawn_at=now(),mailroom_correction_pending=true,
       state=CASE WHEN state='disposed' THEN state ELSE 'superseded' END,
       scheduled_for_disposal=false
     WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND mailroom_withdrawn_at IS NULL
     RETURNING mailroom_withdrawn_at AS withdrawn_at`,
    [documentId, agency, caseId],
  );
  if (!removed)
    throw new DomainError(
      "mailroom_conflict",
      "This filing is no longer active.",
      409,
    );
  return removed.withdrawn_at;
}

export async function cancelMailDisposal(
  tx: Queryable,
  p: Principal,
  agency: string,
  documentId: string,
) {
  return (
    await tx.query(
      `UPDATE document_disposals SET status='rejected',decided_by=$3,decided_at=now()
       WHERE agency_id=$1 AND document_id=$2 AND status IN ('proposed','approved')
       RETURNING id`,
      [agency, documentId, p.id],
    )
  ).rows.map((row) => row.id);
}

export async function readWithdrawnMailDocument(
  tx: Queryable,
  agency: string,
  priorDocumentId: string,
  lock = false,
) {
  const prior = await one<{
    state: string;
    doc_type: string;
    title: string;
    content: Uint8Array | null;
    content_hash: string | null;
    media_type: string | null;
    scan_status: string | null;
    scan_completed_at: Date | null;
  }>(
    tx,
    `SELECT d.state,d.doc_type,d.title,v.content,v.content_hash,v.media_type,
            v.scan_status,v.scan_completed_at
     FROM case_documents d LEFT JOIN case_document_versions v
       ON v.document_id=d.id AND v.agency_id=d.agency_id AND v.version=1
     WHERE d.agency_id=$1 AND d.id=$2 AND d.mailroom_correction_pending
     ${lock ? "FOR UPDATE OF d" : ""}`,
    [agency, priorDocumentId],
  );
  if (
    !prior?.content ||
    prior.state === "disposed" ||
    prior.media_type !== "application/pdf" ||
    prior.scan_status !== "clean" ||
    !prior.scan_completed_at
  )
    throw new DomainError(
      "mailroom_evidence_unavailable",
      "The original case filing no longer has usable scan content. Do not restore disposed evidence from the batch.",
      409,
    );
  const bytes = Buffer.from(prior.content);
  if (documentHash(bytes) !== prior.content_hash)
    throw new DomainError(
      "integrity_failure",
      "Stored scan content does not match its recorded hash.",
      500,
    );
  return {
    bytes,
    contentHash: prior.content_hash,
    mediaType: prior.media_type,
    docType: prior.doc_type,
    title: prior.title,
  };
}

export async function refileMailDocument(
  tx: Queryable,
  docs: DocumentService,
  p: Principal,
  agency: string,
  priorDocumentId: string,
  newDocumentId: string,
  newCaseId: string,
) {
  const prior = await readWithdrawnMailDocument(
    tx,
    agency,
    priorDocumentId,
    true,
  );
  await docs.createDocument(tx, p, newDocumentId, newCaseId, {
    docType: prior.docType,
    title: prior.title,
  });
  // Retain restrictions and the scan receipt, without making this a new scan or a new upload.
  await tx.query(
    `UPDATE case_documents d SET retention_category=old.retention_category,keep_until=old.keep_until,
       hold=old.hold,hold_reason=CASE WHEN old.hold THEN 'Hold carried forward from a filing correction. Contact records staff.' END
     FROM case_documents old WHERE d.id=$1 AND old.id=$2`,
    [newDocumentId, priorDocumentId],
  );
  await tx.query(
    `INSERT INTO case_document_versions
     (id,document_id,agency_id,version,file_name,media_type,size_bytes,content_hash,
      content,uploaded_by,malware_scanned_at,scan_status,scan_provider,scan_reference,
      scan_completed_at)
     SELECT $1,$2,agency_id,1,$3,media_type,size_bytes,content_hash,content,$4,
            malware_scanned_at,scan_status,scan_provider,scan_reference,scan_completed_at
     FROM case_document_versions WHERE agency_id=$5 AND document_id=$6 AND version=1`,
    [
      randomUUID(),
      newDocumentId,
      `mail-${newDocumentId}.pdf`,
      p.id,
      agency,
      priorDocumentId,
    ],
  );
  return prior.contentHash;
}
