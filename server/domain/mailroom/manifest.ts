// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scan-center handoff format and ordered page reconciliation.
 * @module domain/mailroom/manifest
 * @remarks Data handled: receipt provenance and page references, not eligibility findings.
 * Access: validated after mailroom authorization.
 */
import { z } from "zod";
import { DATE, documentHash } from "../documents/service.js";
import { DOC_TYPES } from "../documents/reference.js";

export const key = z
  .string()
  .regex(/^[\w.-]{1,100}$/)
  .refine((s) => s !== "." && s !== "..");
export const note = z.string().trim().min(5).max(500);
export const timestamp = z.iso
  .datetime({ offset: true })
  .refine((s) => Number.isFinite(Date.parse(s)));
const required = z.string().trim().min(1).max(160);
const count = z.number().int().min(1).max(500);
const page = z.object({ file: key, page: count }).strict();
export const grouping = z
  .object({
    expectedPages: count,
    pages: z.array(page).max(500),
    envelopePages: z.array(page).max(20).default([]),
  })
  .strict();

export const receipt = z
  .object({
    kind: z.enum(["agency", "carrier", "unknown"]),
    receivedAt: timestamp.optional(),
    postmark: DATE.optional(),
    evidence: note,
    envelopePolicy: note.optional(),
  })
  .strict()
  .refine(
    (r) => r.kind === "unknown" || !!r.receivedAt,
    "Record the time of the observed receipt event",
  );

export const manifest = z
  .object({
    deliveryId: key,
    source: required,
    receivingSite: required,
    files: z
      .array(z.object({ name: key, scannedAt: timestamp }).strict())
      .min(1)
      .max(100),
    documents: z
      .array(
        grouping
          .extend({
            key,
            title: required,
            receipt,
            program: z.enum(["SNAP", "Medicaid", "other", "unknown"]),
            kind: z.enum(["application", "other", "unknown"]),
            urgencySignal: z.enum(["possible", "unreadable", "none"]),
            caseReference: required.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .superRefine((b, ctx) => {
    const files = new Set(b.files.map((f) => f.name));
    if (files.size !== b.files.length)
      ctx.addIssue({
        code: "custom",
        path: ["files"],
        message: "File names must be unique",
      });
    if (new Set(b.documents.map((d) => d.key)).size !== b.documents.length)
      ctx.addIssue({
        code: "custom",
        path: ["documents"],
        message: "Mail item keys must be unique",
      });
    for (const [i, d] of b.documents.entries())
      if ([...d.pages, ...d.envelopePages].some((p) => !files.has(p.file)))
        ctx.addIssue({
          code: "custom",
          path: ["documents", i],
          message: "A page references a file not declared in the manifest",
        });
  });
export const scan = z
  .object({
    contentBase64: z.string().min(1),
    scannedAt: timestamp,
    reason: note.optional(),
  })
  .strict();
export const revision = z.number().int().min(1);
export const readScan = z.object({ revision }).strict();
export type PageRef = Grouping["pages"][number];
export const correction = z
  .object({ revision, grouping, reason: note })
  .strict();
export const match = z
  .object({
    revision,
    caseReference: required.nullable(),
    reason: note,
  })
  .strict();
export const attach = z
  .object({
    revision,
    docType: z.enum(DOC_TYPES as [string, ...string[]]),
    verifiedGroupingAndQuality: z.literal(true),
    reason: note,
  })
  .strict();
export const queueKinds = [
  "priority",
  "matching",
  "general",
  "escalation",
] as const;
const activeQueues = z.enum(queueKinds);
export const settings = z
  .object({
    priority: required,
    matching: required,
    general: required,
    escalation: required,
    priorityMinutes: z.number().int().min(0).max(1440),
    matchingMinutes: z.number().int().min(0).max(10080),
  })
  .strict();
export const settingsChange = z
  .object({
    settings,
    reason: note,
    revision: z.number().int().min(0),
  })
  .strict();
export const routing = z
  .object({
    revision,
    queue: activeQueues,
    assignTo: z.enum(["self", "unassigned"]),
    reason: note,
  })
  .strict();
export const resolution = z
  .object({
    revision,
    disposition: z.enum([
      "handed_off",
      "no_case_link_needed",
      "program_team_received",
    ]),
    reason: note,
  })
  .strict();
export const filingWithdrawal = z.object({ revision, reason: note }).strict();
export const filingReassignment = filingWithdrawal
  .extend({ caseReference: required, verifiedCaseAndPages: z.literal(true) })
  .strict();
export const review = z
  .object({
    revision,
    program: z.enum(["SNAP", "Medicaid", "other", "unknown"]),
    kind: z.enum(["application", "other", "unknown"]),
    outcome: z.enum([
      "needs_screening",
      "urgent",
      "not_identified",
      "no_urgency_identified",
    ]),
    screenedAt: timestamp,
    reason: note,
    filing: z
      .object({
        date: DATE,
        mode: z.enum([
          "designated_receipt",
          "after_hours",
          "institutional_release",
        ]),
        controllingEventAt: timestamp,
        minimumFilingRequirementsVerified: z.literal(true),
        basis: note,
      })
      .strict()
      .optional(),
    lateDiscovery: z
      .object({ discoveredAt: timestamp, evidence: note })
      .strict()
      .optional(),
  })
  .strict();
export type Manifest = z.infer<typeof manifest>;
export type MailDocument = Manifest["documents"][number];
export type Grouping = z.infer<typeof grouping>;
export type Review = z.infer<typeof review>;
export type QueueSettings = z.infer<typeof settings>;
export type Queue = (typeof queueKinds)[number];

export const manifestHash = (m: Manifest) =>
  documentHash(Buffer.from(JSON.stringify(m)));

export function pageUse(groups: Grouping[]) {
  const usage = new Map<string, number>();
  const envelopes = new Set<string>();
  for (const g of groups) {
    for (const p of g.pages) {
      const id = `${p.file}:${p.page}`;
      usage.set(id, (usage.get(id) ?? 0) + 1);
    }
    for (const p of g.envelopePages) envelopes.add(`${p.file}:${p.page}`);
  }
  for (const id of envelopes) usage.set(id, (usage.get(id) ?? 0) + 1);
  return usage;
}

export function pageProblems(
  doc: MailDocument,
  g: Grouping,
  files: Map<string, number>,
  usage: Map<string, number>,
) {
  const errors: string[] = [];
  if (g.pages.length !== g.expectedPages)
    errors.push(
      `Expected ${g.expectedPages} document pages; ${g.pages.length} are assigned.`,
    );
  if (doc.receipt.envelopePolicy && !g.envelopePages.length)
    errors.push(
      "The cited receiving policy calls for an envelope or postmark image.",
    );
  if (
    new Set(g.envelopePages.map((p) => `${p.file}:${p.page}`)).size <
    g.envelopePages.length
  )
    errors.push("The same envelope page is listed more than once.");
  for (const { file, page: n } of [...g.pages, ...g.envelopePages]) {
    if (!files.has(file)) errors.push(`Waiting for ${file}, page ${n}.`);
    else if (files.get(file)! < n)
      errors.push(`${file} does not contain page ${n}.`);
    if ((usage.get(`${file}:${n}`) ?? 0) > 1)
      errors.push(`${file}, page ${n}, is assigned more than once.`);
  }
  return [...new Set(errors)];
}
