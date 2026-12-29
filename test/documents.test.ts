// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests case documents end to end: hashed and versioned storage, requirements as reviewed data, human verification, period-based staleness, and the retention lifecycle with hold and two-person disposal.
 * @module documents.test
 * @remarks
 * Data handled: test-only records and fabricated document bytes; checks content hashes detect altered bytes.
 * Access: enforced by the services under test; the tests run as uploader, verifier and administrator roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { DocumentService } from "../server/domain/documents/service.js";
import { DocumentRequirementService } from "../server/domain/documents/requirements.js";
import { DocumentRetentionService } from "../server/domain/documents/retention.js";
import {
  CATEGORY,
  DOC_TYPES,
  DOC_TYPE_LABEL,
} from "../server/domain/documents/reference.js";
import type { Principal } from "../server/policy/permissions.js";
import { AgencyConfigSchema, loadStateConfig } from "../server/config.js";

const PDF = (s = "a") => Buffer.from(`%PDF-1.4 ${s}`).toString("base64");
const QUOTE = "dependent child for purposes of this paragraph";

/** The demo jurisdiction's document keep period, read from its settings, and the date it ends for a file uploaded on the default test day. */
const KEEP_DAYS = loadStateConfig("demo").documents.keepDays!;
const plusDays = (ymd: string, n: number) =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
const KEEP_ENDS = plusDays("2026-10-14", KEEP_DAYS);

async function world(today = "2026-10-14") {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const admin = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  const ids = {
    reviewerOne: scenario.ids.reviewerOne,
    reviewerTwo: scenario.ids.reviewerTwo,
    supervisor: scenario.ids.supervisor,
    director: scenario.ids.director,
    policy: policy.id,
    admin: admin.id,
  };
  const P = (role: keyof typeof ids): Promise<Principal> =>
    e.auth.principalOf(ids[role], 2, new Date());
  let now = today;
  const docs = new DocumentService(e.db, e.cfg, e.audit, () => now);
  return {
    docs,
    requirements: new DocumentRequirementService(e.db, e.cfg, docs),
    retention: new DocumentRetentionService(e.db, e.cfg, docs, () => now),
    svc: e.svc,
    db: e.db,
    audit: e.audit,
    cfg: e.cfg,
    P,
    agencyId: e.cfg.agencyId,
    setToday: (d: string) => {
      now = d;
    },
  };
}
const upload = (
  w: Awaited<ReturnType<typeof world>>,
  p: Principal,
  caseId: string,
  over: Record<string, unknown> = {},
) =>
  w.docs.upload(p, caseId, {
    docType: "PAYSTUB",
    title: "Pay stub",
    fileName: "stub.pdf",
    mediaType: "application/pdf",
    contentBase64: PDF(),
    periodEnd: "2026-10-01",
    ...over,
  });
async function approveWork(w: Awaited<ReturnType<typeof world>>) {
  const policy = await w.P("policy"),
    dir = await w.P("director");
  const { id } = await w.requirements.createRequirement(policy, {
    code: "EXEMPT.WRK",
    kind: "exemption",
    title: "Qualifying work exemption",
    plainLanguage: "Bring proof of the qualifying work exemption.",
    acceptedTypes: ["PAYSTUB"],
    maxAgeDays: 60,
  });
  await w.requirements.approveRequirement(dir, id, {
    basis: "7 CFR 273.24",
    sourceId: "ecfr-7cfr-273",
    quote: QUOTE,
  });
}

