// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Access settings: what each role may do now and what the agency has changed from its policy files, plus propose, approve, concur, reject, withdraw and roll back a change. A configured software-owner solo approval is identified as a single-owner exception, not an independent review.
 * @module pages/access_settings
 * @see docs/ROLE_MODEL.md (Changing who sees what)
 * @remarks
 * Data handled: Role and permission names, user ids and free-text reasons. No case or personal data.
 * Access: Open the page with access:read. Proposing and rolling back need access:propose; approving needs access:approve with step-up; agreeing (concurring) needs policy:concur with step-up. The server checks the same permissions and the legal floor; this page only mirrors the floor to save a round trip.
 */
import { safely } from "@/lib/safely";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, has, fmtD, S, roleName } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { permissionGroupLabel, permissionLabel } from "@/lib/permission_labels";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  Banner,
  PageHead,
  Panel,
  SummaryBox,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** Permissions as plain words. The permission name stays in the tooltip for administrators. */
const Perms = ({
  list,
  none = "nothing",
}: {
  list: string[];
  none?: string;
}) =>
  list.length === 0 ? (
    <>{none}</>
  ) : (
    <>
      {list.map((p, i) => (
        <span key={p} title={p}>
          {i > 0 ? ", " : ""}
          {permissionLabel(p)}
        </span>
      ))}
    </>
  );

interface Role {
  permissions: string[];
  casework: boolean;
  postTransmissionOnly?: boolean;
  duties?: { text: string; source: string }[];
}
interface Change {
  id: string;
  version: number | null;
  status: string;
  changes: { role: string; add: string[]; remove: string[] }[];
  reason: string;
  basis_kind: string;
  basis_text: string;
  effective_at: string;
  proposed_by: string;
  proposed_at: string;
  approved_at?: string;
  concurred_at?: string;
  decision_note?: string;
  rollback_of?: string;
}
interface View {
  catalog: string[];
  baseline: Record<string, Role>;
  effective: Record<string, Role>;
  changes: Change[];
}

const TONE: Record<string, "ok" | "warn" | "bad" | "neutral" | "info"> = {
  proposed: "warn",
  approved: "info",
  scheduled: "info",
  active: "ok",
  rejected: "bad",
  withdrawn: "neutral",
  superseded: "neutral",
};
const WORDS: Record<string, string> = {
  proposed: "Waiting for director approval",
  approved: "Waiting for security manager",
  scheduled: "Approved, starts on its date",
  active: "In force",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
  superseded: "No longer in force",
};
/** Permissions the editor never changes (the server refuses them too). They are shown, not offered. */
const LOCKED = (p: string) =>
  /^(access|breakglass|audit):/.test(p) ||
  p === "policy:concur" ||
  p === "user:admin" ||
  p === "config:admin";
const err = (e: unknown) => {
  const d = (e as ApiError).detail as { problems?: string[] } | undefined;
  toast.error(
    d?.problems?.length
      ? `${(e as Error).message} ${d.problems.join("; ")}`
      : (e as Error).message,
  );
};

