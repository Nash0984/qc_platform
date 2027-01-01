// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Picks the one next step for the signed-in person: first a case a supervisor returned, then a document that several cases are missing, the reviewer's most urgent task, the open case to continue, privileged role requests, Federal upload files waiting for approval, supervisory review, cases with no reviewer, late cases, a missing count of active cases that blocks the error rate, the agency-assigned quality assurance lead's reviews, rule changes, rules that ended with no later version, and cases due soon.
 * @module lib/next_step
 * @remarks
 * Data handled: a household head name, review number and a supervisor's return comment, as already sent to the signed-in person.
 * Access: none - pure computation over lists the caller already read. A quality-assurance next step follows the agency's job-function assignment; permissions still control the underlying pages and actions.
 */
import {
  prioritizeReviewerTasks,
  reviewerTaskAction,
  sameDocument,
  type ReviewerTask,
} from "./reviewer_tasks.js";
import { isReturned, myOpenCases } from "./reviewer_start.js";

/** The case fields the next step reads. The portal's `Case` fits this. */
export interface NextStepCase {
  id: string;
  reviewNo: string;
  head: string;
  stage: number;
  stageName: string;
  due: string;
  reviewerId?: string;
  returnComment?: string | null;
}

/** Values and helpers the caller reads from the signed-in session and the agency settings. This file imports none of them, so it runs in node tests. */
export interface NextStepEnv {
  userId: string;
  /** Stage number from which a case counts as cleared. */
  clearedStage: number;
  has: (permission: string) => boolean;
  fmtD: (iso: string) => string;
  /** Whole days from today to a YYYY-MM-DD date. Negative when late. */
  daysLeft: (iso: string) => number;
  /** Days before the due date that count as due soon. */
  dueSoonDays: number;
  dispositionDays: number;
  /** The software owner may approve their own role requests. */
  soloApproval: boolean;
  /** Whether the agency assigned one of the person's roles to quality assurance lead work. */
  isQaLead: boolean;
  /** The supervisory review stage name, in the middle of a sentence. */
  reviewStage: string;
  /** The name of the Federal upload file. */
  uploadFile: string;
  plural: (n: number, one: string, many?: string) => string;
}

export interface NextStepData {
  /** The person's open cases (not cleared). */
  open: NextStepCase[];
  /** The person's reviewer tasks from /api/my-tasks. */
  work: ReviewerTask[];
  /** Privileged role requests waiting for this person (gate HG-14). */
  roleRequests: number;
  isOwner: boolean;
  /** Cases waiting for supervisory review. */
  waiting: number;
  canRules: boolean;
  /** The person may open the Cases page. */
  canCases: boolean;
  /** Rule changes waiting for a decision. */
  ruleChanges: number;
  /** Cases with no reviewer yet. All supervisors share this pool. Leave it out where the page does not read them. */
  unassigned?: number;
  /** Federal upload files made and not yet approved. Leave it out where the page does not read them. */
  uploadWaiting?: number;
  /** Rules that ended with no later version (lib/policy_start `lapsedRules`). Leave it out where the page does not read the rule list. */
  rulesLapsed?: number;
  /** Months, in words, with finished reviews and no count of active cases, so the error rate cannot be worked out. Leave it out where the page does not read the rate. */
  countsMissing?: string[];
}

/** Where a missing count of active cases is entered. A start page may show that form in place of the step. */
export const ENTER_ACTIVE_CASES = "/payment-error-rate";

export interface Step {
  text: string;
  why: string;
  label: string;
  to: string;
}

