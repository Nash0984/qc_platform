// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Set up the policy manual: edit the split profiles that say how a kind of document is cut into pages, load a new edition from a stored source or pasted text, and compare two editions to see which sections, rules and open cases it touches.
 * @module components/app/manual_setup
 * @see X-19.2
 * @remarks
 * Data handled: public policy text and profile settings; nothing personal. Nothing is kept in the browser.
 * Access: param:propose to change profiles, load an edition and send changes for review. Enforced by the server; the tab is hidden without it.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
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
const MODES = [
  { value: "heading", label: "By numbered headings" },
  { value: "xml", label: "By XML sections" },
  { value: "size", label: "By size" },
  { value: "whole", label: "One page" },
];
const SAMPLE = {
  heading: {
    mode: "heading",
    pattern:
      "^\\s{0,12}(?<section>\\d{3,4}(?:\\.\\d+)*)\\s+(?<title>[A-Z][^.\\n]{2,100})$",
    skipContents: true,
    ordered: true,
    maxJump: 100,
  },
  xml: { mode: "xml", element: "DIV8", sectionAttr: "N", titleElement: "HEAD" },
  size: { mode: "size", maxChars: 4000 },
  whole: { mode: "whole" },
} as Record<string, unknown>;

export default function ManualSetup() {
  return (
    <div className="space-y-6">
      <Profiles />
      <Load />
      <Compare />
    </div>
  );
}

interface Profile {
  id: string;
  name: string;
  profile: { mode: string };
}
interface Comparison {
  changed: unknown[];
  added: unknown[];
  removed: unknown[];
  impact: {
    pageId: string;
    ruleId: string;
    section: string;
    title: string;
    openCases: number;
  }[];
}

function Profiles() {
  const { data, loading, reload } = useApi<Profile[]>("/api/manual/profiles");
  const [id, setId] = useState<string | undefined>();
  const [name, setName] = useState("");
  const [json, setJson] = useState(JSON.stringify(SAMPLE.heading, null, 2));
  const save = async () => {
    try {
      setId(
        (
          await api<{ id: string }>("PUT", "/api/manual/profiles", {
            id,
            name,
            profile: JSON.parse(json) as unknown,
          })
        ).id,
      );
      toast.success("Saved");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="How each kind of document is cut into pages"
      hint="A profile says where one page ends and the next begins. Loaded books keep the pages they were cut into. Load a new edition to use a changed profile."
    >
      {loading ? (
        <Loading />
      ) : !data?.length ? (
        <Empty>No profiles yet. Start from an example below.</Empty>
      ) : (
        <ul className="mb-3 divide-y text-sm">
          {data.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-1">
              <span>
                {p.name} <Chip>{p.profile.mode}</Chip>
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setId(p.id);
                  setName(p.name);
                  setJson(JSON.stringify(p.profile, null, 2));
                }}
              >
                Edit
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Form onSubmit={safely(save)}>
        <TextField
          className="max-w-sm"
          label="Profile name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <PickField
          className="max-w-sm"
          label="Start from an example"
          value=""
          placeholder="Choose"
          onChange={(v: string) =>
            v && setJson(JSON.stringify(SAMPLE[v], null, 2))
          }
          options={MODES}
        />
        <AreaField
          label="Settings"
          hint="The heading pattern needs a (?<section>…) part and, if you want titles, a (?<title>…) part."
          value={json}
          onChange={(e) => setJson(e.target.value)}
          rows={8}
        />
        <Actions>
          <Button type="submit" disabled={name.trim().length < 2}>
            {id ? "Save changes" : "Save profile"}
          </Button>
          {id && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setId(undefined);
                setName("");
              }}
            >
              New profile
            </Button>
          )}
        </Actions>
      </Form>
    </Panel>
  );
}

