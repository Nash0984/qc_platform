// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records the original source and reviewed wage observation for one evidence entry.
 * @module components/app/documents/wage_evidence_source_fields
 * @remarks
 * Data handled: case documents, employer references, and source wage observations.
 * Access: staff with wage evidence review permission.
 */
import { useState } from "react";
import { api, money, type CaseDocument } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { PickField, TextField } from "@/components/app/form";
import { downloadCaseDocument } from "./document_files";
import {
  wageFrequencies,
  type EvidenceRule,
  type WageSuggestion,
} from "../../../../contracts/case_evidence";

export const frequencyLabels = {
  weekly: "Weekly",
  biweekly: "Every two weeks",
  semimonthly: "Twice a month",
  monthly: "Monthly",
  irregular: "Irregular or one-time",
  unknown: "Not established",
};

const extractionMessages: Record<string, string> = {
  unsupported:
    "Automatic reading is not available for this file. Review the original manually.",
  unavailable:
    "The document reader is unavailable. You can still review the original manually.",
  no_scan_receipt:
    "There is no recorded clean scan for this version. Use manual review.",
  busy: "The reader is busy. Try again or review the original manually.",
  unconfirmed:
    "The reader could not distinguish one clear gross pay amount and pay date. Review the original manually.",
};

export function blankWageSource() {
  return {
    kind: "document",
    documentId: "",
    page: "",
    reference: "",
    observedOn: "",
    employerName: "",
    payFrequency: "",
    unit: "",
    amount: "",
    paidOn: "",
    periodStart: "",
    periodEnd: "",
    suggestion: null as (WageSuggestion & { id: string }) | null,
  };
}

type SourceDraft = ReturnType<typeof blankWageSource>;
export function wageSourceDocument(draft: SourceDraft, docs: CaseDocument[]) {
  const doc = docs.find((d) => d.id === draft.documentId);
  const file = doc?.versions.at(-1);
  return file &&
    !file.disposed &&
    doc &&
    !["superseded", "disposed"].includes(doc.state)
    ? { doc, file }
    : null;
}

