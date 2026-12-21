// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The record preview on the case screen: shows the schedule items and the disposition the case record holds, and what is still missing.
 * @module components/app/case/record_preview
 * @remarks
 * Data handled: Household schedule items by person number (age, employment, income, resources and citizenship status, with no name, SSN, date of birth or address) and the disposition; not stored in the browser.
 * Access: Needs a case read permission; the server builds the record and enforces access.
 */
import { S, money, fmtD, fmtM } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { ErrorBox, Loading, Panel } from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  HOUSEHOLD_FIELDS,
  INCOME_AMOUNT_LABEL,
  INCOME_PERSON_FIELD,
  INCOME_SOURCE_FIELDS,
  INCOME_TYPE_LABEL,
  MEMBER_FIELDS,
  NOT_COLLECTED,
  plain,
  recordText,
  type ScheduleField,
} from "../../../../shared/fns380_schedule_fields.js";
import { TERMS, fmtLong } from "@/lib/terms";
import { FIND } from "@/components/app/case/waterfall";

/** The case record preview as /api/cases/:id/record sends it. Money is whole dollars, as the record holds it. */
interface RecordData {
  /** The household schedule items by their `item{n}_{name}` key; a blank is null. */
  [item: string]: unknown;
  item7_disposition: number | null;
  members: Record<string, unknown>[];
  income: Record<string, unknown>[];
  /** What the household schedule still needs, or has that does not fit the case. */
  schedule_problems: string[];
  review_no: string;
  case_number: string;
  sample_month: string;
  review_type: string;
  item8_finding: number | null;
  item10_error_amount: number;
  qc_allotment: number | null;
  item9_allotment_under_review: number | null;
  ew_recomputed_allotment: number | null;
  item71_allotment_test: number | null;
  findings: Record<string, number>[];
  due_by: string;
  cleared_by: string | null;
  cleared_by_name: string | null;
  transmitted_at: string | null;
}
/** Whole dollars as the record holds them. */
const dollars = (n: number | null) =>
  n === null ? "Not recorded" : money(n * 100);
/** The record's finding items, by FNS-380-1 item number. */
const RECORD_FINDING_ITEMS: [string, string][] = [
  ["item12_element", "Item 12, element"],
  ["item13_nature", "Item 13, nature"],
  ["item14_cause", "Item 14, cause"],
  ["item15_finding", "Item 15, finding"],
  ["item16_amount", "Item 16, amount"],
  ["item17_discovery", "Item 17, discovery"],
  ["item18_verified", "Item 18, verified"],
  ["item19_occurrence", "Item 19, occurrence"],
];

/** One schedule item as the record preview shows it: a code with its words, a date, whole dollars or a number. A blank is "Not recorded". */
const itemText = (f: ScheduleField, v: unknown): string => {
  if (v === null || v === undefined) return recordText(null);
  if (f.kind === "code")
    return `${plain(v)} ${S.ref!.SCHEDULE.lists[f.list!]?.[plain(v)] ?? ""}`.trim();
  if (f.kind === "date") return fmtD(plain(v));
  if (f.kind === "dollars" && typeof v === "number") return money(v * 100);
  return plain(v);
};
const incomeTypeText = (v: unknown) =>
  v === null || v === undefined
    ? recordText(null)
    : `${plain(v)} ${S.ref!.SCHEDULE.lists.incomeType[plain(v)] ?? ""}`.trim();
const incomeAmountText = (v: unknown) =>
  typeof v === "number" ? money(v * 100) : recordText(v);

