// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Document screening: runs the file checks on a case document, keeps each flag as advice, lets a person confirm or dismiss it (who and when are kept), and measures the checks against a sample the State has labelled. Every upload is checked on its own; until a measurement is on file, flags are marked "not yet measured".
 * @module domain/documents/screening
 * @see X-5.1; X-5.2; X-5.4
 * @remarks
 * Data handled: flag codes, reasons and decisions for a document; a measurement keeps file names, content hashes and flag codes of the labelled sample, never its content. Documents are read from the case store in memory only.
 * Access: case visibility to list flags; `doc:verify` as a person to run a check or decide a flag (not the uploader); `doc:requirements:approve` as a person to record a measurement. A flag never changes a document or a requirement. Denials are audited.
 */
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Audit } from "../../audit/chain.js";
import type { Principal } from "../../policy/permissions.js";
import { DomainError } from "../errors.js";
import type { DocumentService } from "./service.js";

type ScreenDoc = Awaited<ReturnType<DocumentService["docFor"]>>;
import {
  FLAG_CODES,
  IMAGE_FORMATS,
  screenFile,
  type Flag,
} from "./screen_file.js";

const Decision = z
  .object({
    outcome: z.enum(["confirmed", "dismissed"]),
    note: z.string().trim().max(500).optional(),
  })
  .strict();
const Sample = z
  .object({
    fileName: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine((s) => {
        const n = s.normalize("NFKC");
        return (
          !/^\.+$/.test(n) &&
          ![...n].some(
            (ch) =>
              ch === "\\" ||
              ch === "/" ||
              ch.charCodeAt(0) <= 0x1f ||
              ch.charCodeAt(0) === 0x7f,
          )
        );
      }, "file name may not contain path or control characters"),
    mediaType: z.enum([
      "application/pdf",
      ...(Object.keys(IMAGE_FORMATS) as [string, ...string[]]),
      "text/plain",
    ]),
    contentBase64: z.string().min(1),
    docType: z.string().max(60).optional(),
    requirementCode: z.string().max(60).optional(),
    periodEnd: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    expected: z.array(z.enum(FLAG_CODES)).max(FLAG_CODES.length),
  })
  .strict();
const Measure = z.object({ samples: z.array(Sample).min(5).max(200) }).strict();

