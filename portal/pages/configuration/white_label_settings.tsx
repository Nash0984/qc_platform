// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets an agency administrator set the agency name, product name, letter return address, brand color, legal footer, help phone and email and language access notice, turn optional modules on or off, and retry stuck document scans.
 * @module pages/configuration/white_label_settings
 * @remarks
 * Data handled: Agency contact details (return address, help phone, help email) and the agency name. These are agency data, not client data. The scan list shows document ids and scan status only, not client names.
 * Access: config:admin, checked by the server on every read and write, including scan retry. The configuration page shows this section only to people who hold it.
 */
import { useState, type FormEvent } from "react";
import { Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, errText } from "@/lib/api";
import { S } from "@/lib/api";
import { applyAgencyAccent } from "@/design-systems/apply";
import { useApi } from "@/lib/hooks";
import {
  OPTIONAL_PRODUCT_MODULES,
  TENANT_BRAND_FIELDS,
  type OptionalProductModule,
  type TenantBrandField,
} from "../../../shared/white_label.js";

const PATH = "/api/config/white-label";
const FIELD_LABELS: Record<TenantBrandField, string> = {
  agency: "Agency name",
  product: "Product name",
  returnAddress: "Letter return address",
  accent: "Brand color",
  legalFooter: "Legal footer",
  helpPhone: "Help phone",
  helpEmail: "Help email",
  languageAccessNotice: "Language access notice",
};

interface BrandingState {
  profile: {
    id: string;
    dataBoundary: "shared_database" | "agency_dedicated";
    status: "declared_not_independently_verified";
  } | null;
  allowedFields: TenantBrandField[];
  allowedAccents: string[];
  effective: Record<TenantBrandField, string | null>;
  sources: Record<TenantBrandField, "agency" | "deployment">;
  savedOverrides: Record<TenantBrandField, string | null>;
  installedDesignSystems: string[];
  updatedAt: string | null;
}

interface ModuleState {
  id: OptionalProductModule;
  label: string;
  description: string;
  available: boolean;
  enabled: boolean;
  editable: boolean;
  source: "agency" | "deployment";
  compatibility: "compatible" | "unavailable" | "deployment_disallows";
  savedOverride: boolean | null;
}

interface WhiteLabelState {
  branding: BrandingState;
  modules: ModuleState[];
}

interface ScanJob {
  id: string;
  documentId: string;
  version: number;
  provider: string;
  status: "pending" | "clean" | "infected" | "failed";
  attempts: number;
  lastError: string | null;
  submittedAt: string;
  nextAttemptAt: string;
}

type ModuleChoice = "inherit" | "enabled" | "disabled";

/** First value that is not empty, so a blank draft falls back to the saved value. */
function firstText(...values: (string | null | undefined)[]) {
  return values.find((value) => value) ?? undefined;
}

function initialBrandDraft(
  brand: BrandingState,
): Record<TenantBrandField, string> {
  return Object.fromEntries(
    TENANT_BRAND_FIELDS.map((field) => [
      field,
      brand.savedOverrides[field] ?? "",
    ]),
  ) as Record<TenantBrandField, string>;
}

function initialModuleDraft(
  modules: ModuleState[],
): Record<OptionalProductModule, ModuleChoice> {
  return Object.fromEntries(
    OPTIONAL_PRODUCT_MODULES.map(({ id }) => {
      const saved = modules.find((module) => module.id === id)?.savedOverride;
      return [
        id,
        saved === null || saved === undefined
          ? "inherit"
          : saved
            ? "enabled"
            : "disabled",
      ];
    }),
  ) as Record<OptionalProductModule, ModuleChoice>;
}