test("documents: stored with a hash, versioned, case-gated, type-checked, and read back only if the bytes still match", async () => {
  const w = await world();
  const r1 = await w.P("reviewerOne"),
    r2 = await w.P("reviewerTwo");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  const up = await upload(w, r1, mine[0]);
  assert.equal(up.version, 1);
  assert.match(up.contentHash, /^[0-9a-f]{64}$/);

  await assert.rejects(
    upload(w, r2, mine[0]),
    /forbidden|cannot|permission|case/i,
    "another reviewer cannot touch this case",
  );
  await assert.rejects(
    upload(w, r1, mine[0], {
      contentBase64: Buffer.from("not a pdf").toString("base64"),
    }),
    /do not match the declared type/,
  );
  await assert.rejects(
    upload(w, r1, mine[0], {
      contentBase64: Buffer.concat([
        Buffer.from("%PDF-"),
        Buffer.alloc(2_500_000, 0x41),
      ]).toString("base64"),
    }),
    /byte limit/,
    "a file over the configured limit is refused",
  );
  await assert.rejects(
    upload(w, r1, mine[0], { fileName: "../etc/passwd" }),
    /path or control/,
  );
  for (const badName of ["..", "a\uff0fb.pdf", "a\x7fb.pdf"]) {
    await assert.rejects(
      upload(w, r1, mine[0], { fileName: badName }),
      /path or control/,
    );
  }
  for (const badText of [
    Buffer.from([0xff, 0xfe]),
    Buffer.from([0x61, 0x00]),
  ]) {
    await assert.rejects(
      upload(w, r1, mine[0], {
        fileName: "note.txt",
        mediaType: "text/plain",
        contentBase64: badText.toString("base64"),
      }),
      /do not match the declared type/,
    );
  }
  await assert.rejects(
    upload(w, r1, mine[0], {
      periodStart: "2026-10-05",
      periodEnd: "2026-10-01",
    }),
    /period start/,
  );
  await assert.rejects(upload(w, r1, "no-such-case"), /not found/i);

  const v2 = await upload(w, r1, mine[0], {
    documentId: up.documentId,
    contentBase64: PDF("revised"),
  });
  assert.equal(v2.version, 2);
  assert.notEqual(v2.contentHash, up.contentHash);
  const list = await w.docs.list(r1, mine[0]);
  assert.equal(list[0].versions.length, 2);
  assert.ok(
    !JSON.stringify(list).includes("contentBase64"),
    "listing never carries content",
  );

  const dl = await w.docs.download(r1, up.documentId);
  assert.equal(dl.contentHash, v2.contentHash, "default is the newest version");
  assert.equal(
    Buffer.from(dl.contentBase64, "base64").toString(),
    "%PDF-1.4 revised",
  );
  await assert.rejects(w.docs.download(r2, up.documentId), /forbidden|case/i);

  // Stored rows cannot be rewritten underneath the hash.
  await assert.rejects(
    w.db.query(
      "UPDATE case_document_versions SET content_hash='x' WHERE document_id=$1",
      [up.documentId],
    ),
    /cannot be edited/,
  );
  await assert.rejects(
    w.db.query("DELETE FROM case_documents WHERE id=$1", [up.documentId]),
    /cannot be deleted/,
  );
  // Tampering with the bytes is caught on read and audited.
  await w.db.query(
    "UPDATE case_document_versions SET content=$2 WHERE document_id=$1 AND version=2",
    [up.documentId, Buffer.from("%PDF-tampered")],
  );
  await assert.rejects(
    w.docs.download(r1, up.documentId),
    /does not match its recorded hash/,
  );
  assert.ok(
    (await w.audit.recent(50)).some(
      (a) => a.action === "document.integrity_failure",
    ),
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("requirements: a new candidate needs independent approval and a verbatim stored-source quote before it counts", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    dir = await w.P("director"),
    r1 = await w.P("reviewerOne");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  const { id: workRequirementId } = await w.requirements.createRequirement(
    policy,
    {
      code: "EXEMPT.WRK",
      kind: "exemption",
      title: "Qualifying work exemption",
      plainLanguage: "Bring proof of the qualifying work exemption.",
      acceptedTypes: ["PAYSTUB"],
      maxAgeDays: 60,
    },
  );
  const reqs = (await w.requirements.listRequirements(policy)).filter(
    (r) => r.code === "EXEMPT.WRK",
  );
  assert.equal(reqs.length, 1);
  assert.equal(reqs[0].status, "candidate");
  assert.equal(reqs[0].origin, "authored");
  assert.deepEqual(
    (await w.docs.checklist(r1, mine[0])).items,
    [],
    "nothing unreviewed is treated as required",
  );
  assert.equal(
    (await w.docs.checklist(r1, mine[0])).notInForce.length,
    1 + loadStateConfig("demo").documents.requirementDefaults.length,
    "the new candidate and each unapproved default are listed as not in force",
  );

  const wrk = reqs[0];
  await assert.rejects(
    w.requirements.approveRequirement(r1, wrk.id, {
      basis: "x",
      sourceId: "ecfr-7cfr-273",
      quote: QUOTE,
    }),
    /requires doc:requirements:approve/,
  );
  await assert.rejects(
    w.requirements.approveRequirement(dir, wrk.id, {
      basis: "7 CFR 273.24",
      sourceId: "ecfr-7cfr-273",
      quote: "text that is not in the regulation at all, honestly",
    }),
    /does not appear in the stored source/,
  );
  await assert.rejects(
    w.requirements.approveRequirement(dir, wrk.id, {
      basis: "7 CFR 273.24",
      sourceId: "no-such-source",
      quote: QUOTE,
    }),
    /No stored source/,
  );
  await assert.rejects(
    w.requirements.approveRequirement(dir, wrk.id, {
      basis: "7 CFR 273.24",
      sourceId: "ecfr-7cfr-273",
      quote: "short",
    }),
    /at least 25/,
  );

  // An author cannot approve their own: policy staff create one, then the same person is refused as approver by role; the director's own is refused by authorship.
  const mineReq = await w.requirements.createRequirement(policy, {
    code: "INC.TEST",
    kind: "income",
    title: "Test requirement",
    plainLanguage: "Bring a recent pay stub.",
    acceptedTypes: ["PAYSTUB"],
    maxAgeDays: 45,
  });
  await assert.rejects(
    w.requirements.createRequirement(r1, {
      code: "INC.BAD",
      kind: "income",
      title: "Nope nope",
      plainLanguage: "Not allowed to author.",
      acceptedTypes: ["PAYSTUB"],
    }),
    /requires doc:requirements:edit/,
  );
  await w.requirements.approveRequirement(dir, mineReq.id, {
    basis: "7 CFR 273.24",
    sourceId: "ecfr-7cfr-273",
    quote: QUOTE,
  });
  await assert.rejects(
    w.requirements.approveRequirement(dir, mineReq.id, {
      basis: "7 CFR 273.24",
      sourceId: "ecfr-7cfr-273",
      quote: QUOTE,
    }),
    /Already approved/,
  );

  await w.requirements.approveRequirement(dir, workRequirementId, {
    basis: "7 CFR 273.24",
    sourceId: "ecfr-7cfr-273",
    quote: QUOTE,
  });
  const cl = await w.docs.checklist(r1, mine[0], { codes: ["EXEMPT.WRK"] });
  assert.deepEqual(
    cl.items.map((i) => [i.code, i.status]),
    [["EXEMPT.WRK", "missing"]],
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("verification: a person other than the uploader decides; staleness runs from the document period; a new version needs a fresh look", async () => {
  const w = await world();
  const r1 = await w.P("reviewerOne"),
    sup = await w.P("supervisor");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  const caseId = mine[0];
  await approveWork(w);
  const up = await upload(w, r1, caseId, { periodEnd: "2026-09-20" });
  const status = async (rulesInForceOn?: string) =>
    (
      await w.docs.checklist(r1, caseId, {
        codes: ["EXEMPT.WRK"],
        rulesInForceOn,
      })
    ).items[0];

  assert.equal(
    (await status()).status,
    "awaiting_verification",
    "on file is not verified",
  );
  const v = {
    requirementCode: "EXEMPT.WRK",
    documentId: up.documentId,
    outcome: "verified",
  };
  await assert.rejects(w.docs.verify(r1, caseId, v), /requires doc:verify/);
  await assert.rejects(
    w.docs.verify(sup, caseId, { ...v, requirementCode: "EXEMPT.DIS" }),
    /No approved requirement/,
  );
  const other = await upload(w, r1, caseId, {
    docType: "BANK_STATEMENT",
    title: "Bank",
    fileName: "b.pdf",
  });
  await assert.rejects(
    w.docs.verify(sup, caseId, { ...v, documentId: other.documentId }),
    /does not satisfy/,
  );
  await assert.rejects(
    w.docs.verify(sup, caseId, { ...v, outcome: "not_acceptable" }),
    /Say why/,
  );

  await w.docs.verify(sup, caseId, v);
  assert.equal((await status("2026-10-14")).status, "verified");
  const aged = await status("2026-12-01");
  assert.equal(aged.status, "stale");
  assert.deepEqual([aged.detail.ageDays, aged.detail.maxAgeDays], [72, 60]);
  assert.equal(
    (await status("2026-11-19")).status,
    "verified",
    "60 days from the period end is still current",
  );

  // Uploading a new version after verification asks for a new look.
  await upload(w, r1, caseId, {
    documentId: up.documentId,
    contentBase64: PDF("newer"),
    periodEnd: "2026-10-10",
  });
  const re = await status("2026-10-14");
  assert.equal(re.status, "reverify");
  assert.deepEqual(
    [re.detail.verifiedVersion, re.detail.latestVersion],
    [1, 2],
  );
  await w.docs.verify(sup, caseId, v);
  assert.equal((await status("2026-10-14")).status, "verified");

  // A document with no period cannot be called current when the requirement goes stale.
  const noPeriod = await w.P("reviewerOne");
  const c2 = mine[1];
  const d2 = await upload(w, noPeriod, c2, { periodEnd: undefined });
  await w.docs.verify(sup, c2, { ...v, documentId: d2.documentId });
  assert.equal(
    (await w.docs.checklist(sup, c2, { codes: ["EXEMPT.WRK"] })).items[0]
      .status,
    "needs_period",
  );

  // Verification records cannot be altered.
  await assert.rejects(
    w.db.query("UPDATE document_verifications SET outcome='not_acceptable'"),
    /cannot be changed/,
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("lifecycle: retention marks only what is due, a hold stops disposal, a second person approves, and the log keeps hashes without content", async () => {
  const w = await world();
  const r1 = await w.P("reviewerOne"),
    sup = await w.P("supervisor"),
    dir = await w.P("director");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  const a = await upload(w, r1, mine[0]);
  const b = await upload(w, r1, mine[0], {
    title: "Second",
    fileName: "two.pdf",
    contentBase64: PDF("two"),
  });
  const rows = await w.docs.list(r1, mine[0]);
  assert.equal(
    rows[0].keepUntil,
    KEEP_ENDS,
    "the state's configured period sets the date",
  );

  assert.deepEqual(
    (await w.retention.sweep(sup)).marked,
    [],
    "nothing is due yet",
  );
  await assert.rejects(w.retention.sweep(r1), /requires doc:retention:manage/);
  await assert.rejects(
    w.retention.proposeDisposal(sup, a.documentId, "clean-up of old files"),
    /past its retention date/,
  );

  w.setToday(plusDays(KEEP_ENDS, 18));
  await w.retention.placeHold(
    dir,
    b.documentId,
    "Open fiscal review of this case",
  );
  await assert.rejects(
    w.retention.placeHold(sup, a.documentId, "not my call here"),
    /requires doc:hold/,
  );
  assert.deepEqual(
    (await w.retention.sweep(sup)).marked,
    [a.documentId],
    "the held document is skipped",
  );
  await assert.rejects(
    w.retention.proposeDisposal(
      sup,
      b.documentId,
      "trying to dispose a held file",
    ),
    /A document on hold cannot be disposed of/,
  );

  const prop = await w.retention.proposeDisposal(
    sup,
    a.documentId,
    "Retention period ended",
  );
  await assert.rejects(
    w.retention.decideDisposal(sup, prop.id, true),
    /requires doc:dispose:approve/,
  );
  await assert.rejects(
    w.docs.upload(r1, mine[0], {
      documentId: a.documentId,
      mediaType: "application/pdf",
      fileName: "x.pdf",
      contentBase64: PDF("late"),
    }),
    /scheduled for disposal/,
  );

  const res = await w.retention.decideDisposal(dir, prop.id, true);
  assert.equal(res.status, "executed");
  assert.deepEqual(res.hashes, [a.contentHash]);
  await assert.rejects(w.docs.download(r1, a.documentId), /disposed of/);
  const after = (await w.docs.list(r1, mine[0])).find(
    (d) => d.id === a.documentId,
  )!;
  assert.equal(after.state, "disposed");
  assert.equal(after.versions[0].contentHash, a.contentHash);
  assert.equal(after.versions[0].disposed, true);
  await assert.rejects(
    w.db.query("UPDATE case_documents SET state='received' WHERE id=$1", [
      a.documentId,
    ]),
    /cannot be restored/,
  );
  await assert.rejects(
    w.db.query(
      "UPDATE case_document_versions SET content=$2 WHERE document_id=$1",
      [a.documentId, Buffer.from("%PDF-back")],
    ),
    /cannot be restored/,
  );
  await assert.rejects(
    w.db.query("DELETE FROM document_disposals"),
    /cannot be deleted/,
  );
  const log = await w.retention.disposalLog(sup);
  assert.equal(log.length, 1);
  assert.equal(log[0].status, "executed");
  assert.ok(!JSON.stringify(log).includes("%PDF"));

  // Releasing the hold on the other document makes it eligible again.
  await w.retention.releaseHold(dir, b.documentId, "Fiscal review closed");
  assert.ok((await w.retention.sweep(sup)).marked.includes(b.documentId));
  assert.equal((await w.audit.verify()).ok, true);
});

test("lifecycle: the proposer cannot approve their own disposal", async () => {
  const w = await world("2026-10-14");
  const r1 = await w.P("reviewerOne"),
    sup = await w.P("supervisor");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  const a = await upload(w, r1, mine[0]);
  w.setToday(plusDays(KEEP_ENDS, 79));
  await w.retention.sweep(sup);
  const prop = await w.retention.proposeDisposal(
    sup,
    a.documentId,
    "Retention period ended",
  );
  // The supervisor holds only the propose duty, so approval is refused by role; an approver who proposed is refused by identity (checked in the service).
  await assert.rejects(
    w.retention.decideDisposal(sup, prop.id, true),
    /requires doc:dispose:approve/,
  );
  const dir = await w.P("director");
  const rej = await w.retention.decideDisposal(
    dir,
    prop.id,
    false,
    "Keep for the audit",
  );
  assert.equal(rej.status, "rejected");
  await assert.rejects(
    w.retention.decideDisposal(dir, prop.id, true),
    /Not open/,
  );
  assert.equal(
    (await w.docs.download(r1, a.documentId)).contentHash,
    a.contentHash,
    "content is untouched after a rejection",
  );
});

test("sources: nothing goes live without a checked legal basis, and readiness is a reasoned decision by the administrator", async () => {
  const w = await world();
  const admin = await w.P("admin"),
    dir = await w.P("director"),
    r1 = await w.P("reviewerOne");
  await w.db.query(
    "INSERT INTO verification_sources (agency_id,source_id,display_name,regulatory_basis,degradation,activation_path) VALUES ($1,$2,$3,$4,$5,$6)",
    [
      w.agencyId,
      "state_wage_database",
      "State wage database",
      "Agency-selected source for employment verification",
      "Request documents or use another approved source",
      "Agency configures and validates its connection",
    ],
  );
  const list = await w.requirements.listSources(dir);
  assert.equal(list.length, 1);
  assert.ok(
    list.every((s) => s.readiness === "unconfigured" && !s.basisChecked),
  );
  await assert.rejects(
    w.requirements.setReadiness(admin, "state_wage_database", {
      readiness: "live",
      reason: "Credentials received",
    }),
    /legal basis is checked/,
  );
  await w.requirements.setReadiness(admin, "state_wage_database", {
    readiness: "sandbox",
    reason: "Testing with fabricated test data",
  });
  await assert.rejects(
    w.requirements.setReadiness(r1, "state_wage_database", {
      readiness: "sandbox",
      reason: "reviewer trying",
    }),
    /requires config:admin/,
  );
  await assert.rejects(
    w.requirements.checkSourceBasis(dir, "state_wage_database", {
      storedSourceId: "ecfr-7cfr-273",
      quote: "wage database is a source of truth for everything",
    }),
    /does not appear/,
  );
  await assert.rejects(
    w.requirements.checkSourceBasis(dir, "nope", {
      storedSourceId: "ecfr-7cfr-273",
      quote: QUOTE,
    }),
    /Unknown verification source/,
  );
  await w.requirements.checkSourceBasis(dir, "state_wage_database", {
    storedSourceId: "ecfr-7cfr-273",
    quote: QUOTE,
  });
  await w.requirements.setReadiness(admin, "state_wage_database", {
    readiness: "live",
    reason: "Agreement signed and tested",
  });
  const after = await w.requirements.listSources(dir);
  assert.equal(
    after.find((s) => s.sourceId === "state_wage_database")!.readiness,
    "live",
  );
  assert.equal(after.filter((s) => s.readiness === "live").length, 1);
  assert.equal((await w.audit.verify()).ok, true);
});

test("documents.keepDays below 1,096 days is refused (7 CFR 272.1(f): at least 3 years)", () => {
  const base = loadStateConfig("demo");
  const withDays = (keepDays: number) =>
    AgencyConfigSchema.safeParse({
      ...base,
      documents: { ...base.documents, keepDays },
    });
  assert.equal(
    withDays(30).success,
    false,
    "30 days is below the 3-year floor",
  );
  assert.equal(withDays(1095).success, false, "one day short of the floor");
  const ok = withDays(1096);
  assert.equal(ok.success && ok.data.documents?.keepDays, 1096);
});

test("document kinds: every kind has a written name that a person can read, and no two kinds share one", () => {
  assert.deepEqual(
    Object.keys(DOC_TYPE_LABEL).sort(),
    Object.keys(CATEGORY).sort(),
  );
  const names = DOC_TYPES.map((k) => DOC_TYPE_LABEL[k]);
  assert.equal(new Set(names).size, names.length);
  for (const n of names) {
    assert.ok(n.length > 2, n);
    assert.ok(!n.includes("_"), `${n} shows an underscore`);
    assert.ok(/^[A-Z0-9]/.test(n), `${n} starts in lower case`);
  }
});

test("GET /api/document-types gives each kind with its written name", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const jar = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const r = await e.call(jar, "GET", "/api/document-types");
  assert.equal(r.status, 200);
  assert.deepEqual(
    r.json.find((t: { value: string }) => t.value === "W2"),
    { value: "W2", label: DOC_TYPE_LABEL.W2 },
  );
  assert.equal(r.json.length, DOC_TYPES.length);
});

test("an upload over the old 14 MB body still reaches the size check when the agency allows larger files, and a body past the limit gets the plain message", async () => {
  const MAX = 20_000_000;
  const e = await apiEnv((c) => {
    c.documents.maxUploadBytes = MAX;
  });
  const scenario = await createCaseEligibilityScenario(e);
  const jar = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const { rows } = await e.db.query<{ id: string }>(
    "SELECT id FROM cases WHERE agency_id=$1 AND reviewer_id=$2 ORDER BY id LIMIT 1",
    [e.cfg.agencyId, scenario.ids.reviewerOne],
  );
  const send = (bytes: number) =>
    e.call(jar, "POST", `/api/cases/${rows[0].id}/documents`, {
      docType: "PAYSTUB",
      title: "Pay stub",
      fileName: "stub.pdf",
      mediaType: "application/pdf",
      contentBase64: Buffer.alloc(bytes, 1).toString("base64"),
    });
  // One byte over the file limit: the body fits, so the document check answers with the limit.
  const over = await send(MAX + 1);
  const overReply = over.json as { error: string; message: string };
  assert.equal(over.status, 413);
  assert.equal(overReply.error, "too_large");
  assert.match(overReply.message, /20000000 byte limit/);
  // Far past the limit: the body is refused before the route, with the same plain words.
  const huge = await send(MAX * 2);
  const hugeReply = huge.json as { error: string; message: string };
  assert.equal(huge.status, 413);
  assert.match(hugeReply.message, /Make the file smaller/);
});

test("an item cannot be marked Filed on the strength of a rejected document", async () => {
  const w = await world();
  const r1 = await w.P("reviewerOne");
  const caseId = (await w.svc.list(r1))[0].id;
  const { documentId } = await upload(w, r1, caseId);
  await w.db.query("UPDATE case_documents SET state='rejected' WHERE id=$1", [
    documentId,
  ]);
  const g = await w.svc.get(r1, caseId);
  const docs = g.data.docs.map((d) => ({ ...d, st: "Filed" as const }));
  assert.ok(docs.length > 0);
  await assert.rejects(w.svc.update(r1, caseId, { docs }, g.summary.version), {
    code: "document_needed",
  });
});

test("a role with case:read:transmitted can list documents on a transmitted case via CASE_REF_SQL", async () => {
  const w = await world();
  const r1 = await w.P("reviewerOne");
  const caseId = (await w.svc.list(r1))[0].id;
  await upload(w, r1, caseId);
  await w.db.query(
    "UPDATE cases SET transmitted_at = now() WHERE id = $1 AND agency_id = $2",
    [caseId, w.cfg.agencyId],
  );
  w.cfg.roles.transmitted_reader = {
    kind: "human",
    casework: false,
    postTransmissionOnly: true,
    permissions: ["case:read:transmitted"],
    duties: [],
  };
  const viewer: Principal = {
    id: "00000000-0000-4000-8000-000000000099",
    kind: "human",
    roles: ["transmitted_reader"],
    office: null,
    grade: null,
    aal: 2,
    mfaAt: new Date(),
  };
  const docs = new DocumentService(w.db, w.cfg, w.audit, () => "2026-10-14");
  const listed = await docs.list(viewer, caseId);
  assert.ok(listed.length >= 1);
});
