// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets a button or form handler be an async function: a failure shows in a message on the screen and never ends as an unhandled rejection.
 * @module lib/safely
 * @remarks Data handled: the text of an error the server or browser raised; no case data is added.
 * Access: browser code; the message is the one the API already returns to the signed-in person.
 */
import {toast} from 'sonner';

/** What the person sees when a failure carries no message of its own. */
const FALLBACK = 'Something went wrong. Try again.';

/** The text to show for a failure: its own message when it has one. */
export const failureText = (e: unknown): string =>
  e instanceof Error && e.message ? e.message : FALLBACK;

/**
 * Wraps an async handler for an attribute that expects no return value (onClick, onSubmit, onChange).
 * A handler that already catches its own failure is unaffected: the wrapper only sees what it lets through.
 */
export const safely =
  <A extends unknown[]>(fn: (...args: A) => Promise<unknown>) =>
  (...args: A): void => {
    fn(...args).catch((e: unknown) => {
      toast.error(failureText(e));
    });
  };
