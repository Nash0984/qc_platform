// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads explicitly labeled pay figures from a single scanned image with local Tesseract.
 * @module domain/documents/wage_extraction
 * @remarks
 * Data handled: approved-scanned image bytes and unconfirmed payment values.
 * Access: internal; callers must enforce case access and a clean scan receipt.
 * @remarks Document text is never logged, written to disk, or sent to a network service.
 */
import { execFile } from "node:child_process";
import { z } from "zod";

export const MAX_OCR_BYTES = 4 * 1024 * 1024;
export const MAX_OCR_PIXELS = 8_000_000;
export const OCR_MEDIA = ["image/png", "image/jpeg"];
let busy = false;

const isoDay = z.iso.date();
const money = /^(?:\$\s*)?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,7})\.[0-9]{2})$/;

export function parseWagePage(tsv: string) {
  const lines = new Map<string, { text: string[]; confidence: number }>();
  for (const row of tsv.split(/\r?\n/)) {
    const cols = row.split("\t");
    if (cols.length !== 12 || cols[0] !== "5" || cols[1] !== "1") continue;
    const text = cols[11].trim();
    if (!text) continue;
    const key = cols.slice(1, 5).join(":");
    const line = lines.get(key) ?? { text: [], confidence: 100 };
    line.text.push(text);
    const score = Number(cols[10]);
    line.confidence = Math.min(
      line.confidence,
      Number.isFinite(score) ? score : 0,
    );
    lines.set(key, line);
  }
  const fields = (label: RegExp) =>
    [...lines.values()].flatMap((line) => {
      const match = label.exec(line.text.join(" "));
      return match
        ? [{ raw: match[1].trim(), confidence: line.confidence }]
        : [];
    });
  const pay = fields(/^gross[ \t]+pay(?::[ \t]*|[ \t]+)?(.*)$/i);
  const dates = fields(/^pay[ \t]+date(?::[ \t]*|[ \t]+)?(.*)$/i);
  if (pay.length !== 1 || dates.length !== 1) return null;
  const amount = money.exec(pay[0].raw);
  const rawDate = dates[0].raw;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(rawDate);
  const paidOn = isoDay.safeParse(
    us
      ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`
      : rawDate,
  );
  const confidence = Math.floor(
    Math.min(pay[0].confidence, dates[0].confidence),
  );
  if (!amount || !paidOn.success || confidence < 85) return null;
  const grossPayCents = Number(amount[1].replace(/[,.]/g, ""));
  if (grossPayCents > 100_000_000) return null;
  return { page: 1 as const, grossPayCents, paidOn: paidOn.data, confidence };
}

export async function readWageImage(bytes: Buffer) {
  if (busy) return { status: "busy" } as const;
  busy = true;
  try {
    const output = await new Promise<string | null>((resolve) => {
      const proc = execFile(
        "tesseract",
        ["stdin", "stdout", "-l", "eng", "--psm", "6", "tsv"],
        {
          timeout: 8_000,
          killSignal: "SIGKILL",
          maxBuffer: 128 * 1024,
          env: { PATH: process.env.PATH, OMP_THREAD_LIMIT: "1" },
        },
        (error, stdout) => resolve(error ? null : stdout),
      );
      proc.stdin?.on("error", () => {});
      proc.stdin?.end(bytes);
    });
    if (output === null) return { status: "unavailable" } as const;
    const suggestion = parseWagePage(output);
    return suggestion
      ? ({ status: "suggestion", suggestion } as const)
      : ({ status: "unconfirmed" } as const);
  } finally {
    busy = false;
  }
}