export class DocumentScreeningService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private today: () => string,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }

  private async need(
    p: Principal,
    perm: string,
    action: string,
  ): Promise<void> {
    if (p.kind === "human" && this.docs.policy.has(p, perm)) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "document_screening",
      outcome: "deny",
      detail: { reason: `requires ${perm} as a person` },
    });
    throw new DomainError(
      "forbidden",
      `You do not have permission to do this (${perm})`,
      403,
    );
  }
  async latestMeasurement() {
    const m = await one<{
      id: string;
      run_at: Date;
      sample_size: number;
      agreement: string;
    }>(
      this.db,
      "SELECT id, run_at, sample_size, agreement FROM screening_measurements WHERE agency_id=$1 ORDER BY run_at DESC LIMIT 1",
      [this.t],
    );
    return m
      ? {
          id: m.id,
          runAt: m.run_at,
          sampleSize: Number(m.sample_size),
          agreement: Number(m.agreement),
        }
      : null;
  }

  private async contextFor(doc: ScreenDoc, requirementCode: string) {
    const req = requirementCode
      ? await one<{
          code: string;
          title: string;
          accepted_types: string[];
          max_age_days: number | null;
        }>(
          this.db,
          "SELECT code,title,accepted_types,max_age_days FROM document_requirements WHERE agency_id=$1 AND code=$2 AND status='approved'",
          [this.t, requirementCode],
        )
      : null;
    if (requirementCode && !req)
      throw new DomainError(
        "not_found",
        "No approved requirement with that code",
        404,
      );
    return {
      docType: doc.doc_type,
      acceptedTypes: req?.accepted_types,
      requirementTitle: req?.title,
      maxAgeDays: req?.max_age_days ?? null,
      periodEnd: doc.period_end
        ? String(
            doc.period_end instanceof Date
              ? doc.period_end.toISOString()
              : doc.period_end,
          ).slice(0, 10)
        : null,
      today: this.today(),
      maxImagePixels: this.cfg.documents.maxImagePixels,
    };
  }
  private async store(
    doc: ScreenDoc,
    version: number,
    requirementCode: string,
    flags: Flag[],
    measured: boolean,
  ) {
    await this.db.query(
      "DELETE FROM document_screenings WHERE document_id=$1 AND version=$2 AND requirement_code=$3 AND status='open'",
      [doc.id, version, requirementCode],
    );
    for (const f of flags)
      await this.db.query(
        "INSERT INTO document_screenings (id,agency_id,case_id,document_id,version,requirement_code,flag_code,reason,measured) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (document_id,version,requirement_code,flag_code) DO NOTHING",
        [
          randomUUID(),
          this.t,
          doc.case_id,
          doc.id,
          version,
          requirementCode,
          f.code,
          f.reason,
          measured,
        ],
      );
  }

  /** Check the newest version of a document, alone or against the item it is meant to support. Always allowed, and marked when the checks have not been measured. */
  async run(p: Principal, documentId: string, input: unknown) {
    await this.need(p, "doc:verify", "document.screen");
    const { requirementCode } = z
      .object({ requirementCode: z.string().max(60).default("") })
      .strict()
      .parse(input ?? {});
    const doc = await this.docs.docFor(p, documentId, "document.screen");
    return this.runOn(p, doc, requirementCode);
  }
  private async runOn(p: Principal, doc: ScreenDoc, requirementCode: string) {
    const v = await one<{
      version: number;
      media_type: string;
      content: Uint8Array | null;
      scan_status: string;
      scan_completed_at: Date | null;
    }>(
      this.db,
      `SELECT v.version,v.media_type,v.content,v.scan_status,v.scan_completed_at
         FROM case_document_versions v
       JOIN case_documents d ON d.id=v.document_id AND d.agency_id=v.agency_id
       WHERE v.document_id=$1 AND d.mailroom_withdrawn_at IS NULL ORDER BY v.version DESC LIMIT 1`,
      [doc.id],
    );
    if (!v?.content || v.scan_status !== "clean" || !v.scan_completed_at)
      throw new DomainError(
        "wrong_state",
        "This document cannot be checked until a clean scan result is recorded.",
        409,
      );
    const latest = await this.latestMeasurement();
    const measured = latest !== null && latest !== undefined;
    const flags = await screenFile(
      Buffer.from(v.content),
      v.media_type,
      await this.contextFor(doc, requirementCode),
    );
    await this.store(doc, Number(v.version), requirementCode, flags, measured);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "document.screen",
      resourceType: "document",
      resourceId: doc.id,
      outcome: "success",
      detail: {
        version: Number(v.version),
        requirementCode,
        flags: flags.map((f) => f.code),
        measured,
      },
    });
    return { version: Number(v.version), measured, flags };
  }
  /** After an upload: the checks always run on their own. Until a measurement is on file the result says "not yet measured" (X-5.4). */
  async afterUpload(p: Principal, documentId: string, requirementCode: string) {
    const doc = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      doc_type: string;
      category: string;
      title: string;
      period_start: Date | null;
      period_end: Date | null;
      state:
        | "received"
        | "under_review"
        | "accepted"
        | "rejected"
        | "superseded"
        | "disposed";
      retention_category: string;
      keep_until: Date | null;
      hold: boolean;
      hold_reason: string | null;
      scheduled_for_disposal: boolean;
      uploaded_by: string;
      created_at: Date;
    }>(this.db, "SELECT * FROM case_documents WHERE id=$1 AND agency_id=$2", [
      documentId,
      this.t,
    ]);
    if (!doc) return { measured: false, flags: [] as Flag[] };
    const r = await this.runOn(p, doc, requirementCode);
    return { measured: r.measured, flags: r.flags };
  }

  async forCase(p: Principal, caseId: string) {
    await this.docs.caseFor(p, caseId, "document.screen.read");
    const rows = await q<{
      id: string;
      document_id: string;
      version: number;
      requirement_code: string;
      flag_code: string;
      reason: string;
      measured: boolean;
      status: "open" | "confirmed" | "dismissed";
      decided_at: Date | null;
      decision_note: string | null;
      decided_by: string | null;
      title: string;
    }>(
      this.db,
      `SELECT s.id, s.document_id, s.version, s.requirement_code, s.flag_code, s.reason, s.measured, s.status, s.decided_at, s.decision_note, u.display_name AS decided_by, d.title
      FROM document_screenings s JOIN case_documents d ON d.id=s.document_id LEFT JOIN users u ON u.id=s.decided_by
      WHERE s.agency_id=$1 AND s.case_id=$2 AND d.mailroom_withdrawn_at IS NULL ORDER BY s.created_at`,
      [this.t, caseId],
    );
    return {
      measurement: await this.latestMeasurement(),
      flags: rows.map((r) => ({
        id: r.id,
        documentId: r.document_id,
        title: r.title,
        version: Number(r.version),
        requirementCode: r.requirement_code || null,
        code: r.flag_code,
        reason: r.reason,
        measured: r.measured,
        status: r.status,
        decidedBy: r.decided_by,
        decidedAt: r.decided_at,
        note: r.decision_note,
      })),
    };
  }

  /** A person confirms or dismisses a flag. A dismissal needs a reason. The uploader cannot decide on their own upload. */
  async decide(p: Principal, flagId: string, input: unknown) {
    await this.need(p, "doc:verify", "document.screen.decide");
    const b = Decision.parse(input);
    const f = await one<{
      id: string;
      agency_id: string;
      case_id: string;
      document_id: string;
      version: number;
      requirement_code: string;
      flag_code: string;
      reason: string;
      measured: boolean;
      status: "open" | "confirmed" | "dismissed";
      decided_by: string | null;
      decided_at: Date | null;
      decision_note: string | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM document_screenings WHERE id=$1 AND agency_id=$2",
      [flagId, this.t],
    );
    if (!f) throw new DomainError("not_found", "Flag not found", 404);
    await this.docs.caseFor(p, f.case_id, "document.screen.decide");
    if (f.status !== "open")
      throw new DomainError(
        "already_decided",
        "This flag already has a decision",
        409,
      );
    const v = await one<{ uploaded_by: string }>(
      this.db,
      "SELECT uploaded_by FROM case_document_versions WHERE document_id=$1 AND version=$2",
      [f.document_id, f.version],
    );
    if (v?.uploaded_by === p.id)
      throw new DomainError(
        "own_upload",
        "Whoever uploaded the document cannot decide on its flags",
        409,
      );
    if (b.outcome === "dismissed" && !b.note)
      throw new DomainError(
        "note_required",
        "Say why you are dismissing this flag",
        422,
      );
    await this.db.transaction(async (tx) => {
      if (
        !(await one(
          tx,
          "SELECT 1 FROM case_documents WHERE id=$1 AND agency_id=$2 AND mailroom_withdrawn_at IS NULL FOR UPDATE",
          [f.document_id, this.t],
        ))
      )
        throw new DomainError("not_found", "Flag not found", 404);
      if (
        !(await one(
          tx,
          "UPDATE document_screenings SET status=$2,decided_by=$3,decided_at=now(),decision_note=$4 WHERE id=$1 AND status='open' RETURNING id",
          [flagId, b.outcome, p.id, b.note ?? null],
        ))
      )
        throw new DomainError(
          "already_decided",
          "This flag already has a decision",
          409,
        );
    });
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "document.screen.decide",
      resourceType: "document",
      resourceId: f.document_id,
      outcome: "success",
      detail: { flag: f.flag_code, decision: b.outcome },
    });
  }

  /** Compare the checks with a State-labelled sample. For each flag: how many the State expected, how many the checks raised, and how many matched. */
  async measure(p: Principal, input: unknown) {
    await this.need(p, "doc:requirements:approve", "document.screen.measure");
    const { samples } = Measure.parse(input);
    const today = this.today();
    const per = new Map<
      string,
      { expected: number; raised: number; both: number }
    >(FLAG_CODES.map((c) => [c, { expected: 0, raised: 0, both: 0 }]));
    let exact = 0;
    const files: {
      fileName: string;
      hash: string;
      expected: string[];
      raised: string[];
    }[] = [];
    for (const s of samples) {
      if (
        !/^[A-Za-z0-9+/]+={0,2}$/.test(s.contentBase64) ||
        s.contentBase64.length % 4 !== 0
      )
        throw new DomainError(
          "bad_content",
          `${s.fileName} is not valid base64`,
          400,
        );
      const bytes = Buffer.from(s.contentBase64, "base64");
      if (!bytes.length)
        throw new DomainError("bad_content", `${s.fileName} is empty`, 400);
      if (bytes.length > this.cfg.documents.maxUploadBytes)
        throw new DomainError(
          "too_large",
          `${s.fileName} is larger than the ${this.cfg.documents.maxUploadBytes} byte limit.`,
          413,
        );
      const req = s.requirementCode
        ? await one<{
            title: string;
            accepted_types: string[];
            max_age_days: number | null;
          }>(
            this.db,
            "SELECT title,accepted_types,max_age_days FROM document_requirements WHERE agency_id=$1 AND code=$2 AND status='approved'",
            [this.t, s.requirementCode],
          )
        : null;
      if (s.requirementCode && !req)
        throw new DomainError(
          "not_found",
          `No approved requirement ${s.requirementCode}`,
          404,
        );
      const raised = (
        await screenFile(bytes, s.mediaType, {
          docType: s.docType,
          acceptedTypes: req?.accepted_types,
          requirementTitle: req?.title,
          maxAgeDays: req?.max_age_days ?? null,
          periodEnd: s.periodEnd ?? null,
          today,
          maxImagePixels: this.cfg.documents.maxImagePixels,
        })
      ).map((f) => f.code);
      for (const c of FLAG_CODES) {
        const e = s.expected.includes(c),
          r = raised.includes(c);
        const x = per.get(c)!;
        if (e) x.expected++;
        if (r) x.raised++;
        if (e && r) x.both++;
      }
      if (
        raised.length === s.expected.length &&
        raised.every((c) => (s.expected as string[]).includes(c))
      )
        exact++;
      files.push({
        fileName: s.fileName,
        hash: createHash("sha256").update(bytes).digest("hex"),
        expected: s.expected,
        raised,
      });
    }
    const byFlag = [...per.entries()]
      .filter(([, v]) => v.expected || v.raised)
      .map(([code, v]) => ({
        code,
        expected: v.expected,
        raised: v.raised,
        matched: v.both,
        missed: v.expected - v.both,
        extra: v.raised - v.both,
      }));
    const agreement = Math.round((exact / samples.length) * 1000) / 10;
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO screening_measurements (id,agency_id,run_by,sample_size,agreement,results) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        id,
        this.t,
        p.id,
        samples.length,
        agreement,
        JSON.stringify({ byFlag, files }),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "document.screen.measure",
      resourceType: "screening_measurement",
      resourceId: id,
      outcome: "success",
      detail: { sampleSize: samples.length, agreement },
    });
    return { id, sampleSize: samples.length, agreement, byFlag };
  }
  async measurements(p: Principal) {
    await this.need(
      p,
      "doc:requirements:approve",
      "document.screen.measure.read",
    );
    return (
      await q<{
        id: string;
        run_at: Date;
        sample_size: number;
        agreement: string;
        results: string;
      }>(
        this.db,
        "SELECT id, run_at, sample_size, agreement, results FROM screening_measurements WHERE agency_id=$1 ORDER BY run_at DESC LIMIT 20",
        [this.t],
      )
    ).map((m) => ({
      id: m.id,
      runAt: m.run_at,
      sampleSize: Number(m.sample_size),
      agreement: Number(m.agreement),
      byFlag: JSON.parse(m.results).byFlag,
    }));
  }
}
