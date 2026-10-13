// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Ask-about-policy screen: shows rules-engine values and quoted sources with citations, and the user's earlier questions.
 * @module pages/PolicyChat
 * @remarks
 * Data handled: Free-text questions. The page warns not to enter a Social Security number and says it is removed before the question is stored.
 * Access: Any signed-in user; the administrator can turn the feature off.
 */
import { useState } from "react";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Banner, Chip, Loading, Empty } from "@/components/app/bits";
import { AreaField } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

type Ans = { id: string; mode: string; answer: string | null; passages: { id: string; label: string; text: string; citation?: string; url?: string }[]; computed: { id: string; label: string; value: string }[]; auditHead: string; modelRejected?: string };

/** Ask about policy. The page shows values the rules engine computed and passages quoted from stored sources, each with its citation; the model never calculates. */
export default function PolicyChat() {
  const [q, setQ] = useState(""); const [busy, setBusy] = useState(false); const [a, setA] = useState<Ans | null>(null);
  const status = useApi<{ enabled: boolean; provider?: string }>("/api/policy-chat/status");
  const past = useApi<any[]>("/api/policy-chat/exchanges", [a?.id]);
  const ask = async () => { setBusy(true); try { setA(await api("POST", "/api/policy-chat/ask", { question: q })); } catch (e) { toast.error((e as Error).message); } setBusy(false); };
  return (
    <>
      <PageHead title="Policy chat" sub="Ask what the rules say. You get computed values and quoted sources with citations, never a figure the model worked out." />
      {status.data && !status.data.enabled && <div className="mb-4"><Banner tone="warn">The policy chat is turned off by an administrator.</Banner></div>}
      <Panel className="mb-4"><AreaField label="Your question" hint="Do not enter a Social Security number; it is removed before the question is stored." value={q} onChange={(e) => setQ(e.target.value)} rows={3} />
        <div className="mt-3"><Button disabled={busy || q.trim().length < 3 || status.data?.enabled === false} onClick={ask}>{busy ? "Looking…" : "Ask"}</Button></div></Panel>
      {a && <>
        <Panel title="Answer" actions={<Chip tone={a.mode === "model" ? "info" : "neutral"}>{a.mode === "model" ? "Written by the model from these sources" : "Sources only"}</Chip>} className="mb-4">
          {a.answer ? <p className="max-w-prose text-base">{a.answer}</p> : <p className="text-muted-foreground">No model is connected, so here are the sources and computed values the rules engine found.</p>}
          {a.modelRejected && <p className="mt-2 text-sm text-bad">The model's draft was rejected: {a.modelRejected}</p>}
        </Panel>
        {a.computed.length > 0 && <Panel title="Computed by the rules engine" className="mb-4"><dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">{a.computed.map((c) => <div key={c.id} className="flex justify-between gap-3 border-b py-1"><dt>{c.label}</dt><dd className="font-bold">{c.value}</dd></div>)}</dl></Panel>}
        <Panel title="Sources" className="mb-4">{!a.passages.length ? <Empty>No stored source matched.</Empty> : <ul className="divide-y">{a.passages.map((p) => <li key={p.id} className="py-3"><div className="font-bold">{p.label}</div><blockquote className="mt-1 max-w-prose border-l-4 pl-3 text-sm">{p.text}</blockquote>{p.citation && <div className="mono mt-1 text-xs text-muted-foreground">{p.citation}</div>}</li>)}</ul>}</Panel>
        <p className="mono mb-6 text-xs text-muted-foreground">Recorded in the audit chain at {a.auditHead.slice(0, 16)}…</p>
      </>}
      <Panel title="Your earlier questions">{past.loading ? <Loading /> : !past.data?.length ? <Empty>No questions yet.</Empty> : <ul className="divide-y">{past.data.slice(0, 8).map((x) => <li key={x.id} className="py-2 text-sm"><b>{x.question}</b><div className="text-xs text-muted-foreground">{new Date(x.createdAt ?? x.created_at ?? Date.now()).toLocaleString()} · {x.mode}</div></li>)}</ul>}</Panel>
    </>
  );
}
