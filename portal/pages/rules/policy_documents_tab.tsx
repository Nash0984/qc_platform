// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Register policy documents and review applicability within the policy workspace.
 * @module pages/rules/policy_documents_tab
 * @remarks
 * Data handled: agency policy-document metadata, source links and human review notes; no household data.
 * Access: registration is shown to param:propose users; the server determines who may review each document.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, fmtD, has, hasAny } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RuleChangeRow } from "./rule_display";

type DocumentStatus = "pending_review" | "applies" | "not_applicable";
type DocumentType =
  | "action_transmittal"
  | "information_memo"
  | "fna_memo"
  | "qc_policy_memo"
  | "regulation"
  | "handbook"
  | "other";

interface PolicyDocument {
  id: string;
  docType: DocumentType;
  identifier: string;
  title: string;
  issuer: string;
  program: string;
  url: string;
  sha256: string;
  effectiveOn: string | null;
  status: DocumentStatus;
  registeredBy: string | null;
  registeredAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  linkedChanges: unknown;
  reviewable: boolean;
}

const TYPE_LABELS: Record<DocumentType, string> = {
  action_transmittal: "Action transmittal",
  information_memo: "Information memo",
  fna_memo: "FNA memo",
  qc_policy_memo: "QC policy memo",
  regulation: "Regulation",
  handbook: "Handbook",
  other: "Other",
};

const STATUS_LABELS: Record<DocumentStatus, string> = {
  pending_review: "Waiting for review",
  applies: "Applies",
  not_applicable: "Does not apply",
};

const emptyRegistration = {
  docType: "" as DocumentType | "",
  identifier: "",
  title: "",
  issuer: "",
  program: "",
  url: "",
  sha256: "",
  effectiveOn: "",
};

const linkedIds = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];

