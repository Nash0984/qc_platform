// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case page panel for the FNS-380-1 household schedule of an active case: item 11 of section 1, the household items of section 3, up to 16 household members in section 4 and income by member in section 5. The reviewer chooses every code. Figures from the QC computation appear only as suggestions that the reviewer uses on purpose. Code lists come from the reference data. A person with no right to edit sees what was recorded.
 * @module components/app/case/household_schedule
 * @see FNS-380-1 items 11, 20 to 61
 * @remarks
 * Data handled: relationship to the head of household, sex, race, age, employment, income, resources, citizenship status and deductions that the reviewer types or chooses, by person number. Items 48, 50 and 51 are never filled in by the page and are not used by the platform to score or rank cases. No name, SSN, date of birth or address. Nothing is kept in the browser; the server stores and audits the entry by field name.
 * Access: viewing needs a case read permission; saving needs the case work permission and being the assigned reviewer. The server enforces both.
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckRow, PickField, TextField } from "@/components/app/form";
import { Banner, Panel } from "@/components/app/bits";
import { S, money } from "@/lib/api";
import { TERMS } from "@/lib/terms";
import {
  DEMOGRAPHICS_NOTE,
  HOUSEHOLD_FIELDS,
  INCOME_AMOUNT_LABEL,
  INCOME_SOURCE_FIELDS,
  INCOME_TYPE_LABEL,
  MEMBER_FIELDS,
  plain,
  recordText,
  type ScheduleField,
} from "../../../../shared/fns380_schedule_fields.js";

type Obj = Record<string, unknown>;
/** The QC figures of the case, in cents, and which of them still hold the agency figure. */
interface Figures {
  sq: {
    hh: number;
    earned: number;
    unearned: number;
    depcare: number;
    child: number;
    rent: number;
    util: number;
  };
  copied: string[];
}

const UNKNOWN = "unknown";
/** The form takes whole dollars. */
const dollars = (cents: number) => Math.round(cents / 100);
/** Hints for the items that have a rule of their own. */
const HINTS: Record<string, string> = {
  adjustmentAmount: "Leave blank when item 23 is code 1, no adjustment.",
  suaProration: "Leave blank when item 44(a) is code 1.",
  dependentCareCost:
    "Leave blank if there is no cost. Do not enter zero. Divide a shared cost evenly.",
  householdMembers: "Enter 0 if the household was ineligible.",
  utilities: "Enter 0 if there were no utility expenses.",
  medicalDeduction:
    "Enter only the part of the medical expenses over the standard medical deduction.",
  certificationMonths: "Enter 98 for a household not certified for the month.",
  age: "Enter 0 for a child under 1 year. Enter 98 for anyone 98 or older.",
};
/** Help shown under a code item that has a rule of its own. The reviewer chooses the code; the page never does. */
const CODE_HINTS: Record<string, string> = {
  relationship:
    "Person 1 is the head of the household, code 1. Code 1 is for person 1 only. A disqualified or ineligible member needs this item.",
  sex: "Choose a code only from the case record. Leave blank if it is not there.",
  race: "Enter only what the application records. Codes 3 to 12 are for people who are not Hispanic or Latino. Codes 13 to 22 are for people who are. Leave blank if you have no information.",
};
/** The suggestion for an item from the QC figures: its words, the whole dollars or count, and the QC figure keys it comes from. */
function suggestion(
  key: string,
  { sq, copied }: Figures,
): { text: string; value: number } | null {
  const from: Record<string, [number, string[]]> = {
    householdMembers: [sq.hh, ["hh"]],
    grossIncome: [dollars(sq.earned + sq.unearned), ["earned", "unearned"]],
    dependentCareDeduction: [dollars(sq.depcare), ["depcare"]],
    childSupportDeduction: [dollars(sq.child), ["child"]],
    rentMortgage: [dollars(sq.rent), ["rent"]],
    utilities: [dollars(sq.util), ["util"]],
  };
  const hit = from[key];
  if (!hit) return null;
  const [value, keys] = hit;
  const label = keys.some((k) => copied.includes(k))
    ? `${TERMS.stateFigure}, not yet confirmed`
    : TERMS.qcFigure;
  return {
    text: `${label}: ${key === "householdMembers" ? value : money(value * 100)}`,
    value,
  };
}

