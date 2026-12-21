// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the FNS-380-1 household schedule (item 11 and sections 3 to 5): every code list, limit and fixed value equals the stored form text; the blank, nine-fill and no-zero rules; items required when item 7 is 2, 3 or 4; sections 4 and 5 refused when item 8 is 4; person number rules; items 48, 50 and 51 (relationship, sex, race) entered by the reviewer only, with item 48 code 1 on person 1 only; the section 5 person must be in section 4; item 24 and item 44(b) stay blank when the form says so; a save needs the current version and the case work permission; the case record preview shows what was entered and a blank as not recorded; and the audit log holds field names, never values.
 * @module fns_380_1_schedule.test
 * @see FNS-380-1 items 7, 8, 11, 20 to 61 (settings/sources/fns-380-1-with-instructions.txt)
 * @remarks
 * Data handled: synthetic test data only (invented amounts, codes and person numbers).
 * Access: enforced by the application under test; the tests sign in as two reviewers and a director.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import {
  CASE_CLASSIFICATION,
  DISP_CODES,
  SCHEDULE_LIMITS,
  SCHEDULE_LISTS,
  SCHEDULE_VALUES,
} from "../server/domain/codes.js";
import {
  scheduleProblems,
  schedulePreview,
  sectionsSkipped,
  SECTIONS_SKIPPED_ITEM8,
  type Schedule,
} from "../server/domain/fns380_schedule.js";
import {
  HOUSEHOLD_FIELDS,
  INCOME_SOURCE_FIELDS,
  MEMBER_FIELDS,
  NINES,
  NOT_RECORDED,
  recordText,
} from "../shared/fns380_schedule_fields.js";

const CODE_FILE = JSON.parse(
  readFileSync(
    new URL(
      "../settings/data/fns-380-1-sections-3-5-codes.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as {
  limits: Record<string, { value: number; line: number; text: string }>;
  values: Record<string, { value: number; line: number; text: string }>;
  items: Record<
    string,
    { item: string; line: number; codes?: Record<string, string> }
  >;
};
const FORM = readFileSync(
  new URL(
    "../settings/sources/fns-380-1-with-instructions.txt",
    import.meta.url,
  ),
  "utf8",
).split("\n");
/** Letters and digits only, so a dash or a space in the form text does not matter. */
const flat = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9$]+/g, " ")
    .trim();

/**
 * The codes the form lists after the line `from` (1-based), up to the first line that matches `stop`.
 * A line that starts with a number and a dash gives a code; the lines after it add to its words; a line with only a page number is skipped.
 */
function formCodes(from: number, stop: RegExp, after?: RegExp) {
  const out: Record<string, string> = {};
  let last: string | null = null;
  let i = from;
  if (after) while (!after.test(FORM[i])) i++;
  for (; i < FORM.length; i++) {
    const t = FORM[i];
    if (stop.test(t)) break;
    if (/^\s*\d+\s*$/.test(t)) continue;
    const m = /^\s*(\d{1,2})\s*[-–]\s*(\S.*)$/.exec(t);
    if (m) {
      out[m[1]] = m[2].trim();
      last = m[1];
    } else if (last && t.trim()) out[last] += ` ${t.trim()}`;
  }
  return out;
}

/** For each list: the line the item starts on (its header text), and where its codes end. */
const SOURCES: Record<string, { start: RegExp; stop: RegExp; after?: RegExp }> =
  {
    actionType: { start: /^\s*21\.\s+Type of Action/, stop: /^\s*22\.\s/ },
    allotmentAdjustment: {
      start: /^\s*23\.\s+Allotment Adjustment/,
      stop: /^\s*24\.\s/,
    },
    expeditedService: {
      start: /^\s*26\.\s+Receipt of Expedited/,
      stop: /^\s*27\.\s/,
    },
    authorizedRepresentative: {
      start: /^\s*27\.\s+Authorized Representative/,
      stop: /^\s*28\.\s/,
    },
    categoricalEligibility: {
      start: /^\s*28\.\s+Categorical Eligibility/,
      stop: /^\s*29\.\s/,
    },
    reportingRequirement: {
      start: /^\s*29\.\s+Reporting Requirement/,
      stop: /^\s*30\.\s/,
    },
    vehicle: { start: /^\s*32\(a\)\.\s+Vehicle/, stop: /^\s*32\(b\)\.\s/ },
    homeless: { start: /^\s*42\.\s+Homeless/, stop: /^\s*43\.\s/ },
    suaUsage: { start: /^\s*a\.\s+Usage/, stop: /^\s*b\.\s+Proration/ },
    suaProration: { start: /^\s*b\.\s+Proration/, stop: /^\s*45\.\s/ },
    participation: {
      start: /^\s*47\.\s+SNAP Program Participation/,
      stop: /^\s*48\.\s/,
    },
    relationship: {
      start: /^\s*48\.\s+Relationship to Head of Household/,
      stop: /^\s*49\.\s/,
    },
    sex: { start: /^\s*50\.\s+Sex/, stop: /^\s*51\.\s/ },
    race: { start: /^\s*51\.\s+Race/, stop: /^\s*52\.\s/ },
    citizenship: { start: /^\s*52\.\s+Citizenship Status/, stop: /^\s*53\.\s/ },
    education: { start: /^\s*53\.\s+Educational Level/, stop: /^\s*54\.\s/ },
    employmentStatus: {
      start: /^\s*54\.\s+Employment/,
      stop: /Second box/,
      after: /First box/,
    },
    employmentHours: {
      start: /^\s*54\.\s+Employment/,
      stop: /^\s*55\.\s/,
      after: /Second box/,
    },
    workRegistration: {
      start: /^\s*55\.\s+SNAP Work Registration/,
      stop: /^\s*56\.\s/,
    },
    employmentTraining: {
      start: /^\s*56\.\s+SNAP Employment and Training/,
      stop: /^\s*57\.\s/,
    },
    abawd: { start: /^\s*57\.\s+ABAWD Status/, stop: /^\s*58\.\s/ },
    incomeType: { start: /^\s*60\.\s+Income Type/, stop: /^\s*61\.\s/ },
  };

