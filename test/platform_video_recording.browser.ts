// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records platform walkthroughs through the application using isolated example data. Each walkthrough starts on the sign-in screen and signs in with a password and a passkey held by a Chrome DevTools Protocol virtual authenticator.
 * @module platform_video_recording.browser
 * @see https://chromedevtools.github.io/devtools-protocol/tot/WebAuthn/
 * @remarks
 * Data handled: local account and case fixtures, test passkeys held in the browser only, and recorded walkthroughs; no hosted data.
 * Access: developer-invoked browser recording through the application's actual sign-in and role checks.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import {join} from 'node:path';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Page,
} from 'playwright-core';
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
  /** Second the caption leaves the screen; without it, the caption stays until the next one starts. */
  until?: number;
}
interface Clip {
  id: string;
  title: string;
  role: string;
  source: string;
  chapters: Chapter[];
  errors: string[];
  duration: number;
  /** Seconds of video before the sign-in screen first shows; the export cuts them. */
  lead: number;
  /** The commit the portal was recorded from, so the freshness check can tell when the clip is out of date. */
  recordedFrom: string;
}
/** One passkey as the Chrome DevTools Protocol WebAuthn domain reads and writes it. */
interface Credential {
  credentialId: string;
  isResidentCredential: boolean;
  rpId?: string;
  privateKey: string;
  userHandle?: string;
  signCount: number;
}
/** Milliseconds in a second, to turn a hold into the seconds a caption lasts. */
const MS_PER_SECOND = 1000;
/** How long each caption stays on screen, in milliseconds. */
const HOLD = 4000;
/** Wait for the screen to settle after a click before the caption's screen is held. */
const SETTLE = 600;
/** A model server that speaks the OpenAI chat API and the model to ask. With both set, the recording turns the policy chat on and adds the chat clip; with neither, the chat stays off and the clip is skipped. */
const CHAT_BASE_URL = process.env.QCP_RECORDING_CHAT_BASE_URL;
const CHAT_MODEL = process.env.QCP_RECORDING_CHAT_MODEL;
const LIVE_CHAT = Boolean(CHAT_BASE_URL && CHAT_MODEL);
/** Plain-language caption for each workspace page the tours open, by page key. */
const PAGE_DETAILS: Record<string, string> = {
  cases: 'Find a review, check its due date and open the case.',
  board: 'Every open case by stage. Move a case when its work is done.',
  'pre-approval':
    'Cases where one part, such as wages or shelter costs, may need a check before approval.',
  letters:
    'Letters to households in the sample. A supervisor approves each template.',
  hearings:
    'A household can ask for a hearing when it disagrees with a change.',
  'language-access':
    'Required wording for each language, and help with interpreters.',
  calls: 'Calls from households, logged with each case.',
  mailroom: 'Receive scans, sort them by urgency and pass case evidence on.',
  disputes:
    'Disagreements with the Regional Office about a quality control finding.',
  manual: 'Read policy, ask questions and see the rules quality control uses.',
  rules:
    'Every rule the review uses, its source and how far it has been checked.',
  training: 'Lessons on reviewing cases correctly.',
  'how-it-works': 'Who decides what, and the public rule behind each duty.',
  'qa-reviews':
    'Quality assurance (QA) checks of cases outside the quality control sample.',
  'qa-follow-up':
    'Errors that quality assurance found, who must fix them and how often.',
  'document-checks':
    'Measure document checks and set income verification rules.',
  'qa-audits':
    'A second check of finished quality control reviews, with a score.',
  assurance: 'Rule sources and recorded evidence, without case records.',
  'qa-flagged':
    'Cases likely to have an error, listed before quality control reviews them.',
  'corrective-actions':
    'Plans that come from final results. They cannot change a finding.',
  qc: 'Quality control (QC) progress, near deadlines and where errors occur.',
  timeliness: 'Each case is due 115 days after its sample month ends.',
  'payment-error-rate': 'The jurisdiction’s own error rate from its QC sample.',
  results: 'Results appear here after the first review is cleared.',
  'my-findings': 'QC findings across this agency.',
  reports: 'Reviewer work for the dates you choose.',
  'unit-workload':
    'Workload only, so no one is rewarded for finding fewer errors.',
  transmittal:
    'Builds the file of cleared cases sent to the federal QC system.',
  configuration: 'The choices an agency makes before go-live.',
  accounts:
    'Administrators manage accounts and roles, with no access to cases.',
  staff: 'Reviewer grades, workload and who can use the system.',
  audit: 'Staff can add entries but never change or delete them.',
  access: 'What each role may do, and who signed off each change.',
  'security-notices': 'Account changes and unusual use of admin accounts.',
  'access-reviews': 'Check that each account still needs its access.',
  emergency: 'For when normal sign-in fails. The log records every use.',
  ops: 'Checks measured against the agency’s own targets.',
  account: 'Owner access, roles and security keys for this account.',
  'eligibility-system':
    'How QC Platform reads each jurisdiction’s eligibility data.',
  'second-look':
    'Rules flag sampled cases for a person to look at again, beside a random comparison group.',
  'ai-governance':
    'A working record of each AI use, its evidence, open questions and human decisions.',
  alerts: 'Reminders from the alert rules the agency sets up.',
  notifications: 'Deadlines and decisions on your own cases.',
};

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
      // The public demonstration offers practice accounts; the sign-in screen shows that link.
      cfg.auth.practiceRegistration = true;
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
      if (CHAT_BASE_URL && CHAT_MODEL) {
        cfg.policyChat = {
          enabled: true,
          provider: 'openai-compatible',
          baseUrl: CHAT_BASE_URL,
          model: CHAT_MODEL,
          maxPassages: cfg.policyChat?.maxPassages ?? 6,
        };
        cfg.outboundHosts = [...cfg.outboundHosts, new URL(CHAT_BASE_URL).host];
      }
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
    // Everything that opens a browser, the app or the database is inside try, so a failure closes them and the test ends.
    let browser: Browser | undefined;
    try {
      const launched = (browser = await chromium.launch(pdfBrowserOptions()));
      const selected = process.env.QCP_RECORDING_CLIPS?.split(',');
      const manifest = join(out, 'recordings.json');
      // Re-recording some clips keeps the others already in the manifest; with no manifest yet, it starts one.
      const clips: Clip[] =
        selected && existsSync(manifest)
          ? (JSON.parse(readFileSync(manifest, 'utf8')) as {clips: Clip[]})
              .clips
          : [];
      const save = () =>
        writeFileSync(
          manifest,
          JSON.stringify(
            {
              scope:
                'Actual built portal and real Fastify authorization in disposable storage. Every clip starts at the sign-in screen and signs in with a password and a passkey. Workspace tours are not proof that every action was completed. Case handoff actions have explicit persisted-state checks.',
              transport:
                'In-process Fastify request transport; no production data, TLS or external integration claims.',
              clips,
            },
            null,
            2,
          ),
        );
      let clientIndex = 1;
      const emailFor = (role: string) =>
        role === 'software_owner'
          ? ownerEmail
          : role === 'qc_reviewer'
            ? scenario.emails.reviewerOne
            : role === 'qc_supervisor'
              ? scenario.emails.supervisor
              : scenario.emails.director;
      /** Gives the page a virtual passkey authenticator, the way existing UI tests sign in. */
      const authenticator = async (context: BrowserContext, page: Page) => {
        const cdp = await context.newCDPSession(page);
        await cdp.send('WebAuthn.enable');
        const {authenticatorId} = await cdp.send(
          'WebAuthn.addVirtualAuthenticator',
          {
            options: {
              protocol: 'ctap2',
              transport: 'internal',
              hasResidentKey: true,
              hasUserVerification: true,
              isUserVerified: true,
              automaticPresenceSimulation: true,
            },
          },
        );
        return {cdp, authenticatorId};
      };
      /** Each person's passkey, registered once off camera and carried into every recording of that person. */
      const passkeys = new Map<string, Credential[]>();
      const keyButton = (page: Page) =>
        page.getByRole('button', {
          name: /^Use a (passkey or security key|security key or passkey)$/,
        });
      const registerPasskey = async (email: string) => {
        const context = await launched.newContext({
          viewport: {width: 1440, height: 900},
        });
        await attachApplication(context, e.app, `192.0.2.${clientIndex++}`);
        const page = await context.newPage();
        const {cdp, authenticatorId} = await authenticator(context, page);
        await page.goto(BASE_URL);
        await page.getByLabel('Email', {exact: true}).fill(email);
        await page
          .getByLabel('Password', {exact: true})
          .fill(scenario.password);
        await page.getByRole('button', {name: 'Sign in', exact: true}).click();
        await page
          .getByRole('button', {
            name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
          })
          .click();
        await page.waitForFunction(async () => {
          const response = await fetch('/api/auth/me');
          const session = (await response.json()) as {stage?: string};
          return response.ok && session.stage === 'full';
        });
        const session = await page.evaluate(async () => {
          const response = await fetch('/api/auth/me');
          return (await response.json()) as {pages: {key: string}[]};
        });
        const {credentials} = await cdp.send('WebAuthn.getCredentials', {
          authenticatorId,
        });
        assert.ok(
          credentials.length > 0,
          `A passkey was registered for ${email}`,
        );
        passkeys.set(email, credentials);
        await context.close();
        return new Set<string>(session.pages.map(entry => entry.key));
      };
      const availablePages = await registerPasskey(ownerEmail);
      await registerPasskey(scenario.emails.reviewerOne);
      await registerPasskey(scenario.emails.supervisor);
      async function record(
        id: string,
        title: string,
        role: string,
        opening: {title: string; detail: string},
        journey: (
          page: Page,
          chapter: (
            title: string,
            detail: string,
            hold?: number,
            action?: () => Promise<void>,
          ) => Promise<void>,
        ) => Promise<void>,
      ) {
        if (selected && !selected.includes(id)) return;
        const email = emailFor(role);
        const context = await launched.newContext({
          viewport: {width: 1440, height: 900},
          recordVideo: {
            dir: join(out, 'raw'),
            size: {width: 1440, height: 900},
          },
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
        const page = await context.newPage();
        const opened = Date.now();
        const {cdp, authenticatorId} = await authenticator(context, page);
        for (const credential of passkeys.get(email) ?? [])
          await cdp.send('WebAuthn.addCredential', {
            authenticatorId,
            credential,
          });
        await page.goto(BASE_URL);
        const emailBox = page.getByLabel('Email', {exact: true});
        await emailBox.waitFor();
        // Let the sign-in screen paint before the clip starts, so the video has no blank first frame.
        await page.waitForTimeout(300);
        const started = Date.now();
        const clip: Clip = {
          id,
          title,
          role,
          source: await page.video()!.path(),
          chapters: [],
          errors: [],
          duration: 0,
          lead: (started - opened) / 1000,
          recordedFrom: execFileSync('git', ['rev-parse', 'HEAD'])
            .toString()
            .trim(),
        };
        const previousIndex = clips.findIndex(prior => prior.id === id);
        if (previousIndex >= 0) clips.splice(previousIndex, 1, clip);
        else clips.push(clip);
        page.on('pageerror', error => clip.errors.push(error.message));
        const poster = () =>
          page.screenshot({
            path: join(out, `${id}-${clip.chapters.length}.jpg`),
            type: 'jpeg',
            quality: 80,
          });
        // A caption shows when its screen has settled and stays for `hold`. An `action`, such as scrolling or typing,
        // runs while the caption shows, and a caption longer than `hold` stays until the action ends. No caption covers a click.
        const chapter = async (
          heading: string,
          detail: string,
          hold = HOLD,
          action?: () => Promise<void>,
        ) => {
          await page.waitForTimeout(SETTLE);
          const at = (Date.now() - started) / MS_PER_SECOND;
          const entry: Chapter = {
            at,
            until: at + hold / MS_PER_SECOND,
            title: heading,
            detail,
          };
          clip.chapters.push(entry);
          await poster();
          if (action) {
            await action();
            entry.until = Math.max(
              entry.until ?? 0,
              (Date.now() - started) / MS_PER_SECOND,
            );
          }
          const remaining =
            started + (entry.until ?? 0) * MS_PER_SECOND - Date.now();
          if (remaining > 0) await page.waitForTimeout(remaining);
        };
        try {
          await humanClick(page, emailBox);
          await page.keyboard.type(email, {delay: 35});
          await humanClick(page, page.getByLabel('Password', {exact: true}));
          await page.keyboard.type(scenario.password, {delay: 35});
          await humanClick(
            page,
            page.getByRole('button', {name: 'Sign in', exact: true}),
          );
          await keyButton(page).waitFor();
          await page.waitForTimeout(1200);
          await humanClick(page, keyButton(page));
          await page
            .getByRole('navigation', {name: 'Main', exact: true})
            .waitFor();
          // The sign-in caption runs from the first frame until the signed-in screen appears, so it never sits over the home page.
          clip.chapters.push({
            at: 0,
            until: (Date.now() - started) / MS_PER_SECOND,
            title: opening.title,
            detail: opening.detail,
          });
          await poster();
          await journey(page, chapter);
          // The passkey's signature count rises with each use; carry the new count into the next recording.
          const {credentials} = await cdp.send('WebAuthn.getCredentials', {
            authenticatorId,
          });
          passkeys.set(email, credentials);
        } finally {
          clip.duration = (Date.now() - started) / 1000;
          await context.close();
          save();
        }
        assert.deepEqual(clip.errors, [], `${title}: browser errors`);
        console.log(`Recorded ${id}: ${Math.round(clip.duration)} seconds`);
      }
      async function humanClick(
        page: Page,
        target: ReturnType<Page['locator']>,
      ) {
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
          await page
            .getByRole('tab', {name: 'Overview', exact: true})
            .waitFor();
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
      await record(
        '01-overview',
        'QC Platform overview',
        'software_owner',
        {
          title: 'Sign in',
          detail:
            'A password, then a passkey. Visitors can make a practice account instead.',
        },
        async (page, chapter) => {
          await chapter(
            'One workspace for SNAP quality control',
            'Fictional cases in a test copy, seen as the software owner.',
          );
          await visit(page, 'cases');
          await chapter('Open the case list', 'Casework is in the side menu.');
          await chapter(
            'Scroll through the cases',
            'Each case shows its stage, its reviewer and the days left.',
            HOLD,
            async () => {
              await scrollPage(page, 540);
              await scrollPage(page, -540);
            },
          );
          await chapter(
            'Open a case',
            'Each case shows its review steps and its eligibility calculation.',
            HOLD,
            async () => {
              await visit(page, `case/${caseId}?tab=comp`);
            },
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Narrative', exact: true}),
          );
          await chapter(
            'Read the case narrative',
            'Only the assigned reviewer can change it.',
          );
          await visit(page, 'manual');
          await chapter(
            'Keep policy close to the work',
            'Answers cite policy. A person makes every eligibility decision.',
          );
          await visit(page, 'review');
          await chapter(
            'Clear cases in a separate step',
            'A supervisor clears each case. None is waiting yet.',
          );
          await visit(page, 'qc');
          await chapter(
            'See quality and performance together',
            'Review progress, near deadlines and where errors occur.',
          );
          await visit(page, 'ai-governance');
          await chapter(
            'Govern the use of AI',
            'A working record of each AI use, its evidence and the human decisions.',
          );
          await visit(page, 'configuration');
          await chapter(
            'Set up the platform for an agency',
            'The choices an agency makes before go-live.',
          );
          await visit(page, 'audit');
          await chapter(
            'Keep the activity record',
            'Each entry links to the one before it, so any change would show.',
            5000,
          );
        },
      );
      await record(
        '02-reviewer-submission',
        'Reviewer: document and submit a case',
        'qc_reviewer',
        {
          title: 'Sign in as a reviewer',
          detail: 'A quality control reviewer sees only their own cases.',
        },
        async (page, chapter) => {
          await chapter(
            'Start from the home page',
            'The next step and the open cases are listed here.',
          );
          await chapter(
            'Open an assigned case',
            'The case opens from the case list, on its calculation tab.',
            HOLD,
            async () => {
              await visit(page, `case/${caseId}?tab=comp`);
            },
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Narrative', exact: true}),
          );
          await chapter(
            'Open the narrative',
            'The reviewer explains the evidence and the result.',
          );
          const narrative =
            'The household record and its source documents were checked. Verified income and the budget calculation match, so the case goes to supervisory review.';
          await chapter(
            'Write the narrative',
            'It saves when the reviewer leaves the box.',
            HOLD,
            async () => {
              await humanClick(
                page,
                page.getByRole('textbox', {
                  name: 'Case narrative',
                  exact: true,
                }),
              );
              // The box can hold earlier text; select it so the typed narrative replaces it instead of landing inside it.
              await page.keyboard.press('ControlOrMeta+A');
              await page.keyboard.type(narrative, {delay: 12});
              await humanClick(
                page,
                page.getByRole('textbox', {
                  name: 'Worksheet narrative',
                  exact: true,
                }),
              );
              await page.waitForTimeout(1200);
              assert.equal(
                (await e.svc.get(reviewer, caseId)).data.narrE,
                narrative,
              );
            },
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
            'Send the case to a supervisor',
            'No one can change the case until a supervisor clears or returns it.',
            5000,
          );
        },
      );
      await record(
        '03-supervisory-clearance',
        'Supervisor: inspect and clear the review',
        'qc_supervisor',
        {
          title: 'Sign in as a supervisor',
          detail:
            'A quality control supervisor clears the cases reviewers send.',
        },
        async (page, chapter) => {
          await visit(page, 'review');
          await chapter(
            'Open the supervisory review queue',
            'A reviewer’s case waits here.',
          );
          await humanClick(
            page,
            page
              .getByRole('button', {name: 'Review case', exact: true})
              .first(),
          );
          await chapter(
            'Open the case',
            'The supervisor can clear it or return it with a reason.',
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
            'Clear the case',
            'The case is now ready for the Federal upload file.',
            5000,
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
          {
            title: group.title,
            detail:
              'Sign in with a password and a passkey. Fictional cases in a test copy, seen as the software owner.',
          },
          async (page, chapter) => {
            for (const key of group.keys) {
              if (!availablePages.has(key)) continue;
              await visit(page, key);
              const label = PAGES.find(p => p.key === key)?.label;
              assert.ok(label, `Registered page ${key}`);
              const detail = PAGE_DETAILS[key];
              assert.ok(detail, `A plain caption describes page ${key}`);
              await chapter(label, detail);
            }
          },
        );
      }
      await record(
        '10-reviewer-work-queue',
        'Reviewer: work queue and case evidence',
        'qc_reviewer',
        {
          title: 'Sign in as a reviewer',
          detail: 'A quality control reviewer sees only their own cases.',
        },
        async (page, chapter) => {
          await visit(page, 'my-tasks');
          await chapter(
            'Start with assigned work',
            'A quality control (QC) reviewer’s tasks, each with its next step and due date.',
          );
          await chapter(
            'Open the field investigation',
            'Review tasks and the contact log for the case.',
            HOLD,
            async () => {
              await visit(page, `case/${scenario.caseIds[2]}?tab=field`);
              await page
                .getByRole('tab', {name: 'Field investigation', exact: true})
                .scrollIntoViewIfNeeded();
            },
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
            'Compare the agency and QC figures',
            'The agency’s figures sit beside the reviewer’s own.',
          );
          await humanClick(
            page,
            page.getByRole('tab', {name: 'Documents and income', exact: true}),
          );
          await chapter(
            'Add evidence to the case',
            'Upload a document and link it to a checklist item.',
            5000,
          );
        },
      );
      await record(
        '11-policy-reader',
        'Policy manual: open and read a source',
        'software_owner',
        {
          title: 'Sign in',
          detail: 'Fictional cases in a test copy, seen as the software owner.',
        },
        async (page, chapter) => {
          await visit(page, 'manual');
          await chapter(
            'Open the policy manual',
            'Ask about policy or open the policy reader.',
          );
          await humanClick(
            page,
            page.getByRole('button', {name: 'Open policy reader', exact: true}),
          );
          await chapter(
            'Read a source',
            'Each rule stays linked to the manual section it came from.',
            5000,
          );
        },
      );
      let chatAnswer = '';
      let chatDropped: string | null = null;
      if (LIVE_CHAT)
        await record(
          '12-policy-chat',
          'Policy manual: ask a question and read the answer',
          'software_owner',
          {
            title: 'Sign in',
            detail:
              'Fictional cases in a test copy, seen as the software owner.',
          },
          async (page, chapter) => {
            await visit(page, 'manual');
            const question = page.getByLabel('Your question');
            const conversation = page.locator('#manual-conversation');
            await chapter(
              'Ask about policy',
              'Ask in plain words. A model drafts the answer from the policy text.',
              HOLD,
              async () => {
                await humanClick(page, question);
                await page.keyboard.type(
                  'What does the procedure say about supervisory review?',
                  {delay: 30},
                );
                await question.press('Enter');
                await conversation
                  .getByText(
                    /^(Sources only|No answer|Drafted by the policy assistant\. Check the sources\.)$/i,
                  )
                  .waitFor({timeout: 90_000});
                chatAnswer = await conversation
                  .getByText(
                    /^(Sources only|No answer|Drafted by the policy assistant\. Check the sources\.)$/i,
                  )
                  .first()
                  .innerText();
                // The chat keeps why it dropped a model answer; the recording notes it.
                const exchange = await e.db.query<{
                  model_rejected_reason: string | null;
                }>(
                  'SELECT model_rejected_reason FROM policy_chat_exchanges ORDER BY created_at DESC LIMIT 1',
                );
                chatDropped = exchange.rows[0]?.model_rejected_reason ?? null;
                console.log(
                  `Policy chat answered with ${CHAT_MODEL}: ${chatAnswer}${chatDropped ? `; dropped because ${chatDropped}` : ''}`,
                );
              },
            );
            await chapter(
              /^drafted/i.test(chatAnswer)
                ? 'Read the answer'
                : 'Read the sources',
              /^drafted/i.test(chatAnswer)
                ? 'The answer cites the policy text. Advice only: a person decides.'
                : 'No model answer passed the checks, so the sources show on their own.',
              6000,
            );
            const source = conversation
              .getByRole('button', {name: /^Source \d+:/})
              .first();
            if (await source.count()) {
              await humanClick(page, source);
              await chapter(
                'Check the source',
                'Each answer links to the passage it used.',
                5000,
              );
            }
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
              ...(/^drafted/i.test(chatAnswer) ? [] : ['live LLM answer']),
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
      await browser?.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
