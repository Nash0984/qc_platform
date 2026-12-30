// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The case page panel where the reviewer proposes, confirms or rejects facts from the case chat before they reach the case record. Each fact shows its plain name, and money facts are typed and shown in dollars.
 * @module components/app/case_chat_facts
 * @remarks
 * Data handled: household and member eligibility facts and the reviewer's own words about the case; nothing is kept in the browser.
 * Access: reading needs read access to the case; the confirm buttons show only to the reviewer who works the case, and the server checks that right again.
 */
/**
 * Facts from the case chat. The reviewer who works the case writes down what they learned, and each fact waits here until they confirm it. A confirmed fact is saved to the case; a rejected one changes nothing.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, money } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
} from "@/components/app/form";
import { Chip, Empty, Loading, Panel } from "@/components/app/bits";

const err = (e: unknown) => toast.error((e as Error).message);
const KINDS = [
  { value: "household", label: "A fact about the household" },
  { value: "member", label: "A fact about one household member" },
  { value: "contact", label: "A contact I made" },
  { value: "note", label: "A note for the case" },
];
const CONTACTS = [
  "Phone call",
  "Email",
  "Interview",
  "Collateral contact",
  "Data match",
].map((v) => ({ value: v, label: v }));
const parse = (s: string): boolean | number | string =>
  s === "yes" || s === "true"
    ? true
    : s === "no" || s === "false"
      ? false
      : s.trim() !== "" && !Number.isNaN(Number(s))
        ? Number(s)
        : s;

interface ChatFact {
  id: string;
  factKey?: string | null;
  memberId?: string | null;
  value: string;
  status: string;
  statement: string;
  proposedBy: string;
  decidedBy?: string | null;
}

export default function CaseChatFacts({
  caseId,
  canWork,
  members,
  onApplied,
}: {
  caseId: string;
  canWork: boolean;
  members: string[];
  onApplied: () => void;
}) {
  const list = useApi<ChatFact[]>(`/api/cases/${caseId}/chat-facts`, [caseId]);
  const cat = useApi<
    { scope: string; key: string; label: string; money: boolean }[]
  >("/api/chat-facts/catalogue");
  const [kind, setKind] = useState("household");
  const [key, setKey] = useState("");
  const [member, setMember] = useState("");
  const [value, setValue] = useState("");
  const [said, setSaid] = useState("");
  const facts = cat.data ?? [];
  const about = (k?: string | null) => facts.find((x) => x.key === k);
  const isMoney = !!about(key)?.money;
  /** A money fact is typed in dollars and stored in whole cents. */
  const typed = (): boolean | number | string => {
    const v = parse(value);
    return isMoney && typeof v === "number" ? Math.round(v * 100) : v;
  };
  const shown = (f: ChatFact) => {
    const v: unknown = JSON.parse(f.value);
    return about(f.factKey)?.money && typeof v === "number"
      ? money(v)
      : typeof v === "boolean"
        ? v
          ? "Yes"
          : "No"
        : String(v);
  };
  const options = (cat.data ?? [])
    .filter((k) => k.scope === kind)
    .map((k) => ({ value: k.key, label: k.label }));
  const propose = async () => {
    try {
      await api("POST", "/api/chat-facts", {
        caseId,
        kind,
        factKey: kind === "note" ? "" : key,
        memberId: kind === "member" ? member : undefined,
        value: kind === "household" || kind === "member" ? typed() : value,
        statement: said,
      });
      setValue("");
      setSaid("");
      void list.reload();
      toast.success(
        "Saved as a proposal. Confirm it below to add it to the case.",
      );
    } catch (e) {
      err(e);
    }
  };
  const decide = async (id: string, accept: boolean) => {
    try {
      await api("POST", `/api/chat-facts/${id}/decide`, { accept });
      void list.reload();
      if (accept) onApplied();
    } catch (e) {
      err(e);
    }
  };
  if (list.loading) return <Loading />;
  const open = (list.data ?? []).filter((f) => f.status === "proposed");
  return (
    <Panel
      title="Facts from the case chat"
      hint="A fact is added to the case only after you confirm it. The chat never changes the case by itself."
    >
      {canWork && (
        <Form onSubmit={safely(propose)} className="mb-4">
          <PickField
            label="What kind of fact?"
            value={kind}
            onChange={(v) => {
              setKind(v);
              setKey("");
            }}
            options={KINDS}
          />
          {(kind === "household" || kind === "member") && (
            <PickField
              label="Which fact?"
              value={key}
              onChange={setKey}
              options={options}
            />
          )}
          {kind === "member" && (
            <PickField
              label="Which household member?"
              value={member}
              onChange={setMember}
              options={members.map((m) => ({ value: m, label: m }))}
            />
          )}
          {kind === "contact" && (
            <PickField
              label="Type of contact"
              value={key}
              onChange={setKey}
              options={CONTACTS}
            />
          )}
          <TextField
            label={
              kind === "contact" || kind === "note" ? "What to record" : "Value"
            }
            hint={
              isMoney
                ? "Enter dollars and cents, such as 250.50."
                : kind === "household" || kind === "member"
                  ? "Type yes or no, a number, or words."
                  : undefined
            }
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <AreaField
            label="What was said in the chat"
            hint="Do not enter a Social Security number."
            value={said}
            onChange={(e) => setSaid(e.target.value)}
            rows={2}
          />
          <Actions>
            <Button
              type="submit"
              disabled={
                said.trim().length < 3 ||
                value.trim() === "" ||
                (kind !== "note" && !key)
              }
            >
              Propose this fact
            </Button>
          </Actions>
        </Form>
      )}
      {!list.data?.length ? (
        <Empty>No facts proposed yet.</Empty>
      ) : (
        <ul className="space-y-3 text-sm">
          {list.data.map((f) => (
            <li key={f.id} className="border-b pb-2">
              <b>
                {about(f.factKey)?.label ??
                  (f.factKey?.length ? f.factKey : "Note")}
                {f.memberId ? ` (${f.memberId})` : ""}:
              </b>{" "}
              {shown(f)}{" "}
              <Chip
                tone={
                  f.status === "confirmed"
                    ? "ok"
                    : f.status === "rejected"
                      ? "neutral"
                      : "warn"
                }
              >
                {f.status === "proposed"
                  ? "Waiting for you"
                  : f.status === "confirmed"
                    ? "Confirmed"
                    : "Rejected"}
              </Chip>
              <p className="text-muted-foreground">
                “{f.statement}” · proposed by {f.proposedBy}
                {f.decidedBy ? ` · decided by ${f.decidedBy}` : ""}
              </p>
              {f.status === "proposed" && canWork && (
                <Actions>
                  <Button size="sm" onClick={safely(() => decide(f.id, true))}>
                    Confirm and add to the case
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={safely(() => decide(f.id, false))}
                  >
                    Reject
                  </Button>
                </Actions>
              )}
            </li>
          ))}
        </ul>
      )}
      {open.length > 0 && !canWork && (
        <p className="mt-2 text-sm text-muted-foreground">
          Only the reviewer working this case can confirm these.
        </p>
      )}
    </Panel>
  );
}
