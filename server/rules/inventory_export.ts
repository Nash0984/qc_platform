// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Streams inventory JSON without constructing a second full serialized copy.
 * @module rules/inventory_export
 * @remarks
 * Data handled: protected source-register data. No payload logging.
 * Access: caller must enforce config:read before constructing the stream.
 */
import { Readable } from "node:stream";

function* pieces(value: unknown): Generator<string> {
  if (Array.isArray(value)) {
    yield "[";
    for (let index = 0; index < value.length; index++) {
      if (index) yield ",";
      yield* pieces(value[index] ?? null);
    }
    yield "]";
  } else if (value !== null && typeof value === "object") {
    yield "{";
    let first = true;
    for (const [key, item] of Object.entries(value)) {
      if (item === undefined) continue;
      if (!first) yield ",";
      first = false;
      yield JSON.stringify(key) + ":";
      yield* pieces(item);
    }
    yield "}";
  } else {
    yield JSON.stringify(value) ?? "null";
  }
}

/** Backpressure bounds pending output; the largest source scalar is the size floor. */
export function inventoryExportStream(value: unknown): Readable {
  function* chunks() {
    let chunk = "";
    for (const piece of pieces(value)) {
      chunk += piece;
      if (chunk.length >= 64 * 1024) {
        yield chunk;
        chunk = "";
      }
    }
    if (chunk) yield chunk;
  }
  return Readable.from(chunks());
}
