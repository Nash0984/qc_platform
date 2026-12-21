// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pure decoder for the policy chat's sources-first, validated progressive-answer event protocol.
 * @module lib/policy_events
 * @remarks
 * Data handled: untrusted JSON event frames, validated before rendering. No persistence or logging.
 * Access: no network or session access.
 */
export interface PolicyPassage {
  id: string;
  label: string;
  text?: string;
  citation?: string;
  url?: string;
  authority?:
    | {
        kind: "rule";
        jurisdiction: string;
        effectiveFrom: string;
        effectiveTo?: string;
      }
    | { kind: "manual"; edition: string; effectiveFrom?: string };
}

export interface PolicyStreamData {
  passages?: PolicyPassage[];
  computed?: { id: string; label: string; value: string }[];
  threadId?: string;
  id?: string;
  answer?: string | null;
  text?: string;
  mode?: string;
  provider?: string;
  modelRejected?: string;
  notCoveredBySources?: string[];
  auditHead?: string;
  message?: string;
  status?: number;
  rulesInForceOn?: string;
}

function checkedData(event: string, value: unknown): PolicyStreamData {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("The policy chat returned an invalid event.");
  const data = value as Record<string, unknown>;
  const isRecord = (item: unknown): item is Record<string, unknown> =>
    item !== null && typeof item === "object" && !Array.isArray(item);
  const optionalText = (item: unknown) =>
    item === undefined || typeof item === "string";
  const date = (item: unknown) =>
    typeof item === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item);
  const optionalDate = (item: unknown) => item === undefined || date(item);
  const validAuthority = (item: unknown) =>
    item === undefined ||
    (isRecord(item) &&
      ((item.kind === "manual" &&
        typeof item.edition === "string" &&
        optionalDate(item.effectiveFrom)) ||
        (item.kind === "rule" &&
          typeof item.jurisdiction === "string" &&
          date(item.effectiveFrom) &&
          optionalDate(item.effectiveTo))));
  if (
    ![
      "threadId",
      "id",
      "mode",
      "provider",
      "modelRejected",
      "auditHead",
      "message",
      "text",
    ].every((key) => optionalText(data[key])) ||
    (data.answer !== undefined &&
      data.answer !== null &&
      typeof data.answer !== "string") ||
    !optionalDate(data.rulesInForceOn) ||
    (data.passages !== undefined &&
      (!Array.isArray(data.passages) ||
        !data.passages.every(
          (passage) =>
            isRecord(passage) &&
            typeof passage.id === "string" &&
            typeof passage.label === "string" &&
            optionalText(passage.text) &&
            optionalText(passage.citation) &&
            validAuthority(passage.authority),
        ))) ||
    (data.notCoveredBySources !== undefined &&
      (!Array.isArray(data.notCoveredBySources) ||
        !data.notCoveredBySources.every((part) => typeof part === "string"))) ||
    (data.computed !== undefined &&
      (!Array.isArray(data.computed) ||
        !data.computed.every(
          (fact) =>
            isRecord(fact) &&
            typeof fact.id === "string" &&
            typeof fact.label === "string" &&
            typeof fact.value === "string",
        ))) ||
    (data.status !== undefined && typeof data.status !== "number") ||
    (event === "sources" && !Array.isArray(data.passages)) ||
    (event === "answer" &&
      (typeof data.id !== "string" ||
        typeof data.threadId !== "string" ||
        !["model", "retrieval_only", "no_answer"].includes(String(data.mode)) ||
        !Array.isArray(data.passages))) ||
    (event === "answer_delta" &&
      (typeof data.text !== "string" ||
        data.text.length < 1 ||
        data.text.length > 512)) ||
    (event === "problem" && typeof data.message !== "string")
  )
    throw new Error("The policy chat returned an invalid event.");
  return data;
}

/** Decode fragmented SSE frames, including CRLF and multiline data. Never interpret event text as HTML. */
export async function readPolicyEvents(
  body: ReadableStream<Uint8Array>,
  on: (event: string, data: PolicyStreamData) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let sawSources = false;
  let terminal = false;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : decoder.decode(value, { stream: true });
      if (buffer.length > 2_000_000)
        throw new Error("The policy chat response was too large.");
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const lines = block.split(/\r?\n/);
        const event = lines
          .find((line) => line.startsWith("event:"))
          ?.slice(6)
          .trim();
        const json = lines
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (event && json) {
          if (
            !["sources", "answer_delta", "answer", "problem"].includes(event) ||
            terminal ||
            (event === "sources" && sawSources) ||
            (event === "answer_delta" && !sawSources) ||
            (event === "answer" && !sawSources)
          )
            throw new Error("The policy chat returned events out of order.");
          let parsed: unknown;
          try {
            parsed = JSON.parse(json);
          } catch {
            throw new Error("The policy chat returned unreadable data.");
          }
          const checked = checkedData(event, parsed);
          if (event === "sources") sawSources = true;
          if (event === "answer" || event === "problem") terminal = true;
          on(event, checked);
        }
      }
      if (done) break;
    }
    if (buffer.trim())
      throw new Error(
        "The answer stream ended before its last event finished.",
      );
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
