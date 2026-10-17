// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the text of a client notification: case reference, action needed and a contact number only, with the SMS opt-out line and a 160-character limit.
 * @module domain/notify/content
 * @see DE-5.3
 * @remarks
 * Data handled: case reference and a contact phone number only; no names or other personal data in the message.
 * Access: none - pure computation.
 */
import { DomainError } from "../errors.js";

export const SMS_LIMIT = 160;
export const STOP_TEXT = "Reply STOP to opt out.";

export interface MessageInput {
  caseRef: string;
  action: string;
  contactNumber: string;
  channel: "sms" | "email" | "voice" | "mail";
}

/** DE-5.3: a message carries only the case reference, the action needed and a contact number. */
export function buildMessage(i: MessageInput): string {
  const core = `Case ${i.caseRef}: ${i.action}. Call ${i.contactNumber}.`;
  if (i.channel !== "sms") return core;
  const full = `${core} ${STOP_TEXT}`;
  if (full.length > SMS_LIMIT)
    throw new DomainError(
      "MESSAGE_TOO_LONG",
      `SMS would be ${full.length} characters; the limit is ${SMS_LIMIT}. Shorten the action text.`,
      400,
    );
  return full;
}
