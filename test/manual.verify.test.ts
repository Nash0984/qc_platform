// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the policy manual: loading a book stores its pages and passages with one insert each, rules and pages link both ways, a new edition lists what it changes and alerts directors, and staff flags reach the approval queue with page and case.
 * @module manual.verify.test
 * @see X-19.1; X-19.2; X-19.4
 * @remarks
 * Data handled: isolated test records and an invented two-edition manual; the real-text case reads public Handbook 310 and 7 CFR text from settings/sources.
 * Access: runs as policy staff (param:propose), a QC reviewer, a director and the agency administrator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { ManualService } from "../server/domain/manual.js";
import { AlertService } from "../server/domain/alerts.js";
import {
  citedPages,
  passagesOf,
  profileProblems,
  splitDocument,
  type SplitProfile,
} from "../server/manual/pages.js";

const HEADING: SplitProfile = {
  mode: "heading",
  pattern: "^(?<section>\\d+(?:\\.\\d+)*)\\s+(?<title>.+)$",
};

async function world(caseCount = 0) {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount });
  const admin = await createTestActor(e, {
    email: "manual-admin@example.test",
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const policyStaff = await createTestActor(e, {
    email: "manual-policy@example.test",
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const actors = {
    policy: policyStaff.id,
    admin: admin.id,
    director: scenario.ids.director,
    reviewer: scenario.ids.reviewerOne,
  };
  const P = (actor: keyof typeof actors) =>
    e.auth.principalOf(actors[actor], 2, new Date());
  const alerts = new AlertService(e.db, e.cfg, e.audit);
  const svc = new ManualService(e.db, e.cfg, e.audit, alerts);
  const policy = await P("policy");
  const heading = await svc.saveProfile(policy, {
    name: "Numbered headings",
    profile: HEADING,
  });
  return { ...e, alerts, svc, policy, heading, caseIds: scenario.caseIds, P };
}
type W = Awaited<ReturnType<typeof world>>;

const EDITION_1 =
  "1220 Choosing the comparison\nThe figures with the least error are chosen.\n622 Comparison II\nThe second comparison uses the budget month.\n";
const EDITION_2 =
  "1220 Choosing the comparison\nThe figures with the least error are chosen and signed by the supervisor.\n622 Comparison II\nThe second comparison uses the budget month.\n623 New section\nA section that edition 1 did not have.\n";
const load = (w: W, edition: string, text: string) =>
  w.svc.loadBook(w.policy, {
    family: "Handbook 310 test copy",
    title: "Handbook 310 test copy",
    edition,
    profileId: w.heading.id,
    text,
  });

test("X-19.1: a page lists the rules that cite its section, and a rule with no page is listed as not placed", async () => {
  const w = await world();
  const b = await load(w, "2026", EDITION_1);
  assert.equal(b.pages, 2);
  const book = await w.svc.book(w.policy, b.id);
  const p3 = book.pages.find((p) => p.section === "1220")!;
  const ids = p3.rules.map((r) => r.id);
  assert.ok(
    ids.includes("qc.chosen_allot"),
    "qc.chosen_allot cites Handbook 310 Section 1220",
  );
  for (const r of p3.rules)
    assert.match(
      r.citation,
      /1220/,
      `${r.id} is listed on 1220 only because it cites it`,
    );
  const p22 = book.pages.find((p) => p.section === "622")!;
  assert.ok(
    !p22.rules.some((r) => r.id === "qc.chosen_allot"),
    "a rule is not listed on a page it does not cite",
  );
  assert.ok(
    book.notPlaced.some((r) => r.id === "qc.amount"),
    "qc.amount cites only FNS-380-1, which this book does not carry",
  );
  assert.ok(
    !book.notPlaced.some((r) => r.id === "qc.chosen_allot"),
    "a placed rule is not in the not placed list",
  );
});

test("X-19.1: a rule that cites Handbook 310 as s.1170 or s.621.3 is listed on that page", async () => {
  const w = await world();
  const b = await load(
    w,
    "2026-s",
    "1170 Medical deductions\nThe medical deduction threshold.\n621 Variances\nVariance rules.\n621.3 Variance amounts\nHow a variance is counted.\n1220 Comparison\nThe comparison step.\n",
  );
  const book = await w.svc.book(w.policy, b.id);
  const on = (section: string) =>
    book.pages.find((p) => p.section === section)!.rules.map((r) => r.id);
  assert.ok(
    on("1170").includes("snap.param.medical_threshold"),
    'cites "FNS Handbook 310 s.1170, element 365"',
  );
  assert.ok(
    on("621.3").includes("qc.diff"),
    'cites "s.621.2, s.621.3, s.1220"',
  );
  assert.ok(on("1220").includes("qc.diff"));
  assert.ok(!on("621").includes("qc.diff"), "s.621.3 is not section 621");
  // The page matcher itself: a section after a letter and a dot is found; one inside a longer number is not.
  const pages = ["1170", "621", "621.3", "170"].map((section) => ({
    id: section,
    docId: "d",
    section,
    title: "",
    text: "",
    hash: "",
  }));
  const hits = (c: string) => citedPages(c, pages).map((p) => p.section);
  assert.deepEqual(hits("FNS Handbook 310 s.1170, element 365"), ["1170"]);
  assert.deepEqual(hits("Handbook 310 s.621.3, s.1220"), ["621.3"]);
  assert.deepEqual(hits("Section 11170 and 1.621 and 2621.3"), []);
});

test("X-19.2: loading a changed edition lists changed pages, the rules they touch and open cases, flags each rule, and alerts directors", async () => {
  const w = await world(4);
  const admin = await w.P("admin");
  await w.alerts.createRule(admin, {
    name: "Policy manual changed",
    trigger: "manual_changed",
    threshold: null,
    recipients: ["decider"],
    channels: ["in_app"],
  });
  const e1 = await load(w, "2026", EDITION_1);
  const e2 = await load(w, "2027", EDITION_2);
  const books = await w.svc.books(w.policy);
  assert.deepEqual(books.map((b) => `${b.edition}:${b.status}`).sort(), [
    "2026:superseded",
    "2027:current",
  ]);
  const cmp = await w.svc.compare(w.policy, e1.id, e2.id);
  assert.deepEqual(cmp.changed, [
    { section: "1220", title: "Choosing the comparison" },
  ]);
  assert.deepEqual(cmp.added, [{ section: "623", title: "New section" }]);
  assert.deepEqual(cmp.removed, []);
  assert.equal(cmp.raised, 0, "a plain compare raises nothing");
  const row = cmp.impact.find((i) => i.ruleId === "qc.chosen_allot")!;
  assert.equal(row.section, "1220");
  assert.equal(
    row.openCases,
    4,
    "the four cases created for this test are open",
  );
  assert.ok(
    cmp.impact.every((i) => i.section === "1220"),
    "the unchanged section 622 touches no rule",
  );

  // The load itself raised one edition-change flag per touched rule, on the new page.
  const director = await w.P("director");
  const flags = (await w.svc.flags(director, "open")).filter(
    (f) => f.kind === "edition_change",
  );
  assert.equal(flags.length, cmp.impact.length);
  const f = flags.find((x) => x.ruleId === "qc.chosen_allot")!;
  assert.equal(f.section, "1220");
  assert.equal(f.edition, "2027");
  assert.match(f.note, /Section 1220 changed in the newer edition/);

  // Directors, and only directors, are alerted.
  const mine = await w.alerts.inbox(director);
  assert.equal(mine.length, 1);
  assert.equal(
    mine[0].message,
    "Handbook 310 test copy 2027: 1 section(s) changed, 1 added, 0 removed. " +
      "2 rule(s) need review before use. Open Policy manual, Flags and changes.",
  );
  assert.equal((await w.alerts.inbox(await w.P("reviewer"))).length, 0);
});

test("X-19.4: a flag on a page with a case reference appears in the approval queue with its source page and case", async () => {
  const w = await world(1);
  const b = await load(w, "2026", EDITION_1);
  const pageId = (await w.svc.book(w.policy, b.id)).pages.find(
    (p) => p.section === "622",
  )!.id;
  const reviewer = await w.P("reviewer");
  const caseId = w.caseIds[0];
  assert.ok(caseId, "the test creates a case for the reviewer flag");
  const { id } = await w.svc.flag(reviewer, {
    pageId,
    caseId,
    note: "This text conflicts with the budget month rule.",
  });
  const director = await w.P("director");
  const q = (await w.svc.flags(director, "open")).filter((f) => f.id === id);
  assert.equal(q.length, 1);
  assert.equal(q[0].pageId, pageId);
  assert.equal(q[0].section, "622");
  assert.equal(q[0].pageTitle, "Comparison II");
  assert.equal(q[0].book, "Handbook 310 test copy");
  assert.equal(q[0].caseId, caseId);
  assert.equal(q[0].kind, "unclear_or_wrong");
  assert.equal(q[0].status, "open");
  assert.equal(q[0].raisedBy, "Test Reviewer One");
  assert.equal(q[0].canDecide, true);
  // The page shows an open flag.
  assert.equal(
    (await w.svc.book(w.policy, b.id)).pages.find((p) => p.section === "622")!
      .openFlags,
    1,
  );
});

test("X-19.1: loading a book stores every page and every passage with one insert each, the same rows the splitter makes", async () => {
  const w = await world();
  const inserts: string[] = [];
  const query = w.db.query.bind(w.db);
  w.db.query = (sql: string, params?: unknown[]) => {
    const m = /^INSERT INTO (manual_pages|manual_passages)\b/.exec(sql);
    if (m) inserts.push(m[1]);
    return query(sql, params);
  };
  const b = await load(w, "2027", EDITION_2);
  w.db.query = query;
  assert.deepEqual(
    inserts,
    ["manual_pages", "manual_passages"],
    "one statement per table, not one per page or passage",
  );
  const expected = splitDocument(
    b.id,
    EDITION_2,
    HEADING,
    "Handbook 310 test copy",
  );
  assert.equal(expected.length, 3);
  const pages = await w.db.query<{
    id: string;
    agency_id: string;
    section: string;
    title: string;
    ordinal: number;
    body: string;
    hash: string;
  }>(
    "SELECT id,agency_id,section,title,ordinal,body,hash FROM manual_pages WHERE book_id=$1 ORDER BY ordinal",
    [b.id],
  );
  assert.deepEqual(
    pages.rows,
    expected.map((pg, i) => ({
      id: pg.id,
      agency_id: w.cfg.agencyId,
      section: pg.section,
      title: pg.title,
      ordinal: i + 1,
      body: pg.text,
      hash: pg.hash,
    })),
  );
  const passages = await w.db.query<{
    id: string;
    agency_id: string;
    page_id: string;
    ordinal: number;
    body: string;
  }>(
    "SELECT s.id,s.agency_id,s.page_id,s.ordinal,s.body FROM manual_passages s JOIN manual_pages p ON p.id=s.page_id WHERE p.book_id=$1 ORDER BY p.ordinal,s.ordinal",
    [b.id],
  );
  assert.deepEqual(
    passages.rows,
    expected.flatMap((pg) =>
      passagesOf(pg).map((ps) => ({
        id: ps.id,
        agency_id: w.cfg.agencyId,
        page_id: pg.id,
        ordinal: ps.ordinal,
        body: ps.text,
      })),
    ),
  );
});

test("a heading pattern runs in linear time: a pattern that backtracks still splits a long line at once, and look-arounds are refused", () => {
  const nested: SplitProfile = {
    mode: "heading",
    pattern: "^(?<section>(\\d+)+)x$",
  };
  assert.deepEqual(profileProblems(nested), []);
  const started = performance.now();
  const pages = splitDocument("doc", `${"1".repeat(5000)}y\n12x\nbody`, nested);
  assert.ok(performance.now() - started < 1000, "no backtracking");
  assert.deepEqual(
    pages.map((p) => [p.section, p.title, p.text]),
    [["12", "12", "body"]],
  );
  assert.deepEqual(
    profileProblems({ mode: "heading", pattern: "^(?<!x)(?<section>\\d+)" }),
    [
      "Fix the heading pattern. Use a plain regular expression with no look-ahead, look-behind or back-reference",
    ],
  );
  assert.deepEqual(profileProblems({ mode: "heading", pattern: "^(\\d+)" }), [
    "The pattern needs a (?<section>...) part",
  ]);
});

test("a heading after a no-break space or on a CRLF line splits the same as a plain one, and an empty section names no rule", () => {
  const pages = splitDocument(
    "doc",
    "621.3\u00a0Income\r\nbody one\r\n622 Next\r\nbody two",
    HEADING,
  );
  assert.deepEqual(
    pages.map((p) => [p.section, p.title]),
    [
      ["621.3", "Income"],
      ["622", "Next"],
    ],
  );
  const started = performance.now();
  assert.deepEqual(citedPages("7 CFR 273", [{ ...pages[0], section: "" }]), []);
  assert.ok(performance.now() - started < 1000, "the search ends");
});

test("an ordered profile reads 273.10 as coming after 273.9, not before it", () => {
  const ordered = {
    mode: "heading",
    pattern: "^(?<section>\\d+(?:\\.\\d+)*) (?<title>.+)$",
    ordered: true,
  } as const;
  const pages = splitDocument(
    "doc",
    "273.8 Eight\nbody\n273.9 Nine\nbody\n273.10 Ten\nbody\n273.11 Eleven\nbody",
    ordered,
  );
  assert.deepEqual(
    pages.map((p) => p.section),
    ["273.8", "273.9", "273.10", "273.11"],
  );
});

test("an XML profile names its title element the same way as its page element: a name with expression characters is refused", () => {
  const xml = { mode: "xml", element: "DIV8", sectionAttr: "N" } as const;
  assert.deepEqual(profileProblems({ ...xml, titleElement: "HEAD" }), []);
  assert.deepEqual(profileProblems({ ...xml, titleElement: "HEAD|P" }), [
    "Name the page element and the section attribute, and the title element if you use one",
  ]);
});