const put = (o: Obj, k: string, v: unknown): Obj =>
  v === undefined
    ? Object.fromEntries(Object.entries(o).filter(([x]) => x !== k))
    : { ...o, [k]: v };
const label = (f: ScheduleField) => `Item ${f.item}: ${f.label}`;

/** One item: a list of codes, a date, a number or an amount. A blank is "Not recorded" and is left out of the saved record. */
function ItemField({
  f,
  name,
  value,
  onChange,
  figures,
  off,
}: {
  f: ScheduleField;
  name: string;
  value: unknown;
  onChange: (v: unknown) => void;
  figures?: Figures;
  /** True when the form says to leave this item blank. */
  off?: boolean;
}) {
  const ref = S.ref!.SCHEDULE;
  const hint = HINTS[name];
  if (f.kind === "code") {
    const list = ref.lists[f.list!] ?? {};
    return (
      <PickField
        label={label(f)}
        hint={off ? hint : CODE_HINTS[name]}
        placeholder="Not recorded"
        value={off || value === undefined ? "" : plain(value)}
        onChange={(v) => onChange(v === "" ? undefined : v)}
        options={Object.entries(list).map(([c, t]) => ({
          value: c,
          label: `${c} - ${t}`,
        }))}
        className={off ? "opacity-60" : undefined}
      />
    );
  }
  if (f.kind === "date")
    return (
      <TextField
        label={label(f)}
        type="date"
        className="max-w-xs"
        value={typeof value === "string" ? value : ""}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
    );
  if (f.kind !== "dollars" && f.kind !== "resource")
    return (
      <TextField
        label={label(f)}
        hint={hint}
        type="number"
        inputMode="numeric"
        min={f.kind === "person" ? 1 : 0}
        step={1}
        className="max-w-xs"
        value={typeof value === "number" ? plain(value) : ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : Number(e.target.value))
        }
      />
    );
  const suggested = figures ? suggestion(name, figures) : null;
  const cap =
    f.kind === "resource"
      ? `An amount over $${ref.values.resourceOver.toLocaleString("en-US")} is recorded as ${ref.values.resourceOver}.`
      : undefined;
  const hintText = [hint, cap].filter(Boolean).join(" ");
  return (
    <div className="grid gap-1">
      <TextField
        label={label(f)}
        hint={hintText === "" ? undefined : hintText}
        type="number"
        inputMode="numeric"
        min={0}
        step={1}
        className="max-w-xs"
        disabled={off === true || value === UNKNOWN}
        value={typeof value === "number" && !off ? plain(value) : ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : Number(e.target.value))
        }
      />
      {!off && (
        <CheckRow
          label="The amount exists but is not known"
          checked={value === UNKNOWN}
          onChange={(c) => onChange(c ? UNKNOWN : undefined)}
        />
      )}
      {suggested && !off && value !== suggested.value && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {suggested.text}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onChange(suggested.value)}
          >
            Use this figure for item {f.item}
          </Button>
        </div>
      )}
    </div>
  );
}

/** What was recorded for one item, in words. */
function shown(f: ScheduleField, v: unknown): string {
  if (v === undefined) return recordText(null);
  if (v === UNKNOWN) return "Amount not known";
  if (f.kind === "code")
    return `${plain(v)} - ${S.ref!.SCHEDULE.lists[f.list!]?.[plain(v)] ?? ""}`;
  if (f.kind === "dollars" || f.kind === "resource")
    return money((v as number) * 100);
  return recordText(v);
}

