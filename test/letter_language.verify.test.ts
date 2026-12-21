// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that an approved Spanish letter template renders with Spanish wording and legal text for a household that chose Spanish, and English for the same case on request.
 * @module letter_language.verify.test
 * @remarks
 * Data handled: invented template text and a demo case; no real data.
 * Access: none - runs in an in-memory test database as demo supervisor and policy users.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const KIND = "verification_request";
const EN = {
  kind: KIND,
  language: "en",
  title: "Verification request",
  summary: "We need papers from you for review {{review_no}}.",
  body: "Dear {{household_head}}, please send the papers by {{response_due}} or call {{contact_number}}.",
};
const ES = {
  kind: KIND,
  language: "es",
  title: "Solicitud de verificación",
  summary: "Necesitamos sus documentos para la revisión {{review_no}}.",
  body: "Estimado {{household_head}}, envíe los documentos antes del {{response_due}} o llame al {{contact_number}}.",
};

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const sup = await e.signin(scenario.emails.supervisor, scenario.password);
  const pol = await policy.signIn();
  const caseId = scenario.caseIds[0];
  const lang = async (code: string, label: string, tagline: string) => {
    const r = await e.call(
      sup,
      "PUT",
      `/api/language-access/languages/${code}`,
      {
        label,
        tagline,
        enabled: true,
      },
    );
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const s = await e.call(
      sup,
      "PUT",
      `/api/language-access/languages/${code}/sections/fair_hearing`,
      {
        title:
          code === "es"
            ? "Su derecho a una audiencia"
            : "Your right to a hearing",
        content:
          code === "es"
            ? "Texto de prueba sobre la audiencia justa."
            : "Test text about the fair hearing.",
        source: "Test stand-in",
        sortOrder: 1,
        enabled: true,
      },
    );
    assert.equal(s.status, 200, JSON.stringify(s.json));
  };
  const approve = async (body: object, review: boolean) => {
    const t = await e.call(pol, "POST", "/api/letter-templates", body);
    assert.equal(t.status, 200, JSON.stringify(t.json));
    if (review)
      assert.equal(
        (await e.call(sup, "POST", `/api/letter-templates/${t.json.id}/review`))
          .status,
        200,
      );
    const a = await e.call(
      sup,
      "POST",
      `/api/letter-templates/${t.json.id}/approve`,
    );
    assert.equal(a.status, 200, JSON.stringify(a.json));
    return t.json.id as string;
  };
  const prefer = (writtenLanguage: string | null) =>
    e.call(sup, "PUT", `/api/language-access/cases/${caseId}/preference`, {
      writtenLanguage,
      needsInterpreter: false,
      source: "worker_entered",
    });
  const preview = (language?: string) =>
    e.call(sup, "POST", "/api/letters/preview", {
      caseId,
      kind: KIND,
      sentOn: "2026-10-14",
      ...(language ? { language } : {}),
    });
  return { e, sup, pol, caseId, lang, approve, prefer, preview };
}

test("X-11.1: a template renders in a second language the State turned on, with that language's own wording and legal text", async () => {
  const w = await world();
  await w.lang("en", "English", "Free language help is available.");
  await w.lang("es", "Español", "Hay ayuda gratuita con el idioma.");
  await w.approve(EN, false);
  await w.approve(ES, true);
  assert.equal((await w.prefer("es")).status, 200);

  const r = await w.preview();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(
    r.json.text,
    /^Necesitamos sus documentos para la revisión \d+\./,
  );
  assert.match(r.json.text, /Estimado /);
  assert.match(
    r.json.text,
    /Su derecho a una audiencia\nTexto de prueba sobre la audiencia justa\./,
  );
  assert.match(r.json.text, /Hay ayuda gratuita con el idioma\./);
  assert.doesNotMatch(r.json.text, /We need papers/);
  assert.doesNotMatch(r.json.text, /\{\{/, "every merge field is filled");

  const en = await w.preview("en");
  assert.match(en.json.text, /^We need papers from you for review \d+\./);
  assert.doesNotMatch(en.json.text, /Necesitamos/);
  assert.match(
    en.json.text,
    /Your right to a hearing\nTest text about the fair hearing\./,
  );
  assert.match(
    en.json.text,
    /Hay ayuda gratuita con el idioma\./,
    "the other language's help line is on every letter",
  );
});
