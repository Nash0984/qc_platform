// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the demonstration agency the walkthrough clips are recorded in: six staff accounts with invented names, Practice Household A to F from the practice sandbox, ten more cleared reviews and their upload file, the sample list, a finding with its dispute and corrective action plan, October 2026's active case count and the 7 CFR 273 manual.
 * @module platform_video_fixture
 * @see 7 CFR 273.9(d)(6)(ii); 7 CFR 275.23
 * @remarks
 * Data handled: invented staff and household names, addresses and income figures, kept in a disposable embedded database.
 * Access: test-only fixture; every action goes through the same permission checks as the application.
 */
import assert from "node:assert/strict";
import { payImage } from "./case_evidence_fixture.js";
import { DocumentService } from "../server/domain/documents/service.js";
import type { DocumentScanner } from "../server/domain/documents/virus_scan.js";
import { apiEnv, calc, testParams, toDollars } from "./support.js";
import { installRuleFixture } from "./rule_fixture.js";
import { randomPassword } from "./actor_fixture.js";
import { workCase } from "./case_work_fixture.js";
import { SANDBOX_CASES } from "../server/practice/sandbox_seed.js";
import { readRuleFiles } from "../server/rules/store.js";
import { personApproval } from "../server/rules/provenance.js";
import type { RuleRecord } from "../server/rules/types.js";
import { CorrectiveActionService } from "../server/domain/corrective_actions.js";
import { SampleService } from "../server/domain/sample_service.js";
import { OfficialRates } from "../server/domain/official_rates.js";
import { ManualService } from "../server/domain/manual.js";
import { addDays, todayYmd } from "../server/domain/deadlines.js";

/** The invented people who appear on screen. */
export const STAFF = {
  reviewer: { name: "Dana Whitfield", role: "qc_reviewer" },
  supervisor: { name: "Marcus Bell", role: "qc_supervisor" },
  director: { name: "Priya Raman", role: "qc_director" },
  admin: { name: "Elena Soto", role: "system_admin" },
  policy: { name: "Nina Ortiz", role: "policy_staff" },
  hire: { name: "Jordan Avery", role: null },
} as const;
export type Person = keyof typeof STAFF;
export const emailOf = (who: Person) =>
  `${STAFF[who].name.toLowerCase().replace(" ", ".")}@example.test`;

/** Household D's figures, from the practice sandbox and the receipt the reviewer reads in clip 1. */
export const BUDGETED_RENT = 1350;
export const RECEIPT_RENT = 1150;
export const NARRATIVE =
  "Rent receipt for October shows $1,150. The certification budgeted $1,350. Verified wages match. Shelter variance found.";
/** October's active caseload, the number the sample was drawn from. November's is left blank for clip 4. */
export const OCTOBER_CASES = 1240;
export const NOVEMBER_CASES = 1265;

/** Regional Office letters arrive on working days, so step back over a weekend. */
function weekdayOnOrBefore(ymd: string): string {
  const day = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return addDays(ymd, day === 0 ? -2 : day === 6 ? -1 : 0);
}

/** Household F's overissuance, in cents, as the practice sandbox records it. */
export const F_ERROR_CENTS = 8400;
/** Days from today until the corrective action plan is due, as the practice sandbox sets it. */
const PLAN_DAYS = 45;
/** Monthly wages, in cents, the agency missed on Household F, which make the $84. */
const F_EXTRA_EARNED = 23500;

type Ew = (typeof SANDBOX_CASES)[number]["ew"];
/** The six-digit federal review number for a sandbox review such as PRAC-2606. */
const reviewNumber = (sandboxNo: string) => `26${sandboxNo.slice(-4)}`;
export const F_REVIEW_NO = reviewNumber("PRAC-2606");

