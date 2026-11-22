// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case document service: stores uploaded files as hashed, versioned content after type and virus checks, lists and downloads them, records human verification against each requirement, and builds the per-case checklist. It also holds the case and document visibility checks and the audit helpers that `DocumentRequirementService` (requirements.ts) and `DocumentRetentionService` (retention.ts) use.
 * @module domain/documents/service
 * @remarks
 * Data handled: uploaded case documents (may contain names, SSN, income and addresses) are stored as raw bytes in the database, not encrypted here; protected by a file-type check (pictures by sharp's reading of the header, refused over the jurisdiction's pixel limit), a required virus scan by the jurisdiction's ClamAV server before anything is saved (a missing scanner, virus or unavailable scanner refuses the upload), a SHA-256 hash re-checked on every download, per-case visibility, size limits and an audit entry for each action.
 * Access: `doc:upload:assigned` (own case) or `doc:upload:unit` to upload; case visibility to list and download (including a grade read, `case:read:grade`, DQ-1); `doc:verify` to verify.
 */
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db, Queryable} from '../../db/client.js';
import {one, q} from '../../db/client.js';
import type {AgencyConfig} from '../../config.js';
import type {Audit} from '../../audit/chain.js';
import {Policy, type Principal} from '../../policy/permissions.js';
import {DomainError} from '../errors.js';
import {
  CATEGORY,
  DOC_TYPES,
  REQUIREMENT_SEEDS,
  SOURCE_SEEDS,
} from './reference.js';
import {checklist, type DocRow, type ReqRow, type VerRow} from './checklist.js';
import {IMAGE_FORMATS, pictureHeader, tooManyPixels} from './screen_file.js';
import {scanForViruses} from './virus_scan.js';

const ymd = (v: unknown): string | null =>
  v === null || v === undefined
    ? null
    : v instanceof Date
      ? v.toISOString().slice(0, 10)
      : String(v).slice(0, 10);
/** A real calendar date written YYYY-MM-DD. Shared with the retention service. */
export const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    s =>
      !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
      new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s,
    'not a real date',
  );
export const documentHash = (b: Buffer) =>
  createHash('sha256').update(b).digest('hex');
const sha = documentHash;

/** Bytes must look like what the upload says they are. A mismatch is refused, never trusted. Pictures are checked by sharp's reading of the header (`pictureHeader`). */
const SIGNATURES = new Map<string, (b: Buffer) => boolean>([
  ['application/pdf', b => b.subarray(0, 5).toString('latin1') === '%PDF-'],
  ['text/plain', b => !b.includes(0)],
]);
const MEDIA_TYPES = [...SIGNATURES.keys(), ...Object.keys(IMAGE_FORMATS)] as [
  string,
  ...string[],
];
const UploadSchema = z
  .object({
    docType: z.enum(DOC_TYPES as [string, ...string[]]).optional(),
    documentId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(160).optional(),
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine(
        s =>
          ![...s].some(
            ch => ch === '\\' || ch === '/' || ch.charCodeAt(0) <= 0x1f,
          ),
        'file name may not contain path or control characters',
      ),
    mediaType: z.enum(MEDIA_TYPES),
    contentBase64: z.string().min(1),
    periodStart: DATE.optional(),
    periodEnd: DATE.optional(),
    /** The checklist item this file is meant to support; the upload checks are run against it. */
    requirementCode: z.string().max(60).optional(),
  })
  .strict()
  .refine(
    b => b.documentId || (b.docType && b.title),
    'a new document needs docType and title',
  )
  .refine(
    b => !b.periodStart || !b.periodEnd || b.periodStart <= b.periodEnd,
    'period start is after period end',
  );
interface CaseRow {
  id: string;
  reviewer_id: string | null;
  office: string;
  stage: number;
  cleared_by: string | null;
  reviewer_supervisor_id: string | null;
  reviewer_grade: string | null;
}