export function WhiteLabelSettings() {
  const state = useApi<WhiteLabelState>(PATH);
  const scanQueue = useApi<ScanJob[]>("/api/document-scans");
  const [brandDraft, setBrandDraft] = useState<Record<
    TenantBrandField,
    string
  > | null>(null);
  const [moduleDraft, setModuleDraft] = useState<Record<
    OptionalProductModule,
    ModuleChoice
  > | null>(null);
  const [busy, setBusy] = useState<"branding" | "modules" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [retryingScan, setRetryingScan] = useState<string | null>(null);
  const [scanError, setScanError] = useState("");
  const [scanMessage, setScanMessage] = useState("");
  const data = state.data;

  // Reset both drafts whenever a new copy of the saved settings arrives.
  const [syncedData, setSyncedData] = useState<WhiteLabelState | null>(null);
  if (data && data !== syncedData) {
    setSyncedData(data);
    setBrandDraft(initialBrandDraft(data.branding));
    setModuleDraft(initialModuleDraft(data.modules));
  }

  if (state.loading) return <p role="status">Loading white-label settings…</p>;
  if (state.error || !data || !brandDraft || !moduleDraft)
    return (
      <Panel title="Agency identity and services">
        <p role="alert">White-label settings could not be loaded.</p>
        <Button
          type="button"
          variant="outline"
          onClick={() => void state.reload()}
        >
          Try again
        </Button>
      </Panel>
    );

  const allowed = new Set(data.branding.allowedFields);
  const modulesById = new Map(
    data.modules.map((module) => [module.id, module]),
  );
  const changedModules = OPTIONAL_PRODUCT_MODULES.filter(({ id }) => {
    const before = modulesById.get(id)?.savedOverride ?? null;
    const after =
      moduleDraft[id] === "inherit" ? null : moduleDraft[id] === "enabled";
    return before !== after;
  });
  const legalFooter = firstText(
    brandDraft.legalFooter,
    data.branding.effective.legalFooter,
  );
  const returnAddress = firstText(
    brandDraft.returnAddress,
    data.branding.effective.returnAddress,
  );

  const saveBranding = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("branding");
    setError("");
    setMessage("");
    try {
      const payload = Object.fromEntries(
        TENANT_BRAND_FIELDS.map((field) => [
          field,
          allowed.has(field) && brandDraft[field].trim()
            ? brandDraft[field].trim()
            : null,
        ]),
      );
      const branding = await api<BrandingState>(
        "PUT",
        `${PATH}/branding`,
        payload,
      );
      applyAgencyAccent(branding.effective.accent);
      if (S.pub) {
        const currentBrand = S.pub.brand;
        currentBrand.agency = branding.effective.agency ?? currentBrand.agency;
        currentBrand.product =
          branding.effective.product ?? currentBrand.product;
        currentBrand.accent = branding.effective.accent ?? currentBrand.accent;
        for (const field of [
          "legalFooter",
          "helpPhone",
          "helpEmail",
          "languageAccessNotice",
        ] as const) {
          const value = branding.effective[field];
          if (value === null) delete currentBrand[field];
          else currentBrand[field] = value;
        }
        window.dispatchEvent(new Event("qc:public-config-updated"));
      }
      state.setData({ ...data, branding });
      setMessage("Agency identity saved.");
    } catch (saveError) {
      setError(errText(saveError));
    } finally {
      setBusy(null);
    }
  };

  const saveModules = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("modules");
    setError("");
    setMessage("");
    try {
      const modules = changedModules.map(({ id }) => ({
        id,
        enabled:
          moduleDraft[id] === "inherit" ? null : moduleDraft[id] === "enabled",
      }));
      const savedModules = await api<ModuleState[]>("PUT", `${PATH}/modules`, {
        modules,
      });
      state.setData({ ...data, modules: savedModules });
      setMessage("Optional service settings saved.");
    } catch (saveError) {
      setError(errText(saveError));
    } finally {
      setBusy(null);
    }
  };

  const retryScan = async (jobId: string) => {
    setRetryingScan(jobId);
    setScanError("");
    setScanMessage("");
    try {
      await api("POST", `/api/document-scans/${jobId}/retry`, {});
      setScanMessage("Scan retry queued.");
      await scanQueue.reload();
    } catch (retryError) {
      setScanError(errText(retryError));
    } finally {
      setRetryingScan(null);
    }
  };

  return (
    <Panel
      title="Agency identity and services"
      hint="Branding and optional services are separate from jurisdiction rules, staff permissions, and required review work."
      className="mb-4"
    >
      <div className="mb-5 rounded-md border border-border bg-muted p-4">
        <h3 className="font-semibold">Deployment profile</h3>
        {data.branding.profile ? (
          <>
            <p className="mt-1">
              {data.branding.profile.id} ·{" "}
              {data.branding.profile.dataBoundary === "shared_database"
                ? "Shared database"
                : "Agency-dedicated database"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Declared configuration only. The infrastructure and provider
              connections have not been independently verified.
            </p>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            No deployment profile has been declared. Agency-level customization
            is disabled until the operator defines one.
          </p>
        )}
      </div>

      <section
        className="mb-5 max-w-3xl rounded-md border-2 bg-background p-4"
        aria-label="Agency identity preview"
        data-testid="agency-identity-preview"
        style={{
          borderColor: firstText(
            brandDraft.accent,
            data.branding.effective.accent,
          ),
        }}
      >
        <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Preview
        </p>
        <h3
          className="mt-2 text-xl font-semibold"
          style={{
            color: firstText(brandDraft.accent, data.branding.effective.accent),
          }}
        >
          {firstText(brandDraft.product, data.branding.effective.product) ??
            "Product name"}
        </h3>
        <p>
          {firstText(brandDraft.agency, data.branding.effective.agency) ??
            "Agency name"}
        </p>
        {legalFooter && (
          <p className="mt-3 border-t border-border pt-2 text-sm text-muted-foreground">
            {legalFooter}
          </p>
        )}
        {returnAddress && (
          <p className="mt-3 whitespace-pre-line border-t border-border pt-2 text-sm">
            {returnAddress}
          </p>
        )}
      </section>

      <form
        className="grid max-w-3xl gap-4"
        onSubmit={(event) => void saveBranding(event)}
      >
        <div>
          <h3 className="font-semibold">Agency identity</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Blank fields inherit the deployment value. Only approved text and
            bundled design choices can be changed here; there are no fields for
            provider addresses, credentials, or policy rules.
          </p>
        </div>
        {TENANT_BRAND_FIELDS.map((field) => {
          const canEdit = allowed.has(field);
          const labelId = `white-label-${field}`;
          const effective = data.branding.effective[field] ?? "";
          return (
            <div key={field} className="grid gap-1">
              <Label htmlFor={labelId} className="font-semibold">
                {FIELD_LABELS[field]}
              </Label>
              {field === "accent" ? (
                <Select
                  value={brandDraft[field]}
                  disabled={!canEdit || busy !== null}
                  onValueChange={(value) =>
                    setBrandDraft({
                      ...brandDraft,
                      [field]: value,
                    })
                  }
                >
                  <SelectTrigger id={labelId} className="mt-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Use deployment color</SelectItem>
                    {data.branding.allowedAccents.map((color) => (
                      <SelectItem key={color} value={color}>
                        {color}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : field === "legalFooter" ||
                field === "returnAddress" ||
                field === "languageAccessNotice" ? (
                <Textarea
                  id={labelId}
                  rows={field === "returnAddress" ? 4 : 3}
                  maxLength={field === "legalFooter" ? 600 : 300}
                  value={brandDraft[field]}
                  disabled={!canEdit || busy !== null}
                  onChange={(event) =>
                    setBrandDraft({
                      ...brandDraft,
                      [field]: event.currentTarget.value,
                    })
                  }
                />
              ) : (
                <Input
                  id={labelId}
                  type={field === "helpEmail" ? "email" : "text"}
                  maxLength={
                    field === "agency"
                      ? 120
                      : field === "product"
                        ? 80
                        : field === "helpPhone"
                          ? 40
                          : 200
                  }
                  value={brandDraft[field]}
                  disabled={!canEdit || busy !== null}
                  onChange={(event) =>
                    setBrandDraft({
                      ...brandDraft,
                      [field]: event.currentTarget.value,
                    })
                  }
                />
              )}
              <p className="text-sm text-muted-foreground">
                Current value: {effective || "not set"} · Source:{" "}
                {data.branding.sources[field] === "agency"
                  ? "Agency setting"
                  : "Deployment"}
                {!canEdit && data.branding.savedOverrides[field] !== null
                  ? " · Saved value is blocked by the deployment profile"
                  : ""}
              </p>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={busy !== null || !data.branding.allowedFields.length}
          >
            {busy === "branding" ? "Saving…" : "Save agency identity"}
          </Button>
          {message && (
            <p role="status" aria-live="polite">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
      </form>

      <div className="my-6 border-t border-border" />
      <form
        className="grid max-w-3xl gap-4"
        onSubmit={(event) => void saveModules(event)}
      >
        <div>
          <h3 className="font-semibold">Optional services</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Only services allowed by the deployment profile can be changed. Core
            review, notices, audit records, and policy rules are not optional
            modules.
          </p>
        </div>
        {OPTIONAL_PRODUCT_MODULES.map(({ id, label, description }) => {
          const module = modulesById.get(id)!;
          const choice = moduleDraft[id];
          const displayEnabled =
            choice === "inherit" ? module.enabled : choice === "enabled";
          return (
            <div
              key={id}
              className="grid gap-2 rounded-md border border-border p-4 sm:grid-cols-[1fr_auto]"
            >
              <div>
                <h4 className="font-semibold">{label}</h4>
                <p className="text-sm">{description}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {module.compatibility === "unavailable"
                    ? "Unavailable: required deployment service configuration is missing."
                    : module.compatibility === "deployment_disallows"
                      ? "Not enabled for this deployment."
                      : `Currently ${module.enabled ? "enabled" : "disabled"} · Source: ${module.source === "agency" ? "Agency setting" : "Deployment"}`}
                </p>
              </div>
              <div className="grid min-w-48 gap-1">
                <Label
                  htmlFor={`white-label-module-${id}`}
                  className="font-semibold"
                >
                  Service status
                </Label>
                <Select
                  value={choice}
                  disabled={
                    busy !== null ||
                    (!module.available && module.savedOverride === null) ||
                    (!module.editable && module.savedOverride === null)
                  }
                  onValueChange={(value) =>
                    setModuleDraft({
                      ...moduleDraft,
                      [id]: value as ModuleChoice,
                    })
                  }
                >
                  <SelectTrigger
                    id={`white-label-module-${id}`}
                    className="mt-0"
                    aria-label={`${label} service status`}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inherit">
                      Use deployment setting ({displayEnabled ? "on" : "off"})
                    </SelectItem>
                    {module.editable && (
                      <>
                        <SelectItem value="enabled">
                          Enabled for this agency
                        </SelectItem>
                        <SelectItem value="disabled">
                          Disabled for this agency
                        </SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={busy !== null || changedModules.length === 0}
          >
            {busy === "modules" ? "Saving…" : "Save service settings"}
          </Button>
          {message && (
            <p role="status" aria-live="polite">
              {message}
            </p>
          )}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </div>
      </form>
      <div className="my-6 border-t border-border" />
      <section aria-labelledby="scan-recovery-heading" className="grid gap-3">
        <div>
          <h3 id="scan-recovery-heading" className="font-semibold">
            Document scan recovery
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Files without a recorded clean result stay blocked from download,
            evidence review, and policy processing. Retrying does not approve or
            change a case decision.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => void scanQueue.reload()}
            disabled={retryingScan !== null}
          >
            Refresh scan status
          </Button>
          {scanMessage && <p role="status">{scanMessage}</p>}
          {scanError && <p role="alert">{scanError}</p>}
        </div>
        {scanQueue.loading ? (
          <p role="status">Loading scan jobs…</p>
        ) : scanQueue.error || !scanQueue.data ? (
          <p role="alert">Scan recovery status could not be loaded.</p>
        ) : scanQueue.data.length === 0 ? (
          <p>No document scan jobs are recorded.</p>
        ) : (
          <ul className="grid gap-2">
            {scanQueue.data.map((job) => (
              <li
                key={job.id}
                className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-[1fr_auto]"
              >
                <div>
                  <p className="font-semibold">
                    {job.status === "clean"
                      ? "Clean result recorded"
                      : job.status === "infected"
                        ? "File blocked by scanner"
                        : job.status === "failed"
                          ? "Scan could not be completed"
                          : "Waiting for scan result"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Document {job.documentId}, version {job.version} ·{" "}
                    {job.provider} · {job.attempts} attempts
                    {job.lastError ? ` · ${job.lastError}` : ""}
                  </p>
                  {job.status === "infected" && (
                    <p className="text-sm">
                      Do not retry this file. Request a new copy from the
                      sender.
                    </p>
                  )}
                  {job.status === "failed" && (
                    <p className="text-sm">
                      The stored file failed its integrity check. Keep it
                      blocked and upload a new copy.
                    </p>
                  )}
                </div>
                {job.status === "pending" && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={retryingScan !== null}
                    onClick={() => void retryScan(job.id)}
                  >
                    {retryingScan === job.id ? "Retrying…" : "Retry scan"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </Panel>
  );
}