/** Ten more reviews: month, household size, agency earnings and rent in cents, and the earnings quality control verified. */
const MORE: [string, number, number, number, number][] = [
  ["2026-10", 3, 160000, 100000, 160000],
  ["2026-10", 2, 120000, 90000, 120000],
  ["2026-10", 4, 210000, 120000, 265000],
  ["2026-10", 1, 90000, 80000, 90000],
  ["2026-10", 5, 240000, 130000, 240000],
  ["2026-10", 2, 170000, 95000, 125000],
  ["2026-11", 3, 170000, 105000, 170000],
  ["2026-11", 4, 200000, 110000, 245000],
  ["2026-11", 2, 140000, 90000, 140000],
  ["2026-11", 3, 150000, 100000, 150000],
];

/** The fixture's sample images are checked in with the tests, so the scan passes them. */
const cleanScanner: DocumentScanner = {
  id: "recording-fixture",
  scan: () => Promise.resolve({ outcome: "clean" }),
  poll: () => Promise.resolve({ outcome: "clean" }),
};

/** The rules with the sample policy analyst in place of each real person who approved one, because a video shows sample people only. */
export function withSampleApprover(rules: RuleRecord[]): RuleRecord[] {
  const approvers = new Set(
    rules.flatMap(({ source }) => {
      const entry = personApproval(source.verifiedBy) ?? "";
      const name =
        /^([^,;]+), (?:signed off|approved)\b/.exec(entry) ??
        /\b(?:signed off|approved) by (.+?)(?= \d{4}-|[,;]|$)/i.exec(entry);
      return name ? [name[1]] : [];
    }),
  );
  let text = JSON.stringify(rules);
  for (const name of approvers) text = text.replaceAll(name, STAFF.policy.name);
  return JSON.parse(text) as RuleRecord[];
}

