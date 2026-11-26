// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opt-in development Clerk browser journey: explicit link, provider login, native passkey MFA, owner screen and complete logout.
 * @module clerk_auth_ui.browser
 * @remarks
 * Data handled: one temporary synthetic Clerk development user, deleted at the end; tickets and cookies stay in process and are never printed.
 * Access: refuses live Clerk keys and external databases; uses trusted SDK test tickets for the synthetic first factor, never bypasses application MFA.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {cpSync} from 'node:fs';
import {createClerkClient} from '@clerk/backend';
import {chromium, type Page} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT, usePasskey} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';

test(
  'development Clerk UI explicitly links an owner and completes MFA before opening owner screens',
  {skip: process.env.QCP_TEST_CLERK_LIVE !== '1', timeout: 120_000},
  async () => {
    assert.ok(
      process.env.CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_'),
      'Only an isolated development Clerk instance is allowed',
    );
    assert.ok(
      [
        'DATABASE_URL',
        'DATABASE_URL_DIRECT',
        'TEST_DATABASE_URL',
        'TEST_DATABASE_URL_DIRECT',
      ].every(k => !process.env[k]),
      'External databases must be absent',
    );
    const clerk = createClerkClient({
      secretKey: process.env.CLERK_SECRET_KEY,
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY,
    });
    const e = await apiEnv(cfg => {
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
    });
    const ownerAdmin = await createTestActor(e, {
      name: 'Test software owner',
      roles: ['system_admin'],
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    let syntheticUserId: string | undefined;
    try {
      const user = await clerk.users.createUser({
        emailAddress: [`qc-synthetic-${randomUUID()}@example.com`],
        skipPasswordRequirement: true,
      });
      syntheticUserId = user.id;
      cpSync('public', WEB_ROOT, {recursive: true});
      await claimSoftwareOwner(
        e.db,
        e.audit,
        e.cfg.agencyId,
        ownerAdmin.email,
      );
      const native = await ownerAdmin.signIn();
      await e.app.listen({port: 3999, host: '127.0.0.1'});
      const context = await browser.newContext();
      const [name, value] = native.cookie!.split('=');
      await context.addCookies([
        {name, value, url: BASE_URL, httpOnly: true, sameSite: 'Strict'},
      ]);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => {
        if (
          message.type() === 'error' &&
          message.text().includes('Content Security Policy')
        )
          errors.push(
            `CSP blocked ${/https:\/\/[^/'"\s]+/.exec(message.text())?.[0] ?? 'inline code'}: ${/directive: "([^"]+)/.exec(message.text())?.[1] ?? 'unknown directive'}`,
          );
      });
      const signIn = async (p: Page) => {
        const ticket = await clerk.signInTokens.createSignInToken({
          userId: user.id,
          expiresInSeconds: 60,
        });
        await p.waitForFunction(
          () =>
            !!(globalThis as unknown as {Clerk?: {loaded: boolean}}).Clerk
              ?.loaded,
        );
        await p.evaluate(async token => {
          const sdk = (
            globalThis as unknown as {
              Clerk: {
                client: {
                  signIn: {
                    create: (p: {
                      strategy: string;
                      ticket: string;
                    }) => Promise<{createdSessionId: string}>;
                  };
                };
                setActive: (p: {session: string}) => Promise<void>;
              };
            }
          ).Clerk;
          const result = await sdk.client.signIn.create({
            strategy: 'ticket',
            ticket: token,
          });
          await sdk.setActive({session: result.createdSessionId});
        }, ticket.token);
      };
      await page.goto(BASE_URL);
      await page.getByRole('button', {name: 'Sign out', exact: true}).waitFor();
      await signIn(page);
      await page.goto(`${BASE_URL}/#/account`);
      await page
        .getByRole('button', {name: 'Link this Clerk identity', exact: true})
        .click();
      await page
        .getByText(
          'Identity linked. Your existing credentials were preserved.',
          {exact: true},
        )
        .waitFor();
      await page.getByRole('button', {name: 'Sign out', exact: true}).click();
      await page
        .getByRole('link', {name: 'Sign in with Clerk', exact: true})
        .waitFor();
      assert.equal(new URL(page.url()).pathname, '/');
      await signIn(page);
      // This catches a bridge that sets the cookie but leaves the native screen at its first factor.
      await page
        .getByRole('heading', {
          name: 'Use your passkey or security key',
          exact: true,
        })
        .waitFor();
      const me = await page.evaluate(
        async () =>
          (await fetch('/api/auth/me')).json() as Promise<{
            csrf: string;
            stage: string;
          }>,
      );
      assert.equal(me.stage, 'pending');
      const cookies = await context.cookies(BASE_URL);
      const jar = {
        csrf: me.csrf,
        cookie: cookies.map(c => `${c.name}=${c.value}`).join('; '),
      };
      assert.equal(
        await usePasskey(e.call, jar, e.passkeys.get('admin@demo.example')!),
        200,
      );
      await page.goto(`${BASE_URL}/#/configuration`);
      await page.reload();
      const afterMfa = await page.evaluate(async () => {
        const r = await fetch('/api/auth/me');
        const m = (await r.json()) as {
          authenticated: boolean;
          stage?: string;
          softwareOwner?: {enabled: boolean};
        };
        return {
          status: r.status,
          authenticated: m.authenticated,
          stage: m.stage,
          owner: m.softwareOwner?.enabled,
        };
      });
      assert.deepEqual(afterMfa, {
        status: 200,
        authenticated: true,
        stage: 'full',
        owner: true,
      });
      await page
        .getByRole('heading', {name: 'Jurisdiction configuration', exact: true})
        .waitFor({timeout: 10_000})
        .catch(async error => {
          console.error(
            'Headings after MFA:',
            await page.getByRole('heading').allTextContents(),
          );
          console.error('Browser errors:', errors);
          throw error;
        });
      const owner = await page.evaluate(
        async () =>
          (await fetch('/api/auth/me')).json() as Promise<{
            softwareOwner: {enabled: boolean};
          }>,
      );
      assert.equal(owner.softwareOwner.enabled, true);
      await page.getByRole('button', {name: 'Sign out', exact: true}).click();
      await page
        .getByRole('link', {name: 'Sign in with Clerk', exact: true})
        .waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await e.app.close();
      await e.db.close();
      if (syntheticUserId) await clerk.users.deleteUser(syntheticUserId);
    }
  },
);
