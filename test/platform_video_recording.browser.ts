// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records platform walkthroughs through the application using isolated example data.
 * @module platform_video_recording.browser
 * @remarks
 * Data handled: local account and case fixtures and recorded walkthroughs; no hosted data.
 * Access: developer-invoked browser recording through the application's actual sign-in and role checks.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cpSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium, type Page} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {installEligibilityExample} from './case_eligibility_fixture.js';
import {workCase} from './case_work_fixture.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {PAGES} from '../server/domain/page_registry.js';
import {ManualService} from '../server/domain/manual.js';
import {MailroomService} from '../server/domain/mailroom/service.js';
import {mailManifest} from './mailroom_fixture.js';

const out = 'generated-artifacts/platform-videos';
interface Chapter {
  at: number;
  title: string;
  detail: string;
}
interface Clip {
  id: string;
  title: string;
  role: string;
  source: string;
  chapters: Chapter[];
  errors: string[];
  duration: number;
}

test(
  'record current platform overview and workspace walkthroughs',
  {timeout: 1_800_000},
  async () => {
    for (const key of [
      'DATABASE_URL',
      'DATABASE_URL_DIRECT',
      'TEST_DATABASE_URL',
      'TEST_DATABASE_URL_DIRECT',
    ])
      assert.equal(process.env[key], undefined, `Recording refuses ${key}`);
    mkdirSync(out, {recursive: true});
    const e = await apiEnv(cfg => {
      cfg.auth.localSignIn = 'demo';
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
    });
    cpSync('generated-artifacts/browser-build', WEB_ROOT, {recursive: true});
    const scenario = await createCaseEligibilityScenario(e, {
      includeStaffReferences: true,
      caseCount: 8,
    });
    await installEligibilityExample(
      e.db,
      scenario.caseIds.map(id => ({id})),
    );
    const ownerEmail = 'recording.owner@example.test';
    const ownerId = await e.auth.createUser({
      email: ownerEmail,
      name: 'Demonstration Platform Owner',
      password: scenario.password,
      roles: [],
      mustChange: false,
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerEmail);
    const owner = await e.auth.principalOf(ownerId, 2, new Date());
    const mailroom = new MailroomService(e.db, e.cfg, e.audit, e.docSvc);
    await mailroom.configure(owner, {
      settings: {
        priority: 'Expedited desk',
        matching: 'Index desk',
        general: 'Receiving',
        escalation: 'On-duty supervisor',
        priorityMinutes: 60,
        matchingMinutes: 120,
      },
      revision: 0,
      reason: 'Explicitly configure the disposable recording mailroom.',
    });
    await mailroom.receive(owner, mailManifest('990002'));
    const reviewer = await e.auth.principalOf(
      scenario.ids.reviewerOne,
      2,
      new Date(),
    );
    const supervisor = await e.auth.principalOf(
      scenario.ids.supervisor,
      2,
      new Date(),
    );
    const caseId = scenario.caseIds[0];
    await e.svc.setLocalAgencyCode(reviewer, caseId, '012');
    await workCase(e.svc, reviewer, caseId, false);
    const manuals = new ManualService(e.db, e.cfg, e.audit);
    const profile = await manuals.saveProfile(owner, {
      name: 'Demonstration procedure headings',
      profile: {
        mode: 'heading',
        pattern: '^(?<section>\\d+(?:\\.\\d+)*)\\s+(?<title>.+)$',
      },
    });
    await manuals.loadBook(owner, {
      family: 'Demonstration review procedure',
      title: 'Example review procedure — not program policy',
      edition: 'Recording example',
      effectiveOn: '2026-01-01',
      profileId: profile.id,
      text: '100 Review the case record\nExample procedure only, not policy authority. Review the case record and its source documents before making a determination.\n110 Record the evidence\nDocument what was examined. Keep observed evidence distinct from a reviewer conclusion.\n120 Supervisory review\nSend completed work to a different authorized supervisor. Record the reason when returning work for clarification.\n',
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const selected = process.env.QCP_RECORDING_CLIPS?.split(',');
    const ownerJar = await e.signin(ownerEmail, scenario.password);
    const ownerSession = await e.call(ownerJar, 'GET', '/api/auth/me');
    assert.equal(ownerSession.status, 200);
    const session = ownerSession.json as {pages: {key: string}[]};
    const availablePages = new Set<string>(session.pages.map(page => page.key));
    const clips: Clip[] = selected
      ? (
          JSON.parse(readFileSync(join(out, 'recordings.json'), 'utf8')) as {
            clips: Clip[];
          }
        ).clips
      : [];
    const save = () =>
      writeFileSync(
        join(out, 'recordings.json'),
        JSON.stringify(
          {
            scope:
              'Actual built portal and real Fastify authorization in disposable storage. Workspace tours are not proof that every action was completed. Case handoff actions have explicit persisted-state checks.',
            transport:
              'In-process Fastify request transport; no production data, TLS or external integration claims.',
            clips,
          },
          null,
          2,
        ),
      );
    let clientIndex = 1;
    async function record(
      id: string,
      title: string,
      role: string,
      journey: (
        page: Page,
        chapter: (
          title: string,
          detail: string,
          hold?: number,
        ) => Promise<void>,
      ) => Promise<void>,
    ) {
      if (selected && !selected.includes(id)) return;
      const email =
        role === 'software_owner'
          ? ownerEmail
          : role === 'qc_reviewer'
            ? scenario.emails.reviewerOne
            : role === 'qc_supervisor'
              ? scenario.emails.supervisor
              : scenario.emails.director;
      const jar = await e.signin(email, scenario.password);
      const context = await browser.newContext({
        viewport: {width: 1440, height: 900},
        recordVideo: {dir: join(out, 'raw'), size: {width: 1440, height: 900}},
        reducedMotion: 'reduce',
      });
      await context.addInitScript(`(() => {
        const mountCursor = () => {
          if (document.getElementById('qcp-recording-cursor')) return;
          const style = document.createElement('style');
          style.textContent =
            '#qcp-recording-cursor{position:fixed;left:0;top:0;z-index:2147483647;width:30px;height:38px;pointer-events:none;opacity:.98;transform:translate3d(180px,170px,0);filter:drop-shadow(1px 2px 2px rgb(0 0 0 / 75%));transition:opacity 100ms linear}' +
            '#qcp-recording-cursor svg{width:100%;height:100%;overflow:visible}' +
            '#qcp-recording-cursor .qcp-arrow{fill:#fff;stroke:#111827;stroke-width:2.4;stroke-linejoin:round}' +
            '#qcp-recording-cursor .qcp-click{fill:rgb(255 213 79 / 30%);stroke:#ffd54f;stroke-width:2;opacity:0}' +
            '#qcp-recording-cursor.qcp-pressed .qcp-click{animation:qcp-click-ring 420ms ease-out}' +
            '@keyframes qcp-click-ring{from{opacity:.95;r:5px}to{opacity:0;r:19px}}';
          const cursor = document.createElement('div');
          cursor.id = 'qcp-recording-cursor';
          cursor.setAttribute('aria-hidden', 'true');
          cursor.innerHTML =
            '<svg viewBox="0 0 32 40" aria-hidden="true">' +
            '<circle class="qcp-click" cx="13" cy="14" r="5"></circle>' +
            '<path class="qcp-arrow" d="M3 2v29l8-7 6 12 6-3-6-12 11-1L3 2z"></path>' +
            '</svg>';
          (document.body ?? document.documentElement).append(style, cursor);
          document.addEventListener('mousemove', event => {
            cursor.style.transform = 'translate3d(' + event.clientX + 'px, ' + event.clientY + 'px, 0)';
          });
          document.addEventListener('mousedown', () => {
            cursor.classList.remove('qcp-pressed');
            void cursor.offsetWidth;
            cursor.classList.add('qcp-pressed');
          });
          document.addEventListener('mouseup', () => {
            window.setTimeout(
              () => cursor.classList.remove('qcp-pressed'),
              430,
            );
          });
        };
        if (document.documentElement) mountCursor();
        else
          document.addEventListener('DOMContentLoaded', mountCursor, {
            once: true,
          });
      })();`);
      await attachApplication(context, e.app, `192.0.2.${clientIndex++}`);
      const cut = jar.cookie!.indexOf('=');
      await context.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const page = await context.newPage();
      const started = Date.now();
      const clip: Clip = {
        id,
        title,
        role,
        source: await page.video()!.path(),
        chapters: [],
        errors: [],
        duration: 0,
      };
      const previousIndex = clips.findIndex(prior => prior.id === id);
      if (previousIndex >= 0) clips.splice(previousIndex, 1, clip);
      else clips.push(clip);
      page.on('pageerror', error => clip.errors.push(error.message));
      const chapter = async (heading: string, detail: string, hold = 6500) => {
        await page.waitForTimeout(800);
        clip.chapters.push({
          at: (Date.now() - started) / 1000,
          title: heading,
          detail,
        });
        await page.screenshot({
          path: join(out, `${id}-${clip.chapters.length}.jpg`),
          type: 'jpeg',
          quality: 80,
        });
        await page.waitForTimeout(hold);
      };
      try {
        await journey(page, chapter);
      } finally {
        clip.duration = (Date.now() - started) / 1000;
        await context.close();
        save();
      }
      assert.deepEqual(clip.errors, [], `${title}: browser errors`);
      console.log(`Recorded ${id}: ${Math.round(clip.duration)} seconds`);
    }
    async function humanClick(page: Page, target: ReturnType<Page['locator']>) {
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      assert.ok(box, 'The recording cursor target is visible.');
      const x = box.x + box.width * 0.46;
      const y = box.y + box.height * 0.56;
      await page.mouse.move(x, y, {steps: 24});
      await page.waitForTimeout(180);
      await page.mouse.down();
      await page.waitForTimeout(90);
      await page.mouse.up();
      await page.waitForTimeout(650);
    }
    const scrollMetrics = (page: Page) =>
      page.evaluate<number[]>(`(() => {
        const root = document.scrollingElement;
        return [
          root?.scrollTop ?? 0,
          ...Array.from(document.querySelectorAll('*'))
            .filter(element => element instanceof HTMLElement)
            .filter(
              element =>
                element.clientHeight > 0 &&
                element.scrollHeight > element.clientHeight + 24,
            )
            .map(element => element.scrollTop),
        ];
      })()`);
    const scrollPage = async (page: Page, distance: number) => {
      await page.mouse.move(1080, 760, {steps: 20});
      await page.waitForTimeout(180);
      const before = await scrollMetrics(page);
      await page.mouse.wheel(0, distance);
      await page.waitForTimeout(700);
      const after = await scrollMetrics(page);
      assert.ok(
        after.some(
          (value, index) => Math.abs(value - (before[index] ?? 0)) > 10,
        ),
        'A real mouse-wheel gesture scrolls the application content.',
      );
    };
    const visit = async (page: Page, route: string) => {
      const nav = page.getByRole('navigation', {name: 'Main', exact: true});
      if (!(await nav.count())) {
        await page.goto(BASE_URL);
        await nav.waitFor();
      }
      const match = /^case\/([^?]+)(?:\?tab=(.+))?$/.exec(route);
      if (match) {
        await visit(page, 'cases');
        const caseLink = page.locator(`a[href="#/case/${match[1]}"]`).first();
        await humanClick(page, caseLink);
        await page.getByRole('tab', {name: 'Overview', exact: true}).waitFor();
        const tab = match[2];
        if (tab === 'comp')
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Computation', exact: true}),
          );
        else if (tab === 'field')
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Field investigation', exact: true}),
          );
        return;
      }
      const key = route.replace(/^\/+|\/+$/g, '');
      const destination = PAGES.find(candidate => candidate.key === key);
      assert.ok(
        destination,
        `A registered page supplies the menu entry for "${key}".`,
      );
      // A collapsed group's links exist but are absent from the accessibility tree.
      // The route also stays stable when an unread/work-count badge changes its name.
      const link = nav.locator(`a[href="#/${destination.key}"]`).first();
      if (!(await link.isVisible())) {
        const disclosure = link
          .locator('xpath=ancestor::section[1]')
          .getByRole('button')
          .first();
        assert.equal(
          await disclosure.count(),
          1,
          `The hidden ${destination.label} link belongs to a menu group.`,
        );
        if ((await disclosure.getAttribute('aria-expanded')) !== 'true')
          await humanClick(page, disclosure);
      }
      await humanClick(page, link);
      await page.waitForTimeout(350);
    };
    try {
      await record(
        '01-overview',
        'QC Platform — overview',
        'software_owner',
        async (page, chapter) => {
          await visit(page, '');
          await chapter(
            'One connected staff workspace',
            'Demonstration records; the software-owner view is shown.',
            8500,
          );
          await visit(page, 'cases');
          await chapter(
            'Open casework from the side menu',
            'The pointer follows the menu selection into the real case list.',
          );
          await scrollPage(page, 540);
          await chapter(
            'Scroll through the case list',
            'A visible mouse-wheel movement reviews the remaining example cases.',
            4800,
          );
          await scrollPage(page, -540);
          await visit(page, `case/${caseId}?tab=comp`);
          await chapter(
            'Open a case and its calculation tab',
            'The case is selected from the list; the calculation tab is opened on screen.',
            8500,
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Narrative', exact: true}),
          );
          await chapter(
            'Explain the determination',
            'The reviewer records the reasoning before supervisory review.',
          );
          await visit(page, 'manual');
          await chapter(
            'Keep policy and sources close to the work',
            'The displayed procedure is an example, not an authoritative policy statement.',
            8500,
          );
          await visit(page, 'review');
          await chapter(
            'Separate review from clearance',
            'Supervisors receive submitted cases; an empty queue means no case is awaiting clearance yet.',
          );
          await visit(page, 'qc');
          await chapter(
            'See quality and performance together',
            'These are isolated example records, not agency performance statistics.',
          );
          await visit(page, 'ai-governance');
          await chapter(
            'Govern AI-assisted work',
            'Governance is distinct from a human eligibility decision.',
          );
          await visit(page, 'configuration');
          await chapter(
            'Configure the deployment for the agency',
            'The actual application is recorded; no alternate mockup is used.',
          );
          await visit(page, 'audit');
          await chapter(
            'Keep the activity record',
            'Recorded fixture activity demonstrates the audit view.',
            8500,
          );
        },
      );
      await record(
        '02-reviewer-submission',
        'Reviewer — document and submit a case',
        'qc_reviewer',
        async (page, chapter) => {
          await visit(page, `case/${caseId}?tab=comp`);
          await chapter(
            'Review the prepared case',
            'Example field investigation and calculations were prepared before recording.',
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Narrative', exact: true}),
          );
          await chapter(
            'Document the review',
            'Record a clear explanation of the evidence and determination.',
          );
          const narrative =
            'Demonstration review: the household record and source evidence were examined independently. Verified circumstances and the budget calculation were reconciled before this example case was submitted for supervisory review.';
          await page
            .getByRole('textbox', {name: 'Case narrative', exact: true})
            .fill(narrative);
          await page
            .getByRole('textbox', {name: 'Worksheet narrative', exact: true})
            .focus();
          await page.waitForTimeout(1200);
          assert.equal(
            (await e.svc.get(reviewer, caseId)).data.narrE,
            narrative,
          );
          await chapter(
            'Save the reasoning with the case',
            'The browser edit has persisted in the case record.',
          );
          const response = page.waitForResponse(
            r =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === `/api/cases/${caseId}/advance`,
          );
          await humanClick(page, page.getByRole('button', {name: /^Send to /}));
          assert.equal((await response).status(), 200);
          assert.equal(
            (await e.svc.get(reviewer, caseId)).summary.stageName,
            'Supervisory review',
          );
          await chapter(
            'Send the case for supervisory review',
            'The saved stage is now Supervisory review; clearance has not yet occurred.',
            8500,
          );
        },
      );
      await record(
        '03-supervisory-clearance',
        'Supervisor — inspect and clear the review',
        'qc_supervisor',
        async (page, chapter) => {
          await visit(page, 'review');
          await chapter(
            'Open the supervisory queue',
            'This case was submitted by a different reviewer.',
          );
          await humanClick(
            page,
            page
              .getByRole('button', {name: 'Review case', exact: true})
              .first(),
          );
          await chapter(
            'Inspect the submitted work',
            'The supervisor can return the case with a reason or clear it.',
          );
          const response = page.waitForResponse(
            r =>
              r.request().method() === 'POST' &&
              new URL(r.url()).pathname === `/api/cases/${caseId}/clearance`,
          );
          await humanClick(
            page,
            page.getByRole('button', {name: 'Clear the case', exact: true}),
          );
          assert.equal((await response).status(), 200);
          const frozen = (
            await e.db.query<{frozen_by: string}>(
              'SELECT frozen_by FROM case_results WHERE case_id=$1',
              [caseId],
            )
          ).rows;
          assert.equal(frozen[0]?.frozen_by, supervisor.id);
          await chapter(
            'Freeze the cleared result',
            'The cleared result is saved under this supervisor, not the reviewer.',
            8500,
          );
        },
      );
      const groups = [
        {
          id: '04-casework',
          title: 'Casework and client-support workspaces',
          keys: [
            'cases',
            'board',
            'pre-approval',
            'letters',
            'hearings',
            'language-access',
            'calls',
            'mailroom',
            'disputes',
          ],
        },
        {
          id: '05-policy',
          title: 'Policy, guidance and training workspaces',
          keys: ['manual', 'rules', 'training', 'how-it-works'],
        },
        {
          id: '06-quality',
          title: 'Quality assurance and follow-up workspaces',
          keys: [
            'qa-reviews',
            'qa-follow-up',
            'document-checks',
            'qa-audits',
            'assurance',
            'qa-flagged',
            'corrective-actions',
          ],
        },
        {
          id: '07-performance',
          title: 'Performance and reporting workspaces',
          keys: [
            'qc',
            'timeliness',
            'payment-error-rate',
            'results',
            'my-findings',
            'reports',
            'unit-workload',
            'transmittal',
          ],
        },
        {
          id: '08-administration',
          title: 'Agency administration and security workspaces',
          keys: [
            'configuration',
            'accounts',
            'staff',
            'audit',
            'access',
            'security-notices',
            'access-reviews',
            'emergency',
            'ops',
            'account',
          ],
        },
        {
          id: '09-integrations-ai',
          title: 'Eligibility connections and AI governance workspaces',
          keys: [
            'eligibility-system',
            'second-look',
            'ai-governance',
            'alerts',
            'notifications',
          ],
        },
      ];
      for (const group of groups) {
        await record(
          group.id,
          group.title,
          'software_owner',
          async (page, chapter) => {
            for (const key of group.keys) {
              if (!availablePages.has(key)) continue;
              await visit(page, key);
              const label = PAGES.find(p => p.key === key)?.label;
              assert.ok(label, `Registered page ${key}`);
              await chapter(
                label,
                'Workspace tour • software-owner access • example data only',
                7000,
              );
            }
          },
        );
      }
      await record(
        '10-reviewer-work-queue',
        'Reviewer — work queue and case evidence',
        'qc_reviewer',
        async (page, chapter) => {
          await visit(page, 'my-tasks');
          await chapter(
            'Start with assigned work',
            'This is a QC reviewer session, not the owner account.',
          );
          await visit(page, `case/${scenario.caseIds[2]}?tab=field`);
          await page
            .getByRole('tab', {name: 'Field investigation', exact: true})
            .scrollIntoViewIfNeeded();
          await chapter(
            'Inspect the investigation record',
            'The example case is assigned to this reviewer.',
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Computation', exact: true}),
          );
          await page
            .getByRole('tab', {name: 'Computation', exact: true})
            .scrollIntoViewIfNeeded();
          await page.mouse.wheel(0, 350);
          await chapter(
            'Compare the budget figures',
            'The agency budget and independent QC figures are shown separately.',
            8500,
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Documents and income', exact: true}),
          );
          await chapter(
            'Keep evidence with the case',
            'Requested evidence is not represented as a document already received.',
          );
        },
      );
      await record(
        '11-policy-reader',
        'Policy manual — open and read a source',
        'software_owner',
        async (page, chapter) => {
          await visit(page, 'manual');
          await chapter(
            'Open the policy workspace',
            'The manual and assistant share the same workspace.',
          );
          await humanClick(
            page,
            page.getByRole('button', {name: 'Open policy reader', exact: true}),
          );
          await chapter(
            'Read a source alongside the work',
            'The loaded review procedure is clearly marked as an example, not program policy.',
            8500,
          );
        },
      );
      const covered = new Set(groups.flatMap(g => g.keys));
      const integratedFeatures = availablePages.has('chat') ? ['chat'] : [];
      for (const key of integratedFeatures) covered.add(key);
      covered.add('');
      covered.add('case');
      covered.add('my-tasks');
      covered.add('review');
      const missing = PAGES.filter(p => !covered.has(p.key)).map(p => p.key);
      writeFileSync(
        join(out, 'coverage.json'),
        JSON.stringify(
          {
            screenTours: [...covered].filter(
              key => key !== 'chat' && availablePages.has(key),
            ),
            integratedFeatures,
            disabledInRecordingDeployment: [...covered].filter(
              key => !availablePages.has(key),
            ),
            notRecorded: missing,
            completedBrowserActions: [
              'reviewer narrative persisted',
              'reviewer submission persisted',
              'different supervisor clearance persisted',
            ],
            notClaimed: [
              'all role permissions verified',
              'all workflows completed',
              'live LLM answer',
              'external filing transmission',
              'production deployment',
            ],
            roles: Object.entries(e.cfg.roles).map(([id, role]) => ({
              id,
              kind: role.kind,
            })),
          },
          null,
          2,
        ),
      );
    } finally {
      save();
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
