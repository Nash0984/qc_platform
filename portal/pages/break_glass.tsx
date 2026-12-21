// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Emergency access: says which roles may ask and approve (from the settings), sets up the emergency account first when it is missing, then requests it with a reason, approves requests (two other people) and switches the account off.
 * @module pages/break_glass
 * @remarks
 * Data handled: Free-text emergency and approval reasons and the emergency account password. The password is typed, sent to the server and never kept in the browser.
 * Access: Open the page with breakglass:request, breakglass:approve or audit:read. Request needs breakglass:request, approve needs breakglass:approve with a reason and step-up, setup needs user:admin with step-up.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD, roleName, S } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";

const err = (e: unknown) => toast.error((e as Error).message);
const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = {
  pending: "warn",
  enabled: "bad",
  closed: "neutral",
  expired: "neutral",
};

const WORD: Record<string, string> = {
  pending: "Waiting for approval",
  enabled: "On now",
  closed: "Turned off",
  expired: "Ran out",
};

interface BreakGlassRow {
  id: string;
  status: string;
  reason: string;
  approvals: number;
  createdAt: string;
  expiresAt: string | null;
}

/** Emergency account: two different people must approve before it switches on, and it switches off by itself. */
export default function BreakGlass() {
  const { data, error, loading, reload } =
    useApi<BreakGlassRow[]>("/api/break-glass");
  const st = useApi<{
    configured: boolean;
    accountExists: boolean;
    maxHours: number | null;
  }>("/api/break-glass/state");
  // Who may ask and approve, in the agency's own role names, read from the settings.
  const how = useApi<{ roles: Record<string, { permissions: string[] }> }>(
    "/api/how-it-works",
  );
  const holders = (perm: string) => {
    const n = Object.entries(how.data?.roles ?? {})
      .filter(([, r]) => r.permissions.includes(perm))
      .map(([id]) => roleName(id));
    return n.length < 2
      ? (n[0] ?? "")
      : `${n.slice(0, -1).join(", ")} or ${n.at(-1)}`;
  };
  const stepUp = useStepUp();
  const [why, setWhy] = useState("");
  const [pw, setPw] = useState("");
  /** The request being approved and the reason the audit log keeps (10 to 500 characters). */
  const [approving, setApproving] = useState<string | null>(null);
  const [okWhy, setOkWhy] = useState("");
  const okChk = useCheck([
    [
      "okWhy",
      okWhy.trim().length >= 10 && okWhy.trim().length <= 500,
      "Enter why you are approving this emergency access, in 10 to 500 characters",
    ],
  ]);
  const ask = useCheck([
    [
      "why",
      why.trim().length >= 10,
      "Write at least 10 characters on what the emergency is",
    ],
  ]);
  const rules = useApi<{ minLength: number }>("/api/auth/password-rules");
  const minLen = rules.data?.minLength ?? 0;
  const mk = useCheck([
    [
      "pw",
      pw.length >= minLen,
      `Enter a password of at least ${minLen} characters`,
    ],
  ]);
  if (loading || st.loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const send = async () => {
    try {
      await api("POST", "/api/break-glass/requests", { reason: why.trim() });
      toast.success("Request sent for approval");
      setWhy("");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const approve = async (id: string) => {
    try {
      await stepUp(() =>
        api("POST", `/api/break-glass/requests/${id}/approve`, {
          reason: okWhy.trim(),
        }),
      );
      toast.success("Approved. The audit log keeps your reason.");
      setApproving(null);
      setOkWhy("");
      okChk.reset();
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const close = async (id: string) => {
    try {
      await api("POST", `/api/break-glass/requests/${id}/close`, {});
      toast.success("Account turned off");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const setup = async () => {
    try {
      await stepUp(() =>
        api("POST", "/api/break-glass/provision", { password: pw }),
      );
      toast.success("Emergency account created. It stays turned off.");
      setPw("");
      void st.reload();
    } catch (e) {
      err(e);
    }
  };
  const s = st.data;
  const ready = !s || s.accountExists;
  const hours = s?.maxHours;
  const limit = hours ? `for up to ${hours} hours` : "for a limited time";

  const setupPanel = has("user:admin") && s?.configured && !s.accountExists && (
    <Panel
      title="Step 1: Set up the emergency account"
      hint="Do this once. The account is created turned off. Nobody can ask for emergency access until it exists."
      className="mb-4"
    >
      <Form check={mk} onSubmit={mk.submit(setup)}>
        <TextField
          id={mk.id("pw")}
          error={mk.err("pw")}
          label="Password for the emergency account"
          hint={`At least ${minLen} characters. Store it in a sealed place, not in this system.`}
          type="password"
          autoComplete="new-password"
          className="max-w-sm"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
        />
        <Actions>
          <Button type="submit">Create the emergency account</Button>
        </Actions>
      </Form>
    </Panel>
  );

  return (
    <>
      <PageHead
        title="Emergency access"
        sub="Use only when normal sign-in is not possible. Every sign-in with this account is recorded."
      />
      <Banner tone="warn">
        {S.me?.softwareOwner?.soloApproval
          ? "Your explicitly authorized solo software-owner approval can enable this account; it is recorded as a single-owner exception, not two independent approvals."
          : "Two people other than the requester must approve."}{" "}
        The account then turns on {limit} and switches itself off.
      </Banner>
      {s && !s.configured && (
        <Banner tone="info">
          Emergency access is not set up for this agency yet. First the platform
          team adds the emergency account email and time limit to the agency
          settings. Then the {holders("user:admin")} creates the account on this
          page.
        </Banner>
      )}
      {how.data && (
        <p className="usa-hint mb-4">
          Who can ask: {holders("breakglass:request")}. Who approves:{" "}
          {holders("breakglass:approve")}.
        </p>
      )}
      {!has("breakglass:request") && !has("breakglass:approve") && (
        <Banner tone="info">
          You can read these requests. You cannot ask for, approve or switch off
          emergency access.
        </Banner>
      )}
      {setupPanel}
      {s?.configured && !ready && !has("user:admin") && (
        <Banner tone="info">
          The emergency account has not been created yet. An agency
          administrator creates it on this page first.
        </Banner>
      )}
      {has("breakglass:request") && ready && s?.configured !== false && (
        <Panel title="Ask for emergency access" className="mb-4">
          <Form check={ask} onSubmit={ask.submit(send)}>
            <AreaField
              id={ask.id("why")}
              error={ask.err("why")}
              label="What is the emergency?"
              hint="Write at least 10 characters."
              rows={3}
              value={why}
              onChange={(e) => setWhy(e.target.value)}
            />
            <Actions>
              <Button type="submit">Send request</Button>
            </Actions>
          </Form>
        </Panel>
      )}
      <Panel title="Requests" className="mb-4">
        {!data?.length ? (
          <Empty>
            No one has asked for emergency access. A request needs approval from
            two people with the right to approve, other than the person asking.
            The account then stays on {limit}.
          </Empty>
        ) : (
          <ul className="divide-y">
            {data.map((r) => (
              <li key={r.id} className="py-3">
                <Chip tone={TONE[r.status] ?? "neutral"}>
                  {WORD[r.status] ?? r.status}
                </Chip>{" "}
                <span className="ml-1">{r.reason}</span>
                <div className="text-sm text-muted-foreground">
                  Asked {fmtD(r.createdAt)} · {r.approvals} of{" "}
                  {S.me?.softwareOwner?.soloApproval
                    ? "1 authorized software-owner approval"
                    : "2 approvals"}
                  {r.expiresAt ? ` · switches off ${fmtD(r.expiresAt)}` : ""}
                </div>
                {approving === r.id && (
                  <Form
                    className="mt-2"
                    check={okChk}
                    onSubmit={okChk.submit(() => approve(r.id))}
                  >
                    <AreaField
                      id={okChk.id("okWhy")}
                      error={okChk.err("okWhy")}
                      label="Why are you approving this request?"
                      hint="10 to 500 characters. The audit log keeps it. You confirm it is you with your passkey or security key next."
                      rows={2}
                      value={okWhy}
                      onChange={(e) => setOkWhy(e.target.value)}
                    />
                    <Actions>
                      <Button type="submit">Approve emergency access</Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setApproving(null)}
                      >
                        Decide later
                      </Button>
                    </Actions>
                  </Form>
                )}
                <div className="mt-2 flex gap-2">
                  {r.status === "pending" &&
                    has("breakglass:approve") &&
                    approving !== r.id && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setApproving(r.id)}
                      >
                        Approve
                      </Button>
                    )}
                  {r.status === "enabled" &&
                    (has("breakglass:approve") ||
                      has("breakglass:request")) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={safely(() => close(r.id))}
                      >
                        Switch off now
                      </Button>
                    )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