export function nextStep(d: NextStepData, env: NextStepEnv): Step | null {
  const { open, work, roleRequests: asks, isOwner, waiting, canRules } = d;
  const { has, fmtD, daysLeft, plural } = env;
  const mine = myOpenCases(open, env.userId, env.clearedStage);
  const late = open.filter((c) => daysLeft(c.due) < 0).length;
  const soon = open.filter((c) => {
    const days = daysLeft(c.due);
    return days >= 0 && days <= env.dueSoonDays;
  }).length;
  const back = mine.find(isReturned);
  if (has("case:work:assigned") && back)
    return {
      text: `A supervisor returned ${back.head} to you`,
      why: `${back.reviewNo}. The supervisor wrote: "${back.returnComment}" Make the changes, then send it to ${env.reviewStage} again.`,
      label: "Open the case",
      to: `/case/${back.id}?from=workspace`,
    };
  const task = prioritizeReviewerTasks(work)[0];
  const shared = task && has("letter:send") ? sameDocument(task, work) : [];
  if (task && shared.length > 1)
    return {
      text: `${shared.length} cases need the same document: ${task.label}`,
      why: "Write all the request letters together. Check them before you print or mail them.",
      label: `Write ${shared.length} letters`,
      to: `/letters?letter=verification_request&cases=${shared.map(encodeURIComponent).join(",")}`,
    };
  if (task) {
    const days = daysLeft(task.due);
    const action = reviewerTaskAction(task);
    return {
      text: `${task.label} — ${task.head}`,
      why: `${task.reviewNo}. ${task.status}. ${task.dueFrom === "task" ? "Task" : "Case"} due ${fmtD(task.due)}. ${days < 0 ? `${plural(-days, "day")} overdue.` : days === 0 ? "Due today." : `Due in ${plural(days, "day")}.`}`,
      label: action.label,
      to: `${action.to}&from=workspace`,
    };
  }
  if (has("case:work:assigned") && mine[0]) {
    const days = daysLeft(mine[0].due);
    return {
      text: `Continue ${mine[0].head}`,
      why: `${mine[0].reviewNo} is at ${mine[0].stageName}. ${days < 0 ? `It is ${plural(-days, "day")} past the limit.` : days === 0 ? "It is due today." : `It is due in ${plural(days, "day")}.`}`,
      label: "Open the case",
      to: `/case/${mine[0].id}?from=workspace`,
    };
  }
  if (asks)
    return {
      text:
        isOwner && !env.soloApproval
          ? `${asks} privileged role ${asks === 1 ? "request awaits" : "requests await"} independent approval`
          : `${asks} privileged role ${asks === 1 ? "request is" : "requests are"} waiting for your decision`,
      why:
        isOwner && !env.soloApproval
          ? "You can review request status. The required independent approver must decide; solo approval is not enabled."
          : "An administrator asked for a privileged role, or to turn an account back on. Approve or refuse each one with a reason.",
      label: "Open security notices",
      to: "/security-notices",
    };
  if (has("transmit:approve") && d.uploadWaiting)
    return {
      text: `${d.uploadWaiting} ${env.uploadFile}${d.uploadWaiting === 1 ? " is" : "s are"} waiting for approval`,
      why: "Check each file, then approve it. You cannot approve a file that holds a case you cleared yourself.",
      label: `Open ${env.uploadFile}`,
      to: "/transmittal",
    };
  if (has("case:clear") && waiting)
    return {
      text: `${waiting} ${waiting === 1 ? "case is" : "cases are"} waiting for ${env.reviewStage}`,
      why: `A supervisor must clear each case before it goes in the ${env.uploadFile}.`,
      label: `Open ${env.reviewStage}`,
      to: "/review",
    };
  if (has("case:assign") && d.unassigned)
    return {
      text: `${d.unassigned} ${d.unassigned === 1 ? "case has" : "cases have"} no reviewer`,
      why: "Assign each case to a reviewer so the work can start. All supervisors share these cases.",
      label: "Assign cases",
      to: "/cases",
    };
  if (late)
    return {
      text: `${late} ${late === 1 ? "case is" : "cases are"} past the ${env.dispositionDays}-day limit`,
      why: "Late cases are counted against timeliness.",
      label: "See late cases",
      to: "/timeliness",
    };
  if (has("sample:manage") && d.countsMissing?.length)
    return {
      text: `The error rate needs the number of active cases for ${d.countsMissing.join(", ")}`,
      why: "Each month with finished reviews needs this number.",
      label: "Enter the number",
      to: ENTER_ACTIVE_CASES,
    };
  if (env.isQaLead)
    return {
      text: "Check the QA reviews",
      why: "QA reviews check cases that were not drawn for the QC sample.",
      label: "Open QA reviews",
      to: "/qa-reviews",
    };
  if (canRules && d.ruleChanges)
    return {
      text: `${d.ruleChanges} rule ${d.ruleChanges === 1 ? "change is" : "changes are"} waiting for a decision`,
      why: "Each change needs a reason and a source before it takes effect.",
      label: "Open rule changes",
      to: "/rules?tab=changes",
    };
  if (has("param:propose") && d.rulesLapsed)
    return {
      text: `${plural(d.rulesLapsed, "rule")} ended with no later version`,
      why: "Check the source of each one. If the rule still applies, propose a new version.",
      label: "Open rules and sources",
      to: "/rules",
    };
  if (d.canCases && soon)
    return {
      text: `${soon} ${soon === 1 ? "case is" : "cases are"} due within ${plural(env.dueSoonDays, "day")}`,
      why: "Start with the earliest due date.",
      label: "See open cases",
      to: "/cases",
    };
  return null;
}
