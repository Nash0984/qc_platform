// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the case evidence API, scanner boundary, save history, and computation inputs.
 * @module case_evidence_review.test
 * @remarks
 * Data handled: fabricated case and wage documents, isolated staff accounts and audit events.
 * Access: exercises authentication and agency and case permissions in an isolated service.
 */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {test} from 'node:test';
import {apiEnv} from './support.js';
import {
  caseEvidenceFixture,
  payImage,
  proposeWageRule,
  type ApplyReply,
  type CaseReply,
  type DecisionReply,
  type EvidenceSheet,
  type ExtractReply,
  type UploadReply,
  errorCode,
} from './case_evidence_fixture.js';
import {parseWagePage} from '../server/domain/documents/wage_extraction.js';

const fact = (amountCents: number) => ({
  amountCents,
  unit: 'cents/month',
  periodStart: '2026-10-01',
  periodEnd: '2026-10-31',
});

test('OCR refuses low-confidence, incomplete, and contradictory pay fields', () => {
  const row = (line: number, text: string, confidence = 96) =>
    [5, 1, 1, 1, line, 1, 0, 0, 0, 0, confidence, text].join('\t');
  const gross = row(1, 'Gross Pay: $2,400.00');
  const date = row(2, 'Pay Date: 10/16/2026');
  assert.deepEqual(parseWagePage(`${gross}\n${date}`), {
    page: 1,
    grossPayCents: 240000,
    paidOn: '2026-10-16',
    confidence: 96,
  });
  assert.equal(parseWagePage(gross), null);
  assert.equal(
    parseWagePage(`${gross}\n${row(2, 'Pay Date: 10/16/2026', 55)}`),
    null,
  );
  assert.equal(
    parseWagePage(`${gross}\n${date}\n${row(3, 'Gross Pay: $240.00')}`),
    null,
  );
  assert.equal(
    parseWagePage(`${gross}\n${row(2, 'Pay Date: 02/30/2026')}`),
    null,
  );
});