describe("the code lists equal the stored form text", () => {
  for (const [name, src] of Object.entries(SOURCES)) {
    test(`${name}: the line, the codes and the words`, () => {
      const item = CODE_FILE.items[name];
      assert.ok(item?.codes, `${name} has codes in the file`);
      assert.match(
        FORM[item.line - 1],
        src.start,
        `line ${item.line} starts item ${item.item}`,
      );
      const form = formCodes(item.line, src.stop, src.after);
      assert.deepEqual(
        Object.keys(item.codes).sort(),
        Object.keys(form).sort(),
        `${name} has the form's codes and no others`,
      );
      for (const [code, words] of Object.entries(item.codes))
        assert.ok(
          flat(form[code]).startsWith(flat(words)),
          `${name} code ${code}: "${words}" is the form's "${form[code]}"`,
        );
    });
  }
  test("item 11 case classification: the three codes, from the existing code file", () => {
    const start = FORM.findIndex((l) =>
      /^\s*11\.\s+Case Classification/.test(l),
    );
    assert.equal(start, 321, "item 11 starts on line 322");
    const form = formCodes(322, /SECTION 2/);
    assert.deepEqual(Object.keys(CASE_CLASSIFICATION).sort(), ["1", "2", "3"]);
    assert.deepEqual(Object.keys(form).sort(), ["1", "2", "3"]);
    for (const [code, words] of Object.entries(CASE_CLASSIFICATION))
      assert.ok(flat(form[code]).startsWith(flat(words)), `code ${code}`);
  });
  test("item 32(b) takes codes 2 through 8 of item 32(a): the list is built from it", () => {
    assert.match(FORM[1188], /Use the codes 2 through 8 from 32\(a\)/);
    assert.deepEqual(Object.keys(SCHEDULE_LISTS.secondVehicle), [
      "2",
      "3",
      "4",
      "5",
      "6",
      "7",
      "8",
    ]);
    assert.equal(
      SCHEDULE_LISTS.secondVehicle["2"],
      SCHEDULE_LISTS.vehicle["2"],
    );
  });
  test("the limits and fixed values are in the form text on the line they name", () => {
    for (const [name, v] of [
      ...Object.entries(CODE_FILE.limits),
      ...Object.entries(CODE_FILE.values),
    ]) {
      const window = flat(FORM.slice(v.line - 1, v.line + 2).join(" "));
      assert.ok(window.includes(flat(v.text)), `${name}: "${v.text}"`);
    }
    assert.equal(SCHEDULE_LIMITS.members, 16);
    assert.equal(SCHEDULE_LIMITS.incomeMembers, 10);
    assert.equal(SCHEDULE_LIMITS.incomeSources, 4);
    assert.equal(SCHEDULE_VALUES.uncertifiedMonths, 98);
    assert.equal(SCHEDULE_VALUES.ageCap, 98);
    assert.equal(SCHEDULE_VALUES.resourceOver, 99998);
    assert.equal(SCHEDULE_VALUES.resourceUnknown, 99999);
  });
  test("every item the schedule names is on the form, and the codes the rules use say what they are taken to say", () => {
    const items = [
      ...Object.values(HOUSEHOLD_FIELDS),
      ...Object.values(MEMBER_FIELDS),
    ].map((f) => f.item.replace(/^(\d+)(\(([ab])\))?.*$/, "$1$2"));
    for (const item of new Set(items)) {
      const re = new RegExp(`^\\s*${item.replace(/[()]/g, "\\$&")}\\.\\s`);
      if (item === "44(a)" || item === "44(b)") continue;
      assert.ok(
        FORM.some((l) => re.test(l)),
        `item ${item} is on the form`,
      );
    }
    assert.match(SCHEDULE_LISTS.allotmentAdjustment["1"], /^No adjustment/);
    assert.match(SCHEDULE_LISTS.suaUsage["1"], /^No utilities/);
    assert.match(SCHEDULE_LISTS.participation["1"], /^Eligible member/);
    assert.match(SCHEDULE_LISTS.participation["10"], /ABAWD time limit/);
    assert.match(SCHEDULE_LISTS.abawd["1"], /exhausted/);
    assert.equal(
      SCHEDULE_LISTS.participation["4"],
      undefined,
      "the form has no item 47 code 4",
    );
    assert.deepEqual(
      [...SECTIONS_SKIPPED_ITEM8],
      [4, 5],
      "item 8 codes 4 and 5 skip sections 4 and 5",
    );
    const item8 = FORM.findIndex((l) => /^\s*8\.\s+Review Findings/.test(l));
    assert.match(
      FORM.slice(item8, item8 + 16).join(" "),
      /Do not complete\s+sections 4 and 5, if ineligible codes 4 or 5/,
    );
  });
  test("item 7 codes 2, 3 and 4 are the codes that need items 20 to 29 and 46 to 53", () => {
    assert.deepEqual(DISP_CODES, ["1", "2", "3", "4"]);
    const item7 = FORM.findIndex((l) =>
      /^\s*7\.\s+Disposition - Enter/.test(l),
    );
    assert.match(
      FORM.slice(item7, item7 + 12).join(" "),
      /If codes 2, 3, or 4 are used.*items 9 in Section 1, 20-29 in\s+Section 3, 46-53 in Section 4/,
    );
  });
});

/** One filled schedule. Amounts and codes are invented. */
const SAMPLE: Schedule = {
  caseClassification: "1",
  certificationDate: "2026-04-09",
  actionType: "2",
  certificationMonths: 12,
  allotmentAdjustment: "2",
  adjustmentAmount: 83417,
  householdMembers: 2,
  expeditedService: "4",
  authorizedRepresentative: "2",
  categoricalEligibility: "3",
  reportingRequirement: "3",
  liquidAssets: 40213,
  realProperty: "unknown",
  vehicle: "3",
  secondVehicle: "5",
  otherNonLiquidAssets: 150000,
  grossIncome: 1893,
  netIncome: 1077,
  earnedIncomeDeduction: 379,
  medicalDeduction: 61,
  dependentCareDeduction: 120,
  childSupportDeduction: 55,
  shelterDeduction: 410,
  homeless: "1",
  rentMortgage: 900,
  suaUsage: "2",
  suaProration: "1",
  utilities: 0,
  members: [
    {
      personNumber: 1,
      participation: "1",
      relationship: "1",
      age: 41,
      sex: "2",
      race: "17",
      citizenship: "1",
      education: "12",
      employmentStatus: "8",
      employmentHours: "5",
      workRegistration: "1",
      employmentTraining: "0",
      abawd: "6",
      dependentCareCost: 120,
    },
    {
      personNumber: 2,
      participation: "1",
      relationship: "2",
      age: 0,
      sex: "3",
      race: "2",
      citizenship: "1",
      education: "0",
      workRegistration: "0",
    },
  ],
  income: [
    {
      personNumber: 1,
      sources: [
        { type: "11", amount: 1893 },
        { type: "50", amount: "unknown" },
      ],
    },
  ],
};

