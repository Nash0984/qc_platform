// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The words that label the software owner's approval mode on screen: the hosted demonstration says plainly that the owner can approve their own requests there and that a production agency does not.
 * @module lib/solo_approval
 * @remarks
 * Data handled: none; it only chooses text from two yes-or-no settings.
 * Access: none - pure text.
 */

export interface SoloApprovalLabel {
  /** One line for the navigation footer. */
  short: string;
  /** The heading of the Approval mode panel. */
  heading: string;
  /** The sentence under the heading. */
  body: string;
}

/**
 * `soloApproval` is the agency's softwareOwnership.soloApproval setting. The hosted demonstration is the training environment,
 * which is the only place that turns it on for a whole agency, so the label there names it a demonstration setting.
 */
export function soloApprovalLabel(
  soloApproval: boolean,
  environment: string | undefined,
): SoloApprovalLabel {
  if (!soloApproval)
    return {
      short: 'independent approval required',
      heading: 'Independent approval required',
      body: 'Independent approval requirements remain in force. Owner actions do not replace the required independent approval.',
    };
  if (environment === 'training')
    return {
      short: 'demonstration setting: you can approve your own requests',
      heading: 'Demonstration setting: you can approve your own requests',
      body: 'This hosted demonstration lets the software owner approve a request they made themselves. Each time, it is recorded as a single-owner exception, not an independent review. A production agency turns this off, and a second person must approve.',
    };
  return {
    short: 'explicitly authorized solo approval',
    heading: 'Explicitly authorized solo approval',
    body: 'Owner actions may use explicitly authorized solo approval. Any such action is recorded as a single-owner exception, not an independent review.',
  };
}
