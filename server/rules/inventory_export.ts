// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Streams inventory JSON without constructing a second full serialized copy. A stored report leaves a gap for each value that depends on the database, and the gaps are filled when the report is sent.
 * @module rules/inventory_export
 * @remarks
 * Data handled: protected source-register data. No payload logging.
 * Access: caller must enforce config:read before constructing the stream.
 */
import { Readable } from "node:stream";

/** Marks a value that is not known when a report is stored. The stored text has nothing at this place. */
export class Slot {
  constructor(readonly name: string) {}
}

/** Where a slot's text goes: before this byte of the stored report. */
export type SlotPlace = [byte: number, name: string];

function* pieces(value: unknown): Generator<string | Slot> {
  if (value instanceof Slot) {
    yield value;
  } else if (Array.isArray(value)) {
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
      if (piece instanceof Slot)
        throw new Error(
          `The report value "${piece.name}" was never filled in.`,
        );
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

/** Writes a value as JSON text to `write`, and returns where its slots are. */
export async function writeWithSlots(
  value: unknown,
  write: (text: string) => Promise<unknown>,
): Promise<SlotPlace[]> {
  const slots: SlotPlace[] = [];
  let written = 0;
  let chunk = "";
  for (const piece of pieces(value)) {
    if (piece instanceof Slot) {
      slots.push([written + Buffer.byteLength(chunk), piece.name]);
      continue;
    }
    chunk += piece;
    if (chunk.length >= 64 * 1024) {
      written += Buffer.byteLength(chunk);
      await write(chunk);
      chunk = "";
    }
  }
  if (chunk) await write(chunk);
  return slots;
}

/** Sends a stored report with the text of each slot put in its place. `open` runs at the first read, so a reader who leaves before that leaves no file open. */
export function fillSlots(
  open: () => AsyncIterable<Buffer>,
  slots: SlotPlace[],
  textOf: (name: string) => string,
): Readable {
  async function* chunks() {
    let start = 0;
    let next = 0;
    for await (const chunk of open()) {
      const parts: Buffer[] = [];
      let sent = 0;
      for (
        ;
        next < slots.length && slots[next][0] < start + chunk.length;
        next++
      ) {
        const at = slots[next][0] - start;
        parts.push(
          chunk.subarray(sent, at),
          Buffer.from(textOf(slots[next][1])),
        );
        sent = at;
      }
      parts.push(chunk.subarray(sent));
      start += chunk.length;
      yield Buffer.concat(parts);
    }
  }
  return Readable.from(chunks(), { objectMode: false });
}
