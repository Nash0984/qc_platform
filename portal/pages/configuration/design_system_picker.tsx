// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets an agency administrator preview the installed designs and save the one the staff app uses.
 * @module pages/configuration/design_system_picker
 * @remarks
 * Data handled: none. It handles only the design choice.
 * Access: config:admin, checked by the server on save. The configuration page shows this section only to people who hold it.
 */
import { useEffect, useState, type FormEvent } from "react";
import { Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getDesignSystemPreview,
  prepareDesignSystem,
  previewDesignSystem,
  setSavedDesignSystem,
} from "@/design-systems/apply";
import { api, errText } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import {
  DESIGN_SYSTEMS,
  DESIGN_SYSTEMS_PATH,
  isDesignSystemId,
  type DesignSystemId,
  type DesignSystemSelection,
} from "../../../shared/design_systems.js";

export function DesignSystemPicker() {
  const selection = useApi<DesignSystemSelection>(DESIGN_SYSTEMS_PATH);
  const [preview, setPreview] = useState<DesignSystemId | null>(
    getDesignSystemPreview,
  );
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<DesignSystemId | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const current = selection.data;
  const active = current?.active;
  const chosen = preview ?? active;
  const previewing = !!chosen && chosen !== active;
  const installed = current?.installed ?? ["qc-standard"];
  const installedSystems = DESIGN_SYSTEMS.filter((system) =>
    installed.includes(system.id),
  );
  const selectedSystem = installedSystems.find(
    (system) => system.id === chosen,
  );
  const savedSystem = DESIGN_SYSTEMS.find((system) => system.id === active);

  useEffect(() => {
    let current = true;
    if (chosen) {
      void prepareDesignSystem(chosen)
        .then(() => {
          if (!current) return;
          if (previewing) previewDesignSystem(chosen);
          else setSavedDesignSystem(chosen);
          setLoaded(chosen);
        })
        .catch(() => {
          if (current)
            setError(
              "The design could not be loaded. Choose another design or reload the page.",
            );
        });
    }
    return () => {
      current = false;
    };
  }, [chosen, previewing]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chosen) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const savedSelection = await api<DesignSystemSelection>(
        "PUT",
        DESIGN_SYSTEMS_PATH,
        { id: chosen },
      );
      setSavedDesignSystem(savedSelection.active);
      selection.setData(savedSelection);
      setPreview(null);
      setMessage("Design saved for this agency.");
    } catch (error) {
      setError(errText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Design system" className="mb-4">
      <p className="mb-4 max-w-prose">
        Preview the actual application styles here. Saving applies the selected
        package for this agency’s staff workspace, living policy manual, policy
        chat, sign-in, and public benefits glossary. It does not change case
        data, policy rules, or access.
      </p>
      <p className="mb-4 max-w-prose text-sm">
        Only designs bundled in this application and allowed by the deployment
        profile can be selected. Each option lists its license basis and the
        screens checked in this app; uninstalled designs cannot be selected by
        entering an external package or address.
      </p>
      {selection.loading && <p role="status">Loading the agency’s design…</p>}
      {selection.error && (
        <>
          <p role="alert">The agency’s design setting could not be loaded.</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void selection.reload()}
          >
            Try again
          </Button>
        </>
      )}
      {current && chosen && (
        <form
          className="grid max-w-prose gap-3"
          onSubmit={(event) => void save(event)}
        >
          {current.unavailable && (
            <p role="alert">
              The previously selected design is not installed. The app is using
              QC Standard until you save an installed design.
            </p>
          )}
          <div
            className="rounded-md border border-border bg-muted px-3 py-3"
            data-testid="design-preview-status"
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            <p className="font-semibold">
              {previewing
                ? `Live preview: ${selectedSystem?.name}`
                : `Saved for this agency: ${savedSystem?.name ?? "QC Standard"}`}
            </p>
            <p className="mt-1 text-sm">
              {previewing
                ? `Visit other staff pages in this tab to inspect the same design there. Public and sign-in pages keep the saved design. ${savedSystem?.name ?? "QC Standard"} remains saved until you select Save for this agency.`
                : "Choose another package to preview the actual staff screens before saving."}
            </p>
          </div>
          <Label htmlFor="agency-design-system" className="font-semibold">
            Agency design system
          </Label>
          <Select
            value={chosen}
            disabled={busy}
            onValueChange={(id) => {
              if (isDesignSystemId(id)) {
                setPreview(id);
                previewDesignSystem(id);
              }
              setError("");
              setMessage("");
            }}
          >
            <SelectTrigger
              id="agency-design-system"
              aria-describedby="agency-design-summary"
              className="mt-0"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {installedSystems.map((system) => (
                <SelectItem key={system.id} value={system.id}>
                  {system.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p id="agency-design-summary" className="max-w-prose">
            {selectedSystem?.description}
          </p>
          {selectedSystem && (
            <div className="grid gap-1 text-sm text-muted-foreground">
              <p>License: {selectedSystem.licenseSummary}</p>
              <p>
                Checked screens: {selectedSystem.verifiedSurfaces.join(", ")}.
              </p>
            </div>
          )}
          {selectedSystem && (
            <div
              className="rounded-md border border-border bg-background p-4"
              data-testid="design-system-specimen"
              role="group"
              aria-label={`Visual sample of ${selectedSystem.name}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-rail px-3 py-2 text-rail-fg">
                <span className="font-bold tracking-wide">QC PLATFORM</span>
                <span className="text-sm">Agency workspace</span>
              </div>
              <div className="px-1 py-4">
                <p className="text-sm font-semibold uppercase tracking-wider text-primary">
                  Case review
                </p>
                <h3 className="mt-1 text-xl font-bold">Household review</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Evidence and review status use the selected package’s real
                  text, surface, and border tokens.
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-3">
                  <div>
                    <p className="font-semibold">Needs staff review</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Sample status; no case data shown.
                    </p>
                  </div>
                  <span className="usa-tag">In review</span>
                </div>
              </div>
            </div>
          )}
          {selectedSystem && (
            <ul
              className="grid gap-2 sm:grid-cols-3"
              aria-label={`${selectedSystem.name} palette`}
            >
              {selectedSystem.swatches.map((swatch) => (
                <li
                  key={swatch.name}
                  className="flex items-center gap-2 text-sm"
                >
                  <span
                    aria-hidden="true"
                    className="inline-block h-5 w-5 shrink-0 rounded-sm border border-border"
                    style={{ backgroundColor: swatch.color }}
                  />
                  <span>{swatch.name}</span>
                </li>
              ))}
            </ul>
          )}
          {selectedSystem && (
            <p className="text-sm text-muted-foreground">
              Typography: {selectedSystem.bodyFont} body;{" "}
              {selectedSystem.headingFont} headings.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              className="m-0"
              disabled={
                busy ||
                loaded !== chosen ||
                (!previewing && !current.unavailable)
              }
            >
              {busy ? "Saving…" : "Save for this agency"}
            </Button>
            {previewing && (
              <Button
                type="button"
                variant="outline"
                className="m-0"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  previewDesignSystem();
                  setError("");
                  setMessage("");
                }}
              >
                Cancel preview
              </Button>
            )}
          </div>
          <p aria-live="polite">
            {message ||
              (previewing && !error
                ? loaded === chosen
                  ? "Preview is ready. Continue navigating this staff application to inspect the selected design before saving."
                  : "Loading the selected design package…"
                : "")}
          </p>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </Panel>
  );
}
