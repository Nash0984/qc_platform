// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Upload form for a case document: type, title, period covered, the checklist item it supports, or a new version of a document already on the case. Shows the file checks that ran on the upload, in plain words.
 * @see X-5.1; X-6.1
 * @module components/app/documents/document_upload
 * @remarks
 * Data handled: the chosen file is read in the browser and sent once; nothing is kept in the browser. Titles, dates and check reasons are shown.
 * Access: anyone who can open the case sees the form; the server allows the upload only with doc:upload:assigned or doc:upload:unit.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, errText, type CaseDocument, type ChecklistItem } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  FileField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Banner } from "@/components/app/bits";

const err = (e: unknown) => toast.error(errText(e));
const b64 = (f: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () =>
      ok(typeof r.result === "string" ? (r.result.split(",")[1] ?? "") : "");
    r.onerror = () =>
      no(r.error ?? new Error("The file could not be read. Choose it again."));
    r.readAsDataURL(f);
  });
interface UploadResult {
  version: number;
  scan: { status: "clean" | "pending" };
  checks: {
    flags: { code: string; reason: string }[];
    measured?: boolean;
  } | null;
}

/** The upload form and the result of the checks. */
export function DocumentUpload({
  caseId,
  docs,
  items,
  done,
}: {
  caseId: string;
  docs: CaseDocument[];
  items: ChecklistItem[];
  done: () => void;
}) {
  const types = useApi<{ value: string; label: string }[]>(
    "/api/document-types",
  );
  const blank = {
    docType: "",
    title: "",
    documentId: "",
    requirementCode: "",
    periodStart: "",
    periodEnd: "",
  };
  const [f, setF] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [out, setOut] = useState<UploadResult | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = !f.documentId;
  const chk = useCheck([
    ["file", !!file, "Choose a file"],
    ["type", !isNew || !!f.docType, "Choose the kind of document"],
    ["title", !isNew || f.title.trim().length > 0, "Write a title"],
  ]);
  const send = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        fileName: file.name,
        mediaType: file.type,
        contentBase64: await b64(file),
      };
      if (f.documentId) body.documentId = f.documentId;
      else {
        body.docType = f.docType;
        body.title = f.title.trim();
      }
      if (f.requirementCode) body.requirementCode = f.requirementCode;
      if (f.periodStart) body.periodStart = f.periodStart;
      if (f.periodEnd) body.periodEnd = f.periodEnd;
      const r = await api<UploadResult>(
        "POST",
        `/api/cases/${caseId}/documents`,
        body,
      );
      setOut(r);
      setF(blank);
      setFile(null);
      toast.success(
        r.scan.status === "pending"
          ? "File received and held for scanning"
          : r.version > 1
            ? `Version ${r.version} added`
            : "Document added",
      );
      done();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <Form check={chk} onSubmit={chk.submit(send)}>
        <PickField
          label="Is this a new version of a document already on the case?"
          optional
          value={f.documentId}
          onChange={(v) => setF({ ...f, documentId: v === "none" ? "" : v })}
          options={[
            { value: "none", label: "No, it is a new document" },
            ...docs
              .filter((d) => d.state !== "disposed")
              .map((d) => ({
                value: d.id,
                label: `${d.title} (now at version ${d.versions.length})`,
              })),
          ]}
        />
        {isNew && (
          <PickField
            label="Kind of document"
            id={chk.id("type")}
            error={chk.err("type")}
            value={f.docType}
            onChange={(v) => setF({ ...f, docType: v })}
            options={types.data ?? []}
          />
        )}
        {isNew && (
          <TextField
            label="Title"
            hint="For example: Pay stub, week of October 10"
            id={chk.id("title")}
            error={chk.err("title")}
            value={f.title}
            onChange={(e) => setF({ ...f, title: e.target.value })}
          />
        )}
        <PickField
          label="Checklist item this file supports"
          optional
          value={f.requirementCode}
          onChange={(v) =>
            setF({ ...f, requirementCode: v === "none" ? "" : v })
          }
          options={[
            { value: "none", label: "None" },
            ...items.map((i) => ({ value: i.code, label: i.title })),
          ]}
        />
        <div className="flex flex-wrap gap-3">
          <TextField
            label="Period starts"
            optional
            hint="For example 2026-09-01"
            value={f.periodStart}
            onChange={(e) => setF({ ...f, periodStart: e.target.value })}
          />
          <TextField
            label="Period ends"
            optional
            hint="For example 2026-09-30"
            value={f.periodEnd}
            onChange={(e) => setF({ ...f, periodEnd: e.target.value })}
          />
        </div>
        <FileField
          label="File"
          id={chk.id("file")}
          error={chk.err("file")}
          hint="PDF, a picture (PNG, JPEG, WebP, TIFF or HEIC) or plain text."
          accept="application/pdf,image/png,image/jpeg,image/webp,image/tiff,image/heic,image/heif,text/plain"
          onFile={setFile}
        />
        <Actions>
          <Button type="submit" disabled={busy}>
            {busy
              ? "Uploading…"
              : isNew
                ? "Upload the document"
                : "Upload the new version"}
          </Button>
        </Actions>
      </Form>
      {out && (
        <div className="mt-3" role="status">
          <Banner
            tone={
              out.scan.status === "pending"
                ? "warn"
                : out.checks?.flags.length
                  ? "warn"
                  : "ok"
            }
          >
            {out.scan.status === "pending" ? (
              <p>
                The file is held in quarantine. It cannot be downloaded,
                reviewed, or used by policy checks until the scanner records a
                clean result.
              </p>
            ) : out.checks?.flags.length ? (
              <div>
                <p className="font-semibold">
                  Uploaded. The file checks found {out.checks.flags.length}{" "}
                  thing(s) to look at:
                </p>
                <ul className="list-disc pl-5">
                  {out.checks.flags.map((x) => (
                    <li key={x.code}>{x.reason}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>Uploaded. The file checks found nothing wrong.</p>
            )}
            {out.scan.status === "clean" && out.checks && (
              <p className="mt-1 text-sm">
                These checks are advice only. A person still decides if the
                document is accepted.
                {!out.checks.measured &&
                  " The checks have not been measured against an agency-labeled sample yet."}
              </p>
            )}
          </Banner>
        </div>
      )}
    </div>
  );
}
