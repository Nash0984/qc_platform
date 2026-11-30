// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The summary box that shows one next step and its button, used by Home and the start pages.
 * @module components/app/start/next_step
 * @remarks
 * Data handled: the step text built by lib/next_step (a household head name, review number and a supervisor's return comment).
 * Access: any signed-in user; it shows what the caller passes and checks no permission.
 */
import {Button} from '@/components/ui/button';
import type {Step} from '@/lib/next_step';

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
