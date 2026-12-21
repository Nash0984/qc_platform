// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Authorized mailroom intake, worklist, routing and case-evidence handoff.
 * @module domain/mailroom/service
 * @remarks Data handled: internal receipt evidence, restricted scan originals, routing, and staff decisions.
 * Access: mailroom:work for human review, intake:mailroom for service-owned transfers, mailroom:configure for operational settings, mailroom:withdraw to withdraw a scan filed on the wrong case, mailroom:reassign to read a withdrawn scan and refile it, and existing case document checks for attachments.
 */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Audit, AuditEntry } from "../../audit/chain.js";
import type { AgencyConfig } from "../../config.js";
import { one, q, type Db, type Queryable } from "../../db/client.js";
import {
  caseIdFor,
  readableCaseIds,
  type Principal,
} from "../../policy/permissions.js";
import { documentHash, type DocumentService } from "../documents/service.js";
import {
  cancelMailDisposal,
  readWithdrawnMailDocument,
  refileMailDocument,
  withdrawMailDocument,
} from "../documents/mailroom_filing.js";
import { DomainError } from "../errors.js";
import type { RuleSource } from "../../rules/types.js";
import { readMailHeading, type ReadResult } from "./neural_reader.js";
import * as form from "./manifest.js";
import { checkedBytes, readPdf, selectPages, type ScanBytes } from "./scans.js";
import {
  agencyDate,
  recordScreening,
  snapRules,
  type Screening,
} from "./snap_timing.js";

interface Batch {
  id: string;
  delivered_by: string;
  manifest: form.Manifest;
  intake_at: Date;
}
interface Work {
  id: string;
  batch_id: string;
  item_key: string;
  grouping: form.Grouping;
  initial_urgency: boolean;
  initial_urgency_source: RuleSource | null;
  urgent: boolean;
  uncertain: boolean;
  screening: Screening | null;
  reading: Reading | null;
  queue_kind: form.Queue;
  triage_due_at: Date;
  triaged_at: Date | null;
  assigned_to: string | null;
  match_case_id: string | null;
  linked_document_id: string | null;
  correction_pending: boolean;
  disposition: string | null;
  resolved_at: Date | null;
  revision: number;
}
interface Reading extends ReadResult {
  reader: "Tesseract LSTM";
  source: RuleSource | null;
  sampleHash: string;
  checkedAt: string;
  raisedUrgency: boolean;
}
const initialUrgency = (d: form.MailDocument) =>
  d.urgencySignal !== "none" ||
  d.program === "unknown" ||
  d.kind === "unknown" ||
  (d.program === "SNAP" && d.kind === "application");
const missing = () =>
  new DomainError("not_found", "Mailroom record not found.", 404);
const conflict = (message: string): never => {
  throw new DomainError("mailroom_conflict", message, 409);
};
const pdf = "application/pdf";

