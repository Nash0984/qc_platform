// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Same-origin streaming policy chat transport for the manual.
 * @module lib/policy_stream
 * @remarks
 * Data handled: questions, cited policy passages, and validated answers. No content logging or browser persistence.
 * Access: existing session cookie, CSRF and server authorization.
 */
import { announceSignIn, ApiError, S } from "./api";
import { readPolicyEvents, type PolicyStreamData } from "./policy_events";
export type { PolicyStreamData } from "./policy_events";

/** Sources arrive first; checked answer text arrives progressively before its audit-linked final record. */
export async function askPolicyStream(
  body: object,
  on: (event: string, data: PolicyStreamData) => void,
  signal?: AbortSignal,
): Promise<void> {
  const url = "/api/policy-chat/ask-stream";
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    signal,
    headers: {
      "content-type": "application/json",
      ...(S.csrf ? { "x-csrf-token": S.csrf } : {}),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok || !response.body) {
    const problem = (await response.json().catch(() => null)) as {
      message?: string;
      error?: string;
    } | null;
    announceSignIn(response.status, problem?.error, url);
    throw new ApiError(
      problem?.message?.trim()
        ? problem.message
        : "The policy chat did not answer. Try again.",
      response.status,
      problem?.error,
    );
  }
  await readPolicyEvents(response.body, (event, data) => {
    if (event === "problem" && data.status)
      announceSignIn(data.status, undefined, url);
    on(event, data);
  });
}
