// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads a bounded sample of checked scan pages with local neural OCR.
 * @module domain/mailroom/neural_reader
 * @remarks Data handled: page images travel over local pipes; raw recognized text is neither returned nor retained.
 * Access: invoked only for authorized mailroom work, on pages selected for one item.
 */
import { execFile } from "node:child_process";
import type { PageRef } from "./manifest.js";

export interface ReadResult {
  status: "heading_found" | "manual_review" | "unavailable";
  scannedPages: PageRef[];
  heading: { page: PageRef; pattern: "snap_application_heading" } | null;
}

const snapHeading =
  /^(?:(?:food assistance |food benefits )?snap application|(?:application for (?:the )?)supplemental nutrition assistance program(?: \(snap\))?|solicitud (?:de|para) snap|solicitud para el programa de asistencia nutricional suplementaria)$/i;
const deadlineMs = 15_000;
let readerBusy = false;

function command(
  file: string,
  args: string[],
  input: Buffer,
  maxBuffer: number,
  deadline: number,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const timeout = deadline - Date.now();
    if (timeout <= 0) return reject(new Error("Local scan reading timed out."));
    const child = execFile(
      file,
      args,
      {
        encoding: "buffer",
        maxBuffer,
        timeout,
        killSignal: "SIGKILL",
        env: {
          PATH: process.env.PATH,
          LC_ALL: "C.UTF-8",
          OMP_THREAD_LIMIT: "1",
          TESSDATA_PREFIX: process.env.TESSDATA_PREFIX,
        },
      },
      (error, stdout) => {
        if (error)
          reject(
            new Error("The local scan process did not finish.", {
              cause: error,
            }),
          );
        else resolve(stdout);
      },
    );
    child.stdin?.on("error", reject);
    child.stdin?.end(input);
  });
}

export async function readMailHeading(
  pdf: Buffer,
  pages: PageRef[],
): Promise<ReadResult | "busy"> {
  if (readerBusy) return "busy";
  readerBusy = true;
  const scannedPages: PageRef[] = [];
  const end = Date.now() + deadlineMs;
  try {
    for (const [index, page] of pages.entries()) {
      const number = String(index + 1);
      const gray = await command(
        "pdftoppm",
        [
          "-f",
          number,
          "-l",
          number,
          "-singlefile",
          "-scale-to",
          "2200",
          "-gray",
          "-",
        ],
        pdf,
        6 * 1024 * 1024,
        end,
      );
      const text = await command(
        "tesseract",
        ["stdin", "stdout", "--oem", "1", "-l", "eng+spa", "--psm", "3"],
        gray,
        64 * 1024,
        end,
      );
      scannedPages.push(page);
      const lines = text
        .toString("utf8")
        .normalize("NFKC")
        .split(/\n+/)
        .map((line) => line.trim().replace(/\s+/g, " "));
      if (lines.some((line) => snapHeading.test(line))) {
        return {
          status: "heading_found",
          scannedPages,
          heading: { page, pattern: "snap_application_heading" },
        };
      }
    }
    return { status: "manual_review", scannedPages, heading: null };
  } catch {
    return { status: "unavailable", scannedPages, heading: null };
  } finally {
    readerBusy = false;
  }
}
