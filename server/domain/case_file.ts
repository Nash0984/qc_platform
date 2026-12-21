// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the printable case file (DB-10): reads the case the way the case page does, adds its stored documents, and has the PDF drawn. A case that is not yet cleared prints with a banner saying it is not complete.
 * @module domain/case_file
 * @see DB-10
 * @remarks
 * Data handled: the household head's name and address, findings, contacts, narratives and document titles with their hashes. Document contents are not included. Each print is audited.
 * Access: whoever may read the case (the case service's own check) and its documents (the document service's check); no new permission. The PDF is returned to the caller and not stored.
 */
import type { Db } from "../db/client.js";
import { one } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { Principal } from "../policy/permissions.js";
import type { CaseService } from "./cases.js";
import type { DocumentService } from "./documents/service.js";
import { renderCaseFile, type CaseFileModel } from "./case_file_pdf.js";
import { CAUSE, DISC, ELNAME, FIND, NAT, OCC } from "./codes.js";
import { stageMarks } from "./stages.js";

export class CaseFileService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private cases: Pick<CaseService, "get">,
    private docs: Pick<DocumentService, "list">,
    private now: () => Date = () => new Date(),
  ) {}

  async pdf(
    p: Principal,
    caseId: string,
  ): Promise<{ fileName: string; bytes: Buffer }> {
    const c = await this.cases.get(p, caseId); // the case service checks who may read it
    const docs = await this.docs.list(p, caseId);
    const s = c.summary;
    const at = this.now().toISOString();
    const reviewer = s.reviewerId
      ? ((
          await one<{ display_name: string }>(
            this.db,
            "SELECT display_name FROM users WHERE id=$1",
            [s.reviewerId],
          )
        )?.display_name ?? null)
      : null;
    const marks = stageMarks(this.cfg);
    const complete = s.stage >= marks.cleared;
    const model: CaseFileModel = {
      state: this.cfg.brand.jurisdictionName,
      agency: this.cfg.brand.agency,
      generatedAt: at,
      complete,
      stamp: complete
        ? "Completed case file"
        : "NOT COMPLETE: this case has not been cleared. Do not file this copy as the case record.",
      summary: {
        reviewNo: s.reviewNo,
        caseNumber: s.caseNumber,
        type: s.type,
        sampleMonth: s.sampleMonth,
        office: s.office,
        stageName: s.stageName,
        reviewer,
        head: s.head,
        hh: s.hh,
        address: c.data.face.address,
        item8: s.item8,
        errorAmount: s.errorAmount === null ? null : s.errorAmount / 100,
      },
      findings: (c.data.findings ?? []).map((f) => ({
        element: ELNAME[String(f.elem)] ?? String(f.elem),
        nature: NAT[String(f.nature)] ?? String(f.nature),
        cause: CAUSE[String(f.cause)] ?? String(f.cause),
        finding: FIND[String(f.finding)] ?? String(f.finding),
        amount: Number(f.amount) / 100,
        discovery: DISC[String(f.discovery)] ?? String(f.discovery),
        occurrence: OCC[String(f.occurrence)] ?? String(f.occurrence),
        note: f.note,
      })),
      contacts: c.contacts.map((x) => ({
        at: new Date(x.at).toISOString(),
        kind: x.kind,
        by: x.by,
        outcome: x.outcome,
      })),
      clearances: c.clearances.map((x) => ({
        at: new Date(x.at).toISOString(),
        decision: x.decision,
        comment: x.comment ?? null,
      })),
      narratives: [
        { title: "Case narrative", text: c.data.narrE },
        { title: "Worksheet narrative", text: c.data.narrF },
      ],
      documents: docs.map((d) => ({
        title: d.title,
        type: d.docType,
        state: d.state,
        period: [d.periodStart, d.periodEnd].filter(Boolean).join(" to "),
        hash: d.versions?.[d.versions.length - 1]?.contentHash ?? "",
      })),
    };
    const bytes = await renderCaseFile(model);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "case.file.print",
      resourceType: "case",
      resourceId: caseId,
      outcome: "success",
      detail: {
        complete,
        documents: docs.length,
        findings: model.findings.length,
      },
    });
    return { fileName: `case-file-${s.reviewNo}.pdf`, bytes };
  }
}