async function world() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env);
  const reviewer = await env.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const other = await env.signin(
    scenario.emails.reviewerTwo,
    scenario.password,
  );
  const director = await env.signin(
    scenario.emails.director,
    scenario.password,
  );
  const [caseA, caseB, caseC] = scenario.caseIds;
  interface Rec {
    summary: { version: number; disposition: string | null };
    data: { schedule?: Schedule; history: { text: string }[] };
  }
  const read = async (id: string, jar = reviewer) =>
    (await env.call(jar, "GET", `/api/cases/${id}`)).json as Rec;
  const save = async (
    id: string,
    patch: unknown,
    jar = reviewer,
    version?: number,
  ) =>
    env.call(jar, "PATCH", `/api/cases/${id}`, {
      version: version ?? (await read(id, jar)).summary.version,
      patch,
    });
  const saveSchedule = (id: string, schedule: unknown, jar = reviewer) =>
    save(id, { schedule }, jar);
  const preview = async (id: string, jar = reviewer) =>
    (
      (await env.call(jar, "GET", `/api/cases/${id}/record`)).json as {
        layoutVerified: boolean;
        record: Record<string, unknown> & {
          members: Record<string, unknown>[];
          income: Record<string, unknown>[];
          schedule_problems: string[];
        };
      }
    ).record;
  return {
    env,
    scenario,
    reviewer,
    other,
    director,
    caseA,
    caseB,
    caseC,
    read,
    save,
    saveSchedule,
    preview,
  };
}

const message = (r: { json: unknown }) =>
  String((r.json as { message?: string }).message);

test("the reference route serves the code lists, limits and values the entry form uses", async () => {
  const w = await world();
  const r = await w.env.call(w.reviewer, "GET", "/api/reference");
  assert.equal(r.status, 200);
  const ref = r.json as {
    SCHEDULE: { lists: Record<string, Record<string, string>> };
  };
  assert.deepEqual(ref.SCHEDULE, {
    lists: SCHEDULE_LISTS,
    limits: SCHEDULE_LIMITS,
    values: SCHEDULE_VALUES,
  });
  assert.equal(
    ref.SCHEDULE.lists.caseClassification["2"],
    CASE_CLASSIFICATION["2"],
  );
});

test("a filled schedule saves, reads back as sent and gets a new version", async () => {
  const w = await world();
  const before = await w.read(w.caseA);
  assert.equal(before.data.schedule, undefined, "no schedule until entered");
  const r = await w.saveSchedule(w.caseA, SAMPLE);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(
    (r.json as { version: number }).version,
    before.summary.version + 1,
  );
  assert.deepEqual((await w.read(w.caseA)).data.schedule, SAMPLE);
  // A partial schedule saves too: a reviewer enters it over several saves.
  assert.equal(
    (await w.saveSchedule(w.caseA, { actionType: "1" })).status,
    200,
  );
  assert.deepEqual((await w.read(w.caseA)).data.schedule, { actionType: "1" });
});

describe("every entry is checked against the form, and a refusal names the item", () => {
  const refused: [string, unknown, RegExp][] = [
    ["an item 21 code the form does not have", { actionType: "3" }, /Item 21/],
    ["an item 21 code that is a number", { actionType: 1 }, /Item 21/],
    [
      "an item 29 code the form skips",
      { reportingRequirement: "2" },
      /Item 29/,
    ],
    ["an item 32(b) code 1", { secondVehicle: "1" }, /Item 32\(b\)/],
    ["item 11 code 4", { caseClassification: "4" }, /Item 11/],
    [
      "a date that is not a day",
      { certificationDate: "2026-02-30" },
      /Item 20/,
    ],
    [
      "a date in the wrong form",
      { certificationDate: "04/09/2026" },
      /Item 20/,
    ],
    ["months 0", { certificationMonths: 0 }, /Item 22/],
    ["months 99", { certificationMonths: 99 }, /Item 22/],
    ["item 25 above the household limit", { householdMembers: 31 }, /Item 25/],
    ["cents in a dollar amount", { grossIncome: 10.5 }, /Item 35/],
    ["a negative dollar amount", { netIncome: -1 }, /Item 36/],
    ["a dollar amount as text", { utilities: "45" }, /Item 45/],
    ["null for a blank", { utilities: null }, /Item 45/],
    ["age 99", { members: [{ personNumber: 1, age: 99 }] }, /Item 49/],
    [
      "zero dependent care cost",
      { members: [{ personNumber: 1, dependentCareCost: 0 }] },
      /Item 58.*Do not enter zero/,
    ],
    [
      "a person number of 17",
      { members: [{ personNumber: 17 }] },
      /Item 46.*1 to 16/,
    ],
    [
      "item 47 code 4",
      { members: [{ personNumber: 1, participation: "4" }] },
      /Item 47/,
    ],
    [
      "item 52 code 9",
      { members: [{ personNumber: 1, citizenship: "9" }] },
      /Item 52/,
    ],
    [
      "item 55 code 10",
      { members: [{ personNumber: 1, workRegistration: "10" }] },
      /Item 55/,
    ],
    [
      "an income type the form does not list",
      {
        members: [{ personNumber: 1 }],
        income: [{ personNumber: 1, sources: [{ type: "17" }] }],
      },
      /Item 60/,
    ],
  ];
  for (const [name, schedule, why] of refused)
    test(`refuses ${name}`, async () => {
      const w = await world();
      const r = await w.saveSchedule(w.caseA, schedule);
      assert.equal(r.status, 400, JSON.stringify(r.json));
      assert.match(message(r), why);
      assert.equal((await w.read(w.caseA)).data.schedule, undefined);
    });
  test("refuses a key that is not an item, and a name where a number goes", async () => {
    const w = await world();
    const extra = await w.saveSchedule(w.caseA, { actionType: "1", name: "x" });
    assert.equal(extra.status, 400);
    const named = await w.saveSchedule(w.caseA, {
      members: [{ personNumber: 1, name: "Test Person" }],
    });
    assert.equal(named.status, 400);
    assert.equal((await w.read(w.caseA)).data.schedule, undefined);
  });
});

