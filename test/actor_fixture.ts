// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates one explicitly requested identity in a disposable test database.
 * @module actor_fixture
 * @remarks
 * Data handled: temporary test accounts only; no files or shared records.
 * Access: test code. Never called by application startup or shared environment setup.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { checkPasswordPolicy } from "../server/auth/crypto.js";
import type { Principal } from "../server/policy/permissions.js";
import type { apiEnv } from "./support.js";

/**
 * A random password that the password policy accepts. A plain random draw occasionally contains
 * a banned word such as "snap", and one rejected account then failed a whole test file.
 */
export function randomPassword(email: string): string {
  for (;;) {
    const candidate = `${randomBytes(24).toString("base64url")}Aa9!`;
    if (checkPasswordPolicy(candidate, email, 1, true).length === 0)
      return candidate;
  }
}

type TestEnvironment = Pick<Awaited<ReturnType<typeof apiEnv>>, "auth"> &
  Partial<Pick<Awaited<ReturnType<typeof apiEnv>>, "signin">>;
type AccountInput = Parameters<TestEnvironment["auth"]["createUser"]>[0];
type TestJar = Awaited<ReturnType<NonNullable<TestEnvironment["signin"]>>>;
type TestActorInput = Omit<AccountInput, "email" | "password"> & {
  email?: string;
  password?: string;
};

export interface TestActor {
  id: string;
  email: string;
  password: string | null;
  principal: Principal;
  signIn(): Promise<TestJar>;
}

/**
 * Create exactly the account described by the calling test.
 *
 * This helper has no default roles or shared identities. It writes only to the
 * disposable database already owned by the test, through AuthService.
 */
export async function createTestActor(
  env: TestEnvironment,
  input: TestActorInput,
): Promise<TestActor> {
  const {
    email: requestedEmail,
    password: requestedPassword,
    ...account
  } = input;
  const email = requestedEmail ?? `test-${randomUUID()}@example.test`;
  const usesLocalPassword = account.kind !== "service" && !account.viaIdp;
  if (!usesLocalPassword && requestedPassword) {
    throw new Error(
      "Service and identity-provider test accounts cannot use local passwords.",
    );
  }
  const password = usesLocalPassword
    ? (requestedPassword ?? randomPassword(email))
    : null;
  const id = await env.auth.createUser({
    ...account,
    email,
    ...(password ? { password } : {}),
  });
  const principal = await env.auth.principalOf(
    id,
    account.kind === "service" ? 0 : 2,
    account.kind === "service" ? null : new Date(),
  );

  return {
    id,
    email,
    password,
    principal,
    async signIn() {
      if (!password)
        throw new Error(
          "This test account does not use local password sign-in.",
        );
      if (!env.signin)
        throw new Error(
          "This test environment does not expose password sign-in.",
        );
      return env.signin(email, password);
    },
  };
}

/** Create only the named identities in this test's explicit account list. */
export async function createTestActors<
  const T extends Record<string, TestActorInput>,
>(env: TestEnvironment, accounts: T): Promise<{ [K in keyof T]: TestActor }> {
  const entries = await Promise.all(
    Object.entries(accounts).map(async ([key, account]) => [
      key,
      await createTestActor(env, account),
    ]),
  );
  return Object.fromEntries(entries) as { [K in keyof T]: TestActor };
}
