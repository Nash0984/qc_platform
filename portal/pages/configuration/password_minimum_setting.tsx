// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets the platform owner set the minimum password length (6 to 64) and shows who saved it last.
 * @module pages/configuration/password_minimum_setting
 * @remarks
 * Data handled: one whole number and the id of the account that saved it; no password is typed or shown here.
 * Access: software:own, checked by the server on every read and save. The configuration page shows this section only to people who hold it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Actions, Form, TextField, useCheck } from "@/components/app/form";
import { ErrorBox, Loading, Panel } from "@/components/app/bits";
import { api, errText } from "@/lib/api";
import { useApi } from "@/lib/hooks";

const PATH = "/api/admin/password-minimum-length";

interface State {
  minLength: number;
  default: number;
  floor: number;
  ceiling: number;
  source: "default" | "saved";
  updatedBy: string | null;
  updatedAt: string | null;
}

/** The owner's "Minimum password length" setting. */
export function PasswordMinimumSetting() {
  const state = useApi<State>(PATH);
  const [draft, setDraft] = useState<string | null>(null);
  const s = state.data;
  const value = draft ?? (s ? String(s.minLength) : "");
  const n = Number(value);
  const check = useCheck([
    [
      "len",
      !!s &&
        value.trim() !== "" &&
        Number.isInteger(n) &&
        n >= s.floor &&
        n <= s.ceiling,
      s
        ? `Enter a whole number from ${s.floor} to ${s.ceiling}`
        : "Enter a whole number",
    ],
  ]);
  if (state.error) return <ErrorBox e={state.error} />;
  if (state.loading || !s) return <Loading />;
  const save = async () => {
    try {
      await api("PUT", PATH, { minLength: n });
      toast.success("Saved. It applies to new and changed passwords.");
      setDraft(null);
      void state.reload();
    } catch (e) {
      toast.error(errText(e));
    }
  };
  return (
    <Panel
      title="Password rules"
      hint="Only the platform owner can change this. Each change is saved in the audit log."
      className="mb-4"
    >
      <Form check={check} onSubmit={check.submit(save)}>
        <TextField
          id={check.id("len")}
          error={check.err("len")}
          label="Minimum password length"
          hint={`Applies to new or changed passwords only. Current passwords keep working. Allowed: ${s.floor} to ${s.ceiling}. Now: ${s.minLength}.`}
          type="number"
          inputMode="numeric"
          min={s.floor}
          max={s.ceiling}
          className="max-w-xs"
          value={value}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Actions>
          <Button type="submit" disabled={check.busy}>
            Save minimum length
          </Button>
        </Actions>
      </Form>
    </Panel>
  );
}
