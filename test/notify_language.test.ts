// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the per-language words of household messages: the English default equals the text sent before the setting existed, a language with its own words gets them, a language with none gets English and an audit row, and a setting with no English entry, a bad language code or words too long are refused.
 * @module notify_language.test
 * @see DE-5.3
 * @remarks
 * Data handled: synthetic test data only (demo case references, a test phone number and test message text).
 * Access: enforced by the service under test; the service test signs in the demo administrator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { AgencyConfigSchema } from "../server/config.js";
import {
  buildMessage,
  type MessageWords,
} from "../server/domain/notify/content.js";
import { NotificationService } from "../server/domain/notify/service.js";

const ENGLISH: Record<string, MessageWords> = {
  en: {
    caseLabel: "Case",
    callLabel: "Call",
    stopLine: "Reply STOP to opt out.",
  },
};
const SPANISH: Record<string, MessageWords> = {
  ...ENGLISH,
  es: {
    caseLabel: "Caso",
    callLabel: "Llame al",
    stopLine: "Responda STOP para no recibir mensajes.",
  },
};
const INPUT = {
  caseRef: "C-100",
  action: "Call us about your interview",
  contactNumber: "302-555-0100",
};

test("the English default is the text the platform sent before the setting: SMS adds the opt-out line, email and voice do not", () => {
  assert.equal(
    buildMessage({ ...INPUT, channel: "sms" }, ENGLISH, "en").body,
    "Case C-100: Call us about your interview. Call 302-555-0100. Reply STOP to opt out.",
  );
  assert.equal(
    buildMessage({ ...INPUT, channel: "email" }, ENGLISH, "en").body,
    "Case C-100: Call us about your interview. Call 302-555-0100.",
  );
  assert.equal(
    buildMessage({ ...INPUT, channel: "voice" }, ENGLISH, "en").body,
    "Case C-100: Call us about your interview. Call 302-555-0100.",
  );
});

test("a language with its own words gets them on every channel, and a regional tag uses its primary language", () => {
  assert.equal(
    buildMessage({ ...INPUT, channel: "sms" }, SPANISH, "es").body,
    "Caso C-100: Call us about your interview. Llame al 302-555-0100. Responda STOP para no recibir mensajes.",
  );
  assert.equal(
    buildMessage({ ...INPUT, channel: "voice" }, SPANISH, "es-MX").body,
    "Caso C-100: Call us about your interview. Llame al 302-555-0100.",
  );
});

test("a language with no words gets English and a fallback note; English with a region tag is not a fallback", () => {
  const fr = buildMessage({ ...INPUT, channel: "email" }, SPANISH, "fr");
  assert.equal(
    fr.body,
    "Case C-100: Call us about your interview. Call 302-555-0100.",
  );
  assert.deepEqual(fr.fallback, {
    requested: "fr",
    reason:
      'No message text for "fr" in notifications.messageText. Sent in English.',
  });
  assert.equal(
    buildMessage({ ...INPUT, channel: "email" }, ENGLISH, "en-US").fallback,
    null,
  );
});

test("the SMS limit still applies to the words of the household language", () => {
  const long: Record<string, MessageWords> = {
    ...ENGLISH,
    es: {
      caseLabel: "Caso",
      callLabel: "Llame al",
      stopLine:
        "Responda STOP para no recibir mensajes de este numero, gracias.",
    },
  };
  assert.throws(
    () =>
      buildMessage(
        {
          ...INPUT,
          action:
            "Call us about the hearing date, the room and the papers you need to bring to the office",
          channel: "sms",
        },
        long,
        "es",
      ),
    /limit is 160/,
  );
});

test("the setting: the default is English, a language entry is accepted, and a setting with no English entry, a bad code or words too long are refused", () => {
  const messageText =
    AgencyConfigSchema.shape.notifications.unwrap().shape.messageText;
  assert.deepEqual(messageText.parse(undefined), ENGLISH);
  assert.deepEqual(messageText.parse(SPANISH), SPANISH);
  assert.throws(() => messageText.parse({ es: SPANISH.es }));
  assert.throws(() =>
    messageText.parse({ ...ENGLISH, "Spanish!": SPANISH.es }),
  );
  assert.throws(() =>
    messageText.parse({
      en: { ...ENGLISH.en, stopLine: "x".repeat(81) },
    }),
  );
  assert.throws(() =>
    messageText.parse({ en: { ...ENGLISH.en, callLabel: "" } }),
  );
});

test("a household whose language has no words is sent English, and the audit log names the language; a household with words is sent its own", async (t) => {
  const e = await apiEnv((c) => {
    c.notifications!.messageText = SPANISH;
  });
  t.after(async () => {
    await e.app.close();
    await e.db.close();
  });
  await createCaseEligibilityScenario(e);
  const admin = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const n = new NotificationService(e.db, e.cfg, e.audit);
  const caseRef = (
    await e.db.query<{ case_number: string }>(
      "SELECT case_number FROM cases ORDER BY case_number LIMIT 1",
    )
  ).rows[0].case_number;
  const contact = e.cfg.notifications!.contactNumber;
  const consent = (channel: string, language: string) =>
    n.grantConsent(admin.principal, {
      caseRef,
      channel,
      address: "+13025550100",
      source: "told the reviewer by phone",
      language,
      timezone: "America/New_York",
    });
  const schedule = (channel: "sms" | "email") =>
    n.schedule(admin.principal, {
      caseRef,
      channel,
      template: "interview_request",
      milestone: `m-${channel}`,
      action: "Call us about your interview",
    });

  await consent("sms", "es");
  await schedule("sms");
  await consent("email", "fr");
  await schedule("email");

  const bodies = (
    await e.db.query<{ channel: string; body: string }>(
      "SELECT channel, body FROM notification_messages WHERE case_ref=$1 ORDER BY channel",
      [caseRef],
    )
  ).rows;
  assert.deepEqual(bodies, [
    {
      channel: "email",
      body: `Case ${caseRef}: Call us about your interview. Call ${contact}.`,
    },
    {
      channel: "sms",
      body: `Caso ${caseRef}: Call us about your interview. Llame al ${contact}. Responda STOP para no recibir mensajes.`,
    },
  ]);
  const fallbacks = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE action='notify.language_fallback'",
    )
  ).rows[0].n;
  assert.equal(fallbacks, 1);
});