describe("blank, nine-fill and zero rules", () => {
  test("a blank item is a missing key and the preview shows it as not recorded", async () => {
    const w = await world();
    assert.equal(
      (await w.saveSchedule(w.caseA, { actionType: "1", liquidAssets: 0 }))
        .status,
      200,
    );
    const p = await w.preview(w.caseA);
    assert.equal(p.item21_action_type, 1);
    assert.equal(p.item30_liquid_assets, 0, "a real zero is kept");
    for (const f of Object.values(HOUSEHOLD_FIELDS))
      if (!["21", "30"].includes(f.item))
        assert.equal(p[f.preview], null, `${f.preview} is blank`);
    assert.equal(recordText(null), NOT_RECORDED);
    assert.equal(NOT_RECORDED, "Not recorded");
    assert.equal(recordText(undefined), "Not recorded");
    assert.equal(recordText(7), "7");
    assert.deepEqual(p.members, []);
    assert.deepEqual(p.income, []);
  });
  test("an unknown amount is all 9s, and the resource items use the form codes 99999 and 99998", async () => {
    const w = await world();
    assert.equal(
      (
        await w.saveSchedule(w.caseA, {
          grossIncome: "unknown",
          liquidAssets: "unknown",
          realProperty: 99998,
          otherNonLiquidAssets: 250000,
          members: [{ personNumber: 1, dependentCareCost: "unknown" }],
        })
      ).status,
      200,
    );
    const p = await w.preview(w.caseA);
    assert.equal(p.item35_gross_income, NINES);
    assert.equal(p.item30_liquid_assets, 99999);
    assert.equal(p.item31_real_property, 99998);
    assert.equal(p.item34_other_nonliquid_assets, 99998);
    assert.equal(p.members[0].item58_dependent_care_cost, NINES);
    assert.equal(NINES, "all 9s");
  });
  test("zero is a real entry for item 25 (ineligible) and item 45 (no utility expenses), and no information is left blank", async () => {
    const w = await world();
    assert.equal(
      (await w.saveSchedule(w.caseA, { householdMembers: 0, utilities: 0 }))
        .status,
      200,
    );
    const p = await w.preview(w.caseA);
    assert.equal(p.item25_household_members, 0);
    assert.equal(p.item45_utilities, 0);
    assert.equal(p.item35_gross_income, null);
  });
  test("item 22 takes 98 for a household that was not certified for the month", async () => {
    const w = await world();
    assert.equal(
      (await w.saveSchedule(w.caseA, { certificationMonths: 98 })).status,
      200,
    );
    assert.equal((await w.preview(w.caseA)).item22_certification_months, 98);
  });
  test("age 98 and age 0 are accepted", async () => {
    const w = await world();
    const r = await w.saveSchedule(w.caseA, {
      members: [
        { personNumber: 1, age: 98 },
        { personNumber: 2, age: 0 },
      ],
    });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const p = await w.preview(w.caseA);
    assert.deepEqual(
      p.members.map((m) => m.item49_age),
      [98, 0],
    );
  });
  test("item 24 stays blank when item 23 is code 1, and takes an amount for code 2 or 3", async () => {
    const w = await world();
    const bad = await w.saveSchedule(w.caseA, {
      allotmentAdjustment: "1",
      adjustmentAmount: 50,
    });
    assert.equal(bad.status, 400);
    assert.match(message(bad), /Leave item 24 .* blank when item 23 is code 1/);
    for (const code of ["2", "3"])
      assert.equal(
        (
          await w.saveSchedule(w.caseA, {
            allotmentAdjustment: code,
            adjustmentAmount: 50,
          })
        ).status,
        200,
      );
    assert.equal(
      (await w.saveSchedule(w.caseA, { allotmentAdjustment: "1" })).status,
      200,
    );
  });
  test("item 44(b) stays blank when item 44(a) is code 1", async () => {
    const w = await world();
    const bad = await w.saveSchedule(w.caseA, {
      suaUsage: "1",
      suaProration: "1",
    });
    assert.equal(bad.status, 400);
    assert.match(
      message(bad),
      /Leave item 44\(b\) .* blank when item 44\(a\) is code 1/,
    );
    assert.equal(
      (await w.saveSchedule(w.caseA, { suaUsage: "1" })).status,
      200,
    );
    assert.equal(
      (await w.saveSchedule(w.caseA, { suaUsage: "2", suaProration: "2" }))
        .status,
      200,
    );
  });
});

