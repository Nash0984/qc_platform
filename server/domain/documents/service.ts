// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case document service: stores uploaded files as hashed, versioned content after type and virus checks, keeps document requirements and electronic verification sources as reviewed data, records human verification against each requirement, and runs retention, hold and two-person disposal.
 * @module domain/documents/service
 * @see settings/sources (stored source texts that approval quotes must match)
 * @remarks
 * Data handled: uploaded case documents (may contain names, SSN, income and addresses) are stored as raw bytes in the database, not encrypted here; protected by a file-type check (pictures by sharp's reading of the header, refused over the jurisdiction's pixel limit), a virus scan by the jurisdiction's ClamAV server before anything is saved (a virus or a silent scanner refuses the upload), a SHA-256 hash re-checked on every download, per-case visibility, size limits and an audit entry for each action; disposal removes content and keeps the hashes.
 * Access: `doc:upload:assigned` (own case) or `doc:upload:unit` to upload; case visibility to list and download (including a grade read, `case:read:grade`, DQ-1); `doc:requirements:edit` / `doc:requirements:approve` for requirements and source basis; `doc:verify` to verify; `config:admin` for source readiness; `doc:retention:manage`, `doc:hold` and `doc:dispose:approve` (a second person) for lifecycle.
 */
import {createHash, randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Db} from '../../db/client.js';
import {one, q} from '../../db/client.js';
import type {AgencyConfig} from '../../config.js';
import type {Audit} from '../../audit/chain.js';
import {Policy, type Principal} from '../../policy/permissions.js';
import {loadSourceManifest, documentText} from '../../rules/sources.js';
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
const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    s =>
      !Number.isNaN(Date.parse(s + 'T00:00:00Z')) &&
      new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s,
    'not a real date',
  );
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const norm = (s: string) =>
  s.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();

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
const RequirementSchema = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_.]{2,40}$/),
    kind: z.enum([
      'exemption',
      'income',
      'identity',
      'residence',
      'expense',
      'resource',
      'other',
    ]),
    title: z.string().trim().min(3).max(160),
    plainLanguage: z.string().trim().min(10).max(600),
    acceptedTypes: z.array(z.enum(DOC_TYPES as [string, ...string[]])).min(1),
    maxAgeDays: z.number().int().min(1).max(3660).nullable().default(null),
    ruleId: z.string().max(120).optional(),
  })
  .strict();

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

  /** Refuses the upload unless the jurisdiction's ClamAV server says the file is clean. With no scanner set (test and training copies only; production refuses to start), the file is not scanned. */
  private async virusCheck(p: Principal, caseId: string, bytes: Buffer) {
    const setting = this.cfg.documents.virusScan;
    if (!setting) return;
    const r = await scanForViruses(bytes, setting, this.cfg.outboundHosts);
    if (r.outcome === 'clean') return;
    if (r.outcome === 'virus_found') {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'document.virus_found',
        resourceType: 'case',
        resourceId: caseId,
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
      'The virus scanner did not answer, so the file was not saved. Try again in a few minutes. If it keeps happening, tell your system administrator.',
      503,
    );
  }

  private async deny(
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
  private log(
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
  private human(p: Principal, perm: string, action: string) {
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
    opts: {review?: boolean} = {},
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
    }>(this.db, 'SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2', [
      docId,
      this.t,
    ]);
    if (!d) throw new DomainError('not_found', 'Document not found', 404);
    await this.caseFor(p, d.case_id, action, opts);
    return d;
  }

  // ---- storage ----
  async upload(p: Principal, caseId: string, input: unknown) {
    await this.ensureSeeded();
    const c = await this.caseFor(p, caseId, 'document.upload');
    const mine =
      p.kind === 'human' &&
      this.policy.has(p, 'doc:upload:assigned') &&
      this.policy.canWorkCase(p, c).allow;
    const unit = p.kind === 'human' && this.policy.has(p, 'doc:upload:unit');
    if (!mine && !unit)
      return this.deny(
        p,
        'document.upload',
        'cannot add documents to this case',
        caseId,
      );
    const b = UploadSchema.parse(input);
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
    await this.virusCheck(p, caseId, bytes);
    const hash = sha(bytes);
    const retention = this.cfg.documents?.keepDays;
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
          'SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2 AND case_id=$3 FOR UPDATE',
          [docId, this.t, caseId],
        );
        if (!d)
          throw new DomainError(
            'not_found',
            'Document not found on this case',
            404,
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
        await tx.query(
          'INSERT INTO case_documents (id,agency_id,case_id,doc_type,category,title,period_start,period_end,keep_until,uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [
            docId,
            this.t,
            caseId,
            b.docType,
            CATEGORY[b.docType!],
            b.title,
            b.periodStart ?? null,
            b.periodEnd ?? null,
            retention
              ? new Date(
                  Date.parse(this.today() + 'T00:00:00Z') +
                    retention * 86_400_000,
                )
                  .toISOString()
                  .slice(0, 10)
              : null,
            p.id,
          ],
        );
      }
      const vid = randomUUID();
      await tx.query(
        'INSERT INTO case_document_versions (id,document_id,agency_id,version,file_name,media_type,size_bytes,content_hash,content,uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [
          vid,
          docId,
          this.t,
          version,
          b.fileName,
          b.mediaType,
          bytes.length,
          hash,
          bytes,
          p.id,
        ],
      );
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
      FROM case_documents d WHERE d.agency_id=$1 AND d.case_id=$2 ORDER BY d.created_at`,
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
      'SELECT * FROM case_document_versions WHERE document_id=$1 AND version=COALESCE($2,(SELECT max(version) FROM case_document_versions WHERE document_id=$1))',
      [docId, version ?? null],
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

  // ---- requirements (data, not code) ----
  async listRequirements(p: Principal) {
    if (p.kind !== 'human')
      return this.deny(p, 'document.requirement.list', 'people only');
    await this.ensureSeeded();
    const rows = await q<{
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
      'SELECT * FROM document_requirements WHERE agency_id=$1 ORDER BY code',
      [this.t],
    );
    return rows.map(r => ({
      id: r.id,
      code: r.code,
      kind: r.kind,
      title: r.title,
      plainLanguage: r.plain_language,
      acceptedTypes: r.accepted_types,
      maxAgeDays: r.max_age_days,
      status: r.status,
      origin: r.origin,
      basisSourceId: r.basis_source_id,
      basisQuote: r.basis_quote,
      approvedBy: r.approved_by,
    }));
  }
  async createRequirement(p: Principal, input: unknown) {
    await this.human(p, 'doc:requirements:edit', 'document.requirement.create');
    const b = RequirementSchema.parse(input);
    if (
      await one(
        this.db,
        'SELECT 1 FROM document_requirements WHERE agency_id=$1 AND code=$2',
        [this.t, b.code],
      )
    )
      throw new DomainError(
        'exists',
        'A requirement with that code exists',
        409,
      );
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,max_age_days,rule_id,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [
        id,
        this.t,
        b.code,
        b.kind,
        b.title,
        b.plainLanguage,
        b.acceptedTypes,
        b.maxAgeDays,
        b.ruleId ?? null,
        p.id,
      ],
    );
    await this.log(p, 'document.requirement.create', id, {code: b.code});
    return {id};
  }
  /** The quote must appear, word for word, in a stored source text. Approval is by someone other than the author. */
  private async quoteInSource(sourceId: string, quote: string): Promise<void> {
    const doc = loadSourceManifest().find(d => d.id === sourceId);
    if (!doc)
      throw new DomainError(
        'unknown_source',
        `No stored source "${sourceId}"`,
        400,
      );
    if (quote.trim().length < 25)
      throw new DomainError(
        'quote_too_short',
        'Quote at least 25 characters so the match means something',
        400,
      );
    if (!norm(documentText(doc)).includes(norm(quote)))
      throw new DomainError(
        'quote_not_found',
        'That text does not appear in the stored source',
        422,
      );
  }
  async approveRequirement(p: Principal, id: string, input: unknown) {
    await this.human(
      p,
      'doc:requirements:approve',
      'document.requirement.approve',
    );
    const b = z
      .object({
        basis: z.string().trim().min(3).max(200),
        sourceId: z.string().min(1).max(120),
        quote: z.string().min(1).max(2000),
      })
      .strict()
      .parse(input);
    const r = await one<{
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
      'SELECT * FROM document_requirements WHERE id=$1 AND agency_id=$2',
      [id, this.t],
    );
    if (!r) throw new DomainError('not_found', 'Requirement not found', 404);
    if (r.status === 'approved')
      throw new DomainError('wrong_state', 'Already approved', 409);
    if (r.authored_by === p.id)
      return this.deny(
        p,
        'document.requirement.approve',
        'the author cannot approve their own requirement',
        id,
      );
    await this.quoteInSource(b.sourceId, b.quote);
    await this.db.query(
      "UPDATE document_requirements SET status='approved', basis=$2, basis_source_id=$3, basis_quote=$4, approved_by=$5, approved_at=now() WHERE id=$1",
      [id, b.basis, b.sourceId, b.quote.trim(), p.id],
    );
    await this.log(p, 'document.requirement.approve', id, {
      code: r.code,
      sourceId: b.sourceId,
    });
  }
  async retireRequirement(p: Principal, id: string, reason: string) {
    await this.human(
      p,
      'doc:requirements:approve',
      'document.requirement.retire',
    );
    if (reason.trim().length < 5)
      throw new DomainError('reason_required', 'Give a reason', 400);
    const r = await one<{code: string}>(
      this.db,
      'SELECT code FROM document_requirements WHERE id=$1 AND agency_id=$2',
      [id, this.t],
    );
    if (!r) throw new DomainError('not_found', 'Requirement not found', 404);
    await this.db.query(
      "UPDATE document_requirements SET status='retired' WHERE id=$1",
      [id],
    );
    await this.log(p, 'document.requirement.retire', id, {
      code: r.code,
      reason: reason.trim(),
    });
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
      'SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2 AND case_id=$3',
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
      this.db,
      'SELECT version, uploaded_by FROM case_document_versions WHERE document_id=$1 ORDER BY version DESC LIMIT 1',
      [d.id],
    ))!;
    if (v.uploaded_by === p.id)
      return this.deny(
        p,
        'document.verify',
        'whoever uploaded the document cannot verify it',
        d.id,
      );
    if (b.outcome === 'not_acceptable' && !b.note?.trim())
      throw new DomainError(
        'note_required',
        'Say why the document is not acceptable',
        400,
      );
    const id = randomUUID();
    await this.db.transaction(async tx => {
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
    });
    await this.log(p, 'document.verify', d.id, {
      caseId,
      requirement: b.requirementCode,
      version: v.version,
      outcome: b.outcome,
    });
    return {id, version: Number(v.version)};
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

  // ---- verification sources ----
  async listSources(p: Principal) {
    if (p.kind !== 'human')
      return this.deny(p, 'document.source.list', 'people only');
    await this.ensureSeeded();
    const rows = await q<{
      agency_id: string;
      source_id: string;
      display_name: string;
      regulatory_basis: string;
      degradation: string;
      activation_path: string;
      readiness: 'unconfigured' | 'sandbox' | 'live';
      readiness_reason: string | null;
      changed_by: string | null;
      changed_at: Date | null;
      basis_source_id: string | null;
      basis_quote: string | null;
    }>(
      this.db,
      'SELECT * FROM verification_sources WHERE agency_id=$1 ORDER BY source_id',
      [this.t],
    );
    return rows.map(r => ({
      sourceId: r.source_id,
      displayName: r.display_name,
      regulatoryBasis: r.regulatory_basis,
      degradation: r.degradation,
      activationPath: r.activation_path,
      readiness: r.readiness,
      readinessReason: r.readiness_reason,
      basisChecked: !!r.basis_source_id,
    }));
  }
  async checkSourceBasis(p: Principal, sourceId: string, input: unknown) {
    await this.human(p, 'doc:requirements:approve', 'document.source.basis');
    const b = z
      .object({
        storedSourceId: z.string().min(1).max(120),
        quote: z.string().min(1).max(2000),
      })
      .strict()
      .parse(input);
    await this.ensureSeeded();
    if (
      !(await one(
        this.db,
        'SELECT 1 FROM verification_sources WHERE agency_id=$1 AND source_id=$2',
        [this.t, sourceId],
      ))
    )
      throw new DomainError('not_found', 'Unknown verification source', 404);
    await this.quoteInSource(b.storedSourceId, b.quote);
    await this.db.query(
      'UPDATE verification_sources SET basis_source_id=$3, basis_quote=$4 WHERE agency_id=$1 AND source_id=$2',
      [this.t, sourceId, b.storedSourceId, b.quote.trim()],
    );
    await this.log(p, 'document.source.basis', sourceId, {
      storedSourceId: b.storedSourceId,
    });
  }
  /** Nothing goes live without a checked basis. Readiness is a governed decision with a reason, never an environment variable. */
  async setReadiness(p: Principal, sourceId: string, input: unknown) {
    await this.human(p, 'config:admin', 'document.source.readiness');
    const b = z
      .object({
        readiness: z.enum(['unconfigured', 'sandbox', 'live']),
        reason: z.string().trim().min(5).max(300),
      })
      .strict()
      .parse(input);
    await this.ensureSeeded();
    const s = await one<{
      agency_id: string;
      source_id: string;
      display_name: string;
      regulatory_basis: string;
      degradation: string;
      activation_path: string;
      readiness: 'unconfigured' | 'sandbox' | 'live';
      readiness_reason: string | null;
      changed_by: string | null;
      changed_at: Date | null;
      basis_source_id: string | null;
      basis_quote: string | null;
    }>(
      this.db,
      'SELECT * FROM verification_sources WHERE agency_id=$1 AND source_id=$2',
      [this.t, sourceId],
    );
    if (!s)
      throw new DomainError('not_found', 'Unknown verification source', 404);
    if (b.readiness === 'live' && !s.basis_source_id)
      throw new DomainError(
        'basis_unchecked',
        'A source cannot go live until its legal basis is checked against a stored source text',
        409,
      );
    await this.db.query(
      'UPDATE verification_sources SET readiness=$3, readiness_reason=$4, changed_by=$5, changed_at=now() WHERE agency_id=$1 AND source_id=$2',
      [this.t, sourceId, b.readiness, b.reason, p.id],
    );
    await this.log(p, 'document.source.readiness', sourceId, {
      readiness: b.readiness,
      reason: b.reason,
    });
  }

  // ---- lifecycle: retention, hold, disposal ----
  async setRetention(p: Principal, docId: string, input: unknown) {
    await this.human(p, 'doc:retention:manage', 'document.retention.set');
    const b = z
      .object({category: z.string().trim().min(2).max(60), until: DATE})
      .strict()
      .parse(input);
    const d = await this.docFor(p, docId, 'document.retention.set');
    if (d.state === 'disposed')
      throw new DomainError('wrong_state', 'Disposed', 409);
    await this.db.query(
      'UPDATE case_documents SET retention_category=$2, keep_until=$3 WHERE id=$1',
      [docId, b.category, b.until],
    );
    await this.log(p, 'document.retention.set', docId, {
      category: b.category,
      until: b.until,
    });
  }
  async placeHold(p: Principal, docId: string, reason: string) {
    await this.human(p, 'doc:hold', 'document.hold.place');
    if (reason.trim().length < 5)
      throw new DomainError('reason_required', 'Give a reason', 400);
    const d = await this.docFor(p, docId, 'document.hold.place');
    if (d.state === 'disposed')
      throw new DomainError('wrong_state', 'Disposed', 409);
    // A hold also pulls the document out of any scheduled disposal and cancels an open proposal.
    await this.db.transaction(async tx => {
      await tx.query(
        'UPDATE case_documents SET hold=true, hold_reason=$2, scheduled_for_disposal=false WHERE id=$1',
        [docId, reason.trim()],
      );
      await tx.query(
        "UPDATE document_disposals SET status='rejected', decided_by=$2, decided_at=now() WHERE document_id=$1 AND status IN ('proposed','approved')",
        [docId, p.id],
      );
    });
    await this.log(p, 'document.hold.place', docId, {reason: reason.trim()});
  }
  async releaseHold(p: Principal, docId: string, reason: string) {
    await this.human(p, 'doc:hold', 'document.hold.release');
    if (reason.trim().length < 5)
      throw new DomainError('reason_required', 'Give a reason', 400);
    const d = await this.docFor(p, docId, 'document.hold.release');
    if (!d.hold)
      throw new DomainError('wrong_state', 'No hold on this document', 409);
    await this.db.query(
      'UPDATE case_documents SET hold=false, hold_reason=NULL WHERE id=$1',
      [docId],
    );
    await this.log(p, 'document.hold.release', docId, {
      reason: reason.trim(),
    });
  }
  /** Marks, never deletes. Held, disposed and no-date documents are left alone. */
  async sweep(p: Principal) {
    await this.human(p, 'doc:retention:manage', 'document.sweep');
    const rows = await q<{id: string}>(
      this.db,
      "UPDATE case_documents SET scheduled_for_disposal=true WHERE agency_id=$1 AND keep_until IS NOT NULL AND keep_until < $2::date AND hold=false AND state<>'disposed' AND scheduled_for_disposal=false RETURNING id",
      [this.t, this.today()],
    );
    await this.log(p, 'document.sweep', undefined, {
      rulesInForceOn: this.today(),
      marked: rows.map(r => r.id),
    });
    return {marked: rows.map(r => r.id)};
  }
  async proposeDisposal(p: Principal, docId: string, reason: string) {
    await this.human(p, 'doc:retention:manage', 'document.disposal.propose');
    if (reason.trim().length < 5)
      throw new DomainError('reason_required', 'Give a reason', 400);
    const d = await this.docFor(p, docId, 'document.disposal.propose');
    if (d.hold)
      throw new DomainError(
        'document_on_hold',
        'A document on hold cannot be disposed of',
        409,
      );
    if (d.state === 'disposed')
      throw new DomainError('wrong_state', 'Already disposed', 409);
    if (!d.scheduled_for_disposal)
      throw new DomainError(
        'not_due',
        'Only a document past its retention date and marked by the sweep can be proposed',
        409,
      );
    if (
      await one(
        this.db,
        "SELECT 1 FROM document_disposals WHERE document_id=$1 AND status IN ('proposed','approved')",
        [docId],
      )
    )
      throw new DomainError(
        'exists',
        'A disposal is already open for this document',
        409,
      );
    const id = randomUUID();
    await this.db.query(
      'INSERT INTO document_disposals (id,agency_id,document_id,proposed_by,reason) VALUES ($1,$2,$3,$4,$5)',
      [id, this.t, docId, p.id, reason.trim()],
    );
    await this.log(p, 'document.disposal.propose', docId, {
      disposalId: id,
      reason: reason.trim(),
    });
    return {id};
  }
  /** A second person approves; approval executes. Content is removed, the hashes and the log stay. */
  async decideDisposal(
    p: Principal,
    id: string,
    approve: boolean,
    note?: string,
  ) {
    await this.human(p, 'doc:dispose:approve', 'document.disposal.decide');
    const x = await one<{
      id: string;
      agency_id: string;
      document_id: string;
      proposed_by: string;
      proposed_at: Date;
      reason: string;
      status: 'proposed' | 'approved' | 'rejected' | 'executed';
      decided_by: string | null;
      decided_at: Date | null;
      executed_at: Date | null;
      hashes: string;
    }>(
      this.db,
      'SELECT * FROM document_disposals WHERE id=$1 AND agency_id=$2',
      [id, this.t],
    );
    if (!x) throw new DomainError('not_found', 'Disposal not found', 404);
    if (x.status !== 'proposed')
      throw new DomainError('wrong_state', 'Not open for a decision', 409);
    if (x.proposed_by === p.id)
      return this.deny(
        p,
        'document.disposal.decide',
        'the person who proposed a disposal cannot approve it',
        id,
      );
    if (!approve) {
      await this.db.query(
        "UPDATE document_disposals SET status='rejected', decided_by=$2, decided_at=now() WHERE id=$1",
        [id, p.id],
      );
      await this.log(p, 'document.disposal.reject', x.document_id, {
        disposalId: id,
        note: note ?? null,
      });
      return {status: 'rejected' as const};
    }
    const d = (await one<{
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
    }>(this.db, 'SELECT * FROM case_documents WHERE id=$1', [x.document_id]))!;
    if (d.hold)
      throw new DomainError(
        'document_on_hold',
        'A document on hold cannot be disposed of',
        409,
      );
    const hashes = await this.db.transaction(async tx => {
      const vs = await q<{content_hash: string}>(
        tx,
        'SELECT content_hash FROM case_document_versions WHERE document_id=$1 ORDER BY version',
        [d.id],
      );
      await tx.query(
        'UPDATE case_document_versions SET content=NULL WHERE document_id=$1',
        [d.id],
      );
      await tx.query(
        "UPDATE case_documents SET state='disposed', scheduled_for_disposal=false WHERE id=$1",
        [d.id],
      );
      await tx.query(
        "UPDATE document_disposals SET status='executed', decided_by=$2, decided_at=now(), executed_at=now(), hashes=$3 WHERE id=$1",
        [id, p.id, JSON.stringify(vs.map(v => v.content_hash))],
      );
      return vs.map(v => v.content_hash);
    });
    await this.log(p, 'document.disposal.execute', d.id, {
      disposalId: id,
      hashes,
    });
    return {status: 'executed' as const, hashes};
  }
  async disposalLog(p: Principal) {
    await this.human(p, 'doc:retention:manage', 'document.disposal.log');
    return q(
      this.db,
      'SELECT id, document_id AS "documentId", proposed_by AS "proposedBy", proposed_at AS "proposedAt", reason, status, decided_by AS "decidedBy", decided_at AS "decidedAt", executed_at AS "executedAt", hashes FROM document_disposals WHERE agency_id=$1 ORDER BY proposed_at DESC',
      [this.t],
    );
  }
}
