// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Findings for my work: the QC findings on cases the signed-in eligibility staff member handled (or, for an eligibility supervisor, cases their team handled).
 * @module pages/my_findings
 * @remarks
 * Data handled: Case numbers, sample month, office, and each finding's element, nature, cause and amount. Never who reviewed the case, and never a rate, score or rank for a person (QC Policy Memo 16-02).
 * Access: finding:read:own (eligibility worker) or finding:read:team (eligibility supervisor). Only cases already sent to FNA appear.
 */
import { S, fmtM, money } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Banner,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";

interface MyFinding {
  elem: string;
  finding: string;
  nature: string;
  cause: string;
  amount: number;
  note?: string | null;
}
interface MyCase {
  id: string;
  caseNumber: string;
  sampleMonth: string;
  office: string;
  workerRef?: string;
  findings: MyFinding[];
}

/** Findings on the cases you handled, shown only after the case is sent to the Federal office. */
export default function MyFindings() {
  const { data, error, loading } = useApi<{
    scope: string;
    withFindings?: number;
    cases: MyCase[];
  }>("/api/findings/mine");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const team = data?.scope === "team";
  const all = data?.scope === "all";
  const cases = data?.cases ?? [];
  return (
    <>
      <PageHead
        title={
          all
            ? "Agency findings"
            : team
              ? "Findings for my team's cases"
              : "Findings for my cases"
        }
        sub={
          all
            ? "Quality control findings across this agency, viewed as software owner."
            : team
              ? "Quality control findings on cases your team handled."
              : "Quality control findings on cases you handled."
        }
      />
      <Banner>
        You see a case here only after it has been sent to the Federal office,
        the Food and Nutrition Administration (FNA, formerly FNS). This page
        shows cases and findings. It does not rate or rank people.
      </Banner>
      <Panel
        title={`${cases.length} ${cases.length === 1 ? "case" : "cases"}, ${data?.withFindings ?? 0} with findings`}
      >
        {!cases.length ? (
          <Empty>
            {all
              ? "No agency cases have been sent to the Federal office yet."
              : "No cases of yours have been sent to the Federal office yet."}
          </Empty>
        ) : (
          <Table aria-label="Cases sent to the Federal office and their findings">
            <TableCaption className="sr-only">
              Cases and their findings
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Case</TableHead>
                <TableHead>Sample month</TableHead>
                <TableHead>Office</TableHead>
                {team && <TableHead>Worker</TableHead>}
                <TableHead>Findings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {cases.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-bold">{c.caseNumber}</TableCell>
                  <TableCell>{fmtM(c.sampleMonth)}</TableCell>
                  <TableCell>{c.office}</TableCell>
                  {team && <TableCell>{c.workerRef}</TableCell>}
                  <TableCell>
                    {c.findings.length ? (
                      <ul>
                        {c.findings.map((f, i) => (
                          <li key={i}>
                            {f.elem} {S.ref!.ELNAME[f.elem] ?? ""}:{" "}
                            {S.ref!.FIND[f.finding] ?? "Finding"}. What was
                            wrong: {S.ref!.NAT[f.nature] ?? f.nature}. Cause:{" "}
                            {S.ref!.CAUSE[f.cause] ?? f.cause}. Amount:{" "}
                            {money(f.amount)}.{f.note ? ` ${f.note}` : ""}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      "No findings"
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