describe("members and income", () => {
  const member = (n: number) => ({ personNumber: n });
  test("person numbers are different, and the head of the household is person 1", async () => {
    const w = await world();
    const twice = await w.saveSchedule(w.caseA, {
      members: [member(1), member(1)],
    });
    assert.equal(twice.status, 400);
    assert.match(message(twice), /different person number \(item 46\)/);
    const headless = await w.saveSchedule(w.caseA, {
      members: [member(2), member(3)],
    });
    assert.equal(headless.status, 400);
    assert.match(message(headless), /head of the household as person 1/);
    assert.equal(
      (await w.saveSchedule(w.caseA, { members: [member(3), member(1)] }))
        .status,
      200,
      "any order is fine when person 1 is there",
    );
  });
  test("section 4 takes 16 people and no more", async () => {
    const w = await world();
    const people = (n: number) =>
      Array.from({ length: n }, (_, i) => member(i + 1));
    assert.equal(
      (await w.saveSchedule(w.caseA, { members: people(16) })).status,
      200,
    );
    const over = await w.saveSchedule(w.caseA, {
      members: [...people(16), member(1)],
    });
    assert.equal(over.status, 400);
    assert.match(message(over), /up to 16 people/);
  });
  test("a person in section 5 must be in section 4", async () => {
    const w = await world();
    const none = await w.saveSchedule(w.caseA, {
      income: [{ personNumber: 1, sources: [{ type: "11", amount: 100 }] }],
    });
    assert.equal(none.status, 400);
    assert.match(
      message(none),
      /Person 1 is in section 5 but not in section 4/,
    );
    const missing = await w.saveSchedule(w.caseA, {
      members: [member(1)],
      income: [{ personNumber: 2, sources: [] }],
    });
    assert.equal(missing.status, 400);
    assert.match(
      message(missing),
      /Person 2 is in section 5 but not in section 4/,
    );
    assert.equal(
      (
        await w.saveSchedule(w.caseA, {
          members: [member(1), member(2)],
          income: [{ personNumber: 2, sources: [{ type: "31", amount: 600 }] }],
        })
      ).status,
      200,
    );
  });
  test("section 5 takes 10 people with up to 4 sources each, each person once", async () => {
    const w = await world();
    const members = Array.from({ length: 11 }, (_, i) => member(i + 1));
    const income = (n: number, sources = 1) => ({
      personNumber: n,
      sources: Array.from({ length: sources }, () => ({
        type: "11",
        amount: 10,
      })),
    });
    const ten = Array.from({ length: 10 }, (_, i) => income(i + 1));
    assert.equal(
      (await w.saveSchedule(w.caseA, { members, income: ten })).status,
      200,
    );
    const eleven = await w.saveSchedule(w.caseA, {
      members,
      income: [...ten, income(11)],
    });
    assert.equal(eleven.status, 400);
    assert.match(message(eleven), /income for up to 10 people/);
    const five = await w.saveSchedule(w.caseA, {
      members,
      income: [income(1, 5)],
    });
    assert.equal(five.status, 400);
    assert.match(message(five), /up to 4 income sources/);
    assert.equal(
      (await w.saveSchedule(w.caseA, { members, income: [income(1, 4)] }))
        .status,
      200,
    );
    const again = await w.saveSchedule(w.caseA, {
      members,
      income: [income(1), income(1)],
    });
    assert.equal(again.status, 400);
    assert.match(message(again), /can appear once/);
  });
  test("item 57 code 1 needs item 47 code 10 first", async () => {
    const w = await world();
    const bad = await w.saveSchedule(w.caseA, {
      members: [{ personNumber: 1, participation: "1", abawd: "1" }],
    });
    assert.equal(bad.status, 400);
    assert.match(message(bad), /item 57 code 1 needs item 47 code 10/);
    assert.equal(
      (
        await w.saveSchedule(w.caseA, {
          members: [{ personNumber: 1, participation: "10", abawd: "1" }],
        })
      ).status,
      200,
    );
  });
  test("an ineligible household (item 25 is 0) has no members or income", async () => {
    const w = await world();
    const bad = await w.saveSchedule(w.caseA, {
      householdMembers: 0,
      members: [member(1)],
    });
    assert.equal(bad.status, 400);
    assert.match(message(bad), /Item 25 is 0.*Leave sections 4 and 5 empty/);
  });
  test("the preview carries each member and income line by item number", async () => {
    const w = await world();
    assert.equal((await w.saveSchedule(w.caseA, SAMPLE)).status, 200);
    const p = await w.preview(w.caseA);
    assert.equal(p.members.length, 2);
    assert.equal(p.members[0].item46_person_number, 1);
    assert.equal(p.members[0].item48_relationship, 1);
    assert.equal(p.members[0].item50_sex, 2);
    assert.equal(p.members[0].item51_race, 17);
    assert.equal(p.members[1].item48_relationship, 2);
    assert.equal(p.members[1].item50_sex, 3);
    assert.equal(p.members[1].item51_race, 2);
    assert.equal(p.members[0].item52_citizenship, 1);
    assert.equal(p.members[0].item54_employment_hours, 5);
    assert.equal(p.members[1].item54_employment_status, null);
    assert.equal(p.members[1].item55_work_registration, 0);
    assert.equal(p.members[1].item58_dependent_care_cost, null);
    assert.equal(p.income[0].item59_person_number, 1);
    assert.equal(p.income[0].item60_income_type, 11);
    assert.equal(p.income[0].item61_amount, 1893);
    assert.equal(p.income[0].item62_income_type, 50);
    assert.equal(p.income[0].item63_amount, NINES);
    for (const f of INCOME_SOURCE_FIELDS.slice(2)) {
      assert.equal(p.income[0][f.type.preview], null);
      assert.equal(p.income[0][f.amount.preview], null);
    }
  });
});

