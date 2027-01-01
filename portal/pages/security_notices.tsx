// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Security notices for the security manager: privileged role requests waiting for a decision (approve or refuse, with a reason and a fresh second factor, gate HG-14), account changes (turned off, roles removed, moved to another office), unusual use of privileged accounts, inactivity and access-review events, each marked done once looked at, and a warning when the automatic account checks are off.
 * @module pages/security_notices
 * @see NIST SP 800-53 Rev. 5 AC-2(h), AC-2(12), AC-5; HG-14; docs/ACCOUNT_MANAGEMENT.md; docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: staff names and what happened to their accounts, and the roles on privileged role requests with the reason typed for a decision; no case data.
 * Access: open with access:notices (security manager, security auditor). With ops:read the page also reads System health to say when the automatic account checks are off. "Mark as looked at" needs access:review. Nobody sees notices about their own account here. The role requests show for the required role of gate HG-14 and the software owner; owner decisions require enabled solo approval and are distinctly audited by the server.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { S, api, has, agencyZone, roleName, roleWords } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { AreaField, Actions } from "@/components/app/form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

/** Plain names for each kind of notice. */
const SIGNAL: Record<string, string> = {
  disabled: "Account turned off",
  roles_removed: "Roles removed",
  transferred: "Moved or changed job",
  privileged_role_granted: "Privileged role given",
  new_network: "New network",
  new_device: "New browser or device",
  off_hours: "Outside work hours",
  bulk_reads: "Many records read",
  repeated_refusals: "Many refusals",
  break_glass_used: "Emergency account used",
  break_glass_enabled: "Emergency account switched on",
  key_revoked: "Unused key revoked",
  authenticator_added: "New sign-in method",
  sign_in_reset: "Sign-in reset",
  locked_out: "Locked out",
  review_opened: "Access review opened",
  review_overdue: "Access review late",
};
const TONE: Record<string, "warn" | "bad" | "neutral"> = {
  account_change: "neutral",
  unusual_use: "bad",
  inactivity: "neutral",
  access_review: "warn",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: agencyZone(),
  });

interface Notice {
  id: string;
  kind: string;
  signal: string;
  message: string;
  happenedAt: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
}

/** A privileged role request as GET /api/admin/role-grants lists it. */
interface Grant {
  id: string;
  userName: string;
  roles: string[];
  requestedByName: string;
  requestedAt: string;
}
const names = (roles: string[]) => roles.map(roleName).join(", ");

