// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns policy text into embeddings for the policy chat's meaning-based search. One interface, so the model can change; one client for any server that speaks the OpenAI embeddings API (the agency's own server or a hosted one).
 * @module domain/policy_chat/embedder
 * @see https://developers.openai.com/api/reference/resources/embeddings/methods/create (read 2026-11-07)
 * @remarks
 * Data handled: policy text and staff questions are sent to the server at policyChat.search.baseUrl; its host must be on outboundHosts, this machine (localhost) included, and every call goes through the outbound guard (X-21.1). The key comes from POLICY_SEARCH_API_KEY.
 * Access: none - the caller decides what is sent.
 */
import { z } from "zod";
import { guardFetch } from "../../outbound.js";
import { DomainError } from "../errors.js";

/** Makes one embedding per text, each with exactly `dimensions` numbers. */
export interface Embedder {
  /** Names the model, so a stored embedding can be matched to the model that made it. */
  readonly id: string;
  readonly dimensions: number;
  embed(texts: readonly string[]): Promise<number[][]>;
}

/** The embedding server refused, failed or answered in a shape this code cannot use. */
export class EmbeddingError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "EmbeddingError";
  }
}

/** The environment variable that holds the embedding server's key; a local server may need none. */
export const POLICY_SEARCH_KEY_NAME = "POLICY_SEARCH_API_KEY";

/** Texts sent in one request. The API allows up to 2,048 inputs and 300,000 tokens per request; 32 sections of at most 1,500 tokens stay far below both. */
const BATCH = 32;

const reply = z.object({
  data: z.array(
    z.object({ index: z.number().int(), embedding: z.array(z.number()) }),
  ),
});

/** A client for POST {baseUrl}/embeddings. Every call is checked against `outboundHosts` (X-21.1). `fetchImpl` lets tests answer without a network. */
export function httpEmbedder(o: {
  baseUrl: string;
  model: string;
  dimensions: number;
  outboundHosts: readonly string[];
  apiKey?: string;
  fetchImpl?: typeof fetch;
}): Embedder {
  const send = guardFetch(o.outboundHosts, o.fetchImpl ?? fetch);
  // A base ending in "/v1" or "/v1/" both give ".../v1/embeddings".
  const url = new URL(
    "embeddings",
    o.baseUrl.endsWith("/") ? o.baseUrl : `${o.baseUrl}/`,
  ).toString();
  const one = async (batch: readonly string[]): Promise<number[][]> => {
    let res: Response;
    try {
      res = await send(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(o.apiKey ? { authorization: `Bearer ${o.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: o.model,
          input: batch,
          encoding_format: "float",
        }),
      });
    } catch (e) {
      // A host off outboundHosts keeps the guard's own words, which say how to allow it.
      if (e instanceof DomainError) throw e;
      throw new EmbeddingError(
        `The embedding server at ${new URL(url).host} could not be reached.`,
        { cause: e },
      );
    }
    if (!res.ok)
      throw new EmbeddingError(
        `The embedding server at ${new URL(url).host} answered ${res.status}.`,
      );
    const unknownShape = new EmbeddingError(
      `The embedding server at ${new URL(url).host} sent an answer in an unknown shape.`,
    );
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      throw unknownShape;
    }
    const parsed = reply.safeParse(body);
    if (!parsed.success || parsed.data.data.length !== batch.length)
      throw unknownShape;
    const ordered = [...parsed.data.data].sort((a, b) => a.index - b.index);
    // Each text must get exactly one answer: indexes 0 to n-1, none missing or repeated.
    if (ordered.some((d, i) => d.index !== i)) throw unknownShape;
    const wrong = ordered.find((d) => d.embedding.length !== o.dimensions);
    if (wrong)
      throw new EmbeddingError(
        `Model ${o.model} made embeddings of ${wrong.embedding.length} numbers; the policy_chunks.embedding column holds ${o.dimensions}. Pick a model that makes ${o.dimensions}.`,
      );
    return ordered.map((d) => d.embedding);
  };
  return {
    id: o.model,
    dimensions: o.dimensions,
    embed: async (texts) => {
      const batches = Array.from(
        { length: Math.ceil(texts.length / BATCH) },
        (_, i) => texts.slice(i * BATCH, (i + 1) * BATCH),
      );
      const out: number[][] = [];
      // One batch at a time, so a slow server is not sent every batch at once.
      for (const b of batches) out.push(...(await one(b)));
      return out;
    },
  };
}