export class MailroomService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
  ) {}
  private get agency() {
    return this.cfg.agencyId;
  }
  private get scope() {
    return {
      db: this.db,
      agencyId: this.agency,
      policy: this.docs.policy,
      audit: this.audit,
    };
  }
  private async agencyActor(p: Principal, action: string) {
    if (
      !(await one(
        this.db,
        "SELECT 1 FROM users WHERE id=$1 AND agency_id=$2 AND status=$3 AND kind=$4",
        [p.id, this.agency, "active", p.kind],
      ))
    )
      await this.docs.deny(
        p,
        action,
        "You do not have access to this agency’s mailroom.",
      );
  }
  private async worker(p: Principal, action: string) {
    await this.docs.human(p, "mailroom:work", action);
    await this.agencyActor(p, action);
  }
  private async transfer(p: Principal, action: string) {
    if (p.kind === "service" && this.docs.policy.has(p, "intake:mailroom"))
      return this.agencyActor(p, action);
    await this.worker(p, action);
  }
  private async administrator(p: Principal, action: string) {
    await this.docs.human(p, "mailroom:configure", action);
    await this.agencyActor(p, action);
  }
  private entry(
    p: Principal,
    action: string,
    id: string,
    detail: Record<string, unknown>,
    outcome: AuditEntry["outcome"] = "success",
  ): AuditEntry {
    return {
      actorId: p.id,
      actorRoles: p.roles,
      action: `mailroom.${action}`,
      resourceType: "mailroom",
      resourceId: id,
      outcome,
      detail,
    };
  }
  private async write<T>(
    fn: (tx: Queryable, log: (e: AuditEntry) => Promise<void>) => Promise<T>,
  ) {
    const notify: (() => void)[] = [];
    const result = await this.db.transaction((tx) =>
      fn(tx, async (e) => {
        notify.push(await this.audit.appendIn(tx, e));
      }),
    );
    for (const done of notify) done();
    return result;
  }
  private async batch(db: Queryable, p: Principal, id: string, lock = false) {
    const b = await one<Batch>(
      db,
      `SELECT * FROM mailroom_batches WHERE agency_id=$1 AND id=$2 ${lock ? "FOR UPDATE" : ""}`,
      [this.agency, id],
    );
    if (!b || (p.kind === "service" && b.delivered_by !== p.id))
      throw missing();
    return b;
  }
  private async work(id: string, db: Queryable = this.db) {
    const w = await one<Work>(
      db,
      "SELECT * FROM mailroom_work WHERE agency_id=$1 AND id=$2",
      [this.agency, id],
    );
    if (!w) throw missing();
    return w;
  }
  private async workFor(p: Principal, id: string) {
    const w = await this.work(id);
    if (w.match_case_id)
      await this.docs.caseFor(p, w.match_case_id, "mailroom.work");
    return w;
  }
  private async change<T>(
    p: Principal,
    id: string,
    revision: number,
    apply: (
      tx: Queryable,
      b: Batch,
      w: Work,
      log: (e: AuditEntry) => Promise<void>,
    ) => Promise<T>,
  ) {
    const current = await this.workFor(p, id);
    return this.write(async (tx, log) => {
      const b = await this.batch(tx, p, current.batch_id, true);
      const w = await this.work(id, tx);
      if (w.revision !== revision || w.revision !== current.revision)
        conflict("Another person changed this item. Refresh it before saving.");
      if (w.correction_pending)
        conflict(
          "This filing was withdrawn. Complete the filing correction first.",
        );
      if (w.resolved_at) conflict("This item is resolved.");
      return apply(tx, b, w, log);
    });
  }
  private async settings(db: Queryable = this.db) {
    const configured = await one<{
      settings: form.QueueSettings;
      revision: number;
    }>(
      db,
      "SELECT settings,revision FROM mailroom_queue_settings WHERE agency_id=$1",
      [this.agency],
    );
    if (!configured)
      throw new DomainError(
        "MAILROOM_SETTINGS_NOT_CONFIGURED",
        "Mailroom queue settings have not been configured for this agency.",
        409,
      );
    return configured;
  }
  async queueSettings(p: Principal) {
    await this.administrator(p, "mailroom.settings.read");
    return this.settings();
  }
  async configure(p: Principal, input: unknown) {
    await this.administrator(p, "mailroom.settings.change");
    const { settings, revision, reason } = form.settingsChange.parse(input);
    return this.write(async (tx, log) => {
      const before = await one<{ revision: number; settings: unknown }>(
        tx,
        "SELECT revision, settings FROM mailroom_queue_settings WHERE agency_id=$1",
        [this.agency],
      );
      if ((before?.revision ?? 0) !== revision)
        conflict("Queue settings changed. Refresh before saving.");
      const r = await tx.query(
        `INSERT INTO mailroom_queue_settings (agency_id,settings,revision) VALUES ($1,$2,1)
         ON CONFLICT (agency_id) DO UPDATE SET settings=EXCLUDED.settings,revision=mailroom_queue_settings.revision+1
         WHERE mailroom_queue_settings.revision=$3 RETURNING revision`,
        [this.agency, settings, revision],
      );
      if (!r.rows.length)
        conflict("Queue settings changed. Refresh before saving.");
      await log(
        this.entry(p, "settings.change", this.agency, {
          before: before?.settings ?? null,
          after: settings,
          reason,
        }),
      );
      return { settings, revision: revision + 1 };
    });
  }
  private doc(b: Batch, w: Work) {
    return b.manifest.documents.find((d) => d.key === w.item_key)!;
  }
  private async pageState(db: Queryable, batchId: string) {
    const work = await q<Work>(
      db,
      "SELECT * FROM mailroom_work WHERE agency_id=$1 AND batch_id=$2 ORDER BY item_key",
      [this.agency, batchId],
    );
    const originals = await q<{
      file_key: string;
      page_count: number;
      scanned_at: Date;
      received_at: Date;
      content_hash: string;
    }>(
      db,
      `SELECT file_key,page_count,scanned_at,received_at,content_hash
         FROM mailroom_originals
        WHERE agency_id=$1 AND batch_id=$2 AND malware_scan_status='clean'
          AND malware_scan_completed_at IS NOT NULL
        ORDER BY file_key`,
      [this.agency, batchId],
    );
    return {
      work,
      originals,
      files: new Map(originals.map((f) => [f.file_key, f.page_count])),
      usage: form.pageUse(work.map((w) => w.grouping)),
    };
  }
  private async acknowledgment(b: Batch) {
    const { work, originals, files, usage } = await this.pageState(
      this.db,
      b.id,
    );
    const exceptions = await q<{
      file_key: string;
      code: string;
      message: string;
    }>(
      this.db,
      "SELECT file_key,code,message FROM mailroom_file_exceptions WHERE agency_id=$1 AND batch_id=$2 ORDER BY file_key",
      [this.agency, b.id],
    );
    const unassigned = originals.flatMap((f) =>
      Array.from({ length: f.page_count }, (_, i) => i + 1)
        .filter((n) => !usage.has(`${f.file_key}:${n}`))
        .map((n) => ({ file: f.file_key, page: n })),
    );
    return {
      batchId: b.id,
      deliveryId: b.manifest.deliveryId,
      intakeAt: b.intake_at,
      notice:
        "Internal scan intake acknowledgment only. This is not an applicant filing acknowledgment.",
      files: [
        ...new Set([
          ...b.manifest.files.map((f) => f.name),
          ...originals.map((f) => f.file_key),
          ...exceptions.map((f) => f.file_key),
        ]),
      ].map((name) => ({
        name,
        original: originals.find((f) => f.file_key === name),
        exception: exceptions.find((f) => f.file_key === name),
      })),
      unassigned,
      documents: work.map((w) => {
        const problems = form.pageProblems(
          this.doc(b, w),
          w.grouping,
          files,
          usage,
        );
        const blocked = [...w.grouping.pages, ...w.grouping.envelopePages].some(
          (p) => exceptions.some((e) => e.file_key === p.file),
        );
        return {
          id: w.id,
          key: w.item_key,
          problems,
          status: blocked
            ? "rejected"
            : problems.length
              ? "needs_correction"
              : "accepted",
        };
      }),
    };
  }
  async receive(p: Principal, input: unknown) {
    await this.transfer(p, "mailroom.intake");
    const manifest = form.manifest.parse(input);
    if (
      [
        ...manifest.files.map((f) => f.scannedAt),
        ...manifest.documents.map((d) => d.receipt.receivedAt),
      ].some((at) => at && Date.parse(at) > Date.now())
    )
      throw new DomainError(
        "mailroom_event",
        "A receipt or scan event cannot be future-dated.",
        422,
      );
    const b = await this.write(async (tx, log) => {
      const id = randomUUID();
      const saved = await one<Batch>(
        tx,
        `INSERT INTO mailroom_batches (agency_id,id,delivery_key,delivered_by,manifest,manifest_hash)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (agency_id,delivery_key) DO NOTHING RETURNING *`,
        [
          this.agency,
          id,
          manifest.deliveryId,
          p.id,
          manifest,
          form.manifestHash(manifest),
        ],
      );
      if (!saved) {
        const prior = await one<Batch>(
          tx,
          "SELECT * FROM mailroom_batches WHERE agency_id=$1 AND delivery_key=$2",
          [this.agency, manifest.deliveryId],
        );
        if (!prior || (p.kind === "service" && prior.delivered_by !== p.id))
          throw missing();
        if (!isDeepStrictEqual(prior.manifest, manifest))
          conflict(
            "That delivery ID already has a different manifest. Use the original ID to correct or rescan an item.",
          );
        return prior;
      }
      const { settings } = await this.settings(tx);
      const screenRules = new Map<
        string,
        Awaited<ReturnType<typeof snapRules>>
      >();
      for (const d of manifest.documents) {
        const urgent = initialUrgency(d);
        const date =
          d.receipt.kind === "agency"
            ? agencyDate(this.cfg, d.receipt.receivedAt!)
            : null;
        let source: RuleSource | null = null;
        if (d.program === "SNAP" && d.kind === "application" && date) {
          if (!screenRules.has(date))
            screenRules.set(date, await snapRules(tx, this.cfg, date));
          const rule = screenRules.get(date)?.("snap.mail.screen_at_filing");
          if (rule?.value === true) source = rule.source;
        }
        const start =
          d.receipt.kind === "agency"
            ? Math.min(
                Date.parse(d.receipt.receivedAt!),
                +new Date(saved.intake_at),
              )
            : +new Date(saved.intake_at);
        const due = new Date(
          start +
            (urgent ? settings.priorityMinutes : settings.matchingMinutes) *
              60_000,
        );
        await tx.query(
          `INSERT INTO mailroom_work (agency_id,id,batch_id,item_key,grouping,initial_urgency,urgent,queue_kind,triage_due_at,initial_urgency_source)
           VALUES ($1,$2,$3,$4,$5,$6,$6,$7,$8,$9)`,
          [
            this.agency,
            randomUUID(),
            id,
            d.key,
            form.grouping.parse({
              expectedPages: d.expectedPages,
              pages: d.pages,
              envelopePages: d.envelopePages,
            }),
            urgent,
            urgent ? "priority" : "matching",
            due.toISOString(),
            source,
          ],
        );
      }
      await log(
        this.entry(p, "intake", id, {
          deliveryKey: manifest.deliveryId,
          items: manifest.documents.length,
          manifestHash: form.manifestHash(manifest),
        }),
      );
      return saved;
    });
    return this.acknowledgment(b);
  }
  async status(p: Principal, id: string) {
    await this.transfer(p, "mailroom.intake.status");
    return this.acknowledgment(await this.batch(this.db, p, id));
  }
  async receiveFile(p: Principal, id: string, name: string, input: unknown) {
    await this.transfer(p, "mailroom.scan.receive");
    const b = await this.batch(this.db, p, id);
    const file = form.key.parse(name);
    const s = form.scan.parse(input);
    const declared = b.manifest.files.find((f) => f.name === file);
    if (
      Date.parse(s.scannedAt) > Date.now() ||
      (declared &&
        Date.parse(declared.scannedAt) !== Date.parse(s.scannedAt)) ||
      (!declared && (p.kind !== "human" || !s.reason))
    )
      throw new DomainError(
        "mailroom_scan_provenance",
        "Use the declared scan time, or record a separately named rescan with its time and reason.",
        422,
      );
    const prior = await this.findSource(this.db, id, file);
    if (prior) {
      if (
        checkedBytes(prior).toString("base64") !== s.contentBase64 ||
        +new Date(prior.scanned_at) !== Date.parse(s.scannedAt)
      )
        conflict(
          "Original scan files cannot be overwritten. Use a new rescan name.",
        );
      return this.acknowledgment(b);
    }
    let prepared: Awaited<ReturnType<DocumentService["prepareFile"]>>;
    let bytes: Buffer;
    let count: number;
    try {
      prepared = await this.docs.prepareFile(
        p,
        id,
        { mediaType: pdf, contentBase64: s.contentBase64 },
        "mailroom_batch",
      );
      bytes = prepared.bytes;
      count = (await readPdf(bytes)).getPageCount();
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      await this.write(async (tx, log) => {
        await this.batch(tx, p, id, true);
        if (await this.findSource(tx, id, file)) return;
        await tx.query(
          `INSERT INTO mailroom_file_exceptions (agency_id,batch_id,file_key,code,message) VALUES ($1,$2,$3,$4,$5)
           ON CONFLICT (agency_id,batch_id,file_key) DO UPDATE SET code=EXCLUDED.code,message=EXCLUDED.message,recorded_at=now()`,
          [this.agency, id, file, error.code, error.message],
        );
        await log(
          this.entry(
            p,
            "scan.refused",
            id,
            { file, code: error.code },
            "failure",
          ),
        );
      });
      throw error;
    }
    const cleanScan = prepared.scan;
    if (cleanScan.status !== "clean")
      throw new DomainError(
        "async_scan_pending",
        "Mailroom originals require a completed clean scan before intake.",
        409,
      );
    await this.write(async (tx, log) => {
      await this.batch(tx, p, id, true);
      const current = await this.findSource(tx, id, file);
      const hash = documentHash(bytes);
      if (current) {
        if (
          current.content_hash !== hash ||
          +new Date(current.scanned_at) !== Date.parse(s.scannedAt)
        )
          conflict(
            "Original scan files cannot be overwritten. Use a new rescan name.",
          );
        return;
      }
      await tx.query(
        `INSERT INTO mailroom_originals
         (agency_id,batch_id,file_key,media_type,scanned_at,page_count,content_hash,content,
          malware_scan_status,malware_scan_provider,malware_scan_completed_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'clean',$9,$10)`,
        [
          this.agency,
          id,
          file,
          pdf,
          s.scannedAt,
          count,
          hash,
          bytes,
          cleanScan.providerId,
          cleanScan.completedAt,
        ],
      );
      await tx.query(
        "DELETE FROM mailroom_file_exceptions WHERE agency_id=$1 AND batch_id=$2 AND file_key=$3",
        [this.agency, id, file],
      );
      await log(
        this.entry(p, declared ? "scan.receive" : "scan.rescan", id, {
          file,
          hash,
          pageCount: count,
          scannedAt: s.scannedAt,
          reason: s.reason,
        }),
      );
    });
    return this.acknowledgment(b);
  }
  private findSource(db: Queryable, id: string, file: string) {
    return one<ScanBytes & { scanned_at: Date }>(
      db,
      `SELECT content,content_hash,scanned_at FROM mailroom_originals
        WHERE agency_id=$1 AND batch_id=$2 AND file_key=$3
          AND malware_scan_status='clean' AND malware_scan_completed_at IS NOT NULL`,
      [this.agency, id, file],
    );
  }
  async original(p: Principal, id: string, name: string) {
    await this.worker(p, "mailroom.scan.read");
    await this.batch(this.db, p, id);
    const v = await this.findSource(this.db, id, form.key.parse(name));
    if (!v) throw missing();
    const bytes = checkedBytes(v);
    await this.audit.append(
      this.entry(p, "scan.read", id, { file: name, hash: v.content_hash }),
    );
    return {
      fileName: name,
      mediaType: pdf,
      contentBase64: bytes.toString("base64"),
    };
  }
  async list(
    p: Principal,
    mode: "open" | "resolved",
    offset: number,
    filter: "all" | "urgent" | "uncertain",
    destination: "all" | form.Queue = "all",
  ) {
    await this.worker(p, "mailroom.worklist");
    const ids = await readableCaseIds(this.scope, p);
    const { settings } = await this.settings();
    const rows = await q<Work & { title: string; intake_at: Date }>(
      this.db,
      `SELECT w.*, d->>'title' AS title, b.intake_at FROM mailroom_work w
       JOIN mailroom_batches b ON b.agency_id=w.agency_id AND b.id=w.batch_id
       CROSS JOIN LATERAL jsonb_array_elements(b.manifest->'documents') AS d
       WHERE w.agency_id=$1 AND d->>'key'=w.item_key AND (w.resolved_at IS NULL)=$2
       AND (w.match_case_id IS NULL OR $3::text[] IS NULL OR w.match_case_id=ANY($3))
       AND ($5='all' OR ($5='urgent' AND w.urgent) OR ($5='uncertain' AND w.uncertain))
       AND ($6='all' OR $6=(CASE WHEN w.resolved_at IS NULL AND
         (w.triaged_at IS NULL OR w.uncertain OR w.urgent) AND w.triage_due_at<=now()
         THEN 'escalation' ELSE w.queue_kind END))
       ORDER BY w.urgent DESC,w.triage_due_at,w.id LIMIT 51 OFFSET $4`,
      [this.agency, mode === "open", ids, offset, filter, destination],
    );
    return {
      items: rows.slice(0, 50).map((w) => this.summary(w, settings)),
      hasMore: rows.length > 50,
      destinations: {
        priority: settings.priority,
        matching: settings.matching,
        general: settings.general,
        escalation: settings.escalation,
      },
    };
  }
  private summary(
    w: Work & { title: string; intake_at: Date },
    settings: form.QueueSettings,
  ) {
    const overdue =
      !w.resolved_at &&
      (!w.triaged_at || w.uncertain || w.urgent) &&
      +new Date(w.triage_due_at) <= Date.now();
    return {
      id: w.id,
      batchId: w.batch_id,
      title: w.title,
      intakeAt: w.intake_at,
      urgent: w.urgent,
      uncertain: w.uncertain,
      revision: w.revision,
      queue: w.queue_kind,
      destination: settings[overdue ? "escalation" : w.queue_kind],
      overdue,
      dueAt: w.triage_due_at,
      triagedAt: w.triaged_at,
      assignedTo: w.assigned_to,
      caseId: w.match_case_id,
      documentId: w.correction_pending ? null : w.linked_document_id,
      correctionPending: w.correction_pending,
      resolvedAt: w.resolved_at,
      disposition: w.disposition,
    };
  }
  async detail(p: Principal, id: string) {
    await this.worker(p, "mailroom.work.read");
    const w = await this.workFor(p, id);
    const b = await this.batch(this.db, p, w.batch_id);
    const d = this.doc(b, w);
    const { settings } = await this.settings();
    const { usage, files } = await this.pageState(this.db, b.id);
    return {
      ...this.summary(
        { ...w, title: d.title, intake_at: b.intake_at },
        settings,
      ),
      receipt: d.receipt,
      source: b.manifest.source,
      site: b.manifest.receivingSite,
      grouping: w.grouping,
      screening: w.screening,
      reading: w.reading,
      initialUrgency: w.initial_urgency,
      initialSignal: d.urgencySignal,
      initialProgram: d.program,
      initialKind: d.kind,
      screeningSource: w.initial_urgency_source,
      caseReference: d.caseReference ?? null,
      problems: form.pageProblems(d, w.grouping, files, usage),
      settings,
      acknowledgment: await this.acknowledgment(b),
      history: await this.history(id),
      canReassign:
        w.correction_pending && this.docs.policy.has(p, "mailroom:reassign"),
      disposedFiling:
        w.correction_pending &&
        !!(await one(
          this.db,
          "SELECT 1 FROM case_documents WHERE agency_id=$1 AND id=$2 AND state='disposed'",
          [this.agency, w.linked_document_id],
        )),
    };
  }
  private history(id: string) {
    return q<{
      action: string;
      time: Date;
      actor: string;
      reason: string | null;
      before: form.QueueSettings | null;
      after: form.QueueSettings | null;
      supersededScreening: Screening | null;
      priorCaseId: string | null;
      newCaseId: string | null;
    }>(
      this.db,
      `SELECT action,ts AS time,actor_id AS actor,detail::jsonb->>'reason' AS reason,
         CASE WHEN action='mailroom.settings.change' THEN detail::jsonb->'before' END AS before,
         CASE WHEN action='mailroom.settings.change' THEN detail::jsonb->'after' END AS after,
         CASE WHEN action='mailroom.pages.correct' THEN NULLIF(detail::jsonb->'supersededScreening','null'::jsonb) END AS "supersededScreening",
         detail::jsonb->>'priorCaseId' AS "priorCaseId",
         detail::jsonb->>'newCaseId' AS "newCaseId"
       FROM audit_log WHERE agency_id=$1 AND resource_type='mailroom' AND resource_id=$2
       AND action LIKE 'mailroom.%' ORDER BY seq DESC LIMIT 50`,
      [this.agency, id],
    );
  }
  async settingsHistory(p: Principal) {
    await this.administrator(p, "mailroom.settings.history");
    return this.history(this.agency);
  }
  async correct(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.pages.correct");
    const c = form.correction.parse(input);
    return this.change(p, id, c.revision, async (tx, b, w, log) => {
      if (w.linked_document_id)
        conflict(
          "These pages are already in Evidence Review. This mailroom cannot change them after handoff.",
        );
      const s = await this.pageState(tx, b.id);
      const proposed = s.work.map((x) =>
        x.id === id ? c.grouping : x.grouping,
      );
      if (
        s.work.some(
          (x) =>
            x.id !== id &&
            x.linked_document_id &&
            form.pageProblems(
              this.doc(b, x),
              x.grouping,
              s.files,
              form.pageUse(proposed),
            ).length,
        )
      )
        conflict(
          "The proposed grouping overlaps a document already handed off.",
        );
      const evidenceChanged = !isDeepStrictEqual(c.grouping, w.grouping);
      const receipt = this.doc(b, w).receipt;
      const { settings } = await this.settings(tx);
      const priorReceipt =
        receipt.kind === "agency"
          ? Date.parse(receipt.receivedAt!)
          : +new Date(b.intake_at);
      const priorityDue = new Date(
        Math.min(priorReceipt, +new Date(b.intake_at)) +
          settings.priorityMinutes * 60_000,
      );
      await tx.query(
        `UPDATE mailroom_work SET grouping=$3, uncertain=true, match_case_id=NULL, reading=NULL,
           screening=CASE WHEN $4 THEN NULL ELSE screening END,
           triaged_at=CASE WHEN $4 THEN NULL ELSE triaged_at END,
           urgent=urgent OR $4,
           triage_due_at=CASE WHEN $4 THEN LEAST(triage_due_at,$5::timestamptz) ELSE triage_due_at END,
           queue_kind=CASE WHEN $4 AND queue_kind<>'escalation' THEN 'priority' ELSE queue_kind END,
           revision=revision+1 WHERE agency_id=$1 AND id=$2`,
        [
          this.agency,
          id,
          c.grouping,
          evidenceChanged,
          priorityDue.toISOString(),
        ],
      );
      await log(
        this.entry(p, "pages.correct", id, {
          before: w.grouping,
          after: c.grouping,
          priorMatch: w.match_case_id,
          supersededScreening: evidenceChanged ? w.screening : null,
          supersededTriageAt: evidenceChanged ? w.triaged_at : null,
          requiresFreshScreening: evidenceChanged,
          reason: c.reason,
        }),
      );
      return { ok: true };
    });
  }
  async readScan(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.read_scan");
    const { revision } = form.readScan.parse(input);
    const w = await this.workFor(p, id);
    if (w.revision !== revision || w.resolved_at)
      conflict("Refresh the open work item before reading its pages.");
    const b = await this.batch(this.db, p, w.batch_id);
    const state = await this.pageState(this.db, b.id);
    if (
      form.pageProblems(this.doc(b, w), w.grouping, state.files, state.usage)
        .length
    )
      conflict(
        "Reconcile the selected pages before reading the scan. Urgent manual screening can still proceed.",
      );
    const pages = w.grouping.pages.slice(0, 2);
    const sample = await selectPages({ ...w.grouping, pages }, async (key) => {
      const source = await this.findSource(this.db, b.id, key);
      if (!source) throw missing();
      return source;
    });
    const result = await readMailHeading(sample, pages);
    if (result === "busy")
      throw new DomainError(
        "mailroom_reader_busy",
        "The local reader is busy. Continue manual review or try again.",
        503,
      );
    return this.change(p, id, revision, async (tx, batch, current, log) => {
      const doc = this.doc(batch, current);
      const latest = await this.pageState(tx, batch.id);
      if (
        form.pageProblems(doc, current.grouping, latest.files, latest.usage)
          .length
      )
        conflict(
          "Another item changed the page grouping. Reconcile the selected pages before reading again.",
        );
      const receipt =
        doc.receipt.kind === "agency" ? doc.receipt.receivedAt : undefined;
      const rule =
        result.heading && receipt
          ? (await snapRules(tx, this.cfg, agencyDate(this.cfg, receipt)))?.(
              "snap.mail.screen_at_filing",
            )
          : null;
      const source = rule?.value === true ? rule.source : null;
      const checkedAt = new Date();
      const raisedUrgency =
        !!result.heading &&
        !current.urgent &&
        (!current.screening ||
          current.screening.review.outcome === "needs_screening");
      const settings = (await this.settings(tx)).settings;
      const reading: Reading = {
        ...result,
        source,
        checkedAt: checkedAt.toISOString(),
        sampleHash: documentHash(sample),
        reader: "Tesseract LSTM",
        raisedUrgency,
      };
      await tx.query(
        `UPDATE mailroom_work SET reading=$3,urgent=urgent OR $4,
          triage_due_at=CASE WHEN $4 THEN LEAST(triage_due_at,$5::timestamptz) ELSE triage_due_at END,
          queue_kind=CASE WHEN $4 AND queue_kind<>'escalation' THEN 'priority' ELSE queue_kind END,
          revision=revision+1 WHERE agency_id=$1 AND id=$2`,
        [
          this.agency,
          id,
          reading,
          raisedUrgency,
          new Date(
            Math.min(+checkedAt, receipt ? Date.parse(receipt) : +checkedAt) +
              settings.priorityMinutes * 60_000,
          ).toISOString(),
        ],
      );
      await log(
        this.entry(p, "read_scan", id, {
          reading,
          reason: "Requested neural reading of the selected document pages.",
        }),
      );
      return reading;
    });
  }
  async screen(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.screen");
    const body = form.review.parse(input);
    return this.change(p, id, body.revision, async (tx, b, w, log) => {
      const now = new Date();
      const screening = await recordScreening(
        tx,
        this.cfg,
        this.doc(b, w),
        body,
        w.screening,
        now,
      );
      const urgent =
        body.outcome === "urgent" ||
        body.outcome === "needs_screening" ||
        (body.program === "SNAP" &&
          body.kind === "application" &&
          !screening.timing);
      const { settings } = await this.settings(tx);
      const due = Math.min(
        +new Date(w.triage_due_at),
        +now + settings.priorityMinutes * 60_000,
      );
      await tx.query(
        `UPDATE mailroom_work SET screening=$3,urgent=$4,triaged_at=CASE WHEN $5 THEN COALESCE(triaged_at,now()) ELSE triaged_at END,
         triage_due_at=CASE WHEN $4 THEN $6 ELSE triage_due_at END,
         queue_kind=CASE WHEN queue_kind='escalation' THEN queue_kind WHEN $4 THEN 'priority' WHEN uncertain THEN 'matching' ELSE 'general' END,
         revision=revision+1 WHERE agency_id=$1 AND id=$2`,
        [
          this.agency,
          id,
          screening,
          urgent,
          body.outcome !== "needs_screening",
          new Date(due).toISOString(),
        ],
      );
      await log(
        this.entry(p, "screen", id, {
          before: w.screening,
          after: screening,
          urgent,
          reason: body.reason,
        }),
      );
      return { ok: true };
    });
  }
  async match(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.match");
    const body = form.match.parse(input);
    const caseId = body.caseReference
      ? await caseIdFor(this.db, this.agency, body.caseReference)
      : null;
    if (caseId) await this.docs.requireUpload(p, caseId);
    return this.change(p, id, body.revision, async (tx, _b, w, log) => {
      if (w.linked_document_id)
        conflict(
          "The scan has already been handed off to Evidence Review. This mailroom cannot move it to another case.",
        );
      await tx.query(
        "UPDATE mailroom_work SET match_case_id=$3,uncertain=true,revision=revision+1 WHERE agency_id=$1 AND id=$2",
        [this.agency, id, caseId],
      );
      await log(
        this.entry(p, "match", id, {
          before: w.match_case_id,
          after: caseId,
          reason: body.reason,
        }),
      );
      return { ok: true };
    });
  }
  async route(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.route");
    const body = form.routing.parse(input);
    return this.change(p, id, body.revision, async (tx, _b, w, log) => {
      const assigned = body.assignTo === "self" ? p.id : null;
      const { settings } = await this.settings(tx);
      await tx.query(
        "UPDATE mailroom_work SET queue_kind=$3,assigned_to=$4,revision=revision+1 WHERE agency_id=$1 AND id=$2",
        [this.agency, id, body.queue, assigned],
      );
      await log(
        this.entry(p, "route", id, {
          before: { queue: w.queue_kind, assignee: w.assigned_to },
          after: {
            queue: body.queue,
            destination: settings[body.queue],
            assignee: assigned,
          },
          reason: body.reason,
        }),
      );
      return { ok: true };
    });
  }
  async attach(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.handoff");
    const body = form.attach.parse(input);
    const w = await this.workFor(p, id);
    if (w.correction_pending)
      conflict(
        "This filing was withdrawn. Complete the filing correction first.",
      );
    if (w.linked_document_id)
      return { documentId: w.linked_document_id, caseId: w.match_case_id };
    if (w.resolved_at) conflict("This item is resolved.");
    if (!w.match_case_id)
      throw new DomainError(
        "mailroom_match_required",
        "Confirm the match before handing this scan to Evidence Review.",
        409,
      );
    const caseId = w.match_case_id;
    await this.docs.requireUpload(p, caseId);
    const source = async (file: string) => {
      const row = await this.findSource(this.db, w.batch_id, file);
      if (!row)
        throw new DomainError(
          "mailroom_missing_pages",
          "A selected original is missing. Correct the item first.",
          409,
        );
      return row;
    };
    const b = await this.batch(this.db, p, w.batch_id);
    const pageState = await this.pageState(this.db, b.id);
    const d = this.doc(b, w);
    if (
      form.pageProblems(d, w.grouping, pageState.files, pageState.usage).length
    )
      conflict(
        "Reconcile missing, duplicated or misplaced pages before handing off.",
      );
    const derived = await selectPages(w.grouping, source);
    const prepared = await this.docs.prepareFile(
      p,
      b.id,
      { mediaType: pdf, contentBase64: derived.toString("base64") },
      "mailroom_batch",
    );
    const cleanScan = prepared.scan;
    if (cleanScan.status !== "clean")
      throw new DomainError(
        "async_scan_pending",
        "Mailroom handoff requires a completed clean scan.",
        409,
      );
    const bytes = prepared.bytes;
    const result = await this.change(
      p,
      id,
      body.revision,
      async (tx, batch, latest, log) => {
        const { files, usage } = await this.pageState(tx, b.id);
        if (
          form.pageProblems(
            this.doc(batch, latest),
            latest.grouping,
            files,
            usage,
          ).length
        )
          conflict("The page grouping changed. Refresh before handing off.");
        await this.docs.createDocument(tx, p, id, caseId, {
          docType: body.docType,
          title: d.title,
        });
        await this.docs.storeVersion(
          tx,
          p,
          id,
          1,
          { mediaType: pdf, fileName: `mail-${id}.pdf` },
          bytes,
          cleanScan,
        );
        await tx.query(
          "UPDATE mailroom_work SET linked_document_id=$2,uncertain=false,revision=revision+1 WHERE agency_id=$1 AND id=$2",
          [this.agency, id],
        );
        await log(
          this.entry(p, "handoff", id, {
            caseId,
            documentId: id,
            group: latest.grouping,
            hash: documentHash(bytes),
            reason: body.reason,
          }),
        );
        return { documentId: id, caseId };
      },
    );
    return result;
  }
  async withdraw(
    p: Principal,
    caseId: string,
    documentId: string,
    input: unknown,
  ) {
    const action = "mailroom.filing.withdraw";
    await this.docs.human(p, "mailroom:withdraw", action);
    await this.agencyActor(p, action);
    await this.docs.caseFor(p, caseId, action);
    const body = form.filingWithdrawal.parse(input);
    const current = await one<Work>(
      this.db,
      "SELECT * FROM mailroom_work WHERE agency_id=$1 AND match_case_id=$2 AND linked_document_id=$3",
      [this.agency, caseId, documentId],
    );
    if (!current) throw missing();
    return this.write(async (tx, log) => {
      await this.batch(tx, p, current.batch_id, true);
      const w = await this.work(current.id, tx);
      if (
        w.revision !== body.revision ||
        w.correction_pending ||
        w.match_case_id !== caseId ||
        w.linked_document_id !== documentId
      )
        conflict(
          "This filing changed. Refresh Evidence Review before withdrawing it.",
        );
      const withdrawnAt = await withdrawMailDocument(
        tx,
        this.agency,
        caseId,
        documentId,
      );
      const canceledDisposals = await cancelMailDisposal(
        tx,
        p,
        this.agency,
        documentId,
      );
      await tx.query(
        `INSERT INTO mailroom_filing_corrections
           (agency_id,work_id,prior_document_id,prior_case_id,withdrawn_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [this.agency, w.id, documentId, caseId, withdrawnAt],
      );
      await tx.query(
        `UPDATE mailroom_work SET correction_pending=true, queue_kind='escalation',
           assigned_to=NULL, uncertain=true, resolved_at=NULL, disposition=NULL, revision=revision+1
         WHERE agency_id=$1 AND id=$2`,
        [this.agency, w.id],
      );
      await log(
        this.entry(p, "filing.withdraw", w.id, {
          priorCaseId: caseId,
          priorDocumentId: documentId,
          priorDisposition: w.disposition,
          priorResolvedAt: w.resolved_at,
          canceledDisposals,
          reason: body.reason,
        }),
      );
      return { ok: true };
    });
  }

  async withdrawnScan(p: Principal, id: string) {
    await this.worker(p, "mailroom.filing.scan.read");
    await this.docs.human(p, "mailroom:reassign", "mailroom.filing.scan.read");
    const work = await this.workFor(p, id);
    if (!work.correction_pending || !work.linked_document_id) throw missing();
    const scan = await readWithdrawnMailDocument(
      this.db,
      this.agency,
      work.linked_document_id,
    );
    await this.audit.append(
      this.entry(p, "filing.scan.read", id, {
        priorDocumentId: work.linked_document_id,
      }),
    );
    return {
      fileName: `withdrawn-mail-${id}.pdf`,
      mediaType: scan.mediaType,
      contentBase64: scan.bytes.toString("base64"),
    };
  }

  async correctFiling(
    p: Principal,
    id: string,
    input: unknown,
    reassign: boolean,
  ) {
    const action = reassign ? "filing.reassign" : "filing.close";
    await this.worker(p, `mailroom.${action}`);
    await this.docs.human(p, "mailroom:reassign", `mailroom.${action}`);
    const current = await this.workFor(p, id);
    const destination = reassign ? form.filingReassignment.parse(input) : null;
    const body = destination ?? form.filingWithdrawal.parse(input);
    const newCaseId = destination
      ? await caseIdFor(this.db, this.agency, destination.caseReference)
      : null;
    if (newCaseId) await this.docs.requireUpload(p, newCaseId);
    return this.write(async (tx, log) => {
      await this.batch(tx, p, current.batch_id, true);
      const w = await this.work(id, tx);
      if (w.revision !== body.revision || w.revision !== current.revision)
        conflict(
          "Another person changed this filing. Refresh it before saving.",
        );
      if (!w.correction_pending || !w.linked_document_id || !w.match_case_id)
        throw new DomainError(
          "mailroom_conflict",
          "There is no pending filing correction.",
          409,
        );
      if (newCaseId === w.match_case_id)
        conflict(
          "Choose a different case from the one that received the wrong filing.",
        );
      const newDocumentId = newCaseId ? randomUUID() : null;
      let contentHash: string | null = null;
      if (newCaseId && newDocumentId) {
        contentHash = await refileMailDocument(
          tx,
          this.docs,
          p,
          this.agency,
          w.linked_document_id,
          newDocumentId,
          newCaseId,
        );
      } else if (
        !(await one(
          tx,
          "SELECT 1 FROM case_documents WHERE agency_id=$1 AND id=$2 AND state='disposed' FOR UPDATE",
          [this.agency, w.linked_document_id],
        ))
      ) {
        conflict(
          "Only an already disposed filing can close without reassignment.",
        );
      }
      await tx.query(
        `UPDATE mailroom_filing_corrections SET completed_at=now(),new_case_id=$3,new_document_id=$4
         WHERE agency_id=$1 AND prior_document_id=$2 AND completed_at IS NULL`,
        [this.agency, w.linked_document_id, newCaseId, newDocumentId],
      );
      await tx.query(
        "UPDATE case_documents SET mailroom_correction_pending=false WHERE agency_id=$1 AND id=$2",
        [this.agency, w.linked_document_id],
      );
      await tx.query(
        `UPDATE mailroom_work SET correction_pending=false, match_case_id=COALESCE($3,match_case_id),
           linked_document_id=$4, uncertain=false,
           resolved_at=CASE WHEN $4::uuid IS NULL THEN now() ELSE NULL END,
           disposition=CASE WHEN $4::uuid IS NULL THEN 'withdrawn_disposed' ELSE NULL END,
           queue_kind=CASE WHEN urgent THEN 'priority' ELSE 'general' END,
           revision=revision+1 WHERE agency_id=$1 AND id=$2`,
        [this.agency, id, newCaseId, newDocumentId],
      );
      await log(
        this.entry(p, action, id, {
          priorCaseId: w.match_case_id,
          priorDocumentId: w.linked_document_id,
          newCaseId,
          newDocumentId,
          contentHash,
          reason: body.reason,
        }),
      );
      return { caseId: newCaseId, documentId: newDocumentId };
    });
  }

  async resolve(p: Principal, id: string, input: unknown) {
    await this.worker(p, "mailroom.resolve");
    const body = form.resolution.parse(input);
    return this.change(p, id, body.revision, async (tx, _b, w, log) => {
      if (
        !w.triaged_at ||
        w.screening?.review.outcome === "needs_screening" ||
        (w.screening?.review.program === "SNAP" &&
          w.screening.review.kind === "application" &&
          !w.screening.timing)
      )
        conflict(
          "Complete and record the urgent screening before closing this item.",
        );
      if (
        body.disposition === "handed_off"
          ? !w.linked_document_id
          : !!w.linked_document_id
      )
        conflict(
          "The resolution must agree with whether the scan was handed off.",
        );
      if (w.urgent && body.disposition === "no_case_link_needed")
        conflict(
          "Keep urgent unmatched mail open until a program team confirms receipt.",
        );
      if (body.disposition === "program_team_received" && !w.assigned_to)
        conflict(
          "Claim and route the item before recording program-team receipt. Include an internal handoff reference in the reason.",
        );
      await tx.query(
        "UPDATE mailroom_work SET disposition=$3,resolved_at=now(),uncertain=false,revision=revision+1 WHERE agency_id=$1 AND id=$2",
        [this.agency, id, body.disposition],
      );
      await log(
        this.entry(p, "resolve", id, {
          disposition: body.disposition,
          reason: body.reason,
          caseId: w.match_case_id,
        }),
      );
      return { ok: true };
    });
  }
  async evidence(p: Principal, caseId: string) {
    if (p.kind !== "human")
      await this.docs.deny(
        p,
        "mailroom.evidence.read",
        "Only authorized staff can open case mail evidence.",
      );
    await this.agencyActor(p, "mailroom.evidence.read");
    const access = await this.docs.caseFor(
      p,
      caseId,
      "mailroom.evidence.read",
      {
        review: true,
      },
    );
    const canWithdraw =
      this.docs.policy.has(p, "mailroom:withdraw") &&
      this.docs.policy.canReadCase(p, access).allow;
    return q<{
      documentId: string;
      version: number;
      receipt: form.MailDocument["receipt"];
      intakeAt: Date;
      screening: Screening | null;
      revision: number;
      canWithdraw: boolean;
      corrected: boolean;
    }>(
      this.db,
      `SELECT w.linked_document_id AS "documentId",1 AS version,d->'receipt' AS receipt,b.intake_at AS "intakeAt",
         w.screening,w.revision,$3::boolean AS "canWithdraw",(w.linked_document_id<>w.id) AS corrected
       FROM mailroom_work w JOIN mailroom_batches b ON b.agency_id=w.agency_id AND b.id=w.batch_id
       CROSS JOIN LATERAL jsonb_array_elements(b.manifest->'documents') AS d
       WHERE w.agency_id=$1 AND w.match_case_id=$2 AND NOT w.correction_pending
         AND w.linked_document_id IS NOT NULL AND d->>'key'=w.item_key`,
      [this.agency, caseId, canWithdraw],
    );
  }
  async filingNotices(p: Principal, caseId: string) {
    await this.agencyActor(p, "mailroom.filing.read");
    await this.docs.caseFor(p, caseId, "mailroom.filing.read", {
      review: true,
    });
    return q<{ withdrawnAt: Date; reference: string; pending: boolean }>(
      this.db,
      `SELECT withdrawn_at AS "withdrawnAt",prior_document_id AS reference,completed_at IS NULL AS pending
       FROM mailroom_filing_corrections WHERE agency_id=$1 AND prior_case_id=$2
       ORDER BY withdrawn_at DESC,prior_document_id`,
      [this.agency, caseId],
    );
  }
}
