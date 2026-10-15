// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Account administration (create accounts, change roles, disable, issue API keys), the audit log viewer with its hash-chain check, the How it works page, and the personal account page with passkey setup.
 * @module pages/Admin
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: Staff names, emails and roles; a temporary password is typed and sent to the server, and a new API key is shown once. Audit rows show action, outcome and a clipped detail. The server stores passwords hashed and API keys hashed.
 * Access: Users page: user:admin. Audit log: audit:read. How it works and My account: any signed-in user. Enforced by the route table in App and by the server.
 */
import { useState } from "react";
import { S, api, has, passkeyRegister, roleName } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Loading, ErrorBox, Chip, Banner } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Form, TextField, PickField, Actions, useCheck } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { toast } from "sonner";

export function Users() {
  const u = useApi<any[]>("/api/admin/users"); const h = useApi<any>("/api/how-it-works");
  const [nu, setNu] = useState({ email: "", name: "", office: "", role: "", password: "" }); const [err, setErr] = useState("");
  const [roleFor, setRoleFor] = useState<any>(null); const [newRole, setNewRole] = useState(""); const [key, setKey] = useState("");
  const chk = useCheck([["email", /.+@.+/.test(nu.email), "Enter an email address, for example name@agency.gov"], ["name", nu.name.trim().length > 0, "Enter the person's name"], ["role", !!nu.role, "Choose a role"], ["pw", nu.password.length > 0, "Enter a temporary password"]]);
  if (u.loading || h.loading) return <Loading />; if (u.error || h.error) return <ErrorBox e={(u.error || h.error)!} />;
  const roles = Object.keys(h.data.roles).filter((r) => r !== "service_adapter");
  const create = async () => { try { setErr(""); await api("POST", "/api/admin/users", { email: nu.email, name: nu.name, office: nu.office || undefined, roles: [nu.role], password: nu.password }); setNu({ email: "", name: "", office: "", role: "", password: "" }); u.reload(); toast.success("Account created"); } catch (e) { setErr((e as Error).message); } };
  const set = (k: keyof typeof nu) => (e: React.ChangeEvent<HTMLInputElement>) => setNu({ ...nu, [k]: e.target.value });
  return (
    <>
      <PageHead title="Accounts" sub="Administrators manage accounts and roles. They have no access to cases or to the audit log." />
      <Panel title="New account" className="mb-4">
        <Form check={chk} onSubmit={chk.submit(create)}>
          <div className="grid gap-6 sm:grid-cols-2">
            <TextField id={chk.id("email")} error={chk.err("email")} label="Email" type="email" autoComplete="off" value={nu.email} onChange={set("email")} />
            <TextField id={chk.id("name")} error={chk.err("name")} label="Name" value={nu.name} onChange={set("name")} />
            <TextField optional label="Office" value={nu.office} onChange={set("office")} />
            <PickField id={chk.id("role")} error={chk.err("role")} label="Role" value={nu.role} onChange={(v) => setNu({ ...nu, role: v })} options={roles.map((r) => ({ value: r, label: roleName(r) }))} />
            <TextField id={chk.id("pw")} error={chk.err("pw")} label="Temporary password" hint="The person changes it when they first sign in." type="password" autoComplete="new-password" value={nu.password} onChange={set("password")} />
          </div>
          {err && <div role="alert" className="usa-alert usa-alert--error"><div className="usa-alert__body"><p className="usa-alert__text">{err}</p></div></div>}
          <Actions><Button type="submit">Create account</Button></Actions>
        </Form>
      </Panel>
      <Panel className="hidden p-0 lg:block">
        <Table aria-label="Accounts"><TableHeader><TableRow>{["Account", "Roles", "Second factor", "Status", ""].map((x) => <TableHead key={x}>{x || <span className="sr-only">Actions</span>}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{(u.data ?? []).map((x) => (
            <TableRow key={x.id}><TableCell><div>{x.display_name}</div><div className="break-all text-xs text-gray-600">{x.email}</div></TableCell>
              <TableCell>{x.roles.map((r: string) => <Chip key={r} className="mr-1">{roleName(r)}</Chip>)}</TableCell>
              <TableCell>{x.kind === "service" ? "API key" : <>{x.totp ? "Authenticator " : ""}{x.keys ? `${x.keys} key(s)` : ""}{!x.totp && !x.keys && <Chip tone="warn">not set up</Chip>}</>}</TableCell>
              <TableCell>{x.status}</TableCell>
              <TableCell className="space-x-2 text-right">{x.kind === "service"
                ? <Button size="sm" variant="outline" onClick={async () => { try { setKey((await api("POST", `/api/admin/users/${x.id}/api-key`, {})).key); } catch (e) { toast.error((e as Error).message); } }}>New API key</Button>
                : <><Button size="sm" variant="outline" onClick={() => { setRoleFor(x); setNewRole(x.roles[0]); }}>Change role</Button><Button size="sm" variant="outline" onClick={async () => { try { await api("POST", `/api/admin/users/${x.id}/disable`, {}); u.reload(); } catch (e) { toast.error((e as Error).message); } }}>Disable</Button></>}</TableCell></TableRow>))}</TableBody></Table>
      </Panel>
      <ul className="m-0 grid list-none gap-3 p-0 lg:hidden" aria-label="Accounts">
        {(u.data ?? []).map((x) => (
          <li key={x.id} className="rounded border border-input bg-card p-4">
            <div className="font-semibold">{x.display_name}</div>
            <div className="break-all text-sm text-gray-600">{x.email}</div>
            <div className="mt-2 flex flex-wrap gap-1">{x.roles.map((r: string) => <Chip key={r}>{roleName(r)}</Chip>)}</div>
            <div className="mt-2 text-sm">Second factor: {x.kind === "service" ? "API key" : <>{x.totp ? "Authenticator " : ""}{x.keys ? `${x.keys} key(s)` : ""}{!x.totp && !x.keys && <Chip tone="warn">not set up</Chip>}</>} · {x.status}</div>
            <div className="mt-3 flex flex-wrap gap-2">{x.kind === "service"
                ? <Button size="sm" variant="outline" onClick={async () => { try { setKey((await api("POST", `/api/admin/users/${x.id}/api-key`, {})).key); } catch (e) { toast.error((e as Error).message); } }}>New API key</Button>
                : <><Button size="sm" variant="outline" onClick={() => { setRoleFor(x); setNewRole(x.roles[0]); }}>Change role</Button><Button size="sm" variant="outline" onClick={async () => { try { await api("POST", `/api/admin/users/${x.id}/disable`, {}); u.reload(); } catch (e) { toast.error((e as Error).message); } }}>Disable</Button></>}</div>
          </li>))}
      </ul>
      <Dialog open={!!roleFor} onOpenChange={(o) => !o && setRoleFor(null)}><DialogContent><DialogHeader><DialogTitle>Change role</DialogTitle><DialogDescription>The person is signed out everywhere and must sign in again.</DialogDescription></DialogHeader>
        <PickField label="New role" value={newRole} onChange={setNewRole} options={roles.map((r) => ({ value: r, label: roleName(r) }))} />
        <Button onClick={async () => { try { await api("POST", `/api/admin/users/${roleFor.id}/roles`, { roles: [newRole] }); setRoleFor(null); u.reload(); } catch (e) { toast.error((e as Error).message); } }}>Save</Button></DialogContent></Dialog>
      <Dialog open={!!key} onOpenChange={(o) => !o && setKey("")}><DialogContent><DialogHeader><DialogTitle>API key</DialogTitle><DialogDescription>Shown once. Store it in the adapter's secret store.</DialogDescription></DialogHeader><pre className="mono break-all rounded bg-secondary p-3 text-xs whitespace-pre-wrap">{key}</pre><Button onClick={() => setKey("")}>Done</Button></DialogContent></Dialog>
    </>
  );
}

export function Audit() {
  const canVerify = has("audit:verify"); const v = useApi<any>(canVerify ? "/api/audit/verify" : null); const a = useApi<any>("/api/audit");
  if (v.loading || a.loading) return <Loading />; if (v.error || a.error) return <ErrorBox e={(v.error || a.error)!} />;
  return (
    <>
      <PageHead title="Audit log" sub="Entries can only be added, never changed or deleted. Each entry is linked to the one before it with a SHA-256 hash, so any change shows up." />
      {v.data ? <Banner tone={v.data.ok ? "ok" : "bad"}>{v.data.ok ? `Log check passed: ${v.data.checked} entries, no break.` : `Log check failed at entry ${v.data.brokenAtSeq}: ${v.data.reason}`}</Banner> : <Banner tone="info">Your role can read the log but cannot run the log check. The security auditor does that.</Banner>}
      <Panel className="overflow-x-auto p-0">
        <Table aria-label="Audit log"><TableHeader><TableRow>{["#", "Time", "Action", "Outcome", "Resource", "Detail"].map((x) => <TableHead key={x}>{x || <span className="sr-only">Actions</span>}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{a.data.rows.map((r: any) => (
            <TableRow key={r.seq}><TableCell className="mono">{r.seq}</TableCell><TableCell className="mono text-xs">{String(r.ts).slice(0, 19).replace("T", " ")}</TableCell><TableCell>{r.action}</TableCell>
              <TableCell><Chip tone={r.outcome === "deny" || r.outcome === "failure" ? "bad" : "ok"}>{r.outcome}</Chip></TableCell><TableCell className="text-xs">{r.resource_type || ""}</TableCell>
              <TableCell className="mono text-xs">{String(r.detail).slice(0, 110)}</TableCell></TableRow>))}</TableBody></Table>
      </Panel>
    </>
  );
}

export function How() {
  const { data: h, error, loading } = useApi<any>("/api/how-it-works");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  return (
    <>
      <PageHead title="How it works" sub="Roles, duties and rules here are settings, not code. Your State can rename roles, change duties, add decision points, or change who decides what, without a software update. Each duty shows the public source it comes from. USDA's Food and Nutrition Administration (FNA, formerly FNS) is the federal agency." />
      <Panel title="Decisions a person must make" className="mb-4 overflow-x-auto">
        <Table aria-label="Decisions a person must make"><TableHeader><TableRow><TableHead>Decision point</TableHead><TableHead>Decision</TableHead><TableHead>Who</TableHead><TableHead>Extra check</TableHead></TableRow></TableHeader>
          <TableBody>{h.gates.map((g: any) => <TableRow key={g.id}><TableCell>{g.name}</TableCell><TableCell>{g.decides}</TableCell><TableCell>{h.roles[g.requiredRole]?.label ?? g.requiredRole}</TableCell><TableCell>{g.stepUp && <Chip tone="info">Needs a recent multi-factor sign-in</Chip>}</TableCell></TableRow>)}</TableBody></Table>
      </Panel>
      <Panel title="Jobs one person cannot combine" className="mb-4"><ul className="space-y-1 text-sm">{h.sod.map((s: any) => <li key={s.id}>{s.text}</li>)}{h.exclusions.map((e: string[]) => <li key={e.join()} className="text-xs text-muted-foreground">One person cannot hold both {e[0]} and {e[1]}</li>)}</ul></Panel>
      <div className="mb-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        {Object.entries<any>(h.roles).map(([k, r]) => (
          <Panel key={k} title={r.label} actions={<div className="flex gap-1">{r.kind === "service" && <Chip tone="warn">System account</Chip>}{r.postTransmissionOnly && <Chip tone="info">Sees results only after they go to FNA</Chip>}{r.readOnly && <Chip>View only</Chip>}</div>}>
            <ul className="mb-3 list-disc space-y-1 break-words pl-5 text-sm">{r.duties.map((d: any) => <li key={d.text}>{d.text} <span className="text-xs text-muted-foreground">({d.source})</span></li>)}</ul>
            <details className="text-xs"><summary className="cursor-pointer">Permission names (for administrators)</summary><div className="mt-2 flex flex-wrap gap-1">{r.permissions.map((p: string) => <Chip key={p} className="mono">{p}</Chip>)}</div></details>
          </Panel>))}
      </div>
      <Panel title="Benefit tables and error threshold"><ul className="space-y-1 break-words text-sm">{Object.entries<any>(h.params).map(([k, p]) => <li key={k}><span className="mono break-all">{k}</span> <Chip tone={p.verified ? "ok" : "warn"}>{p.verified ? "Checked" : "Not checked"}</Chip> <span className="text-xs text-muted-foreground">{p.source}</span></li>)}</ul></Panel>
    </>
  );
}

export function Account() {
  const m = S.me; const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  return (
    <>
      <PageHead title="My account" />
      <Panel className="mb-4"><div><b>{m.user.name}</b> · {m.user.email}</div><div className="text-xs text-muted-foreground">Roles: {m.user.roles.map(roleName).join(", ")} · Session assurance level {m.aal}</div></Panel>
      <Panel title="Security keys and passkeys" hint="Add a security key or passkey as another way to sign in and confirm decisions." className="mb-4">
        <Button onClick={async () => { try { await passkeyRegister("Passkey"); setMsg({ ok: true, t: "Passkey added." }); } catch (e) { setMsg({ ok: false, t: (e as Error).message }); } }}>Add a passkey</Button>
        {msg && <p role="status" className={`mt-2 text-sm ${msg.ok ? "text-ok" : "text-bad"}`}>{msg.t}</p>}
      </Panel>
      <Button variant="outline" onClick={async () => { try { await api("POST", "/api/auth/logout", {}); location.hash = ""; location.reload(); } catch (e) { toast.error((e as Error).message); } }}>Sign out</Button>
    </>
  );
}
