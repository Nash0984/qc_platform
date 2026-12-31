// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The three tour videos, each scripted for one audience: a two-minute staff training video, a one-minute buyer demo and a half-minute silent clip for colleagues. They reuse the walkthroughs' on-screen actions with their own captions.
 * @module platform_video_clips/cuts
 * @remarks
 * Data handled: invented people and households from the recording fixture; narration text.
 * Access: test-only; acts through the application's own screens and permission checks.
 */
import assert from "node:assert/strict";
import { SampleService } from "../../server/domain/sample_service.js";
import { OfficialRates } from "../../server/domain/official_rates.js";
import { NOVEMBER_CASES, type Fixture } from "../platform_video_fixture.js";
import { errorActions } from "./error_actions.js";
import { extraCheck } from "./extra_check.js";
import { monthlyRate } from "./monthly_rate.js";
import { rentVariance } from "./rent_variance.js";
import type { ClipData, Scene, Step } from "./scene.js";
import { supervisoryClearance } from "./supervisory_clearance.js";
import { training } from "./training.js";

/** A walkthrough's step, found by its title so a renamed step fails loudly. */
function from(clip: ClipData, title: string): Step {
  const step = clip.steps.find((s) => s.title === title);
  assert.ok(step, `${clip.id} has the step "${title}"`);
  return step;
}
/** Does the on-screen actions of several steps under one caption. */
const act =
  (...steps: Step[]) =>
  async (scene: Scene) => {
    for (const step of steps) {
      await step.before?.(scene);
      await step.during?.(scene);
    }
  };

const rent = (title: string) => from(rentVariance, title);
const clearance = (title: string) => from(supervisoryClearance, title);
const flagged = (title: string) => from(extraCheck, title);
const trainingStep = (title: string) => from(training, title);
const errors = (title: string) => from(errorActions, title);

/** Opens the case from the reviewer's own list, on screen. */
const openCase = async ({ page, fx, menu, click }: Scene) => {
  await menu("my-tasks");
  await click(page.locator(`main a[href*="#/case/${fx.d}"]`).first());
  await page.getByRole("tab", { name: /^Computation/ }).waitFor();
};
/** Cuts straight to the case's computation, for viewers who do not need to see the way there. */
const toComputation = async ({ page, fx }: Scene) => {
  await page.goto(`${new URL(page.url()).origin}/#/case/${fx.d}`);
  await page.getByRole("tab", { name: /^Computation/ }).click();
  await page.getByRole("row", { name: /Rent/ }).waitFor();
};
const computation = async ({ page, click }: Scene) => {
  await click(page.getByRole("tab", { name: /^Computation/ }));
};
/** The reviewer signs in to a case where every figure but rent is confirmed. */
const rentUnconfirmed = (fx: Fixture) => rentVariance.prepare!(fx);
/** November's count, so the payment error rate shows a figure. */
async function enterNovember(fx: Fixture): Promise<void> {
  const { db, cfg, audit, svc, qc } = fx.e;
  await new SampleService(
    db,
    cfg,
    audit,
    svc,
    qc,
    new OfficialRates(),
  ).setFrame(fx.director, {
    sampleMonth: "2026-11",
    caseType: "Active",
    universeSize: NOVEMBER_CASES,
  });
}
const rate: Pick<Step, "before" | "shows"> = {
  before: async ({ menu }) => menu("payment-error-rate"),
  shows: (page) => page.getByText(/own rate/i).first(),
};

