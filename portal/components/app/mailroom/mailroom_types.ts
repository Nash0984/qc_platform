// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Browser types and file helpers for benefits mail.
 * @module components/app/mailroom/mailroom_types
 * @remarks Data handled: selected upload and download bytes in memory only.
 * Access: the server authorizes every download and mutation.
 */
import { api } from "@/lib/api";

export type Queue = "priority" | "matching" | "general" | "escalation";
export type QueueSettings = Record<Queue, string> & {
  priorityMinutes: number;
  matchingMinutes: number;
};
export interface PageRef {
  file: string;
  page: number;
}
export interface Receipt {
  kind: "agency" | "carrier" | "unknown";
  receivedAt?: string;
  postmark?: string;
  evidence: string;
  envelopePolicy?: string;
}
export interface Acknowledgment {
  batchId: string;
  deliveryId: string;
  intakeAt: string;
  notice: string;
  files: {
    name: string;
    original?: { page_count: number; scanned_at: string; received_at: string };
    exception?: { code: string; message: string };
  }[];
  unassigned: PageRef[];
  documents: {
    id: string;
    key: string;
    problems: string[];
    status: "rejected" | "needs_correction" | "accepted";
  }[];
}
export interface WorkSummary {
  id: string;
  batchId: string;
  title: string;
  intakeAt: string;
  urgent: boolean;
  uncertain: boolean;
  revision: number;
  queue: Queue;
  destination: string;
  overdue: boolean;
  dueAt: string;
  triagedAt: string | null;
  assignedTo: string | null;
  caseId: string | null;
  documentId: string | null;
  correctionPending: boolean;
  resolvedAt: string | null;
  disposition: string | null;
}
export interface Screening {
  review: {
    program: string;
    kind: string;
    outcome: string;
    screenedAt: string;
    reason: string;
    lateDiscovery?: { discoveredAt: string; evidence: string };
    filing?: { mode: string; controllingEventAt: string; basis: string };
  };
  firstScreen: { at: string; outcome: string; reason: string } | null;
  timing: {
    filingDate: string;
    originalDeliveryDue: string | null;
    deliveryDue: string | null;
    lateDiscoveryDate: string | null;
    screeningDelayCalendarDays: number | null;
    sources: {
      id: string;
      citation: string;
      url: string;
      effectiveFrom: string;
    }[];
  } | null;
}
export interface Work extends WorkSummary {
  canReassign: boolean;
  disposedFiling: boolean;
  receipt: Receipt;
  source: string;
  site: string;
  grouping: {
    expectedPages: number;
    pages: PageRef[];
    envelopePages: PageRef[];
  };
  screening: Screening | null;
  reading: {
    status: "heading_found" | "manual_review" | "unavailable";
    scannedPages: PageRef[];
    heading: { page: PageRef } | null;
    source: { citation: string; url?: string } | null;
    checkedAt: string;
    raisedUrgency: boolean;
  } | null;
  initialSignal: string;
  initialProgram: string;
  initialKind: string;
  screeningSource: { citation: string; url: string; snippet: string } | null;
  caseReference: string | null;
  problems: string[];
  settings: QueueSettings;
  acknowledgment: Acknowledgment;
  history: {
    action: string;
    time: string;
    actor: string;
    reason: string | null;
    supersededScreening: Screening | null;
    priorCaseId: string | null;
    newCaseId: string | null;
  }[];
}
export const dateTime = (s: string) => new Date(s).toLocaleString();
export const pageText = ({ file, page }: PageRef) => `${file}:${page}`;
export const pageRefs = (s: string) =>
  s
    .split(/[\n,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
    .map((x) => {
      const m = /^([-\w.]+):(\d+)$/.exec(x);
      if (!m)
        throw new Error("Write each page as file.pdf:page, one per line.");
      return { file: m[1], page: Number(m[2]) };
    });
export const readBase64 = (f: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      if (typeof r.result !== "string")
        reject(new Error("The scan could not be read."));
      else resolve(r.result.split(",")[1] ?? "");
    };
    r.onerror = () =>
      reject(r.error ?? new Error("The scan could not be read."));
    r.readAsDataURL(f);
  });
export function formText(values: FormData, name: string) {
  const value = values.get(name);
  return typeof value === "string" ? value.trim() : "";
}
export async function downloadScan(path: string) {
  const v = await api<{
    contentBase64: string;
    mediaType: string;
    fileName: string;
  }>("GET", path);
  const bytes = Uint8Array.from(atob(v.contentBase64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: v.mediaType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = v.fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const scanPath = (batch: string, name: string) =>
  `/api/mailroom/batches/${batch}/scans/${encodeURIComponent(name)}`;
export const toIso = (local: string) => new Date(local).toISOString();
