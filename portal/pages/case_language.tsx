// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The case page's Language panel: the household's spoken language, language for letters and interpreter need, with where the choice came from.
 * @module pages/case_language
 * @see X-13.1
 * @remarks
 * Data handled: The household's spoken and written language, interpreter need and its source; no household identifiers.
 * Access: Shown by the case page to staff who may open the language pages; letter:send, call:handle or language:manage change it. The server checks both (LanguageAccessService).
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, hasAny, fmtD, type Languages } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  CheckRow,
  Form,
  PickField,
  useCheck,
} from "@/components/app/form";
import { Panel } from "@/components/app/bits";

/** A household's language choice as /api/language-access/cases/:id/preference sends it; an empty object when none is recorded. */
interface LanguageChoice {
  spokenLanguage?: string | null;
  writtenLanguage?: string | null;
  needsInterpreter?: boolean;
  source?: string;
  updatedAt?: string;
}
/** Where the language choice came from, in the words staff use. */
const FROM: Record<string, string> = {
  self_reported: "The household told us",
  state_system: "The State's eligibility system",
  worker_entered: "A worker entered it",
};

/**
 * The household's spoken and written language and whether they need an interpreter (X-13.1).
 * Letters set to "Household's choice" use the written language; with none recorded they go in English.
 * Shown to staff who may open the language pages; changed by staff who send letters, take calls or manage languages (the server checks both).
 */
export function LanguagePanel({ id }: { id: string }) {
  const P = useApi<LanguageChoice>(
    `/api/language-access/cases/${id}/preference`,
  );
  const L = useApi<Languages>("/api/language-access/languages");
  const [f, setF] = useState<LanguageChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const chk = useCheck([
    ["from", !!f?.source, "Choose where this language choice came from"],
  ]);
  const can = hasAny("letter:send", "call:handle", "language:manage");
  const langs = L.data?.languages ?? [];
  const name = (c?: string | null) =>
    c ? (langs.find((x) => x.code === c)?.label ?? c) : "Not recorded";
  const opts = langs.map((x) => ({ value: x.code, label: x.label }));
  const cur = P.data ?? {};
  const close = () => {
    setF(null);
    chk.reset();
  };
  const save = async () => {
    setBusy(true);
    try {
      await api("PUT", `/api/language-access/cases/${id}/preference`, {
        spokenLanguage: f!.spokenLanguage ? f!.spokenLanguage : null,
        writtenLanguage: f!.writtenLanguage ? f!.writtenLanguage : null,
        needsInterpreter: !!f!.needsInterpreter,
        source: f!.source,
      });
      toast.success("Language saved");
      close();
      void P.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
    setBusy(false);
  };
  if (P.error || L.error) return null;
  return (
    <Panel title="Language">
      {f ? (
        <Form check={chk} onSubmit={chk.submit(save)}>
          <PickField
            label="Language the household speaks"
            optional
            placeholder="Not recorded"
            className="max-w-md"
            value={f.spokenLanguage ?? ""}
            onChange={(v) => setF({ ...f, spokenLanguage: v })}
            options={opts}
          />
          <PickField
            label="Language for letters"
            hint="Letters set to “Household's choice” use this language. With none, letters go in English. A language missing from the list is added under Language access."
            optional
            placeholder="Not recorded"
            className="max-w-md"
            value={f.writtenLanguage ?? ""}
            onChange={(v) => setF({ ...f, writtenLanguage: v })}
            options={opts}
          />
          <CheckRow
            label="The household needs an interpreter"
            checked={!!f.needsInterpreter}
            onChange={(v) => setF({ ...f, needsInterpreter: v })}
          />
          <PickField
            id={chk.id("from")}
            error={chk.err("from")}
            label="Where this came from"
            className="max-w-md"
            value={f.source ?? ""}
            onChange={(v) => setF({ ...f, source: v })}
            options={Object.entries(FROM).map(([value, label]) => ({
              value,
              label,
            }))}
          />
          <Actions>
            <Button type="submit" disabled={busy}>
              Save language
            </Button>
            <Button type="button" variant="ghost" onClick={close}>
              Close without saving
            </Button>
          </Actions>
        </Form>
      ) : (
        <>
          <dl className="grid grid-cols-[12rem_1fr] gap-y-1 text-sm">
            <dt className="text-muted-foreground">Speaks</dt>
            <dd>{name(cur.spokenLanguage)}</dd>
            <dt className="text-muted-foreground">Letters in</dt>
            <dd>
              {cur.writtenLanguage
                ? name(cur.writtenLanguage)
                : "English (no choice recorded)"}
            </dd>
            <dt className="text-muted-foreground">Interpreter</dt>
            <dd>
              {cur.source
                ? cur.needsInterpreter
                  ? "Needed"
                  : "Not needed"
                : "Not recorded"}
            </dd>
            {cur.source && (
              <>
                <dt className="text-muted-foreground">Where this came from</dt>
                <dd>
                  {FROM[cur.source] ?? cur.source}
                  {cur.updatedAt && `, ${fmtD(cur.updatedAt)}`}
                </dd>
              </>
            )}
          </dl>
          {can && (
            <div className="mt-3">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setF({ ...cur })}
              >
                {cur.source ? "Change language" : "Record language"}
              </Button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
