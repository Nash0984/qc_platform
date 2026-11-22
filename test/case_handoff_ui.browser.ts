// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises browser narrative saving, reviewer submission and supervisory return/clearance with database assertions.
 * @module case_handoff_ui.browser
 * @remarks Data handled: isolated synthetic case records, account sessions and audit results only.
 * Access: normal password/passkey fixture sign-in; different reviewer and supervisor identities, with real permission and workflow gates.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {z} from 'zod';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {workCase} from './case_work_fixture.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';

test(
  'reviewer saves and submits, supervisor returns, reviewer resubmits and supervisor freezes the result',
  {timeout: 120_000},
  async () => {
    assert.ok(
      [
        'DATABASE_URL',
        'DATABASE_URL_DIRECT',
        'TEST_DATABASE_URL',
        'TEST_DATABASE_URL_DIRECT',
      ].every(key => !process.env[key]),
    );
    const e = await apiEnv();
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const steps: string[] = [];
    let complete = false;
    try {
      const reviewerEmail = 'reviewer1@demo.example';
      const supervisorEmail = 'supervisor@demo.example';
      const reviewerJar = await e.signin(reviewerEmail);
      const supervisorJar = await e.signin(supervisorEmail);
      const reviewer = await e.auth.principalOf(
        e.seeded.ids[reviewerEmail],
        2,
        new Date(),
      );
      const supervisor = await e.auth.principalOf(
        e.seeded.ids[supervisorEmail],
        2,
        new Date(),
      );
      assert.notEqual(reviewer.id, supervisor.id);
      const fixture = (
        await e.db.query<{id: string}>(
          "SELECT id FROM cases WHERE reviewer_id=$1 AND case_type='Active' AND stage=0 LIMIT 1",
          [reviewer.id],
        )
      ).rows[0];
      assert.ok(fixture);
      // Field investigation and calculation gates are fixture setup, NOT claimed as browser-exercised actions.
      await workCase(e.svc, reviewer, fixture.id, false);
      const contexts = [];
      for (const jar of [reviewerJar, supervisorJar]) {
        const context = await browser.newContext();
        await attachApplication(context, e.app);
        const cut = jar.cookie!.indexOf('=');
        await context.addCookies([
          {
            name: jar.cookie!.slice(0, cut),
            value: jar.cookie!.slice(cut + 1),
            url: BASE_URL,
          },
        ]);
        contexts.push(context);
      }
      const [reviewerPage, supervisorPage] = await Promise.all(
        contexts.map(c => c.newPage()),
      );
      const errors: string[] = [];
      for (const page of [reviewerPage, supervisorPage])
        page.on('pageerror', error => errors.push(error.message));
      await reviewerPage.goto(`${BASE_URL}/#/case/${fixture.id}?tab=narr`);
      const narrative =
        'Synthetic browser verification: the reviewer examined all source evidence and independently verified household circumstances, documented the calculation and reconciled every discrepancy before submitting this case for supervisory review.';
      await reviewerPage
        .getByRole('textbox', {name: 'Case narrative', exact: true})
        .fill(narrative);
      const saving = reviewerPage.waitForResponse(
        r =>
          r.request().method() === 'PATCH' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}`,
      );
      await reviewerPage
        .getByRole('textbox', {name: 'Worksheet narrative', exact: true})
        .focus();
      assert.equal((await saving).status(), 200);
      assert.equal(
        (await e.svc.get(reviewer, fixture.id)).data.narrE,
        narrative,
      );
      steps.push(
        'Browser narrative edit triggered PATCH and persisted the exact text.',
      );
      await reviewerPage.reload();
      assert.equal(
        await reviewerPage
          .getByRole('textbox', {name: 'Case narrative', exact: true})
          .inputValue(),
        narrative,
      );
      const submitting = reviewerPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}/advance`,
      );
      await reviewerPage.getByRole('button', {name: /^Send to /}).click();
      assert.equal((await submitting).status(), 200);
      assert.equal(
        (await e.svc.get(reviewer, fixture.id)).summary.stageName,
        'Supervisory review',
      );
      steps.push(
        'Reviewer submitted through browser; persisted stage became Supervisory review.',
      );
      await supervisorPage.setViewportSize({width: 402, height: 874});
      await supervisorPage.goto(`${BASE_URL}/#/review`);
      const reviewCase = supervisorPage.getByRole('button', {
        name: 'Review case',
        exact: true,
      });
      await reviewCase.click();
      await supervisorPage
        .getByRole('button', {name: 'Back to supervisory review', exact: true})
        .click();
      await reviewCase.click();
      await supervisorPage.setViewportSize({width: 1100, height: 860});
      const reason =
        'Synthetic supervisor return: clarify the recorded evidence source.';
      await supervisorPage
        .getByLabel('Comment (required if returning)', {exact: true})
        .fill(reason);
      const returning = supervisorPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}/clearance`,
      );
      await supervisorPage
        .getByRole('button', {name: 'Return to reviewer', exact: true})
        .click();
      assert.equal((await returning).status(), 200);
      const returned = await e.svc.get(reviewer, fixture.id);
      assert.equal(returned.summary.stageName, 'Determination');
      assert.equal(returned.data.returnComment, reason);
      steps.push(
        'Different supervisor returned the case; Determination stage and exact return comment persisted.',
      );
      await reviewerPage.goto(
        `${BASE_URL}/?handoff=returned#/case/${fixture.id}`,
      );
      const determination = reviewerPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}/advance`,
      );
      await reviewerPage
        .getByRole('button', {name: 'Complete determination', exact: true})
        .click();
      assert.equal((await determination).status(), 200);
      const resubmit = reviewerPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}/advance`,
      );
      await reviewerPage.getByRole('button', {name: /^Send to /}).click();
      assert.equal((await resubmit).status(), 200);
      steps.push(
        'Reviewer completed determination and resubmitted through the browser.',
      );
      await supervisorPage.goto(
        `${BASE_URL}/?handoff=resubmitted#/case/${fixture.id}`,
      );
      const clearance = supervisorPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === `/api/cases/${fixture.id}/clearance`,
      );
      await supervisorPage
        .getByRole('button', {name: 'Clear the case', exact: true})
        .click();
      assert.equal((await clearance).status(), 200);
      const frozen = (
        await e.db.query<{
          frozen_by: string;
          input_hash: string;
          rule_set_hash: string;
        }>(
          'SELECT frozen_by,input_hash,rule_set_hash FROM case_results WHERE case_id=$1',
          [fixture.id],
        )
      ).rows;
      assert.equal(frozen.length, 1);
      assert.equal(frozen[0].frozen_by, supervisor.id);
      assert.ok(frozen[0].input_hash && frozen[0].rule_set_hash);
      steps.push(
        'Supervisor cleared through browser; frozen result, source-input hash and rule-set hash persisted.',
      );
      const audit = (
        await e.db.query<{n: number}>(
          "SELECT count(*)::int AS n FROM audit_log WHERE resource_id=$1 AND action='case.clearance'",
          [fixture.id],
        )
      ).rows[0].n;
      assert.ok(audit >= 2);
      steps.push('Both supervisory decisions left audit records.');
      const directorJar = await e.signin('director@demo.example');
      const directorContext = await browser.newContext();
      await attachApplication(directorContext, e.app);
      const cut = directorJar.cookie!.indexOf('=');
      await directorContext.addCookies([
        {
          name: directorJar.cookie!.slice(0, cut),
          value: directorJar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const directorPage = await directorContext.newPage();
      directorPage.on('pageerror', error => errors.push(error.message));
      await directorPage.goto(`${BASE_URL}/#/transmittal`);
      const fiscalYear = directorPage.getByLabel('Fiscal year', {exact: true});
      const makeFile = directorPage.getByRole('button', {
        name: 'Make an upload file from cleared cases',
        exact: true,
      });
      await fiscalYear.selectOption('2026');
      await directorPage
        .getByLabel('Case type', {exact: true})
        .selectOption('Negative');
      await makeFile.click();
      await directorPage
        .getByRole('alert')
        .filter({hasText: 'No cleared negative cases for fiscal year 2026.'})
        .waitFor();
      await directorPage
        .getByLabel('Case type', {exact: true})
        .selectOption('Active');
      // The open page has already loaded the empty list. Another request
      // drafts the file before this director submits from that stale view.
      const winner = await e.call(directorJar, 'POST', '/api/transmittals', {
        fiscalYear: 2026,
        caseType: 'Active',
      });
      assert.equal(winner.status, 200, JSON.stringify(winner.json));
      const {id: winnerId} = z.object({id: z.uuid()}).parse(winner.json);
      assert.equal(
        await directorPage.getByRole('button', {name: 'View file'}).count(),
        0,
      );
      await makeFile.click();
      await directorPage
        .getByRole('status')
        .filter({hasText: 'The list was refreshed.'})
        .waitFor();
      await directorPage
        .getByText('This file already includes reviews from your selection.')
        .waitFor();
      const openingWinner = directorPage.waitForResponse(
        r =>
          r.request().method() === 'GET' &&
          new URL(r.url()).pathname === `/api/transmittals/${winnerId}`,
      );
      await directorPage
        .getByRole('button', {name: 'View file', exact: true})
        .click();
      assert.equal((await openingWinner).status(), 200);
      await directorPage.getByRole('dialog').waitFor();
      assert.ok(
        (await directorPage.getByRole('dialog').innerText()).length > 100,
      );
      await directorPage.keyboard.press('Escape');
      const approving = directorPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          /\/api\/transmittals\/[^/]+\/approve$/.test(
            new URL(r.url()).pathname,
          ),
      );
      await directorPage
        .getByRole('button', {name: /Approve.*file/})
        .first()
        .click();
      assert.equal((await approving).status(), 200);
      const beforeRecording = (
        await e.db.query<{transmitted_at: string | null}>(
          'SELECT transmitted_at FROM cases WHERE id=$1',
          [fixture.id],
        )
      ).rows[0];
      assert.equal(beforeRecording.transmitted_at, null);
      await directorPage
        .getByRole('button', {name: 'Record as sent', exact: true})
        .click();
      const recording = directorPage.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          /\/api\/transmittals\/[^/]+\/record-sent$/.test(
            new URL(r.url()).pathname,
          ),
      );
      await directorPage
        .getByRole('button', {name: 'Confirm it was sent', exact: true})
        .click();
      assert.equal((await recording).status(), 200);
      const released = (
        await e.db.query<{transmitted_at: string | null}>(
          'SELECT transmitted_at FROM cases WHERE id=$1',
          [fixture.id],
        )
      ).rows[0];
      assert.ok(released.transmitted_at);
      steps.push(
        'Approval left the case cleared; recording a synthetic staff confirmation separately set the transmission timestamp. No external upload was made.',
      );
      assert.deepEqual(errors, []);
      for (const context of contexts) await context.close();
      await directorContext.close();
      complete = true;
    } finally {
      mkdirSync('generated-artifacts/reports/verification', {recursive: true});
      writeFileSync(
        'generated-artifacts/reports/verification/case-handoff-browser.json',
        JSON.stringify(
          {
            fixtureSetup:
              'Field investigation and calculations prepared by existing service fixture, not through browser.',
            steps,
            complete,
          },
          null,
          2,
        ),
      );
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
