// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Emergency access: request it with a reason, approve requests (two other people), switch the account off, and set up the emergency account.
 * @module pages/BreakGlass
 * @remarks
 * Data handled: Free-text emergency reasons and the emergency account password. The password is typed, sent to the server and never kept in the browser.
 * Access: Open the page with breakglass:request, breakglass:approve or audit:read. Request needs breakglass:request, approve needs breakglass:approve with step-up, setup needs user:admin with step-up.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, Form, TextField } from "@/components/app/form";
import { Banner, Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";

const err = (e: unknown) => toast.error((e as Error).message);
const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { pending: "warn", enabled: "bad", closed: "neutral", expired: "neutral" };

/** Emergency account: two different people must approve before it switches on, and it switches off by itself. */
export default function BreakGlass() {
  const { data, error, loading, reload } = useApi<any[]>("/api/break-glass");
  const stepUp = useStepUp(); const [why, setWhy] = useState(""); const [pw, setPw] = useState("");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const ask = async () => { try { await api("POST", "/api/break-glass/requests", { reason: why.trim() }); toast.success("Request sent for approval"); setWhy(""); reload(); } catch (e) { err(e); } };
  const approve = async (id: string) => { try { await stepUp(() => api("POST", `/api/break-glass/requests/${id}/approve`, {})); toast.success("Approved"); reload(); } catch (e) { err(e); } };
  const close = async (id: string) => { try { await api("POST", `/api/break-glass/requests/${id}/close`, {}); toast.success("Account switched off"); reload(); } catch (e) { err(e); } };
  const setup = async () => { try { await stepUp(() => api("POST", "/api/break-glass/provision", { password: pw })); toast.success("Emergency account created. It stays switched off."); setPw(""); } catch (e) { err(e); } };
  return (
    <>
      <PageHead title="Emergency access" sub="Use only when normal sign-in is not possible. Every sign-in with this account is recorded." />
      <Banner tone="warn">Two people other than the requester must approve. The account then turns on for a limited time and switches itself off.</Banner>
      {!has("breakglass:request") && !has("breakglass:approve") && <Banner tone="info">You can read these requests. You cannot ask for, approve or switch off emergency access.</Banner>}
      {has("breakglass:request") && (
        <Panel title="Ask for emergency access" className="mb-4">
          <Form onSubmit={ask}>
            <AreaField label="What is the emergency?" hint="Write at least 10 characters." rows={3} value={why} onChange={(e) => setWhy(e.target.value)} />
            <Actions><Button type="submit" disabled={why.trim().length < 10}>Send request</Button></Actions>
          </Form>
        </Panel>)}
      <Panel title="Requests" className="mb-4">
        {!data?.length ? <Empty>No emergency access requests have been made.</Empty> : (
          <ul className="divide-y text-sm">{data.map((r) => (
            <li key={r.id} className="py-3">
              <Chip tone={TONE[r.status] ?? "neutral"}>{r.status}</Chip> <span className="ml-1">{r.reason}</span>
              <div className="text-xs text-muted-foreground">Asked {fmtD(r.createdAt)} · {r.approvals} of 2 approvals{r.expiresAt ? ` · switches off ${fmtD(r.expiresAt)}` : ""}</div>
              <div className="mt-2 flex gap-2">
                {r.status === "pending" && has("breakglass:approve") && <Button variant="outline" size="sm" onClick={() => approve(r.id)}>Approve</Button>}
                {r.status === "enabled" && (has("breakglass:approve") || has("breakglass:request")) && <Button variant="outline" size="sm" onClick={() => close(r.id)}>Switch off now</Button>}
              </div>
            </li>))}</ul>)}
      </Panel>
      {has("user:admin") && (
        <Panel title="Set up the emergency account" hint="Do this once. The account is created switched off.">
          <Form onSubmit={setup}>
            <TextField label="Password for the emergency account" hint="At least 14 characters. Store it in a sealed place, not in this system." type="password" autoComplete="new-password" className="max-w-sm" value={pw} onChange={(e) => setPw(e.target.value)} />
            <Actions><Button type="submit" variant="outline" disabled={pw.length < 14}>Create account</Button></Actions>
          </Form>
        </Panel>)}
    </>
  );
}
