// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Eligibility system: each jurisdiction's approved extract mapping, proposals waiting for the QC director (the qc_director role), loading an extract under the approved mapping, and what was loaded and rejected.
 * @module pages/eligibility_system
 * @see docs/IEE_ADAPTERS_DESIGN.md; X-4.4; gate HG-11
 * @remarks
 * Data handled: Layout descriptions (a sample layout is offered for download), reasons, user ids, extract counts and reject reasons. An uploaded extract is sent to the server and only canonical facts keyed by a keyed digest are kept; the page never shows case numbers or names.
 * Access: Open the page with iee:read or iee:configure. Proposing a mapping needs iee:configure; approving or rejecting needs the QC director (qc_director) with step-up; loading an extract or recomputing every case in one needs iee:load. The server checks the same permissions.
 */
import { safely } from "@/lib/safely";
import { useEffect, useState } from "react";
import { RenewalReview } from "./eligibility/renewal_review";
import { toast } from "sonner";
import {
  ApiError,
  api,
  has,
  fmtD,
  fmtM,
  money,
  S,
  cite,
  roleName,
} from "@/lib/api";
import { useApi, useStepUp, useUrlParam } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  FileField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { IeeSchedules } from "@/components/app/iee_schedules";
import { JURISDICTION_NAMES, jurisdictionName } from "@/lib/terms";

interface Change {
  id: string;
  stateCode: string;
  version: number | null;
  status: string;
  reason: string;
  proposedBy: string;
  proposedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  testOnly: boolean;
}
interface Extract {
  id: string;
  sourceLabel: string;
  mappingId: string;
  mappingVersion: number;
  nCases: number;
  nRejects: number;
  loadedAt: string;
}
interface View {
  changes: Change[];
  active: Record<
    string,
    { version: number; mappingId: string; mappingVersion: number } | null
  >;
  extracts: Extract[];
}
interface Run {
  id: string;
  sampleMonth: string;
  stateCode: string;
  nCases: number;
  done: number;
  complete: boolean;
  runAt: string;
  counts: Record<string, number>;
}
interface Result {
  caseKey: string;
  status: string;
  recomputedCents: number | null;
  agencyCents: number | null;
  differenceCents: number | null;
  detail: string | null;
}
const usd = (c: number | null) => (c === null ? "none" : money(c));
interface Reject {
  source: string;
  line: number | null;
  reason: string;
}

const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = {
  proposed: "warn",
  active: "ok",
  rejected: "bad",
  withdrawn: "neutral",
  superseded: "neutral",
};
const WORDS: Record<string, string> = {
  proposed: "Waiting for director approval",
  active: "In force",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  superseded: "Replaced by a newer version",
};
const err = (e: unknown) => toast.error((e as ApiError).message);
const stateName = (c: string) =>
  c === "COMPOSITE" ? "Test data" : jurisdictionName(c);
const stateOpts = (codes: string[]) =>
  codes.map((c) => ({ value: c, label: stateName(c) }));
/** What a recalculation found for a case, in words. */
const RESULT: Record<string, string> = {
  match: "Matched",
  variance: "Differs",
  unavailable: "Could not check",
  error: "Failed",
};
/** A sample mapping (the test layout shipped with the platform), offered as a download so an agency can see the format. */
const SAMPLE_MAPPING =
  '{"id":"composite-test","version":1,"state":"COMPOSITE","testOnly":true,"caseKeyCol":"CASE_NO","memberCaseKeyCol":"case_no","memberSeqCol":"seq","case":{"householdSize":{"col":"HH_SIZE","as":"int","prov":"S"},"earnedCents":{"col":"EARNED","as":"cents","unit":"dollars","prov":"R"},"unearnedCents":{"col":"UNEARNED","as":"cents","unit":"dollars","prov":"R"},"medicalCents":{"col":"MEDICAL","as":"cents","unit":"dollars","prov":"J"},"dependentCareCents":{"col":"DEPCARE","as":"cents","unit":"dollars","prov":"J"},"childSupportCents":{"col":"CHILDSUP","as":"cents","unit":"dollars","prov":"R"},"rentCents":{"col":"RENT","as":"cents","unit":"dollars","prov":"J"},"utilityCents":{"col":"UTIL","as":"cents","unit":"dollars","prov":"J"},"homeless":{"col":"HOMELESS","as":"bool","trueValues":["Y"],"falseValues":["N"],"prov":"R"},"categorical":{"col":"CAT_ELIG","as":"bool","trueValues":["Y"],"falseValues":["N"],"prov":"J"},"agencyAllotmentCents":{"col":"ALLOT","as":"cents","unit":"dollars","prov":"R"}},"member":{"ageYears":{"col":"age","as":"int","prov":"R"},"disabled":{"col":"disabled","as":"bool","trueValues":["1"],"falseValues":["0"],"prov":"J"},"abawd":{"col":"abawd","as":"bool","trueValues":["1"],"falseValues":["0"],"prov":"S"}},"files":{"cases":{"format":"delimited","delimiter":"|","columns":["CASE_NO","HH_SIZE","EARNED","UNEARNED","MEDICAL","DEPCARE","CHILDSUP","RENT","UTIL","HOMELESS","CAT_ELIG","ALLOT"]},"members":{"format":"jsonl","columns":["case_no","seq","age","disabled","abawd"]}}}';