export class DocumentService {
  readonly policy: Policy;
  private seeded = false;
  /** Set by the app: runs after each upload (document screening, X-5.1) and returns what it found. */
  afterUpload?: (
    p: Principal,
    documentId: string,
    requirementCode: string,
  ) => Promise<{
    measured: boolean;
    flags: {code: string; reason: string}[];
  }>;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private today: () => string,
  ) {
    this.policy = new Policy(cfg);
  }
  private get t() {
    return this.cfg.agencyId;
  }
  private maxBytes() {
    return this.cfg.documents.maxUploadBytes;
  }
  /** The largest upload request body: the file limit in base64 (4 characters for every 3 bytes, RFC 4648 sec. 4) plus room for the other JSON fields. The route takes it, so a file at the limit reaches the size check here and gets its plain message. */
  uploadBodyLimit(): number {
    const JSON_ROOM = 64 * 1024;
    return Math.ceil(this.maxBytes() / 3) * 4 + JSON_ROOM;
  }

  /** Refuses the upload unless the jurisdiction's ClamAV server says the file is clean. Missing configuration fails closed in every environment. */
  private async virusCheck(
    p: Principal,
    resourceId: string,
    bytes: Buffer,
    resourceType: 'case' | 'mailroom_batch',
  ) {
    const setting = this.cfg.documents.virusScan;
    if (!setting)
      throw new DomainError(
        'scan_unavailable',
        'The virus scanner is not configured, so the file was not saved. Ask the platform administrator to configure the agency-approved scanner.',
        503,
      );
    const r = await scanForViruses(bytes, setting, this.cfg.outboundHosts);
    if (r.outcome === 'clean') return;
    if (r.outcome === 'virus_found') {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'document.virus_found',
        resourceType,
        resourceId,
        outcome: 'failure',
        detail: {
          signatures: r.signatures,
          sizeBytes: bytes.length,
          contentHash: sha(bytes),
        },
      });
      throw new DomainError(
        'virus_found',
        'The virus scanner found a virus in this file, so it was not saved. Do not open the file again. Ask the person who sent it for a new copy.',
        422,
      );
    }
    throw new DomainError(
      'scan_unavailable',
      'The virus scanner did not answer, so the file was not saved. Try again in a few minutes. If it keeps happening, tell the platform team.',
      503,
    );
  }

  /** Writes a deny audit row and throws 403. Also used by the requirement and retention services. */
  async deny(
    p: Principal,
    action: string,
    why: string,
    rid?: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'document',
      resourceId: rid,
      outcome: 'deny',
      detail: {reason: why},
    });
    throw new DomainError('forbidden', why, 403);
  }
  /** Writes a success audit row for a document action. Also used by the requirement and retention services. */
  log(
    p: Principal,
    action: string,
    rid: string | undefined,
    detail: Record<string, unknown>,
  ) {
    return this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: 'document',
      resourceId: rid,
      outcome: 'success',
      detail,
    });
  }
  /** Denies unless a person holds `perm`. Also used by the requirement and retention services. */
  human(p: Principal, perm: string, action: string) {
    if (p.kind !== 'human' || !this.policy.has(p, perm))
      return this.deny(p, action, `requires ${perm} as a person`);
    return undefined;
  }

  /** Recovered rows go in once, as candidates and not-live. Safe to run repeatedly. */
  async ensureSeeded(): Promise<void> {
    if (this.seeded) return;

    if (REQUIREMENT_SEEDS.length > 0) {
      const rValues: string[] = [];
      const rParams: unknown[] = [];
      let pIdx = 1;
      for (const r of REQUIREMENT_SEEDS) {
        rValues.push(
          `($${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},'candidate','recovered','system:recovered')`,
        );
        rParams.push(
          randomUUID(),
          this.t,
          r.code,
          r.kind,
          r.title,
          r.plain,
          r.types,
          r.maxAgeDays,
        );
      }
      await this.db.query(
        `INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,max_age_days,status,origin,authored_by) VALUES ${rValues.join(',')} ON CONFLICT (agency_id,code) DO NOTHING`,
        rParams,
      );
    }

    if (SOURCE_SEEDS.length > 0) {
      const sValues: string[] = [];
      const sParams: unknown[] = [];
      let pIdx = 1;
      for (const s of SOURCE_SEEDS) {
        sValues.push(
          `($${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++},$${pIdx++})`,
        );
        sParams.push(
          this.t,
          s.id,
          s.name,
          s.basis,
          s.degradation,
          s.activation,
        );
      }
      await this.db.query(
        `INSERT INTO verification_sources (agency_id,source_id,display_name,regulatory_basis,degradation,activation_path) VALUES ${sValues.join(',')} ON CONFLICT (agency_id,source_id) DO NOTHING`,
        sParams,
      );
    }

    this.seeded = true;
  }

  /** The case behind a document action, if the person may see it. `opts.review` lets a grade read (DQ-1) through; only pure reads pass it. */
  async caseFor(
    p: Principal,
    caseId: string,
    action: string,
    opts: {review?: boolean} = {},
  ): Promise<CaseRow> {
    const c = await one<CaseRow>(
      this.db,
      'SELECT c.id,c.reviewer_id,c.office,c.stage,c.cleared_by,u.supervisor_id AS reviewer_supervisor_id,u.grade AS reviewer_grade FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id WHERE c.id=$1 AND c.agency_id=$2',
      [caseId, this.t],
    );
    if (!c) throw new DomainError('not_found', 'Case not found', 404);
    const d = this.policy.canReadCase(p, c, opts);
    if (!d.allow) return this.deny(p, action, d.reason, caseId);
    return c;
  }
  async docFor(
    p: Principal,
    docId: string,
    action: string,
    opts: {review?: boolean; retention?: boolean} = {},
  ) {
    const d = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      doc_type: string;
      category: string;
      title: string;
      period_start: Date | null;
      period_end: Date | null;
      state:
        | 'received'
        | 'under_review'
        | 'accepted'
        | 'rejected'
        | 'superseded'
        | 'disposed';
      retention_category: string;
      keep_until: Date | null;
      hold: boolean;
      hold_reason: string | null;
      scheduled_for_disposal: boolean;
      uploaded_by: string;
      created_at: Date;
    }>(
      this.db,
      `SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2
      AND ($3::boolean OR mailroom_withdrawn_at IS NULL)`,
      [docId, this.t, !!opts.retention],
    );
    if (!d) throw new DomainError('not_found', 'Document not found', 404);
    await this.caseFor(p, d.case_id, action, opts);
    return d;
  }

  // ---- storage ----
  async requireUpload(p: Principal, caseId: string) {
    const c = await this.caseFor(p, caseId, 'document.upload');
    const mine =
      p.kind === 'human' &&
      this.policy.has(p, 'doc:upload:assigned') &&
      this.policy.canWorkCase(p, c).allow;
    const unit = p.kind === 'human' && this.policy.has(p, 'doc:upload:unit');
    if (!mine && !unit)
      await this.deny(
        p,
        'document.upload',
        'cannot add documents to this case',
        caseId,
      );
  }

  /** Shared upload boundary, including the required scanner, before inspecting or storing mail. */
  async prepareFile(
    p: Principal,
    resourceId: string,
    b: Pick<z.infer<typeof UploadSchema>, 'contentBase64' | 'mediaType'>,
    resourceType: 'case' | 'mailroom_batch' = 'case',
  ) {
    if (
      !/^[A-Za-z0-9+/]+={0,2}$/.test(b.contentBase64) ||
      b.contentBase64.length % 4 !== 0
    )
      throw new DomainError('bad_content', 'Content is not valid base64', 400);
    const bytes = Buffer.from(b.contentBase64, 'base64');
    if (bytes.length === 0)
      throw new DomainError('bad_content', 'The file is empty', 400);
    if (bytes.length > this.maxBytes())
      throw new DomainError(
        'too_large',
        `File is larger than the ${this.maxBytes()} byte limit. Make the file smaller, or split it into parts, and upload it again.`,
        413,
      );
    const mismatch = () =>
      new DomainError(
        'type_mismatch',
        'The file contents do not match the declared type. Choose the file again and pick the type that matches it.',
        415,
      );
    if (b.mediaType in IMAGE_FORMATS) {
      const head = await pictureHeader(bytes);
      if (head?.format !== IMAGE_FORMATS[b.mediaType]) throw mismatch();
      const max = this.cfg.documents.maxImagePixels;
      if (head.width * head.height > max)
        throw new DomainError(
          'too_large',
          tooManyPixels(head.width * head.height, max),
          413,
        );
    } else if (!SIGNATURES.get(b.mediaType)?.(bytes)) throw mismatch();
    await this.virusCheck(p, resourceId, bytes, resourceType);
    return bytes;
  }

  async createDocument(
    tx: Queryable,
    p: Principal,
    docId: string,
    caseId: string,
    b: {
      docType: string;
      title: string;
      periodStart?: string;
      periodEnd?: string;
    },
  ) {
    const retention = this.cfg.documents.keepDays;
    await tx.query(
      'INSERT INTO case_documents (id,agency_id,case_id,doc_type,category,title,period_start,period_end,keep_until,uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        docId,
        this.t,
        caseId,
        b.docType,
        CATEGORY[b.docType],
        b.title,
        b.periodStart ?? null,
        b.periodEnd ?? null,
        retention
          ? new Date(
              Date.parse(this.today() + 'T00:00:00Z') + retention * 86_400_000,
            )
              .toISOString()
              .slice(0, 10)
          : null,
        p.id,
      ],
    );
  }

  async storeVersion(
    tx: Queryable,
    p: Principal,
    docId: string,
    version: number,
    b: {fileName: string; mediaType: string},
    bytes: Buffer,
  ) {
    await tx.query(
      'INSERT INTO case_document_versions (id,document_id,agency_id,version,file_name,media_type,size_bytes,content_hash,content,uploaded_by,malware_scanned_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())',
      [
        randomUUID(),
        docId,
        this.t,
        version,
        b.fileName,
        b.mediaType,
        bytes.length,
        sha(bytes),
        bytes,
        p.id,
      ],
    );
  }

  async upload(p: Principal, caseId: string, input: unknown) {
    await this.ensureSeeded();
    await this.requireUpload(p, caseId);
    const b = UploadSchema.parse(input);
    if (
      b.requirementCode &&
      !(await one(
        this.db,
        "SELECT 1 FROM document_requirements WHERE agency_id=$1 AND code=$2 AND status='approved'",
        [this.t, b.requirementCode],
      ))
    )
      throw new DomainError(
        'not_found',
        'No approved requirement with that code',
        404,
      );
    const bytes = await this.prepareFile(p, caseId, b);
    const hash = sha(bytes);
    const out = await this.db.transaction(async tx => {
      let docId = b.documentId;
      let version = 1;
      if (docId) {
        const d = await one<{
          id: string;
          agency_id: string;
          case_id: string;
          doc_type: string;
          category: string;
          title: string;
          period_start: Date | null;
          period_end: Date | null;
          state:
            | 'received'
            | 'under_review'
            | 'accepted'
            | 'rejected'
            | 'superseded'
            | 'disposed';
          retention_category: string;
          keep_until: Date | null;
          hold: boolean;
          hold_reason: string | null;
          scheduled_for_disposal: boolean;
          uploaded_by: string;
          created_at: Date;
        }>(
          tx,
          'SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND mailroom_withdrawn_at IS NULL FOR UPDATE',
          [docId, this.t, caseId],
        );
        if (!d)
          throw new DomainError(
            'not_found',
            'Document not found on this case',
            404,
          );
        if (
          await one(
            tx,
            'SELECT 1 FROM mailroom_work WHERE agency_id=$1 AND linked_document_id=$2',
            [this.t, docId],
          )
        )
          throw new DomainError(
            'wrong_state',
            'Mailroom scans cannot take an uploaded version.',
            409,
          );
        if (d.state === 'disposed')
          throw new DomainError(
            'wrong_state',
            'A disposed document cannot take a new version',
            409,
          );
        if (d.scheduled_for_disposal)
          throw new DomainError(
            'wrong_state',
            'This document is scheduled for disposal',
            409,
          );
        version =
          Number(
            (await one<{v: number | null}>(
              tx,
              'SELECT max(version) AS v FROM case_document_versions WHERE document_id=$1',
              [docId],
            ))!.v,
          ) + 1;
        await tx.query(
          "UPDATE case_documents SET state='received', period_start=COALESCE($2,period_start), period_end=COALESCE($3,period_end) WHERE id=$1",
          [docId, b.periodStart ?? null, b.periodEnd ?? null],
        );
      } else {
        docId = randomUUID();
        await this.createDocument(tx, p, docId, caseId, {
          ...b,
          docType: b.docType!,
          title: b.title!,
        });
      }
      await this.storeVersion(tx, p, docId, version, b, bytes);
      return {documentId: docId, version};
    });
    await this.log(p, 'document.upload', out.documentId, {
      caseId,
      version: out.version,
      contentHash: hash,
      sizeBytes: bytes.length,
      mediaType: b.mediaType,
    });
    const checks = this.afterUpload
      ? await this.afterUpload(p, out.documentId, b.requirementCode ?? '')
      : {measured: false, flags: []};
    return {...out, contentHash: hash, checks};
  }

  async list(p: Principal, caseId: string) {
    await this.caseFor(p, caseId, 'document.list', {review: true});
    const rows = await q<{
      id: string;
      agency_id: string;
      case_id: string;
      doc_type: string;
      category: string;
      title: string;
      period_start: Date | null;
      period_end: Date | null;
      state:
        | 'received'
        | 'under_review'
        | 'accepted'
        | 'rejected'
        | 'superseded'
        | 'disposed';
      retention_category: string;
      keep_until: Date | null;
      hold: boolean;
      hold_reason: string | null;
      scheduled_for_disposal: boolean;
      uploaded_by: string;
      created_at: Date;
      versions:
        | {
            version: number;
            fileName: string;
            mediaType: string;
            sizeBytes: number;
            contentHash: string;
            uploadedBy: string;
            createdAt: string;
            disposed: boolean;
          }[]
        | null;
    }>(
      this.db,
      `SELECT d.*, (SELECT json_agg(json_build_object('version',v.version,'fileName',v.file_name,'mediaType',v.media_type,'sizeBytes',v.size_bytes,'contentHash',v.content_hash,'uploadedBy',v.uploaded_by,'createdAt',v.created_at,'disposed',v.content IS NULL) ORDER BY v.version) FROM case_document_versions v WHERE v.document_id=d.id) AS versions
      FROM case_documents d WHERE d.agency_id=$1 AND d.case_id=$2 AND d.mailroom_withdrawn_at IS NULL ORDER BY d.created_at`,
      [this.t, caseId],
    );
    return rows.map(d => ({
      id: d.id,
      docType: d.doc_type,
      category: d.category,
      title: d.title,
      state: d.state,
      periodStart: ymd(d.period_start),
      periodEnd: ymd(d.period_end),
      keepUntil: ymd(d.keep_until),
      retentionCategory: d.retention_category ?? null,
      hold: d.hold,
      holdReason: d.hold_reason ?? null,
      scheduledForDisposal: d.scheduled_for_disposal,
      versions: d.versions ?? [],
    }));
  }

  /** Returns the bytes after re-checking them against the stored hash; a mismatch fails closed. */
  async download(p: Principal, docId: string, version?: number) {
    const d = await this.docFor(p, docId, 'document.read', {review: true});
    const v = await one<{
      id: string;
      document_id: string;
      agency_id: string;
      version: number;
      file_name: string;
      media_type: string;
      size_bytes: number;
      content_hash: string;
      content: Uint8Array | null;
      uploaded_by: string;
      created_at: Date;
    }>(
      this.db,
      `SELECT v.* FROM case_document_versions v JOIN case_documents d
       ON d.id=v.document_id AND d.agency_id=v.agency_id
       WHERE v.document_id=$1 AND d.agency_id=$3 AND d.mailroom_withdrawn_at IS NULL
       AND v.version=COALESCE($2,(SELECT max(version) FROM case_document_versions WHERE document_id=$1))`,
      [docId, version ?? null, this.t],
    );
    if (!v) throw new DomainError('not_found', 'Version not found', 404);
    if (!v.content)
      throw new DomainError(
        'disposed',
        'The content of this document has been disposed of',
        410,
      );
    const bytes = Buffer.from(v.content);
    if (sha(bytes) !== v.content_hash) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'document.integrity_failure',
        resourceType: 'document',
        resourceId: docId,
        outcome: 'failure',
        detail: {version: v.version},
      });
      throw new DomainError(
        'integrity_failure',
        'Stored content does not match its recorded hash',
        500,
      );
    }
    await this.log(p, 'document.read', docId, {
      caseId: d.case_id,
      version: v.version,
    });
    return {
      fileName: v.file_name,
      mediaType: v.media_type,
      contentHash: v.content_hash,
      contentBase64: bytes.toString('base64'),
    };
  }

  // ---- verification ----
  async verify(p: Principal, caseId: string, input: unknown) {
    await this.human(p, 'doc:verify', 'document.verify');
    await this.caseFor(p, caseId, 'document.verify');
    const b = z
      .object({
        requirementCode: z.string().max(60),
        documentId: z.string().uuid(),
        outcome: z.enum(['verified', 'not_acceptable']),
        note: z.string().max(500).optional(),
      })
      .strict()
      .parse(input);
    const req = await one<{
      id: string;
      agency_id: string;
      code: string;
      kind:
        | 'exemption'
        | 'income'
        | 'identity'
        | 'residence'
        | 'expense'
        | 'resource'
        | 'other';
      title: string;
      plain_language: string;
      accepted_types: string[];
      max_age_days: number | null;
      basis: string | null;
      basis_source_id: string | null;
      basis_quote: string | null;
      rule_id: string | null;
      status: 'candidate' | 'approved' | 'retired';
      origin: string;
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM document_requirements WHERE agency_id=$1 AND code=$2 AND status='approved'",
      [this.t, b.requirementCode],
    );
    if (!req)
      throw new DomainError(
        'not_found',
        'No approved requirement with that code',
        404,
      );
    if (b.outcome === 'not_acceptable' && !b.note?.trim())
      throw new DomainError(
        'note_required',
        'Say why the document is not acceptable',
        400,
      );
    const id = randomUUID();
    const version = await this.db.transaction(async tx => {
      const d = await one<{id: string; state: string; doc_type: string}>(
        tx,
        `SELECT id,state,doc_type FROM case_documents
         WHERE id=$1 AND agency_id=$2 AND case_id=$3 AND mailroom_withdrawn_at IS NULL FOR UPDATE`,
        [b.documentId, this.t, caseId],
      );
      if (!d)
        throw new DomainError(
          'not_found',
          'Document not found on this case',
          404,
        );
      if (d.state === 'disposed')
        throw new DomainError('wrong_state', 'Disposed', 409);
      if (!req.accepted_types.includes(d.doc_type))
        throw new DomainError(
          'wrong_type',
          'This kind of document does not satisfy that requirement',
          422,
        );
      const v = (await one<{version: number; uploaded_by: string}>(
        tx,
        'SELECT version, uploaded_by FROM case_document_versions WHERE document_id=$1 ORDER BY version DESC LIMIT 1',
        [d.id],
      ))!;
      if (v.uploaded_by === p.id) return null;
      await tx.query(
        'INSERT INTO document_verifications (id,agency_id,case_id,requirement_code,document_id,version,outcome,note,verified_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [
          id,
          this.t,
          caseId,
          b.requirementCode,
          d.id,
          v.version,
          b.outcome,
          b.note ?? null,
          p.id,
        ],
      );
      await tx.query(
        "UPDATE case_documents SET state=$2 WHERE id=$1 AND ($2::text='accepted' OR state<>'accepted')",
        [d.id, b.outcome === 'verified' ? 'accepted' : 'rejected'],
      );
      return Number(v.version);
    });
    if (version === null)
      return this.deny(
        p,
        'document.verify',
        'whoever uploaded the document cannot verify it',
        b.documentId,
      );
    await this.log(p, 'document.verify', b.documentId, {
      caseId,
      requirement: b.requirementCode,
      version,
      outcome: b.outcome,
    });
    return {id, version};
  }

  /** Per-requirement status for a case. Only approved requirements count; candidates are listed apart so nothing unreviewed is ever treated as law. */
  async checklist(
    p: Principal,
    caseId: string,
    opts: {rulesInForceOn?: string; codes?: string[]} = {},
  ) {
    await this.ensureSeeded();
    await this.caseFor(p, caseId, 'document.checklist', {review: true});
    const rulesInForceOn = opts.rulesInForceOn
      ? DATE.parse(opts.rulesInForceOn)
      : this.today();
    const all = await q<{
      id: string;
      agency_id: string;
      code: string;
      kind:
        | 'exemption'
        | 'income'
        | 'identity'
        | 'residence'
        | 'expense'
        | 'resource'
        | 'other';
      title: string;
      plain_language: string;
      accepted_types: string[];
      max_age_days: number | null;
      basis: string | null;
      basis_source_id: string | null;
      basis_quote: string | null;
      rule_id: string | null;
      status: 'candidate' | 'approved' | 'retired';
      origin: string;
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM document_requirements WHERE agency_id=$1 AND status IN ('approved','candidate') ORDER BY code",
      [this.t],
    );
    const want = (r: {code: string}) =>
      !opts.codes || opts.codes.includes(r.code);
    const reqs: ReqRow[] = all.filter(r => r.status === 'approved' && want(r));
    const docs = (
      await q<{
        id: string;
        doc_type: string;
        state:
          | 'received'
          | 'under_review'
          | 'accepted'
          | 'rejected'
          | 'superseded'
          | 'disposed';
        period_end: Date | null;
        latest_version: number | null;
      }>(
        this.db,
        'SELECT d.id,d.doc_type,d.state,d.period_end,(SELECT max(version) FROM case_document_versions WHERE document_id=d.id) AS latest_version FROM case_documents d WHERE d.agency_id=$1 AND d.case_id=$2',
        [this.t, caseId],
      )
    ).map((d): DocRow => ({
      id: d.id,
      doc_type: d.doc_type,
      state: d.state,
      period_end: ymd(d.period_end),
      latest_version: Number(d.latest_version),
    }));
    const vers = (
      await q<{
        requirement_code: string;
        document_id: string;
        version: number;
        outcome: 'verified' | 'not_acceptable';
        verified_at: Date;
      }>(
        this.db,
        'SELECT requirement_code,document_id,version,outcome,verified_at FROM document_verifications WHERE agency_id=$1 AND case_id=$2',
        [this.t, caseId],
      )
    ).map((v): VerRow => ({
      requirement_code: v.requirement_code,
      document_id: v.document_id,
      version: Number(v.version),
      outcome: v.outcome,
      verified_at:
        v.verified_at instanceof Date
          ? v.verified_at.toISOString()
          : String(v.verified_at),
    }));
    return {
      rulesInForceOn,
      items: checklist(reqs, docs, vers, rulesInForceOn),
      notInForce: all
        .filter(r => r.status === 'candidate' && want(r))
        .map(r => ({code: r.code, title: r.title})),
    };
  }
}
