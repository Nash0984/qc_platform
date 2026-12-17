// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines contracts for the private visitor workspace and its persisted tour.
 * @module shared/practice
 * @remarks Data handled: types and walkthrough text only.
 * Access: shared contracts; the server enforces visitor ownership.
 */
export const PRACTICE_STEPS = [
  {
    id: 'welcome',
    title: 'Welcome to QC Platform',
    description: 'Learn the review workflow without using agency records.',
  },
  {
    id: 'evidence',
    title: 'Review the evidence',
    description:
      'Read the assigned example and distinguish source evidence from a reviewer’s conclusion.',
  },
  {
    id: 'policy',
    title: 'Check the policy calculation',
    description:
      'Run the platform’s rules engine and inspect its cited calculation. A budget is not a complete eligibility decision.',
  },
  {
    id: 'finding',
    title: 'Record your review',
    description:
      'Save your evidence assessment and next action. Missing evidence calls for follow-up, not an automatic adverse decision.',
  },
  {
    id: 'handoff',
    title: 'Prepare the handoff',
    description:
      'Check your work before marking this practice review ready. Agency approvals and federal filings remain restricted.',
  },
] as const;

export const PRACTICE_EMAIL_CHALLENGE_TTL_MINUTES = 30;
export const PRACTICE_EMAIL_REQUEST_COOLDOWN_MINUTES = 5;

export interface PracticeCase {
  id: string;
  templateId: string;
  title: string;
  sampleMonth: string;
  summary: string;
  evidence: {title: string; text: string}[];
  objective: string;
  review: {note: string; nextAction: string; evidenceReviewed: boolean};
  version: number;
  ready: boolean;
  calculation: null | {
    allotmentCents: number;
    reason: string;
    scope: string;
    rules: {id: string; citation: string; title: string}[];
    proofCount: number;
  };
}
export interface PracticeWorkspace {
  tour: {step: number; status: 'new' | 'active' | 'skipped' | 'complete'};
  cases: PracticeCase[];
  steps: typeof PRACTICE_STEPS;
  components: {name: string; purpose: string; access: string}[];
}
export interface PracticeAvailability {
  enabled: boolean;
  available: boolean;
  passwordMinLength: number;
}