const trainingCut: ClipData = {
  id: "cut-training",
  title: "Your first review",
  why: "Follow one review from sign-in to the director's report.",
  gain: "You know each step and who does it.",
  person: "reviewer",
  fromSignIn: true,
  prepare: async (fx) => {
    await rentUnconfirmed(fx);
    await extraCheck.prepare!(fx);
    await enterNovember(fx);
  },
  steps: [
    {
      ...rent("Meet Dana, a QC reviewer"),
      detail: "Sign in with your password and passkey.",
    },
    {
      title: "Home",
      detail: "Home shows your next step.",
      shows: (page) => page.getByText("Your next step").first(),
    },
    {
      title: "Your case",
      detail: "Open your case.",
      during: openCase,
    },
    {
      ...rent("Dana enters the verified rent"),
      detail: "Enter the rent you verified.",
      before: computation,
    },
    {
      title: "Your finding",
      detail: "Explain what you found.",
      during: act(
        rent("Dana accepts the computation"),
        rent("Dana files the rent receipt"),
        rent("Dana writes what was found"),
      ),
    },
    {
      title: "Send the review",
      detail: "Send it to your supervisor.",
      during: act(
        rent("Dana finishes the determination"),
        rent("Dana sends the review"),
      ),
    },
    {
      title: "Supervisory review",
      detail: "Your supervisor compares both rent figures.",
      person: "supervisor",
      before: toComputation,
      shows: (page) => page.getByRole("row", { name: /Rent/ }),
    },
    {
      ...clearance("Marcus clears the case"),
      detail: "The supervisor clears the case, or returns it.",
      person: "supervisor",
    },
    {
      ...flagged("The list"),
      detail: "These cases need one more look.",
    },
    {
      ...flagged("A prompt only"),
      detail: "A flag is not a finding.",
    },
    {
      ...flagged("Record the result"),
      detail: "Record what you found.",
    },
    {
      ...trainingStep("Training"),
      before: async ({ page }) => {
        await page.goto(`${new URL(page.url()).origin}/#/second-look`);
        await page
          .getByRole("tab", { name: "Draft new flagging rules" })
          .click();
      },
      detail: "Training uses only your agency's closed, random reviews.",
      person: "director",
    },
    {
      ...trainingStep("Stays off"),
      detail: "A new list stays off until approved.",
      person: "director",
    },
    {
      title: "Payment error rate",
      detail: "Check the payment error rate.",
      person: "director",
      ...rate,
    },
    {
      ...errors("Fixing the cause"),
      detail: "Act on the most common errors.",
      person: "director",
    },
  ],
};

const buyerCut: ClipData = {
  id: "cut-buyer",
  title: "Quality control in one place",
  why: "Watch a rent error get found, checked and fixed.",
  gain: "Your staff make every decision.",
  person: "reviewer",
  prepare: trainingCut.prepare,
  steps: [
    {
      ...rent("Dana enters the verified rent"),
      detail: "A reviewer finds a rent error.",
      before: toComputation,
    },
    {
      ...rent("The allotment stays at $509"),
      detail: "The system works out the benefit.",
    },
    {
      title: "A second person",
      detail: "A second person checks it.",
      person: "supervisor",
      // The reviewer's remaining steps happen off camera.
      before: async (scene) => {
        await supervisoryClearance.prepare!(scene.fx);
        await toComputation(scene);
      },
      shows: (page) => page.getByRole("row", { name: /Rent/ }),
    },
    {
      ...flagged("The list"),
      detail: "Approved rules flag cases for a second look.",
    },
    {
      ...flagged("Record the result"),
      detail: "People make every decision.",
    },
    {
      title: "The rate",
      detail: "See your payment error rate early.",
      person: "director",
      ...rate,
    },
    {
      ...errors("An owner and a due date"),
      detail: "Assign a fix, an owner and a date.",
      person: "director",
      before: errors("Fixing the cause").before,
    },
  ],
};

const internalCut: ClipData = {
  id: "cut-internal",
  title: "QC Platform in half a minute",
  why: "",
  gain: "",
  silent: true,
  person: "reviewer",
  prepare: async (fx) => {
    await rentUnconfirmed(fx);
    await enterNovember(fx);
  },
  steps: [
    {
      ...rent("Dana enters the verified rent"),
      detail: "Verify the facts.",
      before: toComputation,
    },
    {
      title: "The finding",
      detail: "Record the finding.",
      during: act(rent("Dana writes what was found")),
    },
    {
      title: "The rate",
      detail: "Track the error rate.",
      person: "director",
      ...rate,
    },
    {
      ...errors("An owner and a due date"),
      detail: "Fix the cause.",
      person: "director",
      before: errors("Fixing the cause").before,
    },
  ],
};

export const CUTS: ClipData[] = [trainingCut, buyerCut, internalCut];