const sampleHref = `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(JSON.parse(SAMPLE_MAPPING), null, 2))}`;
const readText = (f: File) =>
  new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(typeof r.result === "string" ? r.result : "");
    r.onerror = () => bad(new Error("That file could not be read"));
    r.readAsText(f);
  });

/** The layout of each jurisdiction's extract, who approved it, and the extracts loaded under it. */
export default function EligibilitySystem() {
  const { data, error, loading, reload } = useApi<View>("/api/iee");
  const focusRenewal = useUrlParam("section") === "renewal-review";
  useEffect(() => {
    if (!focusRenewal || loading) return;
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById("renewal-review");
      target?.scrollIntoView({ block: "start" });
      target?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusRenewal, loading]);
  const stepUp = useStepUp();
  const [state, setState] = useState<string>(
    S.pub?.brand?.jurisdictionId ?? "",
  );
  const [layout, setLayout] = useState("");
  const [reason, setReason] = useState("");
  const [rc, setRc] = useState<{
    id: string;
    state: string;
    month: string;
  } | null>(null);
  const [runs, setRuns] = useState<Record<string, Run[]>>({});
  const [results, setResults] = useState<{ id: string; rows: Result[] } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const loadRuns = async (id: string) => {
    try {
      const r = await api<Run[]>("GET", `/api/iee/extracts/${id}/runs`);
      setRuns((o) => ({ ...o, [id]: r }));
    } catch (e) {
      err(e);
    }
  };
  const showResults = async (id: string) => {
    try {
      setResults({
        id,
        rows: await api<Result[]>("GET", `/api/iee/runs/${id}/results`),
      });
    } catch (e) {
      err(e);
    }
  };
  const monthErr =
    rc && tried && !/^\d{4}-(0[1-9]|1[0-2])$/.test(rc.month)
      ? "Enter the sample month as year and month, for example 2026-09"
      : undefined;
  const runRecompute = async () => {
    setTried(true);
    if (!rc || !/^\d{4}-(0[1-9]|1[0-2])$/.test(rc.month) || !rc.state) return;
    setBusy(true);
    setRefused(null);
    try {
      await stepUp(() =>
        api("POST", `/api/iee/extracts/${rc.id}/recompute`, {
          stateCode: rc.state,
          sampleMonth: rc.month,
        }),
      );
      toast.success("Recalculation finished");
      await loadRuns(rc.id);
      setRc(null);
    } catch (e) {
      setRefused((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [ls, setLs] = useState("");
  const [label, setLabel] = useState("");
  const [cases, setCases] = useState<File | null>(null);
  const [members, setMembers] = useState<File | null>(null);
  const [rejects, setRejects] = useState<{ id: string; rows: Reject[] } | null>(
    null,
  );
  const pchk = useCheck([
    ["state", !!state, "Choose the jurisdiction"],
    [
      "layout",
      layout.trim().length > 2,
      "Choose the mapping file, or paste the mapping",
    ],
    [
      "reason",
      reason.trim().length >= 10,
      "Write at least 10 characters on why you are making this change",
    ],
  ]);
  const lchk = useCheck([
    ["ls", !!ls, "Choose a jurisdiction"],
    ["label", label.trim().length > 0, "Name where this extract came from"],
    ["cases", !!cases, "Choose the cases file"],
    ["members", !!members, "Choose the members file"],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const mine = S.me?.user?.id;
  const isDirector =
    S.me?.softwareOwner?.enabled === true ||
    S.me?.user?.roles?.includes("qc_director") === true;
  const states = Object.keys(data.active)
    .filter((s) => data.active[s])
    .sort((a, b) => a.localeCompare(b));

  const propose = pchk.submit(async () => {
    let mapping: unknown;
    try {
      mapping = JSON.parse(layout);
    } catch {
      toast.error(
        "The mapping is not valid JSON. Check the file and try again",
      );
      return;
    }
    try {
      await api("POST", "/api/iee/mappings", {
        stateCode: state,
        mapping,
        reason: reason.trim(),
      });
      toast.success(`Proposed. Next, the ${roleName("qc_director")} approves.`);
      setLayout("");
      setReason("");
      void reload();
    } catch (e) {
      err(e);
    }
  });
  const decide = async (id: string, what: "approve" | "reject") => {
    if ((notes[id] ?? "").trim().length < 10) {
      toast.error("Write at least 10 characters in the note for your decision");
      return;
    }
    try {
      await stepUp(() =>
        api("POST", `/api/iee/mappings/${id}/${what}`, {
          note: notes[id].trim(),
        }),
      );
      toast.success(
        what === "approve"
          ? "Approved. This mapping is now in force."
          : "Rejected",
      );
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const withdraw = async (id: string) => {
    try {
      await api("POST", `/api/iee/mappings/${id}/withdraw`);
      toast.success("Withdrawn");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const load = lchk.submit(async () => {
    try {
      const r = await api<{
        alreadyLoaded: boolean;
        nCases: number;
        nRejects: number;
      }>("POST", "/api/iee/extracts", {
        stateCode: ls,
        sourceLabel: label.trim(),
        cases: await readText(cases!),
        members: await readText(members!),
      });
      toast.success(
        r.alreadyLoaded
          ? "That exact extract was already loaded. Nothing was added."
          : `Loaded ${r.nCases} cases${r.nRejects ? `, ${r.nRejects} rows rejected` : ""}.`,
      );
      setLabel("");
      setCases(null);
      setMembers(null);
      void reload();
    } catch (e) {
      err(e);
    }
  });
  const showRejects = async (id: string) => {
    try {
      setRejects({
        id,
        rows: await api("GET", `/api/iee/extracts/${id}/rejects`),
      });
    } catch (e) {
      err(e);
    }
  };

  return (
    <>
      <PageHead
        title="Eligibility system"
        sub="How each jurisdiction's eligibility data is read into QC, and what has been loaded."
      />
      <Banner tone="info">
        The platform only reads. It never writes back to the eligibility system,
        and it recomputes every figure itself rather than trusting the system's
        own. A jurisdiction with no approved mapping has nothing to load.
      </Banner>

      {has("iee:read") && (
        <section id="renewal-review" tabIndex={-1} aria-label="Renewal review">
          <RenewalReview />
        </section>
      )}

      {!states.length ? (
        <p className="mb-4 text-base">
          <b>Approved mappings:</b> none yet.
          {has("iee:configure")
            ? ` Propose one below. The ${roleName("qc_director")} approves it.`
            : ` An agency administrator proposes one and the ${roleName("qc_director")} approves it.`}
        </p>
      ) : (
        <Panel
          title="Approved mappings"
          hint="One approved mapping per jurisdiction. A jurisdiction is never read with another jurisdiction's layout."
          className="mb-4"
        >
          <ul className="divide-y text-sm">
            {states.map((s) => (
              <li key={s} className="flex flex-wrap items-center gap-2 py-3">
                <b>{stateName(s)}</b>
                <Chip tone="ok">Version {data.active[s]!.version}</Chip>
                <span className="text-muted-foreground">
                  Layout version {data.active[s]!.mappingVersion}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {has("iee:configure") && (
        <Panel
          title="Propose a mapping"
          hint={`Nothing changes until the ${roleName("qc_director")} approves.`}
          className="mb-4"
        >
          <Form onSubmit={propose} check={pchk}>
            <PickField
              id={pchk.id("state")}
              error={pchk.err("state")}
              label="Jurisdiction"
              className="max-w-xs"
              value={state}
              onChange={setState}
              options={stateOpts(Object.keys(JURISDICTION_NAMES))}
            />
            <FileField
              id={pchk.id("layout")}
              error={pchk.err("layout")}
              label="Mapping file (JSON)"
              hint={
                <>
                  Says which column in each extract file holds each case fact.{" "}
                  <a
                    className="usa-link"
                    href={sampleHref}
                    download="sample-mapping.json"
                  >
                    Download a sample mapping
                  </a>{" "}
                  to see the format.
                </>
              }
              accept="application/json,.json"
              onFile={safely(async (f) => {
                if (f) setLayout(await readText(f));
              })}
            />
            {layout && (
              <p className="text-base">
                Mapping ready to send ({layout.length.toLocaleString("en-US")}{" "}
                characters).
              </p>
            )}
            <Disclosure summary="Paste the mapping instead">
              <AreaField
                label="Mapping"
                hint="Paste the whole mapping file here."
                rows={6}
                value={layout}
                onChange={(e) => setLayout(e.target.value)}
              />
            </Disclosure>
            <AreaField
              id={pchk.id("reason")}
              error={pchk.err("reason")}
              label="Why are you making this change?"
              hint={`At least 10 characters. This goes in the audit trail. ${reason.trim().length} typed.`}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <Actions>
              <Button type="submit">Send for approval</Button>
            </Actions>
          </Form>
        </Panel>
      )}

      {data.changes.length > 0 && (
        <Panel
          title="Mapping changes"
          hint="Newest first. Every step is in the audit trail."
          className="mb-4"
        >
          {
            <ul className="divide-y text-sm">
              {data.changes.map((c) => (
                <li key={c.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>{stateName(c.stateCode)}</b>
                    <Chip tone={TONE[c.status] ?? "neutral"}>
                      {WORDS[c.status] ?? c.status}
                    </Chip>
                    {c.version !== null && c.version !== undefined && (
                      <span className="text-xs">Version {c.version}</span>
                    )}
                    {c.testOnly && <Chip>Test only</Chip>}
                  </div>
                  <div className="mt-1 wrap-break-word">{c.reason}</div>
                  <div className="text-xs text-muted-foreground">
                    Proposed {fmtD(c.proposedAt)}
                    {c.decisionNote
                      ? ` · Decision note: ${c.decisionNote}`
                      : ""}
                  </div>
                  {c.status === "proposed" &&
                    isDirector &&
                    c.proposedBy !== mine && (
                      <AreaField
                        label="Note for your decision"
                        hint="At least 10 characters."
                        rows={2}
                        className="mt-2 max-w-xl"
                        value={notes[c.id] ?? ""}
                        onChange={(e) =>
                          setNotes({ ...notes, [c.id]: e.target.value })
                        }
                      />
                    )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.status === "proposed" &&
                      isDirector &&
                      (c.proposedBy !== mine ||
                        S.me?.softwareOwner?.soloApproval) && (
                        <>
                          <Button
                            size="sm"
                            onClick={safely(() => decide(c.id, "approve"))}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={safely(() => decide(c.id, "reject"))}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    {c.status === "proposed" && c.proposedBy === mine && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={safely(() => withdraw(c.id))}
                      >
                        Withdraw
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          }
        </Panel>
      )}

      {has("iee:load") && (
        <Panel
          title="Load an extract"
          hint="Read under the mapping approved for the jurisdiction. If either file is damaged, nothing is loaded."
          className="mb-4"
        >
          {!states.length ? (
            <Empty>
              Approve a mapping first. There is nothing to load an extract
              under.
            </Empty>
          ) : (
            <Form onSubmit={load} check={lchk}>
              <PickField
                id={lchk.id("ls")}
                error={lchk.err("ls")}
                label="Jurisdiction"
                value={ls}
                onChange={setLs}
                options={stateOpts(states)}
                className="max-w-xs"
              />
              <TextField
                id={lchk.id("label")}
                error={lchk.err("label")}
                label="Where is this extract from?"
                hint="For example: Nightly extract, 13 Oct."
                className="max-w-md"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
              <FileField
                id={lchk.id("cases")}
                error={lchk.err("cases")}
                label="Cases file"
                onFile={setCases}
              />
              <FileField
                id={lchk.id("members")}
                error={lchk.err("members")}
                label="Members file"
                onFile={setMembers}
              />
              <Actions>
                <Button type="submit">Load extract</Button>
              </Actions>
            </Form>
          )}
        </Panel>
      )}

      {has("iee:read") && <IeeSchedules states={states} />}

      {has("iee:read") && (
        <Panel
          title="Extracts loaded"
          hint="Loading the same file again adds nothing."
          className="mb-4"
        >
          {!data.extracts.length ? (
            <Empty>No extract has been loaded.</Empty>
          ) : (
            <ul className="divide-y text-sm">
              {data.extracts.map((x) => (
                <li key={x.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="wrap-break-word">{x.sourceLabel}</b>
                    <Chip tone={x.nRejects ? "warn" : "ok"}>
                      {x.nCases} cases
                      {x.nRejects ? `, ${x.nRejects} rejected` : ""}
                    </Chip>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Loaded {fmtD(x.loadedAt)} · layout version{" "}
                    {x.mappingVersion}
                  </div>
                  {x.nRejects > 0 && (
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={safely(() => showRejects(x.id))}
                      >
                        Why were rows rejected?
                      </Button>
                    </div>
                  )}
                  {has("iee:load") && (
                    <div className="mt-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTried(false);
                          setRefused(null);
                          setRc({ id: x.id, state: "", month: "" });
                          void loadRuns(x.id);
                        }}
                      >
                        Recompute every case
                      </Button>
                    </div>
                  )}
                  {rc?.id === x.id && (
                    <Form
                      onSubmit={safely(runRecompute)}
                      className="mt-3 max-w-md"
                    >
                      {refused && (
                        <Banner tone="bad">
                          <b>Not run.</b> {refused}
                        </Banner>
                      )}
                      <PickField
                        id={`rc-state-${x.id}`}
                        label="Jurisdiction"
                        hint="The jurisdiction whose rules apply."
                        value={rc.state}
                        error={
                          tried && !rc.state
                            ? "Choose a jurisdiction"
                            : undefined
                        }
                        onChange={(v) => setRc({ ...rc, state: v })}
                        options={stateOpts(
                          Object.keys(data.active).sort((a, b) =>
                            a.localeCompare(b),
                          ),
                        )}
                      />
                      <TextField
                        id={`rc-month-${x.id}`}
                        label="Sample month"
                        hint={`Year and month, for example 2026-09. The review date falls in this month (${cite("review_date_month")}). It sets the benefit tables and allowances used.`}
                        inputMode="numeric"
                        autoComplete="off"
                        value={rc.month}
                        onChange={(e) =>
                          setRc({ ...rc, month: e.target.value })
                        }
                        error={monthErr}
                      />
                      <Actions>
                        <Button type="submit" disabled={busy}>
                          {busy ? "Recomputing…" : "Run recompute"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setRc(null)}
                        >
                          Close without saving
                        </Button>
                      </Actions>
                    </Form>
                  )}
                  {(runs[x.id] ?? []).length > 0 && (
                    <ul className="mt-3 space-y-2 text-xs">
                      {runs[x.id].map((r) => (
                        <li key={r.id} className="border-t pt-2">
                          <b>
                            {stateName(r.stateCode)} · {fmtM(r.sampleMonth)}
                          </b>{" "}
                          · run {fmtD(r.runAt)} · {r.done} of {r.nCases} cases
                          {r.complete ? "" : " (not finished)"}
                          <div className="mt-1 flex flex-wrap gap-2">
                            {(
                              [
                                "match",
                                "variance",
                                "unavailable",
                                "error",
                              ] as const
                            ).map((k) => (
                              <Chip
                                key={k}
                                tone={
                                  k === "match"
                                    ? "ok"
                                    : k === "variance"
                                      ? "warn"
                                      : k === "error"
                                        ? "bad"
                                        : "neutral"
                                }
                              >
                                {r.counts[k] ?? 0} {RESULT[k]}
                              </Chip>
                            ))}
                          </div>
                          <div className="mt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={safely(() => showResults(r.id))}
                            >
                              Show cases that need a look
                            </Button>
                          </div>
                          {results?.id === r.id &&
                            (results.rows.length ? (
                              <ul className="mt-2 list-disc pl-5">
                                {results.rows.map((z) => (
                                  <li
                                    key={z.caseKey}
                                    className="wrap-break-word"
                                  >
                                    {RESULT[z.status] ?? z.status}:{" "}
                                    {z.status === "variance"
                                      ? `recomputed ${usd(z.recomputedCents)}, agency ${usd(z.agencyCents)}`
                                      : (z.detail ?? "").replace(/_/g, " ")}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="mt-2">
                                Every case matched the agency's figure.
                              </p>
                            ))}
                        </li>
                      ))}
                    </ul>
                  )}
                  {rejects?.id === x.id && (
                    <ul className="mt-2 list-disc pl-5 text-xs">
                      {rejects.rows.map((r, i) => (
                        <li key={i}>
                          {r.source}
                          {r.line !== null && r.line !== undefined
                            ? `, line ${r.line}`
                            : ""}
                          : {r.reason.replace(/_/g, " ")}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </>
  );
}