export function RecordPreview({ id }: { id: string }) {
  const { data, error, loading } = useApi<{ record: RecordData }>(
    `/api/cases/${id}/record`,
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const r = data?.record;
  if (!r) return <Loading />;
  const rows: [string, string][] = [
    ["Review number", r.review_no],
    ["Case number", r.case_number],
    ["Sample month", fmtM(r.sample_month)],
    ["Case type", r.review_type],
    [
      "Item 7, disposition",
      r.item7_disposition === null
        ? "Not recorded"
        : `${r.item7_disposition} ${S.ref!.DISP[r.item7_disposition] ?? ""}`.trim(),
    ],
    [
      "Item 8, finding",
      r.item8_finding === null
        ? "Not recorded"
        : `${r.item8_finding} ${r.item8_finding === 1 ? "Correct" : (FIND[r.item8_finding] ?? "")}`.trim(),
    ],
    ["Item 9, allotment under review", dollars(r.item9_allotment_under_review)],
    ["Item 10, error amount", dollars(r.item10_error_amount)],
    [
      "Item 11, case classification",
      itemText(
        HOUSEHOLD_FIELDS.caseClassification,
        r.item11_case_classification,
      ),
    ],
    [`${TERMS.qcFigure} allotment`, dollars(r.qc_allotment)],
    [
      `${TERMS.stateFigure} allotment, worked again by QC`,
      dollars(r.ew_recomputed_allotment),
    ],
    [
      "Allotment test (item 71)",
      r.item71_allotment_test === null
        ? "Not needed"
        : String(r.item71_allotment_test),
    ],
    ["Due", fmtLong(r.due_by)],
    [
      "Cleared by",
      r.cleared_by ? (r.cleared_by_name ?? "A supervisor") : "Not cleared yet",
    ],
    [
      "Sent to the Federal office",
      r.transmitted_at ? fmtLong(r.transmitted_at) : "Not sent yet",
    ],
  ];
  return (
    <Panel
      title="Case record preview"
      hint="Preview only. Nothing is sent from this page."
    >
      <dl className="grid grid-cols-[minmax(12rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {r.findings.length > 0 ? (
        <div className="mt-3 overflow-x-auto">
          <Table aria-label="Findings in the case record">
            <TableHeader>
              <TableRow>
                {RECORD_FINDING_ITEMS.map(([k, l]) => (
                  <TableHead key={k}>{l}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.findings.map((f, i) => (
                <TableRow key={i}>
                  {RECORD_FINDING_ITEMS.map(([k]) => (
                    <TableCell key={k} className="mono">
                      {k === "item16_amount" ? dollars(f[k]) : f[k]}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">
          No findings are in the record.
        </p>
      )}
      <h3 className="mt-4 text-base font-bold">
        Household schedule (items 20 to 45)
      </h3>
      <dl className="mt-2 grid grid-cols-[minmax(12rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
        {(Object.values(HOUSEHOLD_FIELDS) as ScheduleField[])
          .filter((f) => f.item !== "11")
          .map((f) => (
            <div key={f.preview} className="contents">
              <dt className="text-muted-foreground">
                Item {f.item}, {f.label}
              </dt>
              <dd>{itemText(f, r[f.preview])}</dd>
            </div>
          ))}
      </dl>
      <h3 className="mt-4 text-base font-bold">
        Household members (items 46 to 58)
      </h3>
      {r.members.length > 0 ? (
        <div className="mt-2 overflow-x-auto">
          <Table aria-label="Household members in the case record">
            <TableHeader>
              <TableRow>
                {(
                  [
                    MEMBER_FIELDS.personNumber,
                    ...Object.values(MEMBER_FIELDS).filter(
                      (f) => f.item !== "46",
                    ),
                  ] as ScheduleField[]
                ).map((f) => (
                  <TableHead key={f.preview}>
                    Item {f.item}, {f.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.members.map((m, i) => (
                <TableRow key={i}>
                  {(
                    [
                      MEMBER_FIELDS.personNumber,
                      ...Object.values(MEMBER_FIELDS).filter(
                        (f) => f.item !== "46",
                      ),
                    ] as ScheduleField[]
                  ).map((f) => (
                    <TableCell key={f.preview} className="mono">
                      {itemText(f, m[f.preview])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {recordText(null)}. No household members are in the record.
        </p>
      )}
      <h3 className="mt-4 text-base font-bold">
        Income by member (items 59 to 67)
      </h3>
      {r.income.length > 0 ? (
        <div className="mt-2 overflow-x-auto">
          <Table aria-label="Income by member in the case record">
            <TableHeader>
              <TableRow>
                <TableHead>
                  Item {INCOME_PERSON_FIELD.item}, {INCOME_PERSON_FIELD.label}
                </TableHead>
                {INCOME_SOURCE_FIELDS.flatMap((f, n) => [
                  <TableHead key={f.type.preview}>
                    Item {f.type.item}, {INCOME_TYPE_LABEL}, source {n + 1}
                  </TableHead>,
                  <TableHead key={f.amount.preview}>
                    Item {f.amount.item}, {INCOME_AMOUNT_LABEL}, source {n + 1}
                  </TableHead>,
                ])}
              </TableRow>
            </TableHeader>
            <TableBody>
              {r.income.map((row, i) => (
                <TableRow key={i}>
                  <TableCell className="mono">
                    {String(row[INCOME_PERSON_FIELD.preview])}
                  </TableCell>
                  {INCOME_SOURCE_FIELDS.flatMap((f) => [
                    <TableCell key={f.type.preview} className="mono">
                      {incomeTypeText(row[f.type.preview])}
                    </TableCell>,
                    <TableCell key={f.amount.preview} className="mono">
                      {incomeAmountText(row[f.amount.preview])}
                    </TableCell>,
                  ])}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {recordText(null)}. No income lines are in the record.
        </p>
      )}
      {r.schedule_problems.length > 0 && (
        <>
          <h3 className="mt-4 text-base font-bold">
            Still missing, or does not fit the case
          </h3>
          <ul className="mt-2 list-disc pl-5 text-sm">
            {r.schedule_problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        The FNS-380-1 record layout is not verified, and the Federal upload file
        does not carry the household schedule yet. Item 8, item 10 and items 12
        to 19 follow the Handbook code tables. Not collected:{" "}
        {NOT_COLLECTED.map(([n, why]) => `item ${n} (${why})`).join(" ")}
      </p>
    </Panel>
  );
}
