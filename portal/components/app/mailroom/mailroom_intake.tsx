// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Staff forms for a single scanned item or a scan center manifest.
 * @module components/app/mailroom/mailroom_intake
 * @remarks Data handled: scan handoff metadata and transient file bytes.
 * Access: mailroom staff only; the upload API repeats authorization and scanning.
 */
import { useState } from "react";
import { api, errText } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Banner, Panel } from "@/components/app/bits";
import { FileField, PickField, TextField } from "@/components/app/form";
import {
  type Acknowledgment,
  dateTime,
  formText,
  pageText,
  readBase64,
  scanPath,
  toIso,
} from "./mailroom_types";

export function IntakeAcknowledgment({
  data,
  open,
}: {
  data: Acknowledgment;
  open: (id: string) => void;
}) {
  return (
    <section className="space-y-2" aria-label="Intake acknowledgment">
      <h3 className="font-semibold">Delivery {data.deliveryId}</h3>
      <p>{data.notice}</p>
      <ul className="list-disc pl-5">
        {data.files.map((f) => (
          <li key={f.name}>
            {f.name}:{" "}
            {f.original
              ? `accepted (${f.original.page_count} pages)`
              : (f.exception?.message ?? "awaiting scan")}
          </li>
        ))}
      </ul>
      <ul className="list-disc pl-5">
        {data.documents.map((d) => (
          <li key={d.id}>
            <Button type="button" variant="link" onClick={() => open(d.id)}>
              {d.key}
            </Button>{" "}
            {d.status === "accepted"
              ? "Accepted for internal review"
              : d.status === "rejected"
                ? "Scan rejected"
                : "Needs correction"}
            {d.problems.length > 0 && (
              <ul className="list-disc pl-5">
                {d.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {!!data.unassigned.length && (
        <p>
          Unassigned pages or superseded scan pages:{" "}
          {data.unassigned.map(pageText).join(", ")}.
        </p>
      )}
    </section>
  );
}

const handleFile = (inputs: FormData, field: string) => {
  const f = inputs.get(field);
  if (!(f instanceof File) || !f.size)
    throw new Error("Choose the required file.");
  return f;
};

export function MailroomIntake({
  done,
  open,
}: {
  done: () => void;
  open: (id: string) => void;
}) {
  const [bulk, setBulk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ack, setAck] = useState<Acknowledgment | null>(null);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState("agency");
  const [draft, setDraft] = useState(0);
  const [deliveryId, setDeliveryId] = useState<string>(() =>
    crypto.randomUUID(),
  );
  const send = async (inputs: FormData) => {
    setBusy(true);
    setError("");
    try {
      const get = (name: string) => formText(inputs, name);
      const files = new Map<string, File>();
      let manifest: { files: { name: string; scannedAt: string }[] };
      if (bulk) {
        const parsed: unknown = JSON.parse(
          await handleFile(inputs, "manifest").text(),
        );
        if (
          !parsed ||
          typeof parsed !== "object" ||
          !("files" in parsed) ||
          !Array.isArray(parsed.files) ||
          !parsed.files.every(
            (f: unknown) =>
              f &&
              typeof f === "object" &&
              "name" in f &&
              typeof f.name === "string" &&
              "scannedAt" in f &&
              typeof f.scannedAt === "string",
          )
        )
          throw new Error(
            "The manifest must list each PDF file name and scan time.",
          );
        manifest = parsed as typeof manifest;
        for (const f of inputs.getAll("scans")) {
          if (!(f instanceof File) || !f.size) continue;
          if (files.has(f.name))
            throw new Error(`The selected files repeat ${f.name}.`);
          files.set(f.name, f);
        }
        if (
          [...files.keys()].some(
            (name) => !manifest.files?.some((f) => f.name === name),
          )
        )
          throw new Error(
            "Every selected PDF must have an identical file name in the manifest.",
          );
      } else {
        const f = handleFile(inputs, "scan");
        const expectedPages = Number(get("pages"));
        const envelope = get("envelopePage");
        if (envelope && Number(envelope) !== expectedPages + 1)
          throw new Error(
            "For one file, the envelope image must be the last page, after the document pages.",
          );
        const spec = {
          deliveryId: get("deliveryId"),
          source: get("source"),
          receivingSite: get("site"),
          files: [{ name: "scan.pdf", scannedAt: toIso(get("scannedAt")) }],
          documents: [
            {
              key: "item-1",
              title: get("title"),
              expectedPages,
              pages: Array.from({ length: expectedPages }, (_, i) => ({
                file: "scan.pdf",
                page: i + 1,
              })),
              envelopePages: envelope
                ? [{ file: "scan.pdf", page: Number(envelope) }]
                : [],
              program: get("program"),
              kind: get("kind"),
              urgencySignal: get("signal"),
              caseReference: get("caseReference") || undefined,
              receipt: {
                kind: receipt,
                receivedAt: get("receivedAt")
                  ? toIso(get("receivedAt"))
                  : undefined,
                postmark: get("postmark") || undefined,
                evidence: get("receiptEvidence"),
                envelopePolicy: get("envelopePolicy") || undefined,
              },
            },
          ],
        };
        manifest = spec;
        files.set("scan.pdf", f);
      }
      const out = await api<Acknowledgment>(
        "POST",
        "/api/mailroom/batches",
        manifest,
      );
      setAck(out);
      const failures: string[] = [];
      for (const entry of manifest.files) {
        const f = files.get(entry.name);
        if (!f) continue;
        try {
          setAck(
            await api<Acknowledgment>(
              "PUT",
              scanPath(out.batchId, entry.name),
              {
                contentBase64: await readBase64(f),
                scannedAt: entry.scannedAt,
              },
            ),
          );
        } catch (e) {
          failures.push(`${entry.name}: ${errText(e)}`);
        }
      }
      setAck(
        await api<Acknowledgment>(
          "GET",
          `/api/mailroom/batches/${out.batchId}`,
        ),
      );
      if (failures.length) setError(failures.join(" "));
    } catch (e) {
      setError(errText(e));
    } finally {
      done();
      setBusy(false);
    }
  };
  return (
    <Panel title="Receive scanned mail">
      <p className="mb-3">
        Start after the agency or its authorized scan center has received and
        scanned the physical mail. Times on this form use this device’s time
        zone.
      </p>
      <div className="mb-3 flex gap-2">
        <Button
          aria-pressed={!bulk}
          variant={!bulk ? "default" : "outline"}
          onClick={() => setBulk(false)}
        >
          Single item
        </Button>
        <Button
          aria-pressed={bulk}
          variant={bulk ? "default" : "outline"}
          onClick={() => setBulk(true)}
        >
          Bulk manifest
        </Button>
      </div>
      <form
        key={draft}
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(new FormData(e.currentTarget));
        }}
      >
        {bulk ? (
          <>
            <p>
              Use the{" "}
              <a
                className="underline"
                href="/mailroom-manifest-example.json"
                download
              >
                example manifest
              </a>{" "}
              as a starting point. Select matching PDF files. You can retry with
              the same delivery ID and unchanged manifest.
            </p>
            <FileField
              label="Batch manifest (JSON)"
              name="manifest"
              accept=".json,application/json"
              required
            />
            <FileField
              label="Batch PDF files"
              name="scans"
              accept=".pdf,application/pdf"
              multiple
            />
          </>
        ) : (
          <>
            <TextField
              label="Delivery ID"
              name="deliveryId"
              value={deliveryId}
              onChange={(e) => setDeliveryId(e.target.value)}
              required
            />
            <TextField
              label="Sender or authorized source"
              name="source"
              required
              maxLength={160}
            />
            <TextField
              label="Receiving site"
              name="site"
              required
              maxLength={160}
            />
            <TextField
              label="Document title"
              name="title"
              required
              maxLength={160}
            />
            <PickField
              label="Receipt evidence type"
              name="receipt"
              placeholder={null}
              value={receipt}
              onChange={setReceipt}
              options={[
                { value: "agency", label: "Observed agency receipt" },
                { value: "carrier", label: "Carrier event only" },
                { value: "unknown", label: "Unknown" },
              ]}
            />
            <TextField
              label="Source receipt event time"
              name="receivedAt"
              type="datetime-local"
              required={receipt !== "unknown"}
            />
            <TextField
              label="Receipt evidence or reference"
              name="receiptEvidence"
              required
              minLength={5}
              maxLength={500}
            />
            <TextField
              label="Postmark date, if available"
              name="postmark"
              type="date"
              optional
            />
            <TextField
              label="Policy requiring the envelope image, if applicable"
              name="envelopePolicy"
              optional
              maxLength={500}
            />
            <TextField
              label="Scan time"
              name="scannedAt"
              type="datetime-local"
              required
            />
            <TextField
              label="Expected document pages"
              name="pages"
              type="number"
              required
              min={1}
              max={500}
              defaultValue={1}
            />
            <TextField
              label="Envelope image page, if any"
              name="envelopePage"
              type="number"
              optional
              min={2}
              max={500}
            />
            <PickField
              label="Reported program"
              name="program"
              placeholder={null}
              defaultValue="unknown"
              options={[
                { value: "unknown", label: "Unknown" },
                { value: "SNAP", label: "SNAP" },
                { value: "Medicaid", label: "Medicaid" },
                { value: "other", label: "Other" },
              ]}
            />
            <PickField
              label="Reported document type"
              name="kind"
              placeholder={null}
              defaultValue="unknown"
              options={[
                { value: "unknown", label: "Unknown" },
                { value: "application", label: "Application" },
                { value: "other", label: "Other" },
              ]}
            />
            <PickField
              label="Reported urgency evidence"
              name="signal"
              placeholder={null}
              defaultValue="unreadable"
              options={[
                { value: "unreadable", label: "Missing or unreadable" },
                { value: "possible", label: "Possibly time-sensitive" },
                { value: "none", label: "No signal reported" },
              ]}
            />
            <TextField
              label="Suggested case or review number"
              name="caseReference"
              optional
              maxLength={160}
            />
            <FileField
              label="Scan PDF"
              name="scan"
              accept=".pdf,application/pdf"
              required
            />
          </>
        )}
        <Button disabled={busy} type="submit">
          {busy ? "Receiving scans…" : "Receive scans"}
        </Button>
        {ack && !bulk && (
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setDeliveryId(crypto.randomUUID());
              setDraft((previous) => previous + 1);
              setReceipt("agency");
              setAck(null);
              setError("");
            }}
          >
            Start a new delivery
          </Button>
        )}
      </form>
      {error && (
        <div role="alert" className="mt-3">
          <Banner tone="bad">{error}</Banner>
        </div>
      )}
      {ack && (
        <div className="mt-4" aria-live="polite">
          <p>Software intake: {dateTime(ack.intakeAt)}</p>
          <IntakeAcknowledgment data={ack} open={open} />
        </div>
      )}
    </Panel>
  );
}
