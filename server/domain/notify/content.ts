// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the text of a client notification: case reference, action needed and a contact number only, in the household's language when the State has written its words, with the SMS opt-out line and a 160-character limit. A language with no words gets English and a note the caller audits.
 * @module domain/notify/content
 * @see DE-5.3
 * @remarks
 * Data handled: case reference and a contact phone number only; no names or other personal data in the message.
 * Access: none - pure computation.
 */
import { DomainError } from "../errors.js";

export const SMS_LIMIT = 160;

/** The words of one language, as the State sets them in notifications.messageText. */
export interface MessageWords {
  caseLabel: string;
  callLabel: string;
  stopLine: string;
}

export interface MessageInput {
  caseRef: string;
  action: string;
  contactNumber: string;
  channel: "sms" | "email" | "voice" | "mail";
}

/** The text built, and why English was used when the household's language has no words. */
export interface BuiltMessage {
  body: string;
  /** Set when the language has no entry and English was sent. The caller writes it to the audit log. */
  fallback: { requested: string; reason: string } | null;
}

/** DE-5.3: a message carries only the case reference, the action needed and a contact number. The words come from the State's setting for the household's language (`texts`, keyed by language code); a language with no entry gets the "en" words. The stop line goes on SMS only. */
export function buildMessage(
  i: MessageInput,
  texts: Record<string, MessageWords>,
  language: string,
): BuiltMessage {
  const primary = language.split("-")[0];
  const found: MessageWords | undefined = texts[language] ?? texts[primary];
  const english: MessageWords | undefined = texts.en;
  if (!english)
    throw new DomainError(
      "NO_ENGLISH_TEXT",
      'Add an "en" entry to notifications.messageText. English is sent when a language has none.',
      500,
    );
  const words = found ?? english;
  const fallback =
    found || primary === "en"
      ? null
      : {
          requested: language,
          reason: `No message text for "${language}" in notifications.messageText. Sent in English.`,
        };
  const core = `${words.caseLabel} ${i.caseRef}: ${i.action}. ${words.callLabel} ${i.contactNumber}.`;
  if (i.channel !== "sms") return { body: core, fallback };
  const full = `${core} ${words.stopLine}`;
  if (full.length > SMS_LIMIT)
    throw new DomainError(
      "MESSAGE_TOO_LONG",
      `SMS would be ${full.length} characters; the limit is ${SMS_LIMIT}. Shorten the action text.`,
      400,
    );
  return { body: full, fallback };
}
