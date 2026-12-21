// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lets a button or form handler be an async function: a failure shows in a message on the screen and never ends as an unhandled rejection.
 * @module lib/safely
 * @remarks Data handled: the text of an error the server or browser raised; no case data is added.
 * Access: browser code; the message is the one the API already returns to the signed-in person.
 */
import { toast } from "sonner";

/** What the person sees when a failure carries no message of its own. */
const FALLBACK = "Something went wrong. Try again.";

/** The text to show for a failure: its own message when it has one. */
export const failureText = (e: unknown): string =>
  e instanceof Error && e.message ? e.message : FALLBACK;

/**
 * Wraps a handler that may return a promise, for an attribute that expects no return value (onClick, onSubmit, onChange).
 * The handler runs at once, so it can still read the event. A failure, thrown or rejected, shows as a message. A handler that already catches its own failure is unaffected.
 */
export const safely =
  <A extends unknown[]>(fn: (...args: A) => unknown) =>
  (...args: A): void => {
    const show = (e: unknown) => {
      toast.error(failureText(e));
    };
    try {
      Promise.resolve(fn(...args)).catch(show);
    } catch (e) {
      show(e);
    }
  };