describe("items 48, 50 and 51: relationship, sex and race", () => {
  const ctx = { disposition: "1", item8: null, item9Recorded: true };
  test("the codes are the form codes: 1 to 7, 1 to 3 and 1 to 22, on form lines 1353, 1369 and 1377", () => {
    const keys = (n: number) =>
      Array.from({ length: n }, (_, i) => String(i + 1));
    assert.deepEqual(Object.keys(SCHEDULE_LISTS.relationship), keys(7));
    assert.deepEqual(Object.keys(SCHEDULE_LISTS.sex), keys(3));
    assert.deepEqual(Object.keys(SCHEDULE_LISTS.race), keys(22));
    assert.deepEqual(
      [
        CODE_FILE.items.relationship.line,
        CODE_FILE.items.sex.line,
        CODE_FILE.items.race.line,
      ],
      [1353, 1369, 1377],
    );
    assert.equal(SCHEDULE_LISTS.sex["3"], "Prefer not to answer");
    assert.match(SCHEDULE_LISTS.relationship["1"], /^Head of household/);
  });
  test("item 51 groups its codes under the form headings that the entry help repeats", () => {
    const text = FORM.slice(1376, 1426).join("\n");
    const at = (re: RegExp) => text.search(re);
    assert.ok(at(/Information Not Available/) < at(/\n\s*1 - The application/));
    assert.ok(at(/Not Hispanic or Latino/) < at(/\n\s*3 - American Indian/));
    assert.ok(at(/\n\s*Hispanic or Latino\s*\n/) < at(/\n\s*13 - /));
    assert.ok(at(/\n\s*12 - /) < at(/\n\s*Hispanic or Latino\s*\n/));
  });
  test("the form rules for these items are on the stored form lines the code cites", () => {
    const near = (line: number, re: RegExp) =>
      assert.match(FORM.slice(line - 1, line + 6).join(" "), re);
    near(1302, /items 46, 47, 48, and 58.*must be completed/);
    near(1309, /Do not enter zeros in items 48, 50-52, and 54-58/);
    near(1313, /Code the head of the household as person 1|Person Number/);
    assert.match(
      FORM.slice(1376, 1382).join(" "),
      /when the information is available in the\s+case record/,
    );
  });
  const refused: [string, Record<string, unknown>, RegExp][] = [
    ["item 48 code 0", { relationship: "0" }, /Item 48/],
    ["item 48 code 8", { relationship: "8" }, /Item 48/],
    ["item 48 as the number 0", { relationship: 0 }, /Item 48/],
    ["item 50 code 0", { sex: "0" }, /Item 50.*1 Male, 2 Female or 3 Prefer/],
    ["item 50 code 4", { sex: "4" }, /Item 50/],
    ["item 51 code 0", { race: "0" }, /Item 51/],
    ["item 51 code 23", { race: "23" }, /Item 51/],
    ["item 51 as the number 7", { race: 7 }, /Item 51/],
    ["item 51 unknown", { race: "unknown" }, /Item 51/],
  ];
  for (const [name, member, re] of refused)
    test(`refuses ${name}`, async () => {
      const w = await world();
      const r = await w.saveSchedule(w.caseA, {
        members: [{ personNumber: 1, ...member }],
      });
      assert.equal(r.status, 400, JSON.stringify(r.json));
      assert.match(message(r), re);
    });
  test("nothing is filled in: an empty member saves with no item 48, 50 or 51 and the preview says not recorded", async () => {
    const w = await world();
    assert.equal(
      (await w.saveSchedule(w.caseA, { members: [{ personNumber: 1 }] }))
        .status,
      200,
    );
    const m = (await w.read(w.caseA)).data.schedule?.members?.[0];
    assert.deepEqual(m, { personNumber: 1 });
    const p = (await w.preview(w.caseA)).members[0];
    for (const f of [
      MEMBER_FIELDS.relationship,
      MEMBER_FIELDS.sex,
      MEMBER_FIELDS.race,
    ]) {
      assert.equal(p[f.preview], null);
      assert.equal(recordText(p[f.preview]), NOT_RECORDED);
    }
    assert.deepEqual(
      [
        MEMBER_FIELDS.relationship.preview,
        MEMBER_FIELDS.sex.preview,
        MEMBER_FIELDS.race.preview,
      ],
      ["item48_relationship", "item50_sex", "item51_race"],
    );
  });
  test("item 48 code 1 is person 1 only, and person 1 is code 1", async () => {
    const w = await world();
    const two = await w.saveSchedule(w.caseA, {
      members: [{ personNumber: 1 }, { personNumber: 2, relationship: "1" }],
    });
    assert.equal(two.status, 400);
    assert.match(
      message(two),
      /Person 2: item 48 code 1, head of household, is for person 1 only/,
    );
    const head = await w.saveSchedule(w.caseA, {
      members: [{ personNumber: 1, relationship: "2" }],
    });
    assert.equal(head.status, 400);
    assert.match(message(head), /Person 1 is the head of the household/);
    const ok = await w.saveSchedule(w.caseA, {
      members: [
        { personNumber: 1, relationship: "1" },
        { personNumber: 2, relationship: "2" },
        { personNumber: 3, relationship: "4" },
      ],
    });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
  });
  test("once any member has item 48, one member must hold code 1; none are needed before", () => {
    const none = { members: [{ personNumber: 1 }, { personNumber: 2 }] };
    assert.deepEqual(scheduleProblems(none, ctx), []);
    const noHead = {
      members: [{ personNumber: 1 }, { personNumber: 2, relationship: "2" }],
    };
    assert.match(
      scheduleProblems(noHead, ctx).join(),
      /Item 48: enter code 1, head of household, for person 1/,
    );
    const head = {
      members: [
        { personNumber: 1, relationship: "1" },
        { personNumber: 2, relationship: "2" },
      ],
    };
    assert.deepEqual(scheduleProblems(head, ctx), []);
  });
  test("a disqualified or ineligible member needs item 48, an eligible or unknown one does not", () => {
    const base = { personNumber: 3 };
    for (const participation of ["2", "5", "10", "15"])
      assert.match(
        scheduleProblems({ members: [{ ...base, participation }] }, ctx).join(),
        new RegExp(
          `Person 3 is disqualified or ineligible \\(item 47 code ${participation}\\), so enter item 48`,
        ),
        participation,
      );
    for (const participation of ["1", "99", undefined])
      assert.ok(
        !scheduleProblems({ members: [{ ...base, participation }] }, ctx)
          .join()
          .includes("item 48"),
        String(participation),
      );
    const given = {
      members: [{ ...base, participation: "5", relationship: "7" }],
    };
    assert.ok(
      !scheduleProblems(given, ctx).join().includes("disqualified"),
      "a given item 48 clears it",
    );
  });
  test("item 48 is listed once for a person when item 7 asks for items 46 to 53", () => {
    const text = scheduleProblems(
      { members: [{ personNumber: 3, participation: "5" }] },
      { disposition: "2", item8: null, item9Recorded: true },
    ).filter((p) => p.includes("item 48"));
    assert.equal(text.length, 1, text.join("\n"));
  });
  test("the audit log and the case history name the schedule field and hold none of the three answers", async () => {
    const w = await world();
    assert.equal((await w.saveSchedule(w.caseA, SAMPLE)).status, 200);
    const rows = JSON.stringify(
      (await w.env.db.query("SELECT detail FROM audit_log")).rows,
    );
    const history = (await w.read(w.caseA)).data.history
      .map((h) => h.text)
      .join("\n");
    for (const text of [rows, history])
      for (const word of [
        "relationship",
        "sex",
        "race",
        "Prefer not to answer",
        "Head of household",
        "Hispanic",
      ])
        assert.doesNotMatch(
          text,
          new RegExp(`\\b${word}\\b`, "i"),
          `${word} is not in the audit log or history`,
        );
  });
});