test(
  'approved wage evidence enters a case calculation only after independent review and deliberate application',
  {timeout: 90_000},
  async t => {
    const e = await apiEnv();
    t.after(async () => {
      await e.app.close();
      await e.db.close();
    });
    const {caseId, path, okay, reviewer, supervisor} =
      await caseEvidenceFixture(e);
    const earlier = await caseEvidenceFixture(e, 2, '2026-09');
    const other = await e.signin('reviewer2@demo.example');
    const approval = await proposeWageRule(e);
    assert.deepEqual(
      (await okay<EvidenceSheet>(reviewer, 'GET', path)).requirements,
      [],
      'pending policy is not in force',
    );
    await approval();
    assert.deepEqual(
      (await okay<EvidenceSheet>(earlier.reviewer, 'GET', earlier.path))
        .requirements,
      [],
      'the case date controls',
    );
    assert.equal((await e.call({}, 'GET', path)).status, 401);
    assert.equal((await e.call(other, 'GET', path)).status, 403);
    const foreignId = e.seeded.caseIds[1];
    await e.db.query('UPDATE cases SET agency_id=$1 WHERE id=$2', [
      'second-fixture-agency',
      foreignId,
    ]);
    assert.equal(
      (
        await e.call(
          supervisor,
          'GET',
          `/api/cases/${foreignId}/evidence-review`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await e.call(
          supervisor,
          'POST',
          `/api/cases/${foreignId}/evidence-review/extract`,
          {},
        )
      ).status,
      404,
    );
    const sheet = await okay<EvidenceSheet>(reviewer, 'GET', path);
    assert.equal(sheet.scope.rulesInForceOn, '2026-10-01');
    assert.equal(sheet.requirements.length, 1);
    const rule = sheet.requirements[0];
    assert.match(rule.citation, /1021\.1/);
    const selector = {ruleId: rule.id, ruleDigest: rule.digest};
    const before = await okay<CaseReply>(
      reviewer,
      'GET',
      `/api/cases/${caseId}`,
    );
    const original = {
      docType: 'PAYSTUB',
      title: 'Test pay image',
      fileName: 'pay.png',
      mediaType: 'image/png',
      contentBase64: (await payImage()).toString('base64'),
    };
    const uploadPath = `/api/cases/${caseId}/documents`;
    const scanner = e.cfg.documents.virusScan;
    e.cfg.documents.virusScan = undefined;
    const noScan = await e.call(reviewer, 'POST', uploadPath, original);
    assert.equal(noScan.status, 503);
    assert.equal(errorCode(noScan), 'scan_unavailable');
    const refused = createServer(socket =>
      socket.on('data', () => socket.end('stream: Test.File FOUND\0')),
    );
    refused.listen(0, '127.0.0.1');
    await once(refused, 'listening');
    t.after(() => {
      refused.close();
    });
    e.cfg.documents.virusScan = {
      url: `tcp://127.0.0.1:${(refused.address() as {port: number}).port}`,
      timeoutMs: 2000,
    };
    const malicious = await e.call(reviewer, 'POST', uploadPath, original);
    assert.equal(malicious.status, 422);
    assert.equal(errorCode(malicious), 'virus_found');
    assert.deepEqual(await okay(reviewer, 'GET', uploadPath), []);
    e.cfg.documents.virusScan = scanner;
    const manualDoc = await okay<UploadReply>(
      supervisor,
      'POST',
      uploadPath,
      original,
    );
    const manual = {
      ...selector,
      caseVersion: sheet.caseVersion,
      outcome: 'confirmed',
      reason:
        'Independently verified the full monthly wage through the payroll record.',
      source: {
        kind: 'employer',
        reference: 'Test payroll call record',
        observedOn: '2026-10-26',
      },
      fact: fact(66000),
    };
    const decisionPath = `${path}/decisions`;
    assert.equal(
      (await e.call(reviewer, 'POST', decisionPath, manual)).status,
      403,
    );
    assert.equal(
      errorCode(
        await e.call(supervisor, 'POST', decisionPath, {
          ...manual,
          source: {
            kind: 'document',
            documentId: manualDoc.documentId,
            version: 1,
          },
        }),
      ),
      'own_upload',
    );
    assert.equal(
      errorCode(
        await e.call(supervisor, 'POST', decisionPath, {
          ...manual,
          fact: {...fact(66000), periodEnd: '2026-10-16'},
        }),
      ),
      'wrong_period',
    );
    const manualReview = await okay<DecisionReply>(
      supervisor,
      'POST',
      decisionPath,
      manual,
    );
    assert.equal(
      (await okay<CaseReply>(reviewer, 'GET', `/api/cases/${caseId}`)).data.sq
        .earned,
      before.data.sq.earned,
    );
    assert.equal(
      (
        await e.call(supervisor, 'POST', `${path}/apply`, {
          reviewId: manualReview.id,
          caseVersion: sheet.caseVersion,
        })
      ).status,
      403,
    );
    const m = await okay<ApplyReply>(reviewer, 'POST', `${path}/apply`, {
      reviewId: manualReview.id,
      caseVersion: sheet.caseVersion,
    });
    assert.equal(
      (await okay<CaseReply>(reviewer, 'GET', `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      66000,
    );
    const doc = await okay<UploadReply>(reviewer, 'POST', uploadPath, original);
    const extractionRequest = {
      ...selector,
      documentId: doc.documentId,
      version: 1,
    };
    const duplicate = await okay<UploadReply>(reviewer, 'POST', uploadPath, {
      ...original,
      title: 'Ambiguous image',
      contentBase64: (
        await payImage([
          'Gross Pay: $240.00',
          'Pay Date: 10/16/2026',
          'Gross Pay: $250.00',
        ])
      ).toString('base64'),
    });
    const unclear = await okay<ExtractReply>(
      supervisor,
      'POST',
      `${path}/extract`,
      {
        ...extractionRequest,
        documentId: duplicate.documentId,
      },
    );
    assert.equal(unclear.status, 'unconfirmed');
    assert.equal(unclear.suggestion, undefined);
    const unscanned = await okay<UploadReply>(
      reviewer,
      'POST',
      uploadPath,
      original,
    );
    // A historical row has no receipt; only the isolated database owner can model that state.
    await e.db.query(
      `INSERT INTO case_document_versions (id,document_id,agency_id,version,file_name,media_type,size_bytes,content_hash,content,uploaded_by)
       SELECT $1,document_id,agency_id,2,file_name,media_type,size_bytes,content_hash,content,uploaded_by
       FROM case_document_versions WHERE document_id=$2 AND version=1`,
      [randomUUID(), unscanned.documentId],
    );
    const noReceipt = await okay<ExtractReply>(
      supervisor,
      'POST',
      `${path}/extract`,
      {
        ...extractionRequest,
        documentId: unscanned.documentId,
        version: 2,
      },
    );
    assert.equal(noReceipt.status, 'no_scan_receipt');
    const extracted = await okay<ExtractReply>(
      supervisor,
      'POST',
      `${path}/extract`,
      extractionRequest,
    );
    assert.equal(extracted.status, 'suggestion', JSON.stringify(extracted));
    assert.equal(extracted.suggestion.page, 1);
    assert.equal(extracted.suggestion.grossPayCents, 24000);
    assert.equal(
      (await okay<CaseReply>(reviewer, 'GET', `/api/cases/${caseId}`)).data.sq
        .earned,
      66000,
    );
    assert.equal(
      (
        await e.call(reviewer, 'POST', `${path}/apply`, {
          reviewId: extracted.extractionId,
          caseVersion: m.version,
        })
      ).status,
      409,
    );
    const source = {
      kind: 'document',
      documentId: doc.documentId,
      version: 1,
      page: 1,
      extractionId: extracted.extractionId,
    };
    const corrected = {
      ...manual,
      caseVersion: m.version,
      source,
      reason:
        'Corrected the payment from the inspected page and established the full month from verified payroll details.',
      fact: {
        ...fact(72000),
        payment: {
          paidOn: '2026-10-16',
          grossPayCents: 24200,
          unit: 'cents/payment',
        },
      },
    };
    const confirmed = await okay<DecisionReply>(
      supervisor,
      'POST',
      decisionPath,
      corrected,
    );
    assert.equal(
      (
        await e.call(reviewer, 'POST', `${path}/apply`, {
          reviewId: confirmed.id,
          caseVersion: sheet.caseVersion,
        })
      ).status,
      409,
    );
    const applied = await okay<ApplyReply>(reviewer, 'POST', `${path}/apply`, {
      reviewId: confirmed.id,
      caseVersion: m.version,
    });
    const after = await okay<CaseReply>(
      reviewer,
      'GET',
      `/api/cases/${caseId}`,
    );
    assert.equal(after.variance?.b.L[1], 72000);
    assert.equal(after.summary.disposition, before.summary.disposition);
    assert.equal(after.summary.stage, before.summary.stage);
    assert.equal(after.data.compReviewed, false);
    assert.equal(after.data.wageEvidenceReviewId, confirmed.id);
    const history = await okay<EvidenceSheet>(reviewer, 'GET', path);
    const recorded = history.reviews[0];
    assert.equal(recorded.source.kind, 'document');
    assert.equal(recorded.source.extraction?.suggestion.grossPayCents, 24000);
    assert.equal(recorded.fact?.payment?.grossPayCents, 24200);
    assert.equal(history.reviews[0].rule_version.digest, rule.digest);
    assert.equal(history.applications[0].case_version, applied.version);
    assert.equal(history.applications[0].calculation.result.b.L[1], 72000);
    assert.ok(
      history.applications[0].calculation.ruleVersions.some(
        (line: {id: string; digest: string}) =>
          line.id === 'snap.l1' && /^[a-f0-9]{64}$/.test(line.digest),
      ),
    );
    assert.ok(history.applications[0].calculation.proofs.length);
    const replacement = await okay<UploadReply>(reviewer, 'POST', uploadPath, {
      documentId: doc.documentId,
      mediaType: original.mediaType,
      fileName: 'corrected.png',
      contentBase64: original.contentBase64,
    });
    assert.equal(replacement.version, 2);
    assert.equal(
      errorCode(
        await e.call(supervisor, 'POST', decisionPath, {
          ...corrected,
          caseVersion: applied.version,
        }),
      ),
      'evidence_version_changed',
    );
    const stale = await okay<CaseReply>(
      reviewer,
      'GET',
      `/api/cases/${caseId}`,
    );
    assert.equal(stale.variance, null);
    assert.match(stale.calculationBlocked ?? '', /Re-verify/);
    assert.equal(
      errorCode(
        await e.call(reviewer, 'PATCH', `/api/cases/${caseId}`, {
          version: applied.version,
          patch: {compReviewed: true},
        }),
      ),
      'evidence_reverification_required',
    );
    const reverified = await okay<DecisionReply>(
      supervisor,
      'POST',
      decisionPath,
      {
        ...manual,
        caseVersion: applied.version,
        source: {kind: 'document', documentId: doc.documentId, version: 2},
        fact: fact(74000),
      },
    );
    await okay<ApplyReply>(reviewer, 'POST', `${path}/apply`, {
      reviewId: reverified.id,
      caseVersion: applied.version,
    });
    assert.equal(
      (await okay<CaseReply>(reviewer, 'GET', `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      74000,
    );
    const beforeConflict = await okay<CaseReply>(
      reviewer,
      'GET',
      `/api/cases/${caseId}`,
    );
    const conflict = await okay<DecisionReply>(
      supervisor,
      'POST',
      decisionPath,
      {
        ...manual,
        caseVersion: beforeConflict.summary.version,
        outcome: 'contradictory',
        fact: undefined,
        reason:
          'The replacement and employer record disagree on the pay date; more verification is needed.',
        source: {kind: 'document', documentId: doc.documentId, version: 2},
      },
    );
    assert.equal(
      errorCode(
        await e.call(reviewer, 'POST', `${path}/apply`, {
          reviewId: conflict.id,
          caseVersion: beforeConflict.summary.version,
        }),
      ),
      'evidence_reverification_required',
    );
    const unresolved = await okay<CaseReply>(
      reviewer,
      'GET',
      `/api/cases/${caseId}`,
    );
    assert.equal(unresolved.variance, null);
    assert.equal(unresolved.summary.disposition, before.summary.disposition);
    assert.equal(unresolved.summary.stage, before.summary.stage);
    assert.equal(unresolved.data.sq.earned, 74000);
    const audit = await e.db.query<{action: string; detail: string}>(
      'SELECT action,detail FROM audit_log WHERE resource_id=$1 AND action LIKE $2 ORDER BY seq',
      [caseId, 'case.evidence.%'],
    );
    assert.ok(
      audit.rows.some(
        r =>
          r.action === 'case.evidence.apply' && r.detail.includes(confirmed.id),
      ),
    );
    assert.equal(JSON.stringify(audit.rows).includes(corrected.reason), false);
    assert.doesNotMatch(
      JSON.stringify(audit.rows),
      /grossPayCents|amountCents/,
    );
    assert.equal((await e.audit.verify()).ok, true);
  },
);
