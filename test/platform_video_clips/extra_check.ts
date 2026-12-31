// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Clip 7: a QC reviewer opens a flagged case from the Recheck flagged cases list and records what the second look found.
 * @module platform_video_clips/extra_check
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import { SecondLookService } from "../../server/domain/second_look_service.js";
import { SecondLookSettingsService } from "../../server/domain/second_look_settings.js";
import { SampleService } from "../../server/domain/sample_service.js";
import { OfficialRates } from "../../server/domain/official_rates.js";
import { SANDBOX_CASES } from "../../server/practice/sandbox_seed.js";
import { insertEvidence } from "../second_look_evidence_fixture.js";
import { calc, testParams, toDollars } from "../support.js";
import type { ClipData } from "./scene.js";

const LIST_FILE = "blended_delivery_Delaware_2022_2024_budget05.csv";
const MONTH = "2026-10";
/** An invented older person with a small income and low rent, which one approved rule flags. Money is in cents. */
const HOUSEHOLD = {
  ...SANDBOX_CASES[0].ew,
  ed: true,
  unearned: 41_000,
  rent: 30_000,
  initial: false,
};

export const extraCheck: ClipData = {
  id: "07-extra-check",
  title: "A reviewer checks a flagged case",
  why: "The Recheck flagged cases list names cases to look at again. Watch Dana check one.",
  gain: "The second look is on record.",
  person: "reviewer",
  // The list is switched on with sample evidence, one month is run and its cases go to Dana.
  prepare: async (fx) => {
    const { db, cfg, audit, qc, auth, svc } = fx.e;
    const extract = await auth.principalOf(
      await auth.createUser({
        email: "second.extract@example.test",
        name: "Eligibility extract for the list",
        kind: "service",
        roles: ["service_adapter"],
      }),
    );
    const benefit = calc(
      {
        ...HOUSEHOLD,
        unearned: toDollars(HOUSEHOLD.unearned),
        rent: toDollars(HOUSEHOLD.rent),
      },
      testParams(MONTH),
    ).allot;
    await new SampleService(
      db,
      cfg,
      audit,
      svc,
      qc,
      new OfficialRates(),
    ).loadList(fx.director, {
      sampleMonth: MONTH,
      caseType: "Active",
      records: [{ reviewNo: "262699", caseNumber: "P-100199" }],
    });
    const flagged = await svc.intake(extract, {
      reviewNo: "262699",
      caseNumber: "P-100199",
      type: "Active",
      sampleMonth: MONTH,
      office: "Quality Control Unit",
      localAgencyCode: "001",
      face: {
        head: "Practice Household Z",
        program: "SNAP",
        hh: HOUSEHOLD.hh,
        participation: "Participating",
        address: "900 Example Road, Practice City, ST 00001",
      },
      ew: HOUSEHOLD,
      authorized: { cents: Math.round(benefit * 100) },
    });
    await svc.assign(fx.supervisor, flagged, fx.reviewer.id);
    const admin = await fx.person("admin");
    const settings = new SecondLookSettingsService(db, cfg, audit);
    const { id } = await settings.propose(admin, {
      enabled: true,
      listFile: LIST_FILE,
      roles: "core",
      reason: "Turn the list on for the recording",
      evidenceId: await insertEvidence(
        db,
        cfg.agencyId,
        LIST_FILE,
        "core",
        admin.id,
      ),
    });
    await settings.decide(fx.director, id, {
      approve: true,
      note: "Approved for the recording",
    });
    const list = new SecondLookService(db, cfg, audit, qc);
    const run = await list.runAs(fx.director, MONTH);
    for (const item of await list.workList(fx.supervisor, run.id))
      await list.assign(
        fx.supervisor,
        run.id,
        item.predictionId,
        fx.reviewer.id,
      );
  },
  steps: [
    {
      title: "The list",
      detail: "These sampled cases need one more look.",
      before: async ({ menu }) => menu("second-look"),
      shows: (page) =>
        page
          .locator("section > header")
          .filter({ hasText: "Cases to look at again" }),
    },
    {
      title: "No ranking",
      detail: "The order is random. It says nothing about risk.",
      shows: (page) =>
        page
          .locator("section > header")
          .filter({ hasText: "In random order." }),
    },
    {
      title: "Open a case",
      detail: "Dana opens the case and checks the facts.",
      during: async ({ page, click }) => {
        await click(page.locator('li a[href^="#/case/"]').first());
        await page.getByRole("tab", { name: /^Computation/ }).waitFor();
      },
    },
    {
      title: "Record the result",
      detail: "Dana records what the second look found.",
      before: async ({ menu }) => menu("second-look"),
      shows: (page) =>
        page.getByRole("button", { name: "Reviewed, no issue" }).first(),
      during: async ({ page, click }) => {
        await click(
          page.getByRole("button", { name: "Reviewed, no issue" }).first(),
        );
      },
    },
    {
      title: "A prompt only",
      detail: "A flag is not a finding.",
      shows: (page) =>
        page.locator(".usa-alert").filter({ hasText: "Reviewer guidance." }),
    },
  ],
};