function Load() {
  const profiles = useApi<Profile[]>("/api/manual/profiles");
  const [f, setF] = useState({
    family: "",
    title: "",
    edition: "",
    profileId: "",
    sourceId: "",
    effectiveOn: "",
    text: "",
  });
  const go = async () => {
    try {
      const r = await api<{ pages: number }>("POST", "/api/manual/books", {
        family: f.family,
        title: f.title,
        edition: f.edition,
        profileId: f.profileId,
        effectiveOn: f.effectiveOn || undefined,
        ...(f.sourceId ? { sourceId: f.sourceId } : { text: f.text }),
      });
      toast.success(`Loaded ${r.pages} sections`);
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Load an edition"
      hint="Give the name of a stored source, or paste the text. A new edition of a manual replaces the current one for reading; the older edition stays for comparison."
    >
      <Form onSubmit={safely(go)}>
        <TextField
          className="max-w-sm"
          label="Manual name"
          hint="The same name for every edition, such as the handbook's title."
          value={f.family}
          onChange={(e) => setF({ ...f, family: e.target.value })}
        />
        <TextField
          className="max-w-sm"
          label="Title shown"
          value={f.title}
          onChange={(e) => setF({ ...f, title: e.target.value })}
        />
        <TextField
          className="max-w-xs"
          label="Edition"
          value={f.edition}
          onChange={(e) => setF({ ...f, edition: e.target.value })}
        />
        <TextField
          className="max-w-xs"
          label="In effect from"
          type="date"
          optional
          value={f.effectiveOn}
          onChange={(e) => setF({ ...f, effectiveOn: e.target.value })}
        />
        <PickField
          className="max-w-sm"
          label="Split profile"
          value={f.profileId}
          onChange={(v: string) => setF({ ...f, profileId: v })}
          options={(profiles.data ?? []).map((p) => ({
            value: p.id,
            label: p.name,
          }))}
        />
        <TextField
          className="max-w-sm"
          label="Stored source name"
          optional
          value={f.sourceId}
          onChange={(e) => setF({ ...f, sourceId: e.target.value })}
        />
        {!f.sourceId && (
          <AreaField
            label="Or paste the text"
            optional
            value={f.text}
            onChange={(e) => setF({ ...f, text: e.target.value })}
            rows={5}
          />
        )}
        <Actions>
          <Button
            type="submit"
            disabled={
              !f.family ||
              !f.title ||
              !f.edition ||
              !f.profileId ||
              (!f.sourceId && f.text.trim().length < 20)
            }
          >
            Load
          </Button>
        </Actions>
      </Form>
    </Panel>
  );
}

function Compare() {
  const books =
    useApi<{ id: string; family: string; edition: string }[]>(
      "/api/manual/books",
    );
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [r, setR] = useState<Comparison | null>(null);
  const opts = (books.data ?? []).map((x) => ({
    value: x.id,
    label: `${x.family} · ${x.edition}`,
  }));
  const run = async (raise: boolean) => {
    try {
      setR(
        await api<Comparison>("POST", "/api/manual/compare", {
          oldId: a,
          newId: b,
          raise,
        }),
      );
      if (raise) toast.success("Sent for review");
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="What a newer edition changes"
      hint="Shows the sections added, removed and changed, the rules built from them, and the open cases those rules apply to. Sending for review puts each rule on the director's list."
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <PickField
          label="Older edition"
          value={a}
          onChange={(v: string) => setA(v)}
          options={opts}
        />
        <PickField
          label="Newer edition"
          value={b}
          onChange={(v: string) => setB(v)}
          options={opts}
        />
      </div>
      <Actions>
        <Button
          disabled={!a || !b || a === b}
          onClick={safely(() => run(false))}
        >
          Compare
        </Button>
        {r && r.impact.length > 0 && (
          <Button variant="outline" onClick={safely(() => run(true))}>
            Send {r.impact.length} rule(s) for review
          </Button>
        )}
      </Actions>
      {r && (
        <div className="mt-3 text-sm">
          <p>
            {r.changed.length} changed · {r.added.length} added ·{" "}
            {r.removed.length} removed · {r.impact.length} rule(s) touched
          </p>
          <ul className="mt-2 list-disc pl-5">
            {r.impact.map((i) => (
              <li key={i.pageId + i.ruleId}>
                Section {i.section}: {i.title} — {i.openCases} open case(s)
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
