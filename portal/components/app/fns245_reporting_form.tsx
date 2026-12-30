// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Current FNS-245 fields for reviewers and the read-only review for supervisors.
 * @module components/app/fns245_reporting_form
 * @remarks
 * Data handled: negative QC reporting answers; never requests household identity fields.
 * Access: case page grants editing to the assigned reviewer; the server checks each save.
 */
import { useId, useState } from "react";
import {
  FNS245_VARIANCES,
  fns245Fields,
  type Fns245Field,
  type Fns245Report,
} from "../../../shared/fns245_fields.js";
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

const EMPTY: Fns245Report = {};
const natureOptions = Object.assign(
  {},
  ...Object.values(FNS245_VARIANCES).map((e) => e.natures),
) as Record<string, string>;

export function Fns245ReportingForm({
  value = EMPTY,
  disposition,
  editable,
  onSave,
}: {
  value?: Fns245Report;
  disposition: string;
  editable: boolean;
  onSave: (value: Fns245Report) => Promise<boolean>;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Fns245Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const answers = editable && draft ? draft : value;
  const rows = answers.variances ?? [];
  const change = (next: Fns245Report) => {
    setDraft(next);
    setSaved(false);
  };
  const setField = (key: Fns245Field, answer: string) => {
    const next = { ...answers };
    if (answer) next[key] = answer;
    else delete next[key];
    change(next);
  };
  const incompleteVariance = rows.some((r) => !r.element || !r.nature);
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      if (await onSave(draft)) {
        setDraft(null);
        setSaved(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="mt-5 max-w-3xl space-y-4"
    >
      <h3 id={`${id}-heading`} className="text-lg font-semibold">
        FNS-245 federal reporting
      </h3>
      <p className="text-sm">
        Record the facts you verified. Do not put household names, addresses,
        Social Security numbers, or other direct identifiers in the explanation.
      </p>
      <fieldset
        disabled={!editable || busy}
        className="grid gap-4 sm:grid-cols-2"
      >
        <legend className="sr-only">Negative case reporting answers</legend>
        {fns245Fields(disposition, answers).map(([key, spec]) => {
          const fieldId = `${id}-${key}`;
          return (
            <div
              key={key}
              className={
                spec.kind === "narrative" ? "sm:col-span-2" : undefined
              }
            >
              <Label htmlFor={fieldId}>{spec.label}</Label>
              {!editable ? (
                <p
                  id={fieldId}
                  className="whitespace-pre-wrap break-words text-sm"
                >
                  {answers[key]
                    ? (spec.choices?.[answers[key]] ?? answers[key])
                    : "Not recorded"}
                </p>
              ) : spec.choices ? (
                <Select
                  value={answers[key] ?? ""}
                  onValueChange={(next) => setField(key, next)}
                >
                  <SelectTrigger id={fieldId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Choose one</SelectItem>
                    {Object.entries(spec.choices).map(([code, label]) => (
                      <SelectItem key={code} value={code}>
                        {code} · {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : spec.kind === "narrative" ? (
                <Textarea
                  id={fieldId}
                  value={answers[key] ?? ""}
                  maxLength={7000}
                  rows={4}
                  onChange={(e) => setField(key, e.target.value)}
                />
              ) : (
                <Input
                  id={fieldId}
                  type={spec.kind === "date" ? "date" : "text"}
                  inputMode={spec.kind === "number" ? "numeric" : undefined}
                  maxLength={spec.kind === "number" ? 2 : undefined}
                  value={answers[key] ?? ""}
                  onChange={(e) => setField(key, e.target.value)}
                />
              )}
            </div>
          );
        })}
      </fieldset>
      {disposition === "1" && (editable || rows.length > 0) && (
        <fieldset disabled={!editable || busy} className="space-y-3">
          <legend className="text-sm font-medium">
            17–18. Variances (required for an invalid finding)
          </legend>
          {rows.map((row, i) => {
            const natures = {
              ...natureOptions,
              ...FNS245_VARIANCES[row.element]?.natures,
            };
            const update = (changed: typeof row) =>
              change({
                ...answers,
                variances: rows.map((r, k) => (k === i ? changed : r)),
              });
            return (
              <div
                key={i}
                className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]"
              >
                <div>
                  <Label htmlFor={`${id}-element-${i}`}>
                    Variance {i + 1} element
                  </Label>
                  {editable ? (
                    <Select
                      value={row.element}
                      onValueChange={(next) =>
                        update({ ...row, element: next })
                      }
                    >
                      <SelectTrigger id={`${id}-element-${i}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">Choose an element</SelectItem>
                        {Object.entries(FNS245_VARIANCES).map(
                          ([code, { name }]) => (
                            <SelectItem key={code} value={code}>
                              {code} · {name}
                            </SelectItem>
                          ),
                        )}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p id={`${id}-element-${i}`}>
                      {row.element} · {FNS245_VARIANCES[row.element]?.name}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor={`${id}-nature-${i}`}>
                    Variance {i + 1} nature
                  </Label>
                  {editable ? (
                    <Select
                      value={row.nature}
                      onValueChange={(next) => update({ ...row, nature: next })}
                    >
                      <SelectTrigger id={`${id}-nature-${i}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="">Choose a nature</SelectItem>
                        {Object.entries(natures)
                          .sort(([a], [b]) => a.localeCompare(b))
                          .map(([code, label]) => (
                            <SelectItem key={code} value={code}>
                              {code} · {label}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p id={`${id}-nature-${i}`}>
                      {row.nature} · {natures[row.nature]}
                    </p>
                  )}
                </div>
                {editable && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      change({
                        ...answers,
                        variances: rows.filter((_, k) => k !== i),
                      })
                    }
                  >
                    Remove variance {i + 1}
                  </Button>
                )}
              </div>
            );
          })}
          {editable && rows.length < 3 && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                change({
                  ...answers,
                  variances: [...rows, { element: "", nature: "" }],
                })
              }
            >
              Add variance
            </Button>
          )}
        </fieldset>
      )}
      {editable && (
        <>
          {incompleteVariance && (
            <p className="text-sm">
              Choose both codes for each variance before saving.
            </p>
          )}
          <Button
            type="button"
            disabled={!draft || busy || incompleteVariance}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : "Save FNS-245 answers"}
          </Button>
          <p role="status" className="text-sm">
            {saved
              ? "FNS-245 answers saved."
              : draft
                ? "FNS-245 answers have unsaved changes."
                : ""}
          </p>
        </>
      )}
    </section>
  );
}