/** The schedule as a reader sees it when they cannot edit it. */
function Recorded({ schedule }: { schedule: Obj }) {
  const members = (schedule.members as Obj[] | undefined) ?? [];
  const income = (schedule.income as Obj[] | undefined) ?? [];
  const rows = (Object.entries(HOUSEHOLD_FIELDS) as [string, ScheduleField][])
    .map(([k, f]) => [label(f), shown(f, schedule[k])])
    .concat(
      members.flatMap((m) =>
        (Object.entries(MEMBER_FIELDS) as [string, ScheduleField][]).map(
          ([k, f]) => [
            `Person ${plain(m.personNumber)}, ${label(f)}`,
            shown(f, m[k]),
          ],
        ),
      ),
    );
  return (
    <>
      <dl className="grid grid-cols-[minmax(12rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {income.flatMap((i) =>
          ((i.sources as Obj[]) ?? []).map((s, n) => (
            <div key={`${plain(i.personNumber)}-${n}`} className="contents">
              <dt className="text-muted-foreground">
                Person {plain(i.personNumber)}, income source {n + 1}
              </dt>
              <dd>
                {s.type === undefined
                  ? recordText(null)
                  : `${plain(s.type)} - ${S.ref!.SCHEDULE.lists.incomeType[plain(s.type)] ?? ""}`}
                ,{" "}
                {s.amount === undefined
                  ? recordText(null)
                  : s.amount === UNKNOWN
                    ? "Amount not known"
                    : money((s.amount as number) * 100)}
              </dd>
            </div>
          )),
        )}
      </dl>
    </>
  );
}

