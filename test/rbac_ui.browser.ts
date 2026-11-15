// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises every screen for each configured human role with browser password and passkey sign-in.
 * @module rbac_ui.browser
 * @remarks Data handled: isolated synthetic accounts, passwords, passkeys, case records and browser coverage only.
 * Access: normal application sign-in and authorization, with synthetic fixture roles seeded before sign-in.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {PAGES} from '../server/domain/page_registry.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {DEMO_PASSWORD, DEMO_IEE_STAFF} from '../tools/demo/seed.js';

test(
  'every human RBAC role opens allowed screens and is refused forbidden screens',
  {timeout: 900_000},
  async () => {
    assert.ok(
      [
        'DATABASE_URL',
        'DATABASE_URL_DIRECT',
        'TEST_DATABASE_URL',
        'TEST_DATABASE_URL_DIRECT',
      ].every(key => !process.env[key]),
    );
    const e = await apiEnv(cfg => {
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
      cfg.auth.localSignIn = 'demo';
    });
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const results: object[] = [];
    const failures: string[] = [];
    const output =
      process.env.RBAC_REPORT ??
      'generated-artifacts/reports/verification/rbac-browser-matrix.json';
    mkdirSync('generated-artifacts/reports/verification', {recursive: true});
    const save = () =>
      writeFileSync(
        output,
        JSON.stringify(
          {
            scope:
              'Role/screen admission, visible controls and browser API observations; not exhaustive action completion.',
            transport:
              'Real built frontend and Fastify inject, no HTTP listener; real native password and Chromium virtual passkey.',
            configuration: 'demo',
            screenCount: PAGES.length,
            humanRoles: Object.entries(e.cfg.roles)
              .filter(([, r]) => r.kind === 'human')
              .map(([id]) => id),
            results,
            failures,
          },
          null,
          2,
        ),
      );
    try {
      const fixture = (
        await e.db.query<{id: string}>(
          'SELECT id FROM cases WHERE agency_id=$1 ORDER BY stage LIMIT 1',
          [e.cfg.agencyId],
        )
      ).rows[0];
      assert.ok(fixture);
      for (const [roleId, role] of Object.entries(e.cfg.roles)) {
        if (
          process.env.RBAC_ROLES &&
          !process.env.RBAC_ROLES.split(',').includes(roleId)
        )
          continue;
        if (role.kind !== 'human') {
          results.push({
            role: roleId,
            kind: role.kind,
            result: 'not an interactive human role',
          });
          continue;
        }
        const email = `browser-${roleId}@demo.example`;
        const userId = await e.auth.createUser({
          email,
          name: `Synthetic ${roleId}`,
          password: DEMO_PASSWORD,
          roles: roleId === 'software_owner' ? [] : [roleId],
          provisionedBy: 'seed',
          mustChange: false,
          viaIdp: roleId.startsWith('iee_'),
          office: 'Riverside County',
          staffRef: DEMO_IEE_STAFF.find(staff => staff.role === roleId)
            ?.staffRef,
        });
        if (roleId === 'software_owner')
          await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email);
        if (role.permissions.includes('case:read:assigned'))
          await e.db.query('UPDATE cases SET reviewer_id=$1 WHERE id=$2', [
            userId,
            fixture.id,
          ]);
        else if (role.permissions.includes('case:read:unit'))
          await e.db.query('UPDATE cases SET reviewer_id=NULL WHERE id=$1', [
            fixture.id,
          ]);
        const context = await browser.newContext({
          viewport: {width: 1365, height: 900},
        });
        await attachApplication(context, e.app);
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('WebAuthn.enable');
        const authenticator = await cdp.send(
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
        let currentErrors: string[] = [];
        let currentCalls: {method: string; path: string; status: number}[] = [];
        const requests = new WeakMap<object, typeof currentCalls>();
        page.on('request', request => requests.set(request, currentCalls));
        page.on('pageerror', error => currentErrors.push(error.message));
        page.on('response', response => {
          const url = new URL(response.url());
          if (url.pathname.startsWith('/api/'))
            (requests.get(response.request()) ?? currentCalls).push({
              method: response.request().method(),
              path: url.pathname,
              status: response.status(),
            });
        });
        try {
          await page.goto(BASE_URL);
          await page
            .getByRole('textbox', {name: 'Email', exact: true})
            .fill(email);
          await page.getByLabel('Password', {exact: true}).fill(DEMO_PASSWORD);
          await page
            .getByRole('button', {name: 'Sign in', exact: true})
            .click();
          await page
            .getByRole('button', {
              name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
            })
            .click({timeout: 15_000});
          await page
            .getByRole('navigation', {name: 'Main', exact: true})
            .waitFor({timeout: 15_000});
          const me = (await page.evaluate(async () =>
            (await fetch('/api/auth/me')).json(),
          )) as {
            authenticated: boolean;
            stage: string;
            pages: {key: string}[];
            user: {roles: string[]};
          };
          assert.equal(me.authenticated, true);
          assert.equal(me.stage, 'full');
          assert.deepEqual(me.user.roles, [roleId]);
          const allowed = new Set(me.pages.map(p => p.key));
          results.push({
            role: roleId,
            action: 'browser password and passkey enrollment',
            result: 'passed',
          });
          for (const target of PAGES) {
            if (
              process.env.RBAC_PAGES &&
              !process.env.RBAC_PAGES.split(',').includes(target.key)
            )
              continue;
            currentErrors = [];
            currentCalls = [];
            try {
              const address =
                target.key === 'case' ? `case/${fixture.id}` : target.key;
              await page.goto(
                `${BASE_URL}/?rbac-screen=${encodeURIComponent(target.key)}#/${address}`,
              );
              await page
                .getByRole('heading', {level: 1})
                .first()
                .waitFor({timeout: 12_000});
              await page.waitForLoadState('networkidle', {timeout: 12_000});
              const denied =
                (await page
                  .getByRole('heading', {
                    name: 'You don’t have access to this page',
                    exact: true,
                  })
                  .count()) > 0;
              const fatal =
                (await page
                  .getByText('Something went wrong', {exact: true})
                  .count()) > 0;
              const serverErrors = currentCalls.filter(
                c => c.status >= 500 || c.status === 401 || c.status === 403,
              );
              const passed =
                denied === !allowed.has(target.key) &&
                !fatal &&
                currentErrors.length === 0 &&
                serverErrors.length === 0;
              const controls = await page
                .locator(
                  'main button, main input, main select, main textarea, main a',
                )
                .evaluateAll(
                  `elements => elements.map(el => ({
                    tag: el.tagName.toLowerCase(),
                    text: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 120),
                    disabled: el.hasAttribute('disabled'),
                    href: el.getAttribute('href')
                  }))`,
                );
              results.push({
                role: roleId,
                page: target.key,
                expected: allowed.has(target.key) ? 'allowed' : 'denied',
                result: passed ? 'passed' : 'failed',
                heading: await page
                  .getByRole('heading', {level: 1})
                  .first()
                  .innerText(),
                apiCalls: currentCalls,
                errors: currentErrors,
                controls,
              });
              if (!passed)
                failures.push(
                  `${roleId}/${target.key}: ${JSON.stringify({denied, fatal, serverErrors, errors: currentErrors})}`,
                );
              if (allowed.has(target.key)) {
                const tabs = await page.getByRole('tab').allTextContents();
                for (const label of [...new Set(tabs)]) {
                  const tab = page
                    .getByRole('tab', {name: label.trim(), exact: true})
                    .first();
                  if (!(await tab.isVisible()) || (await tab.isDisabled()))
                    continue;
                  currentCalls = [];
                  currentErrors = [];
                  await tab.click();
                  await page.waitForLoadState('networkidle');
                  const errors = currentCalls.filter(
                    c =>
                      c.status >= 500 || c.status === 401 || c.status === 403,
                  );
                  const ok = !errors.length && !currentErrors.length;
                  results.push({
                    role: roleId,
                    page: target.key,
                    action: `open tab: ${label.trim()}`,
                    result: ok ? 'passed' : 'failed',
                    apiCalls: currentCalls,
                    errors: currentErrors,
                  });
                  if (!ok)
                    failures.push(
                      `${roleId}/${target.key}/${label}: ${JSON.stringify({errors, browserErrors: currentErrors})}`,
                    );
                }
              }
            } catch (error) {
              const message =
                error instanceof Error ? error.message : String(error);
              failures.push(`${roleId}/${target.key}: ${message}`);
              results.push({
                role: roleId,
                page: target.key,
                result: 'failed',
                error: message,
                apiCalls: currentCalls,
              });
            }
            save();
          }
          await page.goto(`${BASE_URL}/?rbac-action=add-passkey#/account`);
          await cdp.send('WebAuthn.removeVirtualAuthenticator', authenticator);
          await cdp.send('WebAuthn.addVirtualAuthenticator', {
            options: {
              protocol: 'ctap2',
              transport: 'internal',
              hasResidentKey: true,
              hasUserVerification: true,
              isUserVerified: true,
              automaticPresenceSimulation: true,
            },
          });
          await page
            .getByRole('button', {
              name: 'Add a security key or passkey',
              exact: true,
            })
            .click();
          await page
            .getByRole('status')
            .filter({hasText: 'Security key or passkey added.'})
            .waitFor();
          const keys = await e.db.query<{n: number}>(
            'SELECT count(*)::int AS n FROM webauthn_credentials WHERE user_id=$1',
            [userId],
          );
          assert.equal(
            keys.rows[0].n,
            2,
            'both browser-enrolled passkeys were persisted',
          );
          results.push({
            role: roleId,
            action:
              'add a second passkey through account UI and verify both database records',
            result: 'passed',
          });
          await page
            .getByRole('button', {name: 'Sign out', exact: true})
            .click();
          await page
            .getByRole('textbox', {name: 'Email', exact: true})
            .waitFor();
          const session = (await page.evaluate(async () =>
            (await fetch('/api/auth/me')).json(),
          )) as {authenticated: boolean};
          assert.equal(session.authenticated, false);
          results.push({
            role: roleId,
            action: 'logout invalidates the browser session',
            result: 'passed',
          });
          await page
            .getByRole('textbox', {name: 'Email', exact: true})
            .fill(email);
          await page.getByLabel('Password', {exact: true}).fill(DEMO_PASSWORD);
          await page
            .getByRole('button', {name: 'Sign in', exact: true})
            .click();
          await page
            .getByRole('button', {
              name: /^Use a (passkey or security key|security key or passkey)$/,
            })
            .click();
          await page
            .getByRole('navigation', {name: 'Main', exact: true})
            .waitFor();
          results.push({
            role: roleId,
            action: 'sign in again using the newly added passkey',
            result: 'passed',
          });
        } catch (error) {
          failures.push(
            `${roleId}: ${error instanceof Error ? error.message : String(error)}`,
          );
        } finally {
          save();
          await context.close();
        }
        console.log(
          `RBAC browser: ${roleId}; accumulated failures: ${failures.length}`,
        );
      }
    } finally {
      save();
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
    assert.deepEqual(failures, []);
  },
);