describe("the case record preview", () => {
  test("shows item 7, item 11 and every household item that was entered, and stays unverified", async () => {
    const w = await world();
    await w.save(w.caseA, { schedule: SAMPLE, disposition: "1" });
    const r = (
      await w.env.call(w.reviewer, "GET", `/api/cases/${w.caseA}/record`)
    ).json as { layoutVerified: boolean; record: Record<string, unknown> };
    assert.equal(r.layoutVerified, false);
    const p = r.record;
    assert.equal(p.item7_disposition, 1);
    assert.equal(p.item11_case_classification, 1);
    assert.equal(p.item20_certification_date, "2026-04-09");
    assert.equal(p.item21_action_type, 2);
    assert.equal(p.item22_certification_months, 12);
    assert.equal(p.item23_allotment_adjustment, 2);
    assert.equal(p.item24_adjustment_amount, 83417);
    assert.equal(p.item25_household_members, 2);
    assert.equal(p.item26_expedited_service, 4);
    assert.equal(p.item27_authorized_representative, 2);
    assert.equal(p.item28_categorical_eligibility, 3);
    assert.equal(p.item29_reporting_requirement, 3);
    assert.equal(p.item30_liquid_assets, 40213);
    assert.equal(p.item31_real_property, 99999);
    assert.equal(p.item32a_vehicle, 3);
    assert.equal(p.item32b_second_vehicle, 5);
    assert.equal(p.item34_other_nonliquid_assets, 99998);
    assert.equal(p.item35_gross_income, 1893);
    assert.equal(p.item36_net_income, 1077);
    assert.equal(p.item37_earned_income_deduction, 379);
    assert.equal(p.item38_medical_deduction, 61);
    assert.equal(p.item39_dependent_care_deduction, 120);
    assert.equal(p.item40_child_support_deduction, 55);
    assert.equal(p.item41_shelter_deduction, 410);
    assert.equal(p.item42_homeless, 1);
    assert.equal(p.item43_rent_mortgage, 900);
    assert.equal(p.item44a_sua_usage, 2);
    assert.equal(p.item44b_sua_proration, 1);
    assert.equal(p.item45_utilities, 0);
    // Every key the table names is in the record, and the existing items are still there.
    for (const f of Object.values(HOUSEHOLD_FIELDS))
      assert.ok(Object.hasOwn(p, f.preview), f.preview);
    for (const k of ["item8_finding", "item10_error_amount", "findings"])
      assert.ok(Object.hasOwn(p, k), k);
  });
  test("the preview of a case with no schedule has every schedule item blank", async () => {
    const w = await world();
    const p = await w.preview(w.caseB, w.other);
    for (const f of Object.values(HOUSEHOLD_FIELDS))
      assert.equal(p[f.preview], null, f.preview);
    assert.equal(p.item7_disposition, null);
    assert.deepEqual(p.schedule_problems, []);
  });
});

describe("items needed when item 7 is 2, 3 or 4", () => {
  const household = [20, 21, 22, 23, 25, 26, 27, 28, 29].map(
    (n) => `item ${n} `,
  );
  const memberItems = [47, 48, 49, 50, 51, 52, 53].map((n) => `item ${n} `);
  for (const code of ["2", "3", "4"])
    test(`item 7 code ${code}: an empty schedule lists each section 3 item, and a member lists each section 4 item`, async () => {
      const w = await world();
      assert.equal((await w.save(w.caseA, { disposition: code })).status, 200);
      const text = (await w.preview(w.caseA)).schedule_problems
        .join("\n")
        .toLowerCase();
      for (const n of household)
        assert.ok(text.includes(n), `lists ${n}: ${text}`);
      assert.ok(
        !text.includes("item 24 "),
        "item 24 is needed only for code 2 or 3 of item 23",
      );
      assert.match(text, new RegExp(`item 7 is ${code}`));
      assert.match(text, /household members in section 4/);
      assert.equal(
        (await w.saveSchedule(w.caseA, { members: [{ personNumber: 1 }] }))
          .status,
        200,
      );
      const members = (await w.preview(w.caseA)).schedule_problems
        .join("\n")
        .toLowerCase();
      for (const n of memberItems)
        assert.ok(
          members.includes(`${n}(`) && members.includes("for person 1"),
          n,
        );
      assert.ok(!members.includes("household members in section 4"));
    });
  test("a full schedule leaves nothing to enter, and item 24 is needed once item 23 is 2 or 3", () => {
    const ctx = { disposition: "3", item8: null, item9Recorded: true };
    assert.deepEqual(scheduleProblems(SAMPLE, ctx), []);
    const noAmount = { ...SAMPLE, adjustmentAmount: undefined };
    assert.match(scheduleProblems(noAmount, ctx).join(), /item 24 /);
    const none = { ...noAmount, allotmentAdjustment: "1" };
    assert.deepEqual(scheduleProblems(none, ctx), []);
  });
  test("item 9 is needed too, and a person missing an item is named", () => {
    const ctx = { disposition: "2", item8: null, item9Recorded: false };
    assert.match(
      scheduleProblems(SAMPLE, ctx).join(),
      /record item 9, the allotment under review/,
    );
    const thin = {
      ...SAMPLE,
      members: [{ personNumber: 1, participation: "1" }],
      householdMembers: 1,
    };
    const text = scheduleProblems(thin, { ...ctx, item9Recorded: true }).join(
      "\n",
    );
    assert.match(text, /item 48 .* for person 1/);
    assert.match(text, /item 49 .* for person 1/);
    assert.match(text, /item 50 .* for person 1/);
    assert.match(text, /item 51 .* for person 1/);
    assert.match(text, /item 52 .* for person 1/);
    assert.match(text, /item 53 .* for person 1/);
  });
  test("a complete review (item 7 code 1) or a missing item 7 needs nothing", () => {
    for (const disposition of ["1", null])
      assert.deepEqual(
        scheduleProblems(
          {},
          { disposition, item8: null, item9Recorded: false },
        ),
        [],
      );
  });
  test("item 25 and the members coded 1 in item 47 are compared", () => {
    const ctx = { disposition: "1", item8: null, item9Recorded: true };
    const text = scheduleProblems(
      { ...SAMPLE, householdMembers: 3 },
      ctx,
    ).join();
    assert.match(text, /Item 25 is 3, but 2 people are coded 1 in item 47/);
  });
});

