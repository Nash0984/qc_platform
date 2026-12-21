// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The field where a reviewer records the local agency code of a case and saves it.
 * @module components/app/case/local_agency_code_field
 * @remarks
 * Data handled: The local agency code, which identifies an office and holds no household data.
 * Access: Editing needs case:work:assigned and being the assigned reviewer; the server enforces this.
 */
import { TextField, Form, useCheck } from "@/components/app/form";
import { useState } from "react";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/** The three-digit local agency code the State gives this office. The Federal upload file needs it for every case (FNS-380 item 380.A.LAC). Saved by a person who may work the case; the server checks that. */
export function LocalAgencyCodeField({ id }: { id: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    [
      "code",
      /^\d{3}$/.test(code),
      "Enter the three-digit local agency code the State gives this office.",
    ],
  ]);
  const save = async () => {
    setBusy(true);
    try {
      await api("PATCH", `/api/cases/${id}`, {
        version: 0,
        localAgencyCode: code,
      });
      toast.success("Local agency code saved");
      setCode("");
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <Form check={chk} onSubmit={chk.submit(save)} className="mt-3">
      <TextField
        id={chk.id("code")}
        error={chk.err("code")}
        label="Local agency code"
        hint="Three digits, as the State gives this office. The Federal upload file needs it."
        className="max-w-xs"
        inputMode="numeric"
        maxLength={3}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <Button type="submit" disabled={busy} variant="outline">
        Save local agency code
      </Button>
    </Form>
  );
}
