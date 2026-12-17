// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks the active per-visitor practice sandbox tenant across async server calls.
 * @module practice/sandbox_context
 * @remarks Data handled: visitor user id, derived practice tenant id and simulated role only.
 * Access: set only by the authenticated request gate for verified practice accounts; never from client input.
 */
import {AsyncLocalStorage} from 'node:async_hooks';
import {
  PRACTICE_SANDBOX_ROLES,
  type PracticeSandboxRole,
} from '../../shared/practice.js';

export interface PracticeSandboxContext {
  userId: string;
  sandboxAgencyId: string;
  activeRole: PracticeSandboxRole;
}

const storage = new AsyncLocalStorage<PracticeSandboxContext | undefined>();

export const PRACTICE_AGENCY_PREFIX = 'practice:';

export function practiceAgencyIdFor(userId: string, epoch = 1): string {
  return epoch <= 1
    ? `${PRACTICE_AGENCY_PREFIX}${userId}`
    : `${PRACTICE_AGENCY_PREFIX}${userId}:v${epoch}`;
}

export function isPracticeSandboxRole(
  value: unknown,
): value is PracticeSandboxRole {
  return (
    typeof value === 'string' &&
    (PRACTICE_SANDBOX_ROLES as readonly string[]).includes(value)
  );
}

export function activePracticeSandbox(): PracticeSandboxContext | undefined {
  return storage.getStore();
}

export function activePracticeAgencyId(): string | undefined {
  return storage.getStore()?.sandboxAgencyId;
}

/** Enters a visitor's isolated practice sandbox for the remainder of the current async execution chain. */
export function enterPracticeSandbox(
  ctx: PracticeSandboxContext | undefined,
): void {
  storage.enterWith(ctx);
}

/** Runs an operation inside a visitor's isolated practice sandbox. */
export function runInPracticeSandbox<T>(
  ctx: PracticeSandboxContext,
  fn: () => T,
): T {
  return storage.run(ctx, fn);
}

/** Runs an internal auth or practice-account lookup in the base agency outside any sandbox tenant. */
export function runOutsidePracticeSandbox<T>(fn: () => T): T {
  return storage.run(undefined, fn);
}
