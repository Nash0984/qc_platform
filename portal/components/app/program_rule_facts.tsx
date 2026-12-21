// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Edits explicitly named program rule facts inside the existing QC case review.
 * @module components/app/program_rule_facts
 * @remarks
 * Data handled: case rule facts and their declared types and units.
 * Access: signed-in case review; saves require server-authorized case access.
 */
import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PickField } from "./form";
import { Banner } from "./bits";

interface Fact {
  value: number | boolean | string;
  unit: string;
}

export function ProgramRuleFacts({
  caseId,
  version,
  inputs,
  missing,
  onSaved,
}: {
  caseId: string;
  version: number;
  inputs: Record<string, Fact>;
  missing: string[];
  onSaved: () => Promise<unknown>;
}) {
  const names = [...new Set([...Object.keys(inputs), ...missing])].sort(
    (a, b) => a.localeCompare(b),
  );
  const [edits, setEdits] = useState<
    Record<string, { value: string; type: string; unit: string }>
  >({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const valueFor = (name: string) =>
    edits[name] ?? {
      value: inputs[name] === undefined ? "" : String(inputs[name].value),
      type: inputs[name] === undefined ? "" : typeof inputs[name].value,
      unit: inputs[name]?.unit ?? "",
    };
  const change = (name: string, key: string, value: string) =>
    setEdits((current) => ({
      ...current,
      [name]: { ...valueFor(name), [key]: value },
    }));
  async function save() {
    setError("");
    setSaving(true);
    try {
      const ruleFacts: Record<string, Fact> = {};
      for (const name of names) {
        const field = valueFor(name);
        if (!field.value.trim()) continue;
        if (!["number", "boolean", "string"].includes(field.type))
          throw new Error(`Choose the source value type for ${name}.`);
        const value =
          field.type === "boolean"
            ? field.value === "true"
              ? true
              : field.value === "false"
                ? false
                : undefined
            : field.type === "number"
              ? Number(field.value)
              : field.value;
        if (
          value === undefined ||
          (typeof value === "number" && !Number.isFinite(value)) ||
          !field.unit.trim()
        )
          throw new Error(
            `Enter a valid ${field.type} value and its verified unit for ${name}.`,
          );
        ruleFacts[name] = { value, unit: field.unit.trim() };
      }
      await api("PATCH", `/api/cases/${encodeURIComponent(caseId)}`, {
        version,
        patch: { ruleFacts },
      });
      setEdits({});
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <details className="space-y-3 rounded border p-3">
      <summary className="cursor-pointer font-medium">
        Enter program rule facts
      </summary>
      <p>
        Use the exact fact meaning, type, and unit required by the source rule.
        Leave unknown values blank. Do not enter policy limits as household
        facts or copy facts from another program. Save, then verify the evidence
        below.
      </p>
      {names.map((name, index) => {
        const field = valueFor(name);
        const id = `program-rule-fact-${index}`;
        return (
          <fieldset key={name} className="min-w-0 space-y-2 rounded border p-3">
            <legend className="break-all px-1 font-medium">{name}</legend>
            <PickField
              id={`${id}-type`}
              label="Value type"
              value={field.type}
              onChange={(value) => change(name, "type", value)}
              placeholder="Choose the source type"
              options={[
                { value: "number", label: "Number" },
                { value: "boolean", label: "True or false" },
                { value: "string", label: "Text" },
              ]}
            />
            <Label htmlFor={`${id}-value`}>Verified value</Label>
            <Input
              id={`${id}-value`}
              value={field.value}
              maxLength={200}
              onChange={(e) => change(name, "value", e.target.value)}
            />
            <Label htmlFor={`${id}-unit`}>
              Unit or meaning from the source
            </Label>
            <Input
              id={`${id}-unit`}
              value={field.unit}
              maxLength={200}
              onChange={(e) => change(name, "unit", e.target.value)}
            />
          </fieldset>
        );
      })}
      {!names.length && (
        <p>
          No required source facts are available for this case’s current rules.
        </p>
      )}
      {error && (
        <Banner tone="bad">
          <span role="alert">{error}</span>
        </Banner>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={saving || !names.length}
        onClick={() => void save()}
      >
        Save program facts
      </Button>
    </details>
  );
}
