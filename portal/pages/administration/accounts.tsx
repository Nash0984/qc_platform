// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Manages agency accounts, role changes and account recovery.
 * @module pages/administration/accounts
 * @remarks Data handled: signed-in account and agency access information.
 * Access: server-authorized pages; audit verification additionally requires audit:verify.
 */
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import {
  Actions,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { S, api, roleName, roleWords } from "@/lib/api";
import { gradeWords } from "@/lib/grades";
import { useApi } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/terms";
import { useState } from "react";
import { toast } from "sonner";
import type { HowItWorks } from "./access_types";

/** The server's reply when a privileged role waits for the role of gate HG-14 (SEC-101(c)). */
interface HeldReply {
  roleGrant?: { id: string; roles: string[] };
}

/** Says which roles wait and who decides (`decider`, the role of gate HG-14), in the roles' display names. Empty when nothing waits. */
function waitingNote(r: HeldReply | undefined, decider: string): string {
  const roles = r?.roleGrant?.roles ?? [];
  if (!roles.length) return "";
  const names = roles.map(roleName);
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return names.length === 1
    ? `The ${list} role waits for the ${decider} to approve it.`
    : `The ${list} roles wait for the ${decider} to approve them.`;
}

interface AdminUser {
  id: string;
  display_name: string;
  email: string;
  kind?: string;
  totp?: boolean;
  keys?: number;
  agencyMfa?: string | null;
  roles: string[];
  grade?: string | null;
  status?: string;
}

/** "Authenticator, 2 security keys" or "Not set up". */
const factors = (x: AdminUser) => {
  if (x.kind === "service") return "API key";
  const f = [
    x.totp && "Authenticator app",
    x.keys && (x.keys === 1 ? "1 security key" : `${x.keys} security keys`),
  ]
    .filter(Boolean)
    .join(", ");
  if (x.agencyMfa)
    return `Agency sign-in: ${x.agencyMfa}${f ? `; QC recovery: ${f}` : ""}`;
  return f || <Chip tone="warn">Not set up</Chip>;
};

const noFactor = (x: AdminUser) =>
  x.kind !== "service" && !x.agencyMfa && !x.totp && !x.keys;

interface RoleChange {
  at: string;
  account: string;
  by: string;
  added: string[];
  removed: string[];
}

const roleChangeWords = (c: RoleChange) =>
  [
    c.added.length && `Added ${c.added.map(roleName).join(", ")}`,
    c.removed.length && `Removed ${c.removed.map(roleName).join(", ")}`,
  ]
    .filter(Boolean)
    .join(". ") || "No change";

export function Users() {
  const u = useApi<AdminUser[]>("/api/admin/users");
  const changes = useApi<RoleChange[]>("/api/admin/role-changes");
  const h = useApi<HowItWorks>("/api/how-it-works");
  const grades = useApi<string[]>("/api/grades");
  const [nu, setNu] = useState({
    email: "",
    name: "",
    office: "",
    role: "",
    password: "",
  });
  const [err, setErr] = useState("");
  const [adding, setAdding] = useState(false);
  const [roleFor, setRoleFor] = useState<AdminUser | null>(null);
  const [newRole, setNewRole] = useState("");
  const [newGrade, setNewGrade] = useState("");
  const [key, setKey] = useState("");
  /** The account being turned off (on: false) or back on (on: true), and the reason the audit log keeps. */
  const [sw, setSw] = useState<{ who: AdminUser; on: boolean } | null>(null);
  const [swWhy, setSwWhy] = useState("");
  const [q, setQ] = useState("");
  const [onlyNo, setOnlyNo] = useState(false);
  const localDemoAccounts =
    S.pub?.localSignIn === "demo" &&
    S.pub?.providers.length === 0 &&
    S.pub?.environment !== "production";
  const chk = useCheck([
    [
      "email",
      /^[^@\s]+@[^@\s]+$/.test(nu.email),
      "Enter an email address, for example name@agency.example",
    ],
    ["name", nu.name.trim().length > 0, "Enter the person's name"],
    ["role", !!nu.role, "Choose a role"],
    [
      "pw",
      !localDemoAccounts || nu.password.length > 0,
      "Enter a temporary password",
    ],
  ]);
  // The server keeps the reason on the audit row and asks for 3 to 500 characters.
  /** A privileged account turns back on through a request to the decider, which takes no reason here. */
  const swAsk =
    !!sw?.on && sw.who.roles.some((r) => !!h.data?.roles[r]?.privileged);
  const swChk = useCheck([
    [
      "why",
      swAsk || (swWhy.trim().length >= 3 && swWhy.trim().length <= 500),
      `Enter why you are turning ${sw?.on ? "on" : "off"} this account, in 3 to 500 characters.`,
    ],
  ]);
  if (u.loading || h.loading) return <Loading />;
  const error = u.error ?? h.error;
  if (error) return <ErrorBox e={error} />;
  const roles = Object.keys(h.data!.roles).filter(
    (r) => r !== "service_adapter" && r !== "software_owner",
  );
  /** Who decides privileged role requests, in the agency's own words, from gate HG-14 in the settings. */
  const decider = roleWords(
    h.data!.gates.find((g) => g.id === "HG-14")?.requiredRole ?? "",
  );
  const roleDefs = new Map(Object.entries(h.data!.roles));
  const privileged = (r: string) => !!roleDefs.get(r)?.privileged;
  /** A turned-off account that keeps a privileged role turns back on only when the decider approves a request. */
  const askToTurnOn = (who: AdminUser | null, r: string) =>
    who?.status === "disabled" && privileged(r);
  const gradeList = grades.data ?? [];
  /** Roles that work cases carry a grade; the grade decides whose cases a reviewer may also read (DQ-1). */
  const graded = (r: string) =>
    gradeList.length > 0 &&
    !!roleDefs.get(r)?.permissions?.includes("case:work:assigned");
  const saveRole = async () => {
    try {
      const same = roleFor!.roles.length === 1 && roleFor!.roles[0] === newRole;
      if (!same || askToTurnOn(roleFor, newRole)) {
        const r = await api<HeldReply>(
          "POST",
          `/api/admin/users/${roleFor!.id}/roles`,
          { roles: [newRole] },
        );
        if (same)
          toast.success(
            `Request sent to the ${decider}. The account turns back on when they approve it.`,
          );
        else if (r.roleGrant)
          toast.success(
            `Request sent to the ${decider}. ${roleFor!.display_name} keeps their current role until they approve ${roleName(newRole)}.`,
          );
        else
          toast.success(
            `${roleFor!.display_name}'s role is now ${roleName(newRole)}.`,
          );
      }
      if (graded(newRole) && newGrade !== (roleFor!.grade ?? ""))
        await api("PUT", `/api/users/${roleFor!.id}/grade`, {
          grade: newGrade || null,
        });
      setRoleFor(null);
      void u.reload();
      void changes.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const create = async () => {
    try {
      setErr("");
      const made = await api<HeldReply>("POST", "/api/admin/users", {
        email: nu.email,
        name: nu.name,
        office: nu.office || undefined,
        roles: [nu.role],
        password: localDemoAccounts ? nu.password : undefined,
      });
      setNu({ email: "", name: "", office: "", role: "", password: "" });
      setAdding(false);
      void u.reload();
      toast.success(`Account created. ${waitingNote(made, decider)}`.trim());
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const set =
    (k: keyof typeof nu) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setNu({ ...nu, [k]: e.target.value });
  const all = u.data ?? [];
  const missing = all.filter(noFactor).length;
  const t = q.trim().toLowerCase();
  const shown = all.filter(
    (x) =>
      (!onlyNo || noFactor(x)) &&
      (!t || `${x.display_name} ${x.email}`.toLowerCase().includes(t)),
  );
  const newKey = async (x: AdminUser) => {
    try {
      setKey(
        (
          await api<{ key: string }>(
            "POST",
            `/api/admin/users/${x.id}/api-key`,
            {},
          )
        ).key,
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  /** Puts the turn-off or turn-on dialog away and forgets its reason and errors, so the next account starts with an empty field. */
  const closeSw = () => {
    setSw(null);
    setSwWhy("");
    swChk.reset();
  };
  /** Turning back on an account with a privileged role is a role request for the decider that keeps every role the account has. */
  const askOn = (x: AdminUser) => setSw({ who: x, on: true });
  const switchAccount = async () => {
    const { who, on } = sw!;
    try {
      if (on && who.roles.some(privileged)) {
        await api("POST", `/api/admin/users/${who.id}/roles`, {
          roles: who.roles,
        });
        toast.success(
          `Request sent to the ${decider}. ${who.display_name}'s account turns back on, with the same roles, when they approve it.`,
        );
        closeSw();
        void u.reload();
        return;
      }
      await api(
        "POST",
        `/api/admin/users/${who.id}/${on ? "enable" : "disable"}`,
        { reason: swWhy.trim() },
      );
      toast.success(
        `${who.display_name}'s account is turned ${on ? "on" : "off"}`,
      );
      closeSw();
      void u.reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <PageHead
        title="Accounts"
        sub="Administrators manage accounts and roles. They have no access to cases or to the audit log."
        actions={
          localDemoAccounts ? (
            <Button onClick={() => setAdding(true)}>Create an account</Button>
          ) : undefined
        }
      />
      {!localDemoAccounts && (
        <Banner tone="info">
          {S.pub?.providers.length
            ? "Staff accounts and roles come from the agency sign-in system. Use its group mapping or SCIM; QC does not issue staff passwords."
            : "Staff sign-in is not configured for this deployment. Set up the agency identity provider before adding staff accounts."}
        </Banner>
      )}
      {missing > 0 && (
        <Banner tone="warn">
          {missing === 1 ? "1 person has" : `${missing} people have`} no second
          sign-in step set up. They are asked to set one up when they next sign
          in.{" "}
          <Button type="button" variant="link" onClick={() => setOnlyNo(true)}>
            Show only these people
          </Button>
        </Banner>
      )}
      <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
        <TextField
          label="Find an account"
          hint="Name or email"
          type="search"
          className="w-full sm:w-72"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <div className="min-h-11">
          <CheckRow
            label="Only accounts with no second sign-in step"
            checked={onlyNo}
            onChange={setOnlyNo}
          />
        </div>
      </div>
      <p className="mb-2 text-sm text-muted-foreground" role="status">
        Showing {shown.length} of {all.length} accounts.
      </p>
      <Panel className="p-0">
        {shown.length === 0 ? (
          <Empty>
            No accounts match. Clear the search or the "Only accounts with no
            second sign-in step" box.
          </Empty>
        ) : (
          <Table aria-label="Accounts">
            <TableHeader>
              <TableRow>
                {[
                  "Account",
                  "Roles",
                  "Second sign-in step",
                  "Status",
                  "Actions",
                ].map((x) => (
                  <TableHead key={x}>{x}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((x) => (
                <TableRow key={x.id}>
                  <TableCell>
                    <div>{x.display_name}</div>
                    <div className="break-all text-sm text-muted-foreground">
                      {x.email}
                    </div>
                  </TableCell>
                  <TableCell>
                    {x.roles.map((r) => (
                      <Chip key={r} className="mr-1">
                        {roleName(r)}
                      </Chip>
                    ))}
                    {x.grade && (
                      <span className="text-sm text-muted-foreground">
                        {gradeWords(x.grade)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{factors(x)}</TableCell>
                  <TableCell>
                    {x.status
                      ? x.status[0].toUpperCase() + x.status.slice(1)
                      : ""}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      {x.kind === "service" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => void newKey(x)}
                        >
                          New API key
                          <span className="usa-sr-only">
                            {" "}
                            for {x.display_name}
                          </span>
                        </Button>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRoleFor(x);
                              setNewRole(x.roles[0]);
                              setNewGrade(x.grade ?? "");
                            }}
                          >
                            Change role or grade
                            <span className="usa-sr-only">
                              {" "}
                              for {x.display_name}
                            </span>
                          </Button>
                          {x.status === "active" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSw({ who: x, on: false })}
                            >
                              Turn off
                              <span className="usa-sr-only">
                                {" "}
                                {x.display_name}'s account
                              </span>
                            </Button>
                          )}
                          {x.status === "disabled" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => askOn(x)}
                            >
                              Turn on
                              <span className="usa-sr-only">
                                {" "}
                                {x.display_name}'s account
                              </span>
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Panel
        title="Role changes"
        hint="The latest changes, newest first."
        className="mt-4"
      >
        {!changes.data?.length ? (
          <Empty>No role has been changed yet.</Empty>
        ) : (
          <Table aria-label="Role changes">
            <TableHeader>
              <TableRow>
                {["When", "Account", "Change", "Changed by"].map((x) => (
                  <TableHead key={x}>{x}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {changes.data.map((c) => (
                <TableRow key={`${c.at} ${c.account}`}>
                  <TableCell>{fmtDateTime(c.at)}</TableCell>
                  <TableCell>{c.account}</TableCell>
                  <TableCell>{roleChangeWords(c)}</TableCell>
                  <TableCell>{c.by}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create an account</DialogTitle>
            <DialogDescription>
              The person signs in with the temporary password, then sets their
              own.
            </DialogDescription>
          </DialogHeader>
          <Form check={chk} onSubmit={chk.submit(create)}>
            <TextField
              id={chk.id("email")}
              error={chk.err("email")}
              label="Email"
              type="email"
              autoComplete="off"
              value={nu.email}
              onChange={set("email")}
            />
            <TextField
              id={chk.id("name")}
              error={chk.err("name")}
              label="Name"
              value={nu.name}
              onChange={set("name")}
            />
            <TextField
              optional
              label="Office"
              value={nu.office}
              onChange={set("office")}
            />
            <PickField
              id={chk.id("role")}
              error={chk.err("role")}
              label="Role"
              value={nu.role}
              onChange={(v) => setNu({ ...nu, role: v })}
              options={roles.map((r) => ({ value: r, label: roleName(r) }))}
            />
            <TextField
              id={chk.id("pw")}
              error={chk.err("pw")}
              label="Temporary password"
              hint="The person changes it when they first sign in."
              type="password"
              autoComplete="new-password"
              value={nu.password}
              onChange={set("password")}
            />
            {err && (
              <div role="alert" className="usa-alert usa-alert--error">
                <div className="usa-alert__body">
                  <p className="usa-alert__text">{err}</p>
                </div>
              </div>
            )}
            <Actions>
              <Button type="submit">Create account</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setAdding(false)}
              >
                Close without saving
              </Button>
            </Actions>
          </Form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!sw} onOpenChange={(o) => !o && closeSw()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Turn {sw?.on ? "on" : "off"} {sw?.who.display_name}'s account?
            </DialogTitle>
            <DialogDescription>
              {swAsk
                ? `${sw.who.display_name} has a privileged role, so the ${decider} must approve turning the account back on. The account keeps all its roles.`
                : sw?.on
                  ? `${sw.who.display_name} can sign in again.`
                  : `${sw?.who.display_name} is signed out now and cannot sign in until an agency administrator turns the account back on.`}
            </DialogDescription>
          </DialogHeader>
          <Form check={swChk} onSubmit={swChk.submit(switchAccount)}>
            {!swAsk && (
              <TextField
                id={swChk.id("why")}
                error={swChk.err("why")}
                label={`Why are you turning ${sw?.on ? "on" : "off"} this account?`}
                hint="The audit log keeps this reason."
                value={swWhy}
                onChange={(e) => setSwWhy(e.target.value)}
              />
            )}
            <Actions>
              <Button
                type="submit"
                variant={sw?.on ? "default" : "destructive"}
              >
                {swAsk
                  ? "Send request"
                  : `Turn ${sw?.on ? "on" : "off"} account`}
              </Button>
              <Button type="button" variant="ghost" onClick={closeSw}>
                {sw?.on ? "Keep account off" : "Keep account on"}
              </Button>
            </Actions>
          </Form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!roleFor} onOpenChange={(o) => !o && setRoleFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Change role or grade for {roleFor?.display_name}
            </DialogTitle>
            <DialogDescription>
              A new role signs the person out everywhere, and they must sign in
              again.
            </DialogDescription>
          </DialogHeader>
          <PickField
            label="Role"
            value={newRole}
            onChange={setNewRole}
            options={roles.map((r) => ({ value: r, label: roleName(r) }))}
          />
          {privileged(newRole) && !roleFor?.roles.includes(newRole) && (
            <p className="usa-hint">
              {roleName(newRole)} is a privileged role. The {decider} must
              approve it before the person gets it.
            </p>
          )}
          {askToTurnOn(roleFor, newRole) && (
            <p className="usa-hint">
              This account is turned off and has a privileged role. Send the
              request, and the account turns back on when the {decider} approves
              it.
            </p>
          )}
          {graded(newRole) && (
            <PickField
              label="Reviewer grade"
              hint="A higher grade can open, but not change, the cases of lower grades who have the same supervisor."
              optional
              placeholder="Not set"
              value={newGrade}
              onChange={setNewGrade}
              options={gradeList.map((g) => ({
                value: g,
                label: gradeWords(g),
              }))}
            />
          )}
          <Actions>
            <Button onClick={() => void saveRole()}>
              {askToTurnOn(roleFor, newRole) ? "Send request" : "Save"}
            </Button>
            <Button variant="ghost" onClick={() => setRoleFor(null)}>
              Keep current role
            </Button>
          </Actions>
        </DialogContent>
      </Dialog>
      <Dialog open={!!key} onOpenChange={(o) => !o && setKey("")}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>API key</DialogTitle>
            <DialogDescription>
              This key is shown only once. Copy it now and give it to your
              technical team to store safely.
            </DialogDescription>
          </DialogHeader>
          <pre className="mono break-all rounded bg-secondary p-3 text-sm whitespace-pre-wrap">
            {key}
          </pre>
          <Button onClick={() => setKey("")}>Done</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
