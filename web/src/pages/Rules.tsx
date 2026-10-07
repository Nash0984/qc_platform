import { useMemo, useState } from "react";
import { S } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Loading, ErrorBox, Chip, Empty } from "@/components/app/bits";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/** Read-only library of the codes and parameters the review uses, each with its source and verification status. */
export default function Rules() {
  const h = useApi<any>("/api/how-it-works"); const [q, setQ] = useState("");
  const R = S.ref; const m = (t: unknown) => String(t).toLowerCase().includes(q.toLowerCase());
  const dict = useMemo(() => ({
    elements: R.ELEMS.flatMap((g: any) => g[1].map((e: any) => [String(e[0]), e[1], g[0]])).filter(([c, t, g]: string[]) => m(c) || m(t) || m(g)),
    nature: Object.entries<string>(R.NAT).filter(([c, t]) => m(c) || m(t)), cause: Object.entries<string>(R.CAUSE).filter(([c, t]) => m(c) || m(t)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [q]);
  if (h.loading) return <Loading />; if (h.error) return <ErrorBox e={h.error} />;
  const params = Object.entries<any>(h.data.params).filter(([k, p]) => m(k) || m(p.source));
  const Dict = ({ rows }: { rows: string[][] }) => rows.length === 0 ? <Empty>No match.</Empty> : <ul className="divide-y">{rows.map(([c, t, g]) => <li key={c} className="flex gap-3 py-1.5 text-sm"><span className="mono w-12 shrink-0 text-muted-foreground">{c}</span><span className="flex-1">{t}</span>{g && <span className="text-xs text-muted-foreground">{g}</span>}</li>)}</ul>;
  return (
    <>
      <PageHead title="Rules and sources" sub="The codes a reviewer picks from and the parameters the computation uses. Each parameter shows its source and whether it has been checked against it." />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search codes, parameters and sources" aria-label="Search" className="mb-4 max-w-md" />
      <Tabs defaultValue="params"><TabsList className="mb-3"><TabsTrigger value="params">Parameters ({params.length})</TabsTrigger><TabsTrigger value="el">Elements ({dict.elements.length})</TabsTrigger><TabsTrigger value="na">Nature ({dict.nature.length})</TabsTrigger><TabsTrigger value="ca">Cause ({dict.cause.length})</TabsTrigger></TabsList>
        <TabsContent value="params"><Panel>{params.length === 0 ? <Empty>No match.</Empty> : <ul className="divide-y">{params.map(([k, p]) => <li key={k} className="py-2 text-sm"><div className="flex items-center gap-2"><span className="mono">{k}</span><Chip tone={p.verified ? "ok" : "warn"}>{p.verified ? "verified" : "not verified"}</Chip></div><div className="text-xs text-muted-foreground">{p.source}</div></li>)}</ul>}</Panel></TabsContent>
        <TabsContent value="el"><Panel><Dict rows={dict.elements} /></Panel></TabsContent>
        <TabsContent value="na"><Panel><Dict rows={dict.nature.map(([c, t]) => [c, t, ""])} /></Panel></TabsContent>
        <TabsContent value="ca"><Panel><Dict rows={dict.cause.map(([c, t]) => [c, t, ""])} /></Panel></TabsContent>
      </Tabs>
    </>
  );
}
