// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Access settings: what each role may do now and what the State has changed from its policy files, plus propose, approve, concur, reject, withdraw and roll back a change.
 * @module pages/AccessSettings
 * @see docs/ROLE_MODEL.md (Changing who sees what)
 * @remarks
 * Data handled: Role and permission names, user ids and free-text reasons. No case or personal data.
 * Access: Open the page with access:read. Proposing and rolling back need access:propose; approving needs access:approve with step-up; concurring needs policy:concur with step-up. The server checks the same permissions and the legal floor; this page only mirrors the floor to save a round trip.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, has, fmtD, S } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, CheckRow, Form, PickField, TextField } from "@/components/app/form";
import { Banner, Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";

type Role = { permissions: string[]; casework: boolean; postTransmissionOnly?: boolean; duties?: { text: string; source: string }[] };
type Change = { id: string; version: number | null; status: string; changes: { role: string; add: string[]; remove: string[] }[]; reason: string; basis_kind: string; basis_text: string; effective_at: string; proposed_by: string; proposed_at: string; approved_at?: string; concurred_at?: string; decision_note?: string; rollback_of?: string };
type View = { baseline: Record<string, Role>; effective: Record<string, Role>; changes: Change[] };

const TONE: Record<string, "ok" | "warn" | "bad" | "neutral" | "info"> = { proposed: "warn", approved: "info", scheduled: "info", active: "ok", rejected: "bad", withdrawn: "neutral", superseded: "neutral" };
const WORDS: Record<string, string> = { proposed: "Waiting for director approval", approved: "Waiting for security manager", scheduled: "Approved, starts on its date", active: "In force", rejected: "Rejected", withdrawn: "Withdrawn", superseded: "Replaced by a rollback" };
/** Permissions the editor never changes (the server refuses them too). They are shown, not offered. */
const LOCKED = (p: string) => /^(access|breakglass|audit):/.test(p) || p === "policy:concur" || p === "user:admin" || p === "config:admin";
const roleName = (r: string) => { const t = r.split("_").map((w) => (w === "qc" || w === "fns" ? w.toUpperCase() : w)).join(" "); return t[0].toUpperCase() + t.slice(1); };
const err = (e: unknown) => {
  const d = (e as ApiError).detail as { problems?: string[] } | undefined;
  toast.error(d?.problems?.length ? `${(e as Error).message} ${d.problems.join("; ")}` : (e as Error).message);
};

/** Roles, as the State's files set them and as they stand now, with every change signed off by three different people. */
export default function AccessSettings() {
  const { data, error, loading, reload } = useApi<View>("/api/access");
  const stepUp = useStepUp();
  const [role, setRole] = useState(""); const [want, setWant] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState(""); const [kind, setKind] = useState("operational"); const [basis, setBasis] = useState(""); const [when, setWhen] = useState("");
  const [note, setNote] = useState("");
  const catalog = useMemo(() => [...new Set(Object.values(data?.effective ?? {}).flatMap((r) => r.permissions))].sort(), [data]);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />; if (!data) return null;

  const current = new Set(data.effective[role]?.permissions ?? []);
  const diff = { add: catalog.filter((p) => want[p] && !current.has(p)), remove: catalog.filter((p) => want[p] === false && current.has(p)) };
  const pick = (r: string) => { setRole(r); setWant(Object.fromEntries((data.effective[r]?.permissions ?? []).map((p) => [p, true]))); };
  const mine = S.me?.user?.id as string | undefined;

  const propose = async () => {
    try { await api("POST", "/api/access/changes", { changes: [{ role, ...diff }], reason: reason.trim(), basisKind: kind, basisText: basis.trim(), ...(when ? { effectiveAt: new Date(when).toISOString() } : {}) });
      toast.success("Proposed. The State QC director approves next."); setRole(""); setWant({}); setReason(""); setBasis(""); setWhen(""); reload(); } catch (e) { err(e); }
  };
  const decide = async (id: string, what: "approve" | "concur" | "reject") => {
    try { await stepUp(() => api("POST", `/api/access/changes/${id}/${what}`, { note: note.trim() })); toast.success(what === "reject" ? "Rejected" : what === "approve" ? "Approved. The security manager concurs next." : "Concurred"); setNote(""); reload(); } catch (e) { err(e); }
  };
  const simple = async (id: string, what: "withdraw" | "rollback") => {
    try { await api("POST", `/api/access/changes/${id}/${what}`, what === "rollback" ? { reason: note.trim() || "Rolled back", basisKind: "operational", basisText: note.trim() || "Rolled back by the administrator" } : {}); toast.success(what === "withdraw" ? "Withdrawn" : "Rollback proposed. It needs the same approvals."); setNote(""); reload(); } catch (e) { err(e); }
  };
  const changed = (r: string) => { const b = new Set(data.baseline[r]?.permissions ?? []), c = new Set(data.effective[r]?.permissions ?? []); return { add: [...c].filter((p) => !b.has(p)), remove: [...b].filter((p) => !c.has(p)) }; };
  const noteOk = note.trim().length >= 10;

  return (
    <>
      <PageHead title="Access settings" sub="What each role may do in this State, and who signed off every change." />
      <Banner tone="info">Some limits cannot be changed here: federal reviewers cannot be blocked, the administrator holds no case access, committee-type roles see nothing before results go to FNS, and a reviewer cannot clear their own case.</Banner>

      <Panel title="Roles in force" hint="Changes from the State's policy files are marked." className="mb-4">
        <div className="overflow-x-auto"><table className="usa-table w-full text-sm">
          <caption className="sr-only">Roles, their permission counts and changes from the State's policy files</caption>
          <thead><tr><th scope="col">Role</th><th scope="col">Permissions</th><th scope="col">Changed from policy files</th></tr></thead>
          <tbody>{Object.keys(data.effective).sort().map((r) => { const c = changed(r); return (
            <tr key={r}>
              <th scope="row">{roleName(r)}{data.effective[r].postTransmissionOnly && <span className="ml-2"><Chip>after transmission only</Chip></span>}</th>
              <td><details><summary>{data.effective[r].permissions.length} permissions</summary><p className="mt-1 break-words text-xs">{[...data.effective[r].permissions].sort().join(", ")}</p></details></td>
              <td>{c.add.length + c.remove.length === 0 ? <span className="text-muted-foreground">None</span> : <>{c.add.length > 0 && <div>Added: {c.add.join(", ")}</div>}{c.remove.length > 0 && <div>Removed: {c.remove.join(", ")}</div>}</>}</td>
            </tr>); })}</tbody>
        </table></div>
      </Panel>

      {has("access:propose") && (
        <Panel title="Propose a change" hint="Nothing changes until the director approves and the security manager concurs." className="mb-4">
          <Form onSubmit={propose}>
            <PickField label="Role" value={role} onChange={pick} options={Object.keys(data.effective).sort().map((r) => ({ value: r, label: roleName(r) }))} className="max-w-sm" />
            {role && (
              <fieldset className="mb-4"><legend className="font-semibold">What {roleName(role)} may do</legend>
                <p className="text-sm text-muted-foreground">Locked items are controlled by the process itself and cannot be changed here.</p>
                <div className="mt-2 grid gap-x-6 sm:grid-cols-2">{catalog.map((p) => LOCKED(p)
                  ? <span key={p} className="flex min-h-11 items-center gap-2 text-muted-foreground"><span aria-hidden>🔒</span>{p}{current.has(p) ? " (held)" : ""}</span>
                  : <CheckRow key={p} label={p} checked={!!want[p]} onChange={(v) => setWant({ ...want, [p]: v })} />)}</div>
              </fieldset>)}
            {role && <p role="status" className="mb-3 text-sm">{diff.add.length + diff.remove.length === 0 ? "No change yet." : <>Adds: {diff.add.join(", ") || "nothing"}. Removes: {diff.remove.join(", ") || "nothing"}.</>}</p>}
            <AreaField label="Why is this needed?" hint="At least 10 characters." rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            <PickField label="Basis" value={kind} onChange={setKind} options={[{ value: "legal", label: "Legal (cite the rule)" }, { value: "operational", label: "Operational" }]} className="max-w-sm" />
            <AreaField label={kind === "legal" ? "Which rule requires it?" : "What operational need does it meet?"} hint="At least 10 characters." rows={2} value={basis} onChange={(e) => setBasis(e.target.value)} />
            <TextField label="Starts on" optional hint="Leave blank to start as soon as it is signed off." type="datetime-local" className="max-w-sm" value={when} onChange={(e) => setWhen(e.target.value)} />
            <Actions><Button type="submit" disabled={!role || diff.add.length + diff.remove.length === 0 || reason.trim().length < 10 || basis.trim().length < 10}>Send for approval</Button></Actions>
          </Form>
        </Panel>)}

      <Panel title="Changes" hint="Newest first. Every step is in the audit trail.">
        {(has("access:approve") || has("policy:concur") || has("access:propose")) && (
          <AreaField label="Note for your decision or rollback" hint="At least 10 characters. Required to approve, concur or reject." rows={2} value={note} onChange={(e) => setNote(e.target.value)} />)}
        {!data.changes.length ? <Empty>No access changes have been made. Roles are exactly as the State's policy files set them.</Empty> : (
          <ul className="divide-y text-sm">{data.changes.map((c) => (
            <li key={c.id} className="py-3">
              <Chip tone={TONE[c.status] ?? "neutral"}>{WORDS[c.status] ?? c.status}</Chip>{c.version != null && <span className="ml-2 text-xs">Version {c.version}</span>}{c.rollback_of && <span className="ml-2 text-xs">Rollback</span>}
              {c.changes.map((x) => <div key={x.role} className="mt-1"><b>{roleName(x.role)}</b>{x.add.length > 0 && <> adds {x.add.join(", ")}</>}{x.remove.length > 0 && <> · removes {x.remove.join(", ")}</>}</div>)}
              <div className="mt-1">{c.reason}</div>
              <div className="text-xs text-muted-foreground">{c.basis_kind === "legal" ? "Legal basis" : "Operational basis"}: {c.basis_text} · Proposed {fmtD(c.proposed_at)} · Starts {fmtD(c.effective_at)}{c.decision_note ? ` · Note: ${c.decision_note}` : ""}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                {c.status === "proposed" && has("access:approve") && <Button size="sm" disabled={!noteOk || c.proposed_by === mine} onClick={() => decide(c.id, "approve")}>Approve</Button>}
                {c.status === "approved" && has("policy:concur") && <Button size="sm" disabled={!noteOk} onClick={() => decide(c.id, "concur")}>Concur</Button>}
                {((c.status === "proposed" && has("access:approve")) || (c.status === "approved" && has("policy:concur"))) && <Button size="sm" variant="outline" disabled={!noteOk} onClick={() => decide(c.id, "reject")}>Reject</Button>}
                {["proposed", "approved"].includes(c.status) && c.proposed_by === mine && <Button size="sm" variant="outline" onClick={() => simple(c.id, "withdraw")}>Withdraw</Button>}
                {c.status === "active" && has("access:propose") && <Button size="sm" variant="outline" onClick={() => simple(c.id, "rollback")}>Propose rollback</Button>}
              </div>
            </li>))}</ul>)}
      </Panel>
    </>
  );
}
