// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Admin panel where the State edits its interpreter lists: kinds of help, places an interpreter is used, and the steps a request moves through. Each choice can be renamed, reordered, switched off or added.
 * @see X-13.2
 * @module components/app/interpreter_lists
 * @remarks
 * Data handled: labels the State chooses; no personal data. Nothing is kept in the browser.
 * Access: shown to anyone with language:manage; the server enforces it.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import {
  api,
  errText,
  type InterpreterOption,
  type InterpreterOptions,
} from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Actions, CheckRow, Form, TextField } from "@/components/app/form";
import { Panel } from "@/components/app/bits";

const LISTS: [string, string, string][] = [
  ["serviceTypes", "service_type", "Kinds of help"],
  ["contexts", "context", "Places an interpreter is used"],
  ["statuses", "status", "Steps a request moves through"],
];
const err = (e: unknown) => toast.error(errText(e));

function Row({
  kind,
  o,
  reload,
}: {
  kind: string;
  o: InterpreterOption;
  reload: () => void;
}) {
  const [label, setLabel] = useState(o.label);
  const [order, setOrder] = useState(String(o.sortOrder));
  const save = async (enabled: boolean) => {
    try {
      await api(
        "PUT",
        `/api/language-access/interpreter-options/${kind}/${o.code}`,
        { label: label.trim(), enabled, sortOrder: Number(order) || 0 },
      );
      toast.success("Saved");
      reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <li className="flex flex-wrap items-end gap-3 py-2">
      <TextField
        label={`Name (code: ${o.code})`}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <TextField
        label="Order"
        inputMode="numeric"
        className="w-24"
        value={order}
        onChange={(e) => setOrder(e.target.value)}
      />
      <CheckRow
        label={
          o.locked
            ? "Can be picked (the program relies on this one)"
            : "Can be picked"
        }
        checked={o.enabled}
        onChange={safely((v) => !o.locked && save(v))}
      />
      <Button
        size="sm"
        variant="outline"
        disabled={label.trim().length < 2}
        onClick={safely(() => save(o.enabled))}
      >
        Save the name and order
      </Button>
    </li>
  );
}

function Add({ kind, reload }: { kind: string; reload: () => void }) {
  const [f, setF] = useState({ code: "", label: "" });
  const add = async () => {
    try {
      await api(
        "PUT",
        `/api/language-access/interpreter-options/${kind}/${f.code.trim()}`,
        { label: f.label.trim(), enabled: true, sortOrder: 50 },
      );
      setF({ code: "", label: "" });
      reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Form onSubmit={safely(add)}>
      <div className="flex flex-wrap items-end gap-3">
        <TextField
          label="New code"
          hint="Lowercase letters, numbers and underscores. It cannot be changed later."
          value={f.code}
          onChange={(e) => setF({ ...f, code: e.target.value })}
        />
        <TextField
          label="New name"
          value={f.label}
          onChange={(e) => setF({ ...f, label: e.target.value })}
        />
        <Actions>
          <Button
            type="submit"
            disabled={
              !/^[a-z][a-z0-9_]{1,30}$/.test(f.code.trim()) ||
              f.label.trim().length < 2
            }
          >
            Add the choice
          </Button>
        </Actions>
      </div>
    </Form>
  );
}

/** The three editable lists. */
export function InterpreterLists({
  data,
  reload,
}: {
  data: InterpreterOptions | undefined | null;
  reload: () => void;
}) {
  return (
    <>
      {LISTS.map(([key, kind, title]) => (
        <Panel
          key={kind}
          title={title}
          hint="Choices are never deleted, so old requests keep a readable name. Switch one off to stop it being picked."
          className="mb-4"
        >
          <ul className="divide-y">
            {(data?.[key as keyof InterpreterOptions] ?? []).map((o) => (
              <Row
                key={o.code + o.label + o.enabled + o.sortOrder}
                kind={kind}
                o={o}
                reload={reload}
              />
            ))}
          </ul>
          <Add kind={kind} reload={reload} />
        </Panel>
      ))}
    </>
  );
}