export async function recordingFixture() {
  const e = await apiEnv(
    (cfg) => {
      cfg.auth.localSignIn = "demo";
      cfg.auth.practiceRegistration = true;
      // Narration and captions say "agency" and "jurisdiction"; the agency named on screen does too.
      cfg.brand.agency = "Demonstration Department of Human Services";
      cfg.brand.jurisdictionName = "Demonstration Jurisdiction";
    },
    cleanScanner,
    "demo",
  );
  await installRuleFixture(
    e,
    withSampleApprover(readRuleFiles().map(({ rule }) => rule)),
  );
  const password = randomPassword(emailOf("reviewer"));
  const ids = {} as Record<Person, string>;
  for (const who of [
    "supervisor",
    "reviewer",
    "director",
    "admin",
    "policy",
    "hire",
  ] as const) {
    const { name, role } = STAFF[who];
    ids[who] = await e.auth.createUser({
      email: emailOf(who),
      name,
      password,
      roles: role ? [role] : [],
      office: "Quality Control Unit",
      // The Federal upload file names reviewer and supervisor by staff reference number.
      ...(who === "reviewer" || who === "supervisor"
        ? { staffRef: who === "reviewer" ? "000101" : "000102" }
        : {}),
      mustChange: false,
      ...(who === "reviewer" ? { supervisorId: ids.supervisor } : {}),
    });
  }
  const person = (who: Person) => e.auth.principalOf(ids[who], 2, new Date());
  const reviewer = await person("reviewer");
  const supervisor = await person("supervisor");
  const director = await person("director");
  const adapter = await e.auth.principalOf(
    await e.auth.createUser({
      email: "extract@example.test",
      name: "Eligibility extract",
      kind: "service",
      roles: ["service_adapter"],
    }),
  );

  const issued = (ew: Ew, sampleMonth: string) =>
    Math.round(
      calc(
        {
          ...ew,
          earned: toDollars(ew.earned),
          rent: toDollars(ew.rent),
          util: toDollars(ew.util),
        },
        testParams(sampleMonth),
      ).allot * 100,
    );
  const intake = async (
    reviewNo: string,
    caseNumber: string,
    type: "Active" | "Negative",
    sampleMonth: string,
    head: string,
    address: string,
    ew: Ew,
  ) => {
    const id = await e.svc.intake(adapter, {
      reviewNo,
      caseNumber,
      type,
      sampleMonth,
      office: "Quality Control Unit",
      // The Federal upload file needs the three-digit local agency code.
      localAgencyCode: "001",
      face: {
        head,
        program: "SNAP",
        hh: ew.hh,
        participation: type === "Active" ? "Participating" : "Negative",
        address,
      },
      ew,
      // What the agency issued: the benefit its own figures give.
      authorized: { cents: type === "Active" ? issued(ew, sampleMonth) : 0 },
    });
    await e.svc.assign(supervisor, id, ids.reviewer);
    return id;
  };
  /** Takes a case to cleared, with the earnings quality control verified. */
  const clear = async (id: string, verifiedEarned: number) => {
    const g = await e.svc.get(reviewer, id);
    if (verifiedEarned !== g.data.ew.earned)
      await e.svc.update(
        reviewer,
        id,
        { sq: { ...g.data.sq, earned: verifiedEarned } },
        g.summary.version,
      );
    await workCase(e.svc, reviewer, id);
    await e.svc.clearance(supervisor, id, { decision: "cleared" });
  };

  const households = new Map<string, string>();
  /** The sample list, by month and case type, so no review is missing from it. */
  const listed = new Map<string, { reviewNo: string; caseNumber: string }[]>();
  const list = (
    month: string,
    type: string,
    reviewNo: string,
    caseNumber: string,
  ) => {
    const key = `${month} ${type}`;
    listed.set(key, [...(listed.get(key) ?? []), { reviewNo, caseNumber }]);
  };
  for (const item of SANDBOX_CASES) {
    // The sandbox names each household with a note in parentheses; the clips show the name alone.
    const name = item.face.head.replace(/ \(.*\)$/, "");
    list(
      item.sampleMonth,
      item.caseType,
      reviewNumber(item.reviewNo),
      item.caseNumber,
    );
    households.set(
      name.slice(-1),
      await intake(
        reviewNumber(item.reviewNo),
        item.caseNumber,
        item.caseType,
        item.sampleMonth,
        name,
        item.face.address,
        item.ew,
      ),
    );
  }
  const d = households.get("D")!;
  const f = households.get("F")!;
  // Household D waits at Determination for the reviewer to verify the rent on camera.
  await e.svc.advance(
    reviewer,
    d,
    (await e.svc.get(reviewer, d)).summary.version,
  );
  let g = await e.svc.get(reviewer, d);
  await e.svc.update(
    reviewer,
    d,
    { tasks: g.data.tasks.map((t) => ({ ...t, st: "Done" as const })) },
    g.summary.version,
  );
  g = await e.svc.get(reviewer, d);
  await e.svc.advance(reviewer, d, g.summary.version);

  // The app marks an item Filed only when a document is on the case, so attach Dana's three.
  const documents = new DocumentService(
    e.db,
    e.cfg,
    e.audit,
    () => todayYmd(e.cfg.accountManagement.workHours.timeZone),
    cleanScanner,
  );
  for (const [title, fileName] of [
    ["Lease", "lease.png"],
    ["Rent receipt, October 2026", "rent-receipt.png"],
    ["Pay stubs, October 2026", "pay-stubs.png"],
  ])
    await documents.upload(reviewer, d, {
      docType: "OTHER",
      title,
      fileName,
      mediaType: "image/png",
      contentBase64: payImage().toString("base64"),
    });

  // The reviewer's other paperwork on Household D is done, so clip 1 shows only the rent, the narrative and the send.
  g = await e.svc.get(reviewer, d);
  await e.svc.update(
    reviewer,
    d,
    {
      narrF:
        "Reviewed the lease, the rent receipt and the pay stubs for October 2026.",
      // Shelter (element 363) stays open, so Dana files the rent receipt on camera in clip 1.
      docs: g.data.docs.map((doc) => ({
        ...doc,
        st: doc.elem === 363 ? ("Requested" as const) : ("Filed" as const),
      })),
    },
    g.summary.version,
  );

  // Household F is cleared with an $84 overissuance on wages and salaries (element 311).
  const fEw = SANDBOX_CASES.find((c) => c.reviewNo === "PRAC-2606")!.ew;
  await clear(f, fEw.earned + F_EXTRA_EARNED);
  assert.equal(
    (await e.svc.get(supervisor, f)).variance?.amt,
    F_ERROR_CENTS,
    "Household F carries the practice sandbox's overissuance.",
  );

  let number = 0;
  for (const [month, hh, earned, rent, verified] of MORE) {
    const letter = String.fromCharCode("G".charCodeAt(0) + number);
    const sequence = SANDBOX_CASES.length + ++number;
    const id = await intake(
      String(262600 + sequence),
      `P-${100100 + sequence}`,
      "Active",
      month,
      `Practice Household ${letter}`,
      `${sequence}00 Example Road, Practice City, ST 00001`,
      { ...fEw, hh, earned, rent, util: 15000 },
    );
    list(month, "Active", String(262600 + sequence), `P-${100100 + sequence}`);
    households.set(letter, id);
    await clear(id, verified);
  }

  const dispute = await e.disputes.open(director, f, {
    letterReceived: weekdayOnOrBefore(
      addDays(todayYmd(e.cfg.accountManagement.workHours.timeZone), -3),
    ),
    finding:
      "Regional Office finds a $126 overissuance on earned income. The agency review found $84.",
  });
  const caps = new CorrectiveActionService(e.db, e.cfg, e.audit, e.qc);
  const author = await person("policy");
  const plan = await caps.create(author, {
    title: "Refresh wage-averaging verification checklist",
    description:
      "Correct the wage averaging step behind the earned income overissuance.",
    element: "311",
    office: "Quality Control Unit",
    owner: STAFF.supervisor.name,
    ownerUserId: ids.supervisor,
    due: addDays(
      todayYmd(e.cfg.accountManagement.workHours.timeZone),
      PLAN_DAYS,
    ),
    reviewNo: F_REVIEW_NO,
  });

  // The plan is under way: policy staff write and submit it, the director approves it (its author may not).
  await caps.move(author, plan.id, "submitted");
  await caps.move(director, plan.id, "approved");
  await caps.move(director, plan.id, "in_progress");

  const samples = new SampleService(
    e.db,
    e.cfg,
    e.audit,
    e.svc,
    e.qc,
    new OfficialRates(),
  );
  for (const [key, records] of listed) {
    const [sampleMonth, caseType] = key.split(" ") as [
      string,
      "Active" | "Negative",
    ];
    await samples.loadList(director, { sampleMonth, caseType, records });
  }
  await samples.setFrame(director, {
    sampleMonth: "2026-10",
    caseType: "Active",
    universeSize: OCTOBER_CASES,
  });
  // Cleared reviews are already recorded as sent to the Federal office, so the trend has its months.
  const file = await e.svc.draftTransmittal(director, 2027, "Active");
  await e.svc.approveTransmittal(director, file.id);
  await e.svc.recordTransmittalSent(director, file.id);

  const manuals = new ManualService(e.db, e.cfg, e.audit);
  const profile = await manuals.saveProfile(director, {
    name: "Code of Federal Regulations sections",
    profile: {
      mode: "xml",
      element: "DIV8",
      sectionAttr: "N",
      titleElement: "HEAD",
    },
  });
  await manuals.loadBook(director, {
    family: "7 CFR Part 273",
    title: "7 CFR Part 273, Certification of eligible households",
    edition: "Current federal text",
    profileId: profile.id,
    sourceId: "ecfr-7cfr-273",
  });

  return {
    e,
    ids,
    password,
    person,
    households,
    d,
    f,
    reviewer,
    supervisor,
    director,
    disputeId: dispute,
    planId: plan.id,
  };
}
export type Fixture = Awaited<ReturnType<typeof recordingFixture>>;