describe("sections 4 and 5 when item 8 says the household was ineligible", () => {
  test("item 8 codes 4 and 5 skip them, and other codes do not", () => {
    for (const c of [4, 5]) assert.equal(sectionsSkipped(c), true);
    for (const c of [1, 2, 3, null]) assert.equal(sectionsSkipped(c), false);
    const text = scheduleProblems(SAMPLE, {
      disposition: "1",
      item8: 5,
      item9Recorded: true,
    }).join();
    assert.match(text, /Item 8 is 5, so sections 4 and 5 are skipped/);
    assert.deepEqual(
      scheduleProblems(
        { ...SAMPLE, members: undefined, income: undefined },
        { disposition: "1", item8: 5, item9Recorded: true },
      ),
      [],
    );
    assert.equal(
      schedulePreview(SAMPLE, {
        disposition: "1",
        item8: 4,
        item9Recorded: true,
      }).schedule_problems.length,
      1,
    );
  });
  test("members and income are refused on a case whose computed item 8 is 4, and the household items still save", async () => {
    const w = await world();
    const c = await w.read(w.caseA);
    const sq = (c.data as unknown as { sq: Record<string, unknown> }).sq;
    // Income far over the limit: the household is ineligible (item 8 code 4).
    const over = await w.save(w.caseA, {
      sq: { ...sq, earned: 90000000 },
      sqCopied: [],
    });
    assert.equal(over.status, 200, JSON.stringify(over.json));
    const got = (await w.env.call(w.reviewer, "GET", `/api/cases/${w.caseA}`))
      .json as { variance: { item8: number } | null };
    assert.equal(got.variance?.item8, 4, "the computation gives item 8 code 4");
    const bad = await w.saveSchedule(w.caseA, {
      members: [{ personNumber: 1 }],
    });
    assert.equal(bad.status, 400, JSON.stringify(bad.json));
    assert.equal((bad.json as { error: string }).error, "sections_skipped");
    assert.match(
      message(bad),
      /Item 8 is 4, so FNS-380-1 sections 4 and 5 are skipped/,
    );
    assert.equal(
      (await w.saveSchedule(w.caseA, { householdMembers: 0, actionType: "1" }))
        .status,
      200,
    );
    assert.equal((await w.preview(w.caseA)).item25_household_members, 0);
  });
  test("a negative case takes no schedule", async () => {
    const w = await world();
    await w.env.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [
      w.caseC,
    ]);
    const r = await w.saveSchedule(w.caseC, { actionType: "1" });
    assert.equal(r.status, 400);
    assert.match(message(r), /only for active cases/);
  });
});

describe("who can save, and the version", () => {
  test("a save on an old version is refused and changes nothing", async () => {
    const w = await world();
    const v = (await w.read(w.caseA)).summary.version;
    assert.equal(
      (await w.save(w.caseA, { schedule: { actionType: "1" } }, w.reviewer, v))
        .status,
      200,
    );
    const stale = await w.save(
      w.caseA,
      { schedule: { actionType: "2" } },
      w.reviewer,
      v,
    );
    assert.equal(stale.status, 409);
    assert.equal((stale.json as { error: string }).error, "conflict");
    assert.deepEqual((await w.read(w.caseA)).data.schedule, {
      actionType: "1",
    });
  });
  test("a reviewer who is not on the case, and a director, cannot save it", async () => {
    const w = await world();
    const version = (await w.read(w.caseA)).summary.version;
    for (const jar of [w.other, w.director]) {
      const r = await w.save(w.caseA, { schedule: SAMPLE }, jar, version);
      assert.equal(r.status, 403, JSON.stringify(r.json));
    }
    assert.equal((await w.read(w.caseA)).data.schedule, undefined);
    const denied = await w.env.db.query(
      "SELECT count(*)::int AS n FROM audit_log WHERE action='case.update' AND outcome='deny' AND resource_id=$1",
      [w.caseA],
    );
    assert.equal((denied.rows[0] as { n: number }).n, 2);
  });
  test("a reviewer who is not on the case cannot save a schedule on a case that is not theirs", async () => {
    const w = await world();
    const version = (await w.read(w.caseB, w.other)).summary.version;
    const r = await w.save(
      w.caseB,
      { schedule: { actionType: "1" } },
      w.reviewer,
      version,
    );
    assert.equal(r.status, 403);
    assert.equal((await w.read(w.caseB, w.other)).data.schedule, undefined);
  });
});

test("the audit log and the case history hold the field name and no value", async () => {
  const w = await world();
  assert.equal((await w.saveSchedule(w.caseA, SAMPLE)).status, 200);
  assert.equal(
    (await w.saveSchedule(w.caseA, { ...SAMPLE, grossIncome: 7712 })).status,
    200,
  );
  const rows = (
    await w.env.db.query(
      "SELECT detail FROM audit_log WHERE action='case.update' AND resource_id=$1 AND outcome='success'",
      [w.caseA],
    )
  ).rows as { detail: unknown }[];
  assert.equal(rows.length, 2);
  for (const r of rows) {
    const detail =
      typeof r.detail === "string" ? r.detail : JSON.stringify(r.detail);
    assert.ok(detail.includes('"fields":["schedule"]'), detail);
    for (const value of ["83417", "40213", "1893", "7712", "2026-04-09", "900"])
      assert.ok(!detail.includes(value), `${value} is not in ${detail}`);
    assert.ok(!detail.includes('"field":"schedule"'), "no change line for it");
  }
  const all = JSON.stringify(
    (await w.env.db.query("SELECT detail FROM audit_log")).rows,
  );
  for (const value of ["83417", "40213", "7712"])
    assert.ok(!all.includes(value), `${value} is nowhere in the audit log`);
  const history = (await w.read(w.caseA)).data.history
    .map((h) => h.text)
    .join("\n");
  assert.match(history, /Updated household schedule/);
  for (const value of ["83417", "40213", "7712"])
    assert.ok(!history.includes(value), `${value} is not in the history`);
});