/** The FNS-380-1 household schedule of an active case. `save` sends the whole schedule and answers true when it was saved. */
export default function HouseholdSchedule({
  schedule,
  figures,
  item7,
  item8,
  editable,
  save,
}: {
  schedule: Obj | undefined;
  figures: Figures;
  /** The item 7 code, null until recorded. */
  item7: string | null;
  /** The item 8 code the computation gives, null when there is none. */
  item8: number | null;
  editable: boolean;
  save: (p: { schedule: Obj }) => Promise<boolean>;
}) {
  const ref = S.ref!.SCHEDULE;
  const [draft, setDraft] = useState<Obj>(schedule ?? {});
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(schedule ?? {});
  const members = (draft.members as Obj[] | undefined) ?? [];
  const income = (draft.income as Obj[] | undefined) ?? [];
  // FNS-380-1 item 8: do not complete sections 4 and 5 for code 4 or 5.
  const skipped = item8 === 4 || item8 === 5;
  const setItem = (k: string, v: unknown) =>
    setDraft((d) => {
      let n = put(d, k, v);
      // The form says to leave item 24 blank for item 23 code 1, and item 44(b) blank for item 44(a) code 1.
      if (k === "allotmentAdjustment" && v === "1")
        n = put(n, "adjustmentAmount", undefined);
      if (k === "suaUsage" && v === "1") n = put(n, "suaProration", undefined);
      return n;
    });
  const setList = (k: "members" | "income", rows: Obj[]) =>
    setDraft((d) => put(d, k, rows.length ? rows : undefined));
  const setMember = (i: number, k: string, v: unknown) =>
    setList(
      "members",
      members.map((m, j) => (j === i ? put(m, k, v) : m)),
    );
  const nextNumber = () => {
    const used = members.map((m) => m.personNumber);
    let n = 1;
    while (used.includes(n)) n++;
    return n;
  };
  const setIncome = (i: number, row: Obj) =>
    setList(
      "income",
      income.map((r, j) => (j === i ? row : r)),
    );
  const sourcesOf = (i: number) =>
    (income[i].sources as Obj[] | undefined) ?? [];
  const incomeOfMembers = (): Obj[] =>
    income.filter((i) =>
      members.some((m) => m.personNumber === i.personNumber),
    );
  const submit = async () => {
    setBusy(true);
    try {
      // A source with no type and no amount, and a person who is no longer in section 4, are left out.
      const rows = incomeOfMembers().map((i) => ({
        ...i,
        sources: ((i.sources as Obj[]) ?? []).filter(
          (s) => s.type !== undefined || s.amount !== undefined,
        ),
      }));
      await save({
        schedule: put(draft, "income", rows.length ? rows : undefined),
      });
    } finally {
      setBusy(false);
    }
  };
  const personOptions = members
    .filter((m) => typeof m.personNumber === "number")
    .map((m) => ({
      value: plain(m.personNumber),
      label: `Person ${plain(m.personNumber)}`,
    }));
  const incomeCandidates = personOptions.filter(
    (o) => !income.some((i) => plain(i.personNumber) === o.value),
  );
  const item7Words = item7 ? (S.ref!.DISP[item7] ?? "") : "";
  const hasDraft = Object.keys(schedule ?? {}).length > 0;

  return (
    <Panel
      title="Household schedule (FNS-380-1 sections 1, 3, 4 and 5)"
      hint="You choose every code. Leave an item blank if it does not apply or you have no information. The Case record tab lists what is still missing."
    >
      {item7 && item7 !== "1" && (
        <p className="mb-3 text-sm">
          Item 7 is {item7} ({item7Words}). Items 20 to 29 and the member items
          46 to 53 must be entered.
        </p>
      )}
      {!editable && !hasDraft && (
        <p className="text-sm text-muted-foreground">
          The reviewer has not entered the household schedule yet.
        </p>
      )}
      {!editable && hasDraft && (
        <>
          <p className="mb-3 text-sm">{DEMOGRAPHICS_NOTE}</p>
          <Recorded schedule={schedule ?? {}} />
        </>
      )}
      {editable && (
        <form
          noValidate
          className="grid gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && dirty) void submit();
          }}
        >
          <fieldset className="grid gap-4">
            <legend className="text-base font-bold">
              Section 1 and section 3: the household
            </legend>
            {(
              Object.entries(HOUSEHOLD_FIELDS) as [string, ScheduleField][]
            ).map(([k, f]) => (
              <ItemField
                key={k}
                f={f}
                name={k}
                value={draft[k]}
                figures={figures}
                onChange={(v) => setItem(k, v)}
                off={
                  (k === "adjustmentAmount" &&
                    draft.allotmentAdjustment === "1") ||
                  (k === "suaProration" && draft.suaUsage === "1")
                }
              />
            ))}
          </fieldset>

          <fieldset className="grid gap-4">
            <legend className="text-base font-bold">
              Section 4: household members
            </legend>
            <p className="text-sm">{DEMOGRAPHICS_NOTE}</p>
            {skipped && (
              <Banner tone="warn">
                Item 8 is {item8}, so sections 4 and 5 are skipped.
                {(members.length > 0 || income.length > 0) &&
                  " Remove the members and income, then save."}
              </Banner>
            )}
            {skipped && (members.length > 0 || income.length > 0) && (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setDraft((d) =>
                      put(put(d, "members", undefined), "income", undefined),
                    )
                  }
                >
                  Remove the members and income
                </Button>
              </div>
            )}
            {!skipped && (
              <>
                {members.map((m, i) => (
                  <div
                    key={i}
                    className="grid gap-4 rounded-lg border border-border p-3"
                  >
                    <h3 className="text-sm font-bold">
                      Person {plain(m.personNumber)}
                    </h3>
                    {(
                      Object.entries(MEMBER_FIELDS) as [string, ScheduleField][]
                    ).map(([k, f]) => (
                      <ItemField
                        key={k}
                        f={f}
                        name={k}
                        value={m[k]}
                        onChange={(v) => setMember(i, k, v)}
                      />
                    ))}
                    <div>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setList(
                            "members",
                            members.filter((_, j) => j !== i),
                          )
                        }
                      >
                        Remove person {plain(m.personNumber)}
                      </Button>
                    </div>
                  </div>
                ))}
                {members.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No members yet. Add the head of the household first as
                    person 1. Do not enter names. The form takes a person number
                    only.
                  </p>
                )}
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={members.length >= ref.limits.members}
                    onClick={() =>
                      setList("members", [
                        ...members,
                        { personNumber: nextNumber() },
                      ])
                    }
                  >
                    Add a household member
                  </Button>
                  {members.length >= ref.limits.members && (
                    <span className="ml-3 text-sm text-muted-foreground">
                      Section 4 takes {ref.limits.members} people. Put the
                      others on a paper page.
                    </span>
                  )}
                </div>
              </>
            )}
          </fieldset>

          {!skipped && (
            <fieldset className="grid gap-4">
              <legend className="text-base font-bold">
                Section 5: income by member
              </legend>
              {income.map((row, i) => (
                <div
                  key={i}
                  className="grid gap-4 rounded-lg border border-border p-3"
                >
                  <PickField
                    label="Item 59: Person number"
                    placeholder="Choose a person"
                    value={
                      row.personNumber === undefined
                        ? ""
                        : plain(row.personNumber)
                    }
                    onChange={(v) =>
                      setIncome(
                        i,
                        put(
                          row,
                          "personNumber",
                          v === "" ? undefined : Number(v),
                        ),
                      )
                    }
                    options={[
                      ...personOptions.filter(
                        (o) =>
                          o.value === plain(row.personNumber) ||
                          incomeCandidates.some((c) => c.value === o.value),
                      ),
                    ]}
                  />
                  {sourcesOf(i).map((s, n) => (
                    <div key={n} className="grid gap-4 sm:grid-cols-2">
                      <PickField
                        label={`Item ${INCOME_SOURCE_FIELDS[n].type.item}: ${INCOME_TYPE_LABEL}, source ${n + 1}`}
                        placeholder="Not recorded"
                        value={s.type === undefined ? "" : plain(s.type)}
                        onChange={(v) =>
                          setIncome(i, {
                            ...row,
                            sources: sourcesOf(i).map((x, j) =>
                              j === n
                                ? put(x, "type", v === "" ? undefined : v)
                                : x,
                            ),
                          })
                        }
                        options={Object.entries(ref.lists.incomeType).map(
                          ([c, t]) => ({ value: c, label: `${c} - ${t}` }),
                        )}
                      />
                      <div className="grid gap-1">
                        <TextField
                          label={`Item ${INCOME_SOURCE_FIELDS[n].amount.item}: ${INCOME_AMOUNT_LABEL}, source ${n + 1}`}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          disabled={s.amount === UNKNOWN}
                          value={
                            typeof s.amount === "number" ? plain(s.amount) : ""
                          }
                          onChange={(e) =>
                            setIncome(i, {
                              ...row,
                              sources: sourcesOf(i).map((x, j) =>
                                j === n
                                  ? put(
                                      x,
                                      "amount",
                                      e.target.value === ""
                                        ? undefined
                                        : Number(e.target.value),
                                    )
                                  : x,
                              ),
                            })
                          }
                        />
                        <CheckRow
                          label="The amount exists but is not known"
                          checked={s.amount === UNKNOWN}
                          onChange={(c) =>
                            setIncome(i, {
                              ...row,
                              sources: sourcesOf(i).map((x, j) =>
                                j === n
                                  ? put(x, "amount", c ? UNKNOWN : undefined)
                                  : x,
                              ),
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={sourcesOf(i).length >= ref.limits.incomeSources}
                      onClick={() =>
                        setIncome(i, { ...row, sources: [...sourcesOf(i), {}] })
                      }
                    >
                      Add an income source
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setList(
                          "income",
                          income.filter((_, j) => j !== i),
                        )
                      }
                    >
                      Remove this person&apos;s income
                    </Button>
                  </div>
                </div>
              ))}
              {income.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  No income lines yet. Add a person from section 4.
                </p>
              )}
              <div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    income.length >= ref.limits.incomeMembers ||
                    incomeCandidates.length === 0
                  }
                  onClick={() =>
                    setList("income", [
                      ...income,
                      {
                        personNumber: Number(incomeCandidates[0].value),
                        sources: [{}],
                      },
                    ])
                  }
                >
                  Add income for a person
                </Button>
              </div>
            </fieldset>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" aria-disabled={busy || !dirty}>
              Save household schedule
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!dirty}
              onClick={() => setDraft(schedule ?? {})}
            >
              Discard changes
            </Button>
            {dirty && (
              <span className="text-sm text-muted-foreground">
                You have changes that are not saved.
              </span>
            )}
          </div>
        </form>
      )}
    </Panel>
  );
}
