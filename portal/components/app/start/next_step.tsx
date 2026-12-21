// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The summary box that shows one next step and its button, and the session values the next-step logic reads, used by Home and the start pages.
 * @module components/app/start/next_step
 * @remarks
 * Data handled: the step text built by lib/next_step (a household head name, review number and a supervisor's return comment).
 * Access: any signed-in user; it reads the session and agency settings the portal already holds and checks no permission.
 */
import { Button } from "@/components/ui/button";
import { S, has, fmtD, daysLeft, dueSoonDays, marks } from "@/lib/api";
import { TERMS, supervisoryReviewStage, inSentence, plural } from "@/lib/terms";
import type { NextStepEnv, Step } from "@/lib/next_step";

/** The signed-in session and agency settings that lib/next_step reads, taken from the portal's own helpers. */
export function nextStepEnv(): NextStepEnv {
  return {
    userId: S.me!.user!.id,
    clearedStage: marks().cleared,
    has,
    fmtD,
    daysLeft,
    dueSoonDays: dueSoonDays(),
    dispositionDays: S.ref!.dispositionDays,
    soloApproval: S.me?.softwareOwner?.soloApproval === true,
    isQaLead: S.me?.jobFunctions?.includes("qaLead") === true,
    reviewStage: inSentence(supervisoryReviewStage()),
    uploadFile: TERMS.uploadFile,
    plural,
  };
}

/** The summary box with one step and its button. Shows nothing when there is no step. */
export function NextStepCard({
  step,
  go,
}: {
  step: Step | null;
  go: (to: string) => void;
}) {
  if (!step) return null;
  return (
    <section aria-labelledby="next-step" className="usa-summary-box mb-6">
      <div className="usa-summary-box__body">
        <h2 id="next-step" className="usa-summary-box__heading">
          Your next step
        </h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 font-medium">{step.text}</p>
            <p className="m-0 text-sm text-muted-foreground">{step.why}</p>
          </div>
          <Button onClick={() => go(step.to)}>{step.label}</Button>
        </div>
      </div>
    </section>
  );
}