/** Privileged role requests; owners can decide only when solo approval is explicitly enabled. */
function RoleGrants({
  decider,
  isOwner,
  canDecide,
  soloApproval,
}: {
  decider: string;
  isOwner: boolean;
  canDecide: boolean;
  soloApproval: boolean;
}) {
  const { data, error, loading, reload } = useApi<Grant[]>(
    "/api/admin/role-grants",
  );
  const stepUp = useStepUp();
  const [open, setOpen] = useState<Grant | null>(null);
  const [why, setWhy] = useState("");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const who = roleWords(decider);
  const ok = why.trim().length >= 3 && why.trim().length <= 500;
  const close = () => {
    setOpen(null);
    setWhy("");
  };
  const decide = async (decision: "approve" | "refuse") => {
    try {
      // The server asks for a fresh second factor (gate HG-14); the step-up dialog opens and the decision is sent again.
      await stepUp(() =>
        api("POST", `/api/admin/role-grants/${open!.id}/decide`, {
          decision,
          reason: why.trim(),
        }),
      );
      toast.success(
        decision === "approve"
          ? `${open!.userName} now has the roles asked for and must sign in again.`
          : "Request refused. The roles stay as they were.",
      );
      close();
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <section aria-labelledby="grants-h" className="mb-6">
      <h2 id="grants-h" className="mb-2 text-lg font-semibold">
        Privileged role requests
      </h2>
      <p className="usa-hint mb-3">
        {isOwner
          ? soloApproval
            ? "Your software-owner account may decide these requests under explicitly authorized solo approval. Any such decision is recorded as a single-owner exception, not an independent review."
            : `You can review these requests, but an independent ${who} must decide them.`
          : `An administrator asks for a privileged role, or to turn back on a turned-off account that has one. The ${who} approves or refuses it, but never a request they sent or one about their own account.`}
      </p>
      {!canDecide && (data?.length ?? 0) > 0 && (
        <p className="usa-hint mb-3">
          {isOwner
            ? "Decision controls are unavailable because independent approval is required."
            : "Decision controls are unavailable to this account. An authorized, separate reviewer must decide."}
        </p>
      )}
      <Panel>
        {!data?.length ? (
          <Empty>No requests are waiting.</Empty>
        ) : (
          <Table aria-label="Privileged role requests waiting for a decision">
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Roles after approval</TableHead>
                <TableHead>Sent by</TableHead>
                <TableHead>Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((g) => (
                <TableRow key={g.id}>
                  <TableCell>{g.userName}</TableCell>
                  <TableCell>{names(g.roles)}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {g.requestedByName}, {when(g.requestedAt)}
                  </TableCell>
                  <TableCell>
                    {canDecide && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setOpen(g)}
                      >
                        Decide
                        <span className="usa-sr-only">
                          {" "}
                          the request for {g.userName}
                        </span>
                      </Button>
                    )}
                    {!canDecide && (
                      <span className="text-sm text-muted-foreground">
                        {isOwner
                          ? "Independent approval required"
                          : "A separate reviewer must decide"}
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decide the request for {open?.userName}</DialogTitle>
            <DialogDescription>
              Roles after approval: {names(open?.roles ?? [])}. If you approve,
              these replace the person's roles, they must sign in again, and a
              turned-off account turns back on.
            </DialogDescription>
          </DialogHeader>
          <AreaField
            label="Why are you approving or refusing this request?"
            hint="3 to 500 characters. It is kept in the audit log."
            value={why}
            onChange={(e) => setWhy(e.target.value)}
            error={
              why && !ok
                ? "Enter why you are approving or refusing this role request, in 3 to 500 characters."
                : undefined
            }
          />
          <Actions>
            <Button disabled={!ok} onClick={() => void decide("approve")}>
              Approve
            </Button>
            <Button
              variant="outline"
              disabled={!ok}
              onClick={() => void decide("refuse")}
            >
              Refuse
            </Button>
            <Button variant="ghost" onClick={close}>
              Decide later
            </Button>
          </Actions>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default function SecurityNotices() {
  const [open, setOpen] = useState(true);
  const { data, error, loading, reload } = useApi<Notice[]>(
    `/api/security/notices${open ? "?open=1" : ""}`,
  );
  // Who decides privileged role requests, from gate HG-14 in the settings.
  const how = useApi<{ gates: { id: string; requiredRole: string }[] }>(
    "/api/how-it-works",
  );
  const decider = how.data?.gates.find((g) => g.id === "HG-14")?.requiredRole;
  const isOwner = S.me?.softwareOwner?.enabled === true;
  const soloApproval = S.me?.softwareOwner?.soloApproval === true;
  // The account checks that make these notices run only on a server set to run scheduled work. System health reports whether they ran lately.
  const ops = useApi<{ accountWatch?: { running?: boolean } }>(
    has("ops:read") ? "/api/ops/status" : null,
  );
  const checksOff = ops.data?.accountWatch?.running === false;
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const done = async (id: string) => {
    try {
      await api("POST", `/api/security/notices/${id}/acknowledge`, {});
      toast.success("Marked as looked at");
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <>
      <PageHead
        title="Security notices"
        sub="Account changes and unusual use of admin accounts."
      />
      <p className="usa-hint mb-3">
        Each notice goes to the security manager in the app, and by email once
        the agency sets up email.
      </p>
      {checksOff && (
        <Banner tone="warn">
          Automatic account checks are off, so no new notices are being made.
          Inactive accounts, access reviews and unusual use are not checked
          until they run. Ask the platform team to turn them on.
        </Banner>
      )}
      {decider && (isOwner || S.me?.user?.roles.includes(decider) === true) && (
        <RoleGrants
          decider={decider}
          isOwner={isOwner}
          soloApproval={soloApproval}
          canDecide={
            (isOwner && soloApproval) ||
            (S.me?.user?.roles.includes(decider) === true && !has("user:admin"))
          }
        />
      )}
      {!has("access:review") && (
        <Banner tone="info">
          You can read these notices. Only the security manager can mark them as
          looked at.
        </Banner>
      )}
      <div
        className="mb-3 flex flex-wrap items-center justify-between gap-2"
        role="group"
        aria-label="Which notices to show"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              [true, "Unreviewed"],
              [false, "All notices"],
            ] as const
          ).map(([val, label]) => {
            const active = open === val;
            return (
              <Button
                key={label}
                type="button"
                variant="plain"
                size="none"
                aria-pressed={active}
                onClick={() => setOpen(val)}
                className={cn(
                  "inline-flex min-h-10 items-center rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-accent/60",
                )}
              >
                {label}
              </Button>
            );
          })}
        </div>
        {data && (
          <p className="text-sm text-muted-foreground" role="status">
            {data.length} {data.length === 1 ? "notice" : "notices"}
          </p>
        )}
      </div>
      <Panel className="overflow-x-auto [&>div]:p-0">
        {!data?.length ? (
          <Empty>
            {checksOff
              ? "No notices to show. Automatic account checks are off, so new notices are not being made."
              : open
                ? "Nothing new. Every notice has been reviewed."
                : "No notices yet."}
          </Empty>
        ) : (
          <Table
            aria-label={open ? "Unreviewed notices" : "All security notices"}
          >
            <TableHeader>
              <TableRow>
                <TableHead>What</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Reviewed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((n) => (
                <TableRow key={n.id} className="hover:bg-accent/30">
                  <TableCell>
                    <Chip tone={TONE[n.kind] ?? "neutral"}>
                      {SIGNAL[n.signal] ?? n.signal}
                    </Chip>
                  </TableCell>
                  <TableCell className="min-w-64 whitespace-normal">
                    {n.message}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {when(n.happenedAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {n.acknowledgedAt ? (
                      `${n.acknowledgedBy}, ${when(n.acknowledgedAt)}`
                    ) : has("access:review") ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={safely(() => done(n.id))}
                        aria-label={`Mark reviewed: ${n.message}`}
                      >
                        Mark reviewed
                      </Button>
                    ) : (
                      "Not yet"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
