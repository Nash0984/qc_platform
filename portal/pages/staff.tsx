// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Staff screen: reviewer grades and open-case workload by stage, and the list of everyone with an account for access review.
 * @module pages/staff
 * @remarks
 * Data handled: Staff names, emails, roles, grades and last sign-in dates.
 * Access: case:assign, user:admin or audit:read to open the page; the Who has access tab needs audit:read or user:admin.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD, roleName } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { PickField } from "@/components/app/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { gradeWords } from "@/lib/grades";

const err = (e: unknown) => toast.error((e as Error).message);
const NOT_SET = "__none__";

/** Reviewer grades, who has how many open cases, and the yearly access review. */
export default function Staff() {
  const rep = has("audit:read") || has("user:admin");
  const work =
    has("case:assign") || has("case:read:state") || has("user:admin");
  const [tab, setTab] = useUrlTab(work ? "work" : "access", [
    ...(work ? ["work"] : []),
    ...(rep ? ["access"] : []),
  ]);
  return (
    <>
      <PageHead
        title="Staff"
        sub="Reviewer grades, current workload, and the list of who can use the system."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          {work && <TabsTrigger value="work">Workload and grades</TabsTrigger>}
          {rep && <TabsTrigger value="access">Who has access</TabsTrigger>}
        </TabsList>
        {work && (
          <TabsContent value="work">
            <Workload />
          </TabsContent>
        )}
        {rep && (
          <TabsContent value="access">
            <Access />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

interface WorkloadRow {
  id: string;
  name: string;
  grade: string | null;
  open: number;
  byStage: Record<string, number>;
}
interface AccessRow {
  id: string;
  name: string;
  email: string;
  roles: string | null;
  status: string;
  lastSignIn: string | null;
}

function Workload() {
  const [grade, setGrade] = useState("");
  const [saved, setSaved] = useState("");
  const grades = useApi<string[]>("/api/grades");
  const { data, error, loading, reload } = useApi<WorkloadRow[]>(
    `/api/workload${grade ? `?grade=${encodeURIComponent(grade)}` : ""}`,
    [grade],
  );
  const set = async (id: string, name: string, g: string) => {
    try {
      await api("PUT", `/api/users/${id}/grade`, { grade: g || null });
      setSaved(
        g ? `Grade for ${name} saved as ${g}.` : `Grade for ${name} cleared.`,
      );
      void reload();
    } catch (e) {
      setSaved("");
      err(e);
    }
  };
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const gl = grades.data ?? [];
  // One stage column repeats the total, so stage columns show only when open cases sit in more than one stage.
  const stages = [
    ...new Set((data ?? []).flatMap((r) => Object.keys(r.byStage))),
  ];
  const split = stages.length > 1;
  const pcs = gl.some((g) => /^PCS\b/.test(g));
  return (
    <Panel
      className="overflow-x-auto"
      title={
        split ? "Open cases by reviewer and stage" : "Open cases by reviewer"
      }
    >
      <div role="status">{saved && <Banner tone="ok">{saved}</Banner>}</div>
      <PickField
        className="mb-4 max-w-sm"
        label="Show grade"
        hint={pcs ? "PCS means Program Compliance Specialist." : undefined}
        placeholder="All grades"
        value={grade}
        onChange={setGrade}
        options={gl.map((g) => ({ value: g, label: gradeWords(g) }))}
      />
      {!data?.length ? (
        <Empty>No reviewers to show.</Empty>
      ) : (
        <Table aria-label="Open cases by reviewer">
          <TableCaption className="text-left">
            Choose a grade in the Grade column to change it. It saves at once.
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Reviewer</TableHead>
              <TableHead>Grade</TableHead>
              {split && stages.map((s) => <TableHead key={s}>{s}</TableHead>)}
              <TableHead>
                {split ? "Open cases, total" : "Open cases"}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((r) => (
              <TableRow key={r.id} className="hover:bg-accent/30">
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>
                  {gl.length ? (
                    <Select
                      value={r.grade ?? NOT_SET}
                      onValueChange={safely((v) =>
                        set(r.id, r.name, v === NOT_SET ? "" : v),
                      )}
                    >
                      <SelectTrigger
                        aria-label={`Grade for ${r.name}`}
                        className="h-10 w-40"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NOT_SET}>Not set</SelectItem>
                        {gl.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    (r.grade ?? "—")
                  )}
                </TableCell>
                {split &&
                  stages.map((s) => (
                    <TableCell key={s}>{r.byStage[s] ?? 0}</TableCell>
                  ))}
                <TableCell className="font-semibold">{r.open}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

function Access() {
  const { data, error, loading } = useApi<AccessRow[]>("/api/reports/access");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  return (
    <Panel
      title="Everyone with an account"
      hint="Check this list on a regular schedule. Look for people who have left or no longer need their access."
    >
      <Table aria-label="Everyone with an account">
        <TableCaption className="sr-only">
          All accounts with roles and last sign-in
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Roles</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Last signed in</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(data ?? []).map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <div className="font-medium">{u.name}</div>
                <div className="text-sm text-muted-foreground">{u.email}</div>
              </TableCell>
              <TableCell>
                {u.roles
                  ? String(u.roles).split(", ").map(roleName).join(", ")
                  : "None"}
              </TableCell>
              <TableCell>
                <Chip tone={u.status === "active" ? "ok" : "neutral"}>
                  {String(u.status).charAt(0).toUpperCase() +
                    String(u.status).slice(1).replace(/_/g, " ")}
                </Chip>
              </TableCell>
              <TableCell>
                {u.lastSignIn ? (
                  fmtD(u.lastSignIn)
                ) : (
                  <Chip tone="warn">Never</Chip>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}