export function WageEvidenceSourceFields({
  path,
  rule,
  docs,
  draft,
  change,
  confirmed,
  run,
  onOpenOriginal,
}: {
  path: string;
  rule: EvidenceRule;
  docs: CaseDocument[];
  draft: SourceDraft;
  change: (value: SourceDraft) => void;
  confirmed: boolean;
  run: (work: () => Promise<void>) => Promise<void>;
  onOpenOriginal: () => void;
}) {
  const original = wageSourceDocument(draft, docs);
  const [preview, setPreview] = useState<string | null>(null);
  const [reading, setReading] = useState("");
  const update = (patch: Partial<SourceDraft>) =>
    change({ ...draft, ...patch });
  const resetOriginal = () => {
    setPreview(null);
    setReading("");
  };
  const read = (version: number) =>
    run(async () => {
      const r = await api<{
        status: string;
        suggestion?: WageSuggestion;
        extractionId?: string;
      }>("POST", `${path}/extract`, {
        ruleId: rule.id,
        ruleDigest: rule.digest,
        documentId: draft.documentId,
        version,
      });
      if (r.suggestion && r.extractionId) {
        update({
          suggestion: { ...r.suggestion, id: r.extractionId },
          page: String(r.suggestion.page),
          unit: "cents/payment",
          amount: (r.suggestion.grossPayCents / 100).toFixed(2),
          paidOn: r.suggestion.paidOn,
        });
        setReading(
          "Suggested fields are not verified. Compare them with the original.",
        );
      } else {
        setReading(
          extractionMessages[r.status] ??
            "No suggestion was returned. Review the original manually.",
        );
      }
    });
  const showOriginal = (version: number) =>
    run(async () => {
      const r = await api<{ contentBase64: string; mediaType: string }>(
        "GET",
        `/api/documents/${draft.documentId}/content?version=${version}`,
      );
      if (["image/jpeg", "image/png"].includes(r.mediaType))
        setPreview(`data:${r.mediaType};base64,${r.contentBase64}`);
      else await downloadCaseDocument(draft.documentId, version);
      onOpenOriginal();
    });
  return (
    <>
      <PickField
        label="Evidence source"
        value={draft.kind}
        onChange={(kind) => {
          resetOriginal();
          change({ ...blankWageSource(), kind });
        }}
        options={[
          { value: "document", label: "Case document" },
          ...(rule.allowEmployerVerification
            ? [{ value: "employer", label: "Employer verification" }]
            : []),
        ]}
      />
      {draft.kind === "document" ? (
        <>
          <PickField
            label="Document reviewed"
            value={draft.documentId}
            onChange={(documentId) => {
              resetOriginal();
              change({ ...blankWageSource(), documentId });
            }}
            options={docs
              .filter((d) =>
                wageSourceDocument({ ...draft, documentId: d.id }, [d]),
              )
              .map((d) => ({
                value: d.id,
                label: `${d.title} (version ${d.versions.at(-1)?.version})`,
              }))}
          />
          {original && (
            <>
              <p className="break-words text-sm">
                {original.file.fileName} · Version {original.file.version}
                {original.doc.periodStart || original.doc.periodEnd
                  ? ` · Declared period ${original.doc.periodStart ?? "not supplied"} to ${original.doc.periodEnd ?? "not supplied"}`
                  : ""}
              </p>
              <div className="flex flex-wrap gap-2">
                {["image/png", "image/jpeg"].includes(
                  original.file.mediaType ?? "",
                ) ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        preview
                          ? setPreview(null)
                          : void showOriginal(original.file.version)
                      }
                    >
                      {preview
                        ? "Hide original page 1"
                        : "View original page 1"}
                    </Button>
                    {rule.acceptedDocumentTypes.includes(
                      original.doc.docType,
                    ) && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void read(original.file.version)}
                      >
                        Suggest payment facts
                      </Button>
                    )}
                  </>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      void run(async () => {
                        await downloadCaseDocument(
                          draft.documentId,
                          original.file.version,
                        );
                        onOpenOriginal();
                      })
                    }
                  >
                    Download original version {original.file.version}
                  </Button>
                )}
              </div>
              {preview && (
                <img
                  src={preview}
                  className="max-h-[32rem] max-w-full rounded border object-contain"
                  alt={`Original page 1, version ${original.file.version} of ${original.doc.title}`}
                />
              )}
              <TextField
                label="Page reviewed"
                type="number"
                min={1}
                max={10000}
                optional
                value={draft.page}
                onChange={(e) => update({ page: e.target.value })}
              />
              {draft.suggestion && (
                <>
                  <p className="text-sm">
                    Unconfirmed suggestion from page {draft.suggestion.page},
                    version {original.file.version}:{" "}
                    {money(draft.suggestion.grossPayCents)} paid{" "}
                    {draft.suggestion.paidOn}.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setReading("");
                      update({
                        suggestion: null,
                        unit: "",
                        amount: "",
                        paidOn: "",
                        periodStart: "",
                        periodEnd: "",
                      });
                    }}
                  >
                    Discard suggestion
                  </Button>
                </>
              )}
              {reading && (
                <p role="status" className="text-sm">
                  {reading}
                </p>
              )}
            </>
          )}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Employer verification reference"
            required
            maxLength={200}
            value={draft.reference}
            onChange={(e) => update({ reference: e.target.value })}
            hint="Use a case record reference, not a personal identifier."
          />
          <TextField
            label="Employer contact date"
            type="date"
            required
            value={draft.observedOn}
            onChange={(e) => update({ observedOn: e.target.value })}
          />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField
          label="Employer name"
          required={confirmed}
          optional={!confirmed}
          maxLength={200}
          value={draft.employerName}
          onChange={(e) => update({ employerName: e.target.value })}
        />
        <PickField
          label="Pay frequency"
          value={draft.payFrequency}
          onChange={(payFrequency) => update({ payFrequency })}
          options={wageFrequencies.map((value) => ({
            value,
            label: frequencyLabels[value],
          }))}
        />
      </div>
      <fieldset disabled={!!draft.suggestion}>
        <PickField
          label="Amount shown by this source"
          value={draft.unit}
          onChange={(unit) =>
            update({
              unit,
              amount: "",
              paidOn: "",
              periodStart: "",
              periodEnd: "",
            })
          }
          placeholder="No amount recorded from this source"
          options={[
            { value: "cents/payment", label: "Gross amount for one payment" },
            { value: "cents/month", label: "Gross monthly amount" },
          ]}
        />
      </fieldset>
      {draft.unit && (
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label={
              draft.unit === "cents/payment"
                ? "Reviewed gross payment ($)"
                : "Source gross monthly amount ($)"
            }
            required
            inputMode="decimal"
            value={draft.amount}
            onChange={(e) => update({ amount: e.target.value })}
          />
          {draft.unit === "cents/payment" && (
            <TextField
              label="Reviewed pay date"
              type="date"
              required
              value={draft.paidOn}
              onChange={(e) => update({ paidOn: e.target.value })}
            />
          )}
          <TextField
            label="Source period start"
            type="date"
            required={draft.unit === "cents/month"}
            optional={draft.unit !== "cents/month"}
            value={draft.periodStart}
            onChange={(e) => update({ periodStart: e.target.value })}
          />
          <TextField
            label="Source period end"
            type="date"
            required={draft.unit === "cents/month"}
            optional={draft.unit !== "cents/month"}
            value={draft.periodEnd}
            onChange={(e) => update({ periodEnd: e.target.value })}
          />
        </div>
      )}
    </>
  );
}