/** A registered document stays evidence for human review; it cannot change a rule on its own. */
export function PolicyDocumentsTab() {
  const [status, setStatus] = useState("pending_review");
  const [showRegister, setShowRegister] = useState(false);
  const [registration, setRegistration] = useState(emptyRegistration);
  const [reviewing, setReviewing] = useState<PolicyDocument | null>(null);
  const [applies, setApplies] = useState(true);
  const [note, setNote] = useState("");
  const [selectedChanges, setSelectedChanges] = useState<string[]>([]);
  const stepUp = useStepUp();
  const documents = useApi<PolicyDocument[]>(
    `/api/policy-documents${status === "all" ? "" : `?status=${status}`}`,
  );
  const changes = useApi<RuleChangeRow[]>(
    hasAny("config:read", "param:propose") ? "/api/rule-changes" : null,
  );
  const registrationCheck = useCheck([
    ["type", !!registration.docType, "Choose a document type"],
    [
      "identifier",
      registration.identifier.trim().length >= 2,
      "Enter the document identifier",
    ],
    [
      "title",
      registration.title.trim().length >= 3,
      "Enter the document title",
    ],
    [
      "issuer",
      registration.issuer.trim().length >= 2,
      "Enter the issuing organization",
    ],
    ["program", !!registration.program.trim(), "Enter the program"],
    ["url", isHttpsUrl(registration.url), "Enter a plain HTTPS source link"],
    [
      "sha256",
      /^sha256:[0-9a-f]{64}$/i.test(registration.sha256.trim()),
      "Enter sha256: followed by 64 hexadecimal characters",
    ],
  ]);
  const reviewCheck = useCheck([
    [
      "note",
      note.trim().length >= 5,
      "Explain why the document does or does not apply",
    ],
  ]);

  const register = async () => {
    if (!registration.docType) return;
    const { effectiveOn, ...registrationFields } = registration;
    try {
      await api("POST", "/api/policy-documents", {
        ...registrationFields,
        identifier: registration.identifier.trim(),
        title: registration.title.trim(),
        issuer: registration.issuer.trim(),
        program: registration.program.trim(),
        url: registration.url.trim(),
        sha256: registration.sha256.trim(),
        ...(effectiveOn ? { effectiveOn } : {}),
      });
      toast.success("Policy document registered for review");
      setRegistration(emptyRegistration);
      registrationCheck.reset();
      void documents.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const closeReview = () => {
    setReviewing(null);
    setApplies(true);
    setNote("");
    setSelectedChanges([]);
    reviewCheck.reset();
  };

  const submitReview = async () => {
    if (!reviewing) return;
    try {
      await stepUp(() =>
        api("POST", `/api/policy-documents/${reviewing.id}/review`, {
          applies,
          note: note.trim(),
          ...(applies && selectedChanges.length
            ? { linkedChanges: selectedChanges }
            : {}),
        }),
      );
      toast.success("Applicability decision recorded");
      closeReview();
      void documents.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (documents.loading) return <Loading />;
  if (documents.error)
    return (
      <ErrorBox
        e={documents.error}
        what="section"
        retry={() => void documents.reload()}
      />
    );
  const rows = documents.data ?? [];

  return (
    <>
      {has("param:propose") && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Registered policy documents are reviewed for applicability before
            any rule changes are proposed.
          </p>
          <Button
            type="button"
            variant={showRegister ? "outline" : "default"}
            onClick={() => setShowRegister((v) => !v)}
          >
            {showRegister ? "Close registration form" : "Register a document"}
          </Button>
        </div>
      )}
      {has("param:propose") && showRegister && (
        <Panel
          title="Register a policy document"
          hint="Record an official notice or memo for a separate human applicability review. Registration does not change a rule."
          className="mb-4"
        >
          <Form
            check={registrationCheck}
            onSubmit={registrationCheck.submit(register)}
          >
            <PickField
              label="Document type"
              id={registrationCheck.id("type")}
              error={registrationCheck.err("type")}
              value={registration.docType}
              onChange={(docType) =>
                setRegistration({
                  ...registration,
                  docType: docType as DocumentType,
                })
              }
              options={Object.entries(TYPE_LABELS).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            <TextField
              label="Document identifier"
              id={registrationCheck.id("identifier")}
              error={registrationCheck.err("identifier")}
              value={registration.identifier}
              onChange={(e) =>
                setRegistration({ ...registration, identifier: e.target.value })
              }
            />
            <TextField
              label="Title"
              id={registrationCheck.id("title")}
              error={registrationCheck.err("title")}
              value={registration.title}
              onChange={(e) =>
                setRegistration({ ...registration, title: e.target.value })
              }
            />
            <TextField
              label="Issuing organization"
              id={registrationCheck.id("issuer")}
              error={registrationCheck.err("issuer")}
              value={registration.issuer}
              onChange={(e) =>
                setRegistration({ ...registration, issuer: e.target.value })
              }
            />
            <TextField
              label="Program"
              id={registrationCheck.id("program")}
              error={registrationCheck.err("program")}
              value={registration.program}
              onChange={(e) =>
                setRegistration({ ...registration, program: e.target.value })
              }
            />
            <TextField
              label="Official source link"
              type="url"
              id={registrationCheck.id("url")}
              error={registrationCheck.err("url")}
              hint="Use an HTTPS link without a username or password."
              value={registration.url}
              onChange={(e) =>
                setRegistration({ ...registration, url: e.target.value })
              }
            />
            <TextField
              label="SHA-256 source fingerprint"
              id={registrationCheck.id("sha256")}
              error={registrationCheck.err("sha256")}
              hint="Enter sha256: followed by the 64-character hexadecimal fingerprint."
              value={registration.sha256}
              onChange={(e) =>
                setRegistration({ ...registration, sha256: e.target.value })
              }
            />
            <TextField
              label="Effective date"
              type="date"
              optional
              value={registration.effectiveOn}
              onChange={(e) =>
                setRegistration({
                  ...registration,
                  effectiveOn: e.target.value,
                })
              }
            />
            <Actions>
              <Button type="submit" disabled={registrationCheck.busy}>
                Register for review
              </Button>
            </Actions>
          </Form>
        </Panel>
      )}

      <Panel title="Registered policy documents" className="mb-4">
        <PickField
          label="Show documents"
          value={status}
          onChange={setStatus}
          options={[
            { value: "pending_review", label: "Waiting for review" },
            { value: "applies", label: "Applies" },
            { value: "not_applicable", label: "Does not apply" },
            { value: "all", label: "All statuses" },
          ]}
        />
        {!rows.length ? (
          <Empty>
            No policy documents match this status. Registered documents remain
            subject to human review before any rule change.
          </Empty>
        ) : (
          <ul className="mt-4 divide-y">
            {rows.map((document) => (
              <li key={document.id} className="space-y-2 py-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <h3 className="m-0 font-semibold">{document.title}</h3>
                  <span className="rounded border px-2 py-0.5 text-xs">
                    {STATUS_LABELS[document.status]}
                  </span>
                </div>
                <p className="m-0 text-sm">
                  {document.identifier} · {TYPE_LABELS[document.docType]} ·{" "}
                  {document.issuer} · {document.program}
                  {document.effectiveOn
                    ? ` · effective ${fmtD(document.effectiveOn)}`
                    : ""}
                </p>
                <p className="m-0 text-sm text-muted-foreground">
                  Registered by {document.registeredBy ?? "unknown"} on{" "}
                  {fmtD(document.registeredAt)}
                  {document.reviewedBy && document.reviewedAt
                    ? ` · reviewed by ${document.reviewedBy} on ${fmtD(document.reviewedAt)}`
                    : ""}
                </p>
                <a
                  className="inline-block min-h-11 py-2 underline"
                  href={document.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open official source
                </a>
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-sm">
                    Source fingerprint and review record
                  </summary>
                  <p className="break-all text-xs">
                    SHA-256: {document.sha256}
                  </p>
                  {document.reviewNote && (
                    <p className="whitespace-pre-wrap text-sm">
                      Review note: {document.reviewNote}
                    </p>
                  )}
                </details>
                {linkedIds(document.linkedChanges).length > 0 && (
                  <div>
                    <p className="mb-1 text-sm font-medium">
                      Linked rule changes
                    </p>
                    <ul className="list-disc pl-5">
                      {linkedIds(document.linkedChanges).map((id) => (
                        <li key={id}>
                          <a
                            className="underline"
                            href={`#/rules?tab=changes&change=${encodeURIComponent(id)}`}
                          >
                            Open rule changes · {id}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {document.status === "pending_review" &&
                  (document.reviewable ? (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setReviewing(document);
                        setNote("");
                        setSelectedChanges([]);
                        setApplies(true);
                      }}
                    >
                      Review applicability
                    </Button>
                  ) : (
                    <p className="m-0 text-sm text-muted-foreground">
                      A designated reviewer who did not register this document
                      must decide whether it applies.
                    </p>
                  ))}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog
        open={!!reviewing}
        onOpenChange={(open) => !open && closeReview()}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review policy-document applicability</DialogTitle>
            <DialogDescription>
              Record whether this document applies to the agency. This decision
              does not approve or change a rule.
            </DialogDescription>
          </DialogHeader>
          {reviewing && (
            <Form
              check={reviewCheck}
              onSubmit={reviewCheck.submit(submitReview)}
            >
              <p className="text-sm">
                <strong>{reviewing.identifier}</strong> · {reviewing.title}
              </p>
              <PickField
                label="Applicability decision"
                value={applies ? "applies" : "not_applicable"}
                onChange={(value) => {
                  const next = value === "applies";
                  setApplies(next);
                  if (!next) setSelectedChanges([]);
                }}
                options={[
                  { value: "applies", label: "This document applies" },
                  {
                    value: "not_applicable",
                    label: "This document does not apply",
                  },
                ]}
              />
              <AreaField
                label="Reason for this decision"
                id={reviewCheck.id("note")}
                error={reviewCheck.err("note")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={4}
              />
              {applies && (
                <fieldset className="grid gap-2">
                  <legend className="font-semibold">
                    Link proposed rule changes, if applicable
                  </legend>
                  {changes.loading ? (
                    <Loading />
                  ) : changes.error ? (
                    <ErrorBox e={changes.error} what="section" />
                  ) : (changes.data ?? []).filter(
                      (change) => change.status === "proposed",
                    ).length ? (
                    (changes.data ?? [])
                      .filter((change) => change.status === "proposed")
                      .map((change) => (
                        <CheckRow
                          key={change.id}
                          label={`${change.title} · ${change.id}`}
                          checked={selectedChanges.includes(change.id)}
                          onChange={(checked) =>
                            setSelectedChanges((current) =>
                              checked
                                ? [...current, change.id]
                                : current.filter((id) => id !== change.id),
                            )
                          }
                        />
                      ))
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No proposed rule changes are available to link.
                    </p>
                  )}
                </fieldset>
              )}
              <Actions>
                <Button type="submit" disabled={reviewCheck.busy}>
                  Record decision
                </Button>
                <Button type="button" variant="outline" onClick={closeReview}>
                  Close without saving
                </Button>
              </Actions>
            </Form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}