/** Roles, as the jurisdiction's files set them and as they stand now, with every change signed off by three different people. */
export default function AccessSettings() {
  const { data, error, loading, reload } = useApi<View>("/api/access");
  const stepUp = useStepUp();
  const [role, setRole] = useState("");
  const [want, setWant] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState("");
  const [kind, setKind] = useState("operational");
  const [basis, setBasis] = useState("");
  const [when, setWhen] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [open, setOpen] = useState(false);
  const catalog = useMemo(() => data?.catalog ?? [], [data]);
  const current = new Set(data?.effective[role]?.permissions ?? []);
  const diff = {
    add: catalog.filter((p) => want[p] && !current.has(p)),
    remove: catalog.filter((p) => want[p] === false && current.has(p)),
  };
  const chk = useCheck([
    ["role", !!role, "Choose a role"],
    [
      "perms",
      !role || diff.add.length + diff.remove.length > 0,
      "Change at least one item this role may do",
    ],
    [
      "reason",
      reason.trim().length >= 10,
      "Write at least 10 characters on why this is needed",
    ],
    [
      "basis",
      basis.trim().length >= 10,
      "Write at least 10 characters on the basis",
    ],
  ]);
  const groups = useMemo(() => {
    const g: Record<string, string[]> = {};
    for (const p of catalog) (g[p.split(":")[0]] ??= []).push(p);
    return Object.entries(g);
  }, [catalog]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data) return null;

  const pick = (r: string) => {
    setRole(r);
    setWant(
      Object.fromEntries(
        (data.effective[r]?.permissions ?? []).map((p) => [p, true]),
      ),
    );
  };
  const mine = S.me?.user?.id;

  const propose = chk.submit(async () => {
    try {
      await api("POST", "/api/access/changes", {
        changes: [{ role, ...diff }],
        reason: reason.trim(),
        basisKind: kind,
        basisText: basis.trim(),
        ...(when ? { effectiveAt: new Date(when).toISOString() } : {}),
      });
      toast.success(`Proposed. Next, the ${roleName("qc_director")} approves.`);
      setOpen(false);
      setRole("");
      setWant({});
      setReason("");
      setBasis("");
      setWhen("");
      void reload();
    } catch (e) {
      err(e);
    }
  });
  const noteFor = (id: string) => (notes[id] ?? "").trim();
  const decide = async (id: string, what: "approve" | "concur" | "reject") => {
    if (noteFor(id).length < 10) {
      toast.error("Write at least 10 characters in the note for your decision");
      return;
    }
    try {
      await stepUp(() =>
        api("POST", `/api/access/changes/${id}/${what}`, { note: noteFor(id) }),
      );
      toast.success(
        what === "reject"
          ? "Rejected"
          : what === "approve"
            ? "Approved. The security manager agrees or rejects next."
            : "Agreed",
      );
      setNotes({ ...notes, [id]: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const simple = async (id: string, what: "withdraw" | "rollback") => {
    try {
      await api(
        "POST",
        `/api/access/changes/${id}/${what}`,
        what === "rollback"
          ? {
              reason: noteFor(id) || "Rolled back by the administrator",
              basisKind: "operational",
              basisText: noteFor(id) || "Rolled back by the administrator",
            }
          : {},
      );
      toast.success(
        what === "withdraw"
          ? "Withdrawn"
          : "Rollback proposed. It needs the same approvals.",
      );
      setNotes({ ...notes, [id]: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const changed = (r: string) => {
    const b = new Set(data.baseline[r]?.permissions ?? []),
      c = new Set(data.effective[r]?.permissions ?? []);
    return {
      add: [...c].filter((p) => !b.has(p)),
      remove: [...b].filter((p) => !c.has(p)),
    };
  };

  const canAct = (c: Change) =>
    (c.status === "proposed" && has("access:approve")) ||
    (c.status === "approved" && has("policy:concur"));

  const anyChanged = Object.keys(data.effective).some((r) => {
    const c = changed(r);
    return c.add.length + c.remove.length > 0;
  });
  const roles = (
    <Panel
      title="Roles in force"
      hint={
        anyChanged
          ? "Roles changed from the jurisdiction's policy files are marked Changed."
          : "No roles differ from the jurisdiction's policy files."
      }
      className="mb-4"
    >
      <Table aria-label="Roles in force">
        <TableHeader>
          <TableRow>
            <TableHead>Role</TableHead>
            <TableHead>What it may do</TableHead>
            <TableHead>Changed</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Object.keys(data.effective)
            .sort((a, b) => roleName(a).localeCompare(roleName(b)))
            .map((r) => {
              const c = changed(r);
              const n = data.effective[r].permissions.length;
              return (
                <TableRow key={r}>
                  <TableCell>
                    <div className="font-semibold">{roleName(r)}</div>
                    {data.effective[r].postTransmissionOnly && (
                      <div className="mt-1 text-sm">
                        Sees cases only after their Federal upload file is
                        approved
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Disclosure
                      summary={n === 1 ? "1 permission" : `${n} permissions`}
                    >
                      <p className="wrap-break-word text-sm">
                        <Perms
                          list={[...data.effective[r].permissions].sort(
                            (a, b) => a.localeCompare(b),
                          )}
                        />
                      </p>
                    </Disclosure>
                  </TableCell>
                  <TableCell className="wrap-break-word text-sm">
                    {c.add.length + c.remove.length === 0 ? (
                      "No"
                    ) : (
                      <>
                        <Chip tone="info">Changed</Chip>
                        {c.add.length > 0 && (
                          <div className="mt-1">
                            Added: <Perms list={c.add} />
                          </div>
                        )}
                        {c.remove.length > 0 && (
                          <div>
                            Removed: <Perms list={c.remove} />
                          </div>
                        )}
                      </>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
        </TableBody>
      </Table>
    </Panel>
  );

  const proposeForm = has("access:propose") && (
    <Panel
      title="Propose a change"
      hint="Nothing changes until the director approves and the security manager agrees."
      className="mb-4"
    >
      {!open ? (
        <Button variant="outline" onClick={() => setOpen(true)}>
          Propose a change
        </Button>
      ) : (
        <Form onSubmit={propose} check={chk}>
          <PickField
            id={chk.id("role")}
            error={chk.err("role")}
            label="Role"
            value={role}
            onChange={pick}
            options={Object.keys(data.effective)
              .sort((a, b) => a.localeCompare(b))
              .map((r) => ({ value: r, label: roleName(r) }))}
            className="max-w-sm"
          />
          {role && (
            <fieldset id={chk.id("perms")} tabIndex={-1} className="mb-4">
              <legend className="font-semibold">
                What {roleName(role)} may do
              </legend>
              {chk.err("perms") && (
                <span className="usa-error-message">
                  Error: {chk.err("perms")}
                </span>
              )}
              <p className="text-sm text-muted-foreground">
                Open a group to change it. Items marked locked are controlled by
                the process itself and cannot be changed here.
              </p>
              <div className="mt-2 space-y-2">
                {groups.map(([g, perms]) => {
                  const held = perms.filter((p) => want[p]).length;
                  const edited = perms.some(
                    (p) => !!want[p] !== current.has(p),
                  );
                  return (
                    <details
                      key={g}
                      open={edited}
                      className="rounded border p-2"
                    >
                      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                        {permissionGroupLabel(g)}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({held} of {perms.length} held
                          {edited ? ", changed" : ""})
                        </span>
                      </summary>
                      <div className="grid gap-x-6 sm:grid-cols-2">
                        {perms.map((p) =>
                          LOCKED(p) ? (
                            <span
                              key={p}
                              className="flex min-h-11 items-center gap-2 text-muted-foreground"
                            >
                              <span aria-hidden>🔒</span>
                              <span className="sr-only">
                                Locked, cannot be changed here:{" "}
                              </span>
                              <span title={p}>{permissionLabel(p)}</span>
                              {current.has(p) ? " (held)" : ""}
                            </span>
                          ) : (
                            <CheckRow
                              key={p}
                              label={permissionLabel(p)}
                              title={p}
                              checked={!!want[p]}
                              onChange={(v) => setWant({ ...want, [p]: v })}
                            />
                          ),
                        )}
                      </div>
                    </details>
                  );
                })}
              </div>
            </fieldset>
          )}
          {role && (
            <p role="status" className="mb-3 text-sm">
              {diff.add.length + diff.remove.length === 0 ? (
                "You have not changed anything yet."
              ) : (
                <>
                  Adds: <Perms list={diff.add} />. Removes:{" "}
                  <Perms list={diff.remove} />.
                </>
              )}
            </p>
          )}
          <AreaField
            id={chk.id("reason")}
            error={chk.err("reason")}
            label="Why is this needed?"
            hint="At least 10 characters."
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <PickField
            label="Basis"
            value={kind}
            onChange={setKind}
            options={[
              { value: "legal", label: "Legal (cite the rule)" },
              { value: "operational", label: "Operational" },
            ]}
            className="max-w-sm"
          />
          <AreaField
            id={chk.id("basis")}
            error={chk.err("basis")}
            label={
              kind === "legal"
                ? "Which rule requires it?"
                : "What operational need does it meet?"
            }
            hint="At least 10 characters."
            rows={2}
            value={basis}
            onChange={(e) => setBasis(e.target.value)}
          />
          <TextField
            label="Starts on"
            optional
            hint="Leave blank to start as soon as it is signed off."
            type="date"
            className="max-w-sm"
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
          <Actions>
            <Button type="submit">Send for approval</Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setOpen(false)}
            >
              Close without sending
            </Button>
          </Actions>
        </Form>
      )}
    </Panel>
  );

  const list = (
    <Panel
      title="Changes"
      hint="Newest first. Every step is in the audit trail."
      className="mb-4"
    >
      {!data.changes.length ? (
        <Empty>
          No access changes have been made. Roles are exactly as the
          jurisdiction's policy files set them.
        </Empty>
      ) : (
        <ul className="divide-y text-sm">
          {data.changes.map((c) => (
            <li key={c.id} className="py-3">
              <Chip tone={TONE[c.status] ?? "neutral"}>
                {WORDS[c.status] ?? c.status}
              </Chip>
              {c.version !== null && c.version !== undefined && (
                <span className="ml-2 text-xs">Version {c.version}</span>
              )}
              {c.rollback_of && <span className="ml-2 text-xs">Rollback</span>}
              {c.changes.map((x) => (
                <div key={x.role} className="mt-1">
                  <b>{roleName(x.role)}</b>
                  {x.add.length > 0 && (
                    <>
                      {" "}
                      adds <Perms list={x.add} />
                    </>
                  )}
                  {x.remove.length > 0 && (
                    <>
                      {" "}
                      · removes <Perms list={x.remove} />
                    </>
                  )}
                </div>
              ))}
              <div className="mt-1">{c.reason}</div>
              <div className="text-xs text-muted-foreground">
                {c.basis_kind === "legal" ? "Legal basis" : "Operational basis"}
                : {c.basis_text} · Proposed {fmtD(c.proposed_at)} · Starts{" "}
                {fmtD(c.effective_at)}
                {c.decision_note ? ` · Note: ${c.decision_note}` : ""}
              </div>
              {(canAct(c) ||
                (c.status === "active" && has("access:propose"))) && (
                <AreaField
                  label={
                    c.status === "active"
                      ? "Why roll this back?"
                      : "Note for your decision"
                  }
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
                  has("access:approve") &&
                  (c.proposed_by !== mine ||
                    S.me?.softwareOwner?.soloApproval) && (
                    <Button
                      size="sm"
                      onClick={safely(() => decide(c.id, "approve"))}
                    >
                      Approve
                    </Button>
                  )}
                {c.status === "approved" && has("policy:concur") && (
                  <Button
                    size="sm"
                    onClick={safely(() => decide(c.id, "concur"))}
                  >
                    Agree
                  </Button>
                )}
                {canAct(c) && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={safely(() => decide(c.id, "reject"))}
                  >
                    Reject
                  </Button>
                )}
                {["proposed", "approved"].includes(c.status) &&
                  c.proposed_by === mine && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={safely(() => simple(c.id, "withdraw"))}
                    >
                      Withdraw
                    </Button>
                  )}
                {c.status === "active" && has("access:propose") && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (noteFor(c.id).length < 10) {
                        toast.error(
                          "Write at least 10 characters on why this is being rolled back",
                        );
                        return;
                      }
                      void simple(c.id, "rollback");
                    }}
                  >
                    Propose rollback
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );

  return (
    <>
      <PageHead
        title="Access settings"
        sub="What each role may do in this agency, and who signed off every change."
      />
      {S.me?.softwareOwner?.enabled && (
        <Banner tone="info">
          <b>Software owner approval mode.</b>{" "}
          {S.me.softwareOwner.soloApproval
            ? "Explicitly authorized solo approval is enabled. Any such action is recorded as a single-owner exception, not an independent review."
            : "Independent approval requirements remain in force. Owner actions do not replace the required independent approval."}
        </Banner>
      )}
      <SummaryBox title="Limits this page cannot change">
        <ul className="usa-list">
          <li>Federal reviewers' access cannot be taken away.</li>
          <li>The administrator cannot see cases.</li>
          <li>
            Review committees see cases only after their Federal upload file is
            approved.
          </li>
          <li>A reviewer cannot clear their own case.</li>
        </ul>
      </SummaryBox>
      {has("access:propose") ? (
        <>
          {roles}
          {proposeForm}
          {list}
        </>
      ) : (
        <>
          {list}
          {roles}
        </>
      )}
    </>
  );
}
