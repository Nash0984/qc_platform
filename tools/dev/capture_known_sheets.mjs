// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Captures known workbooks through injected official connector proxies with hashes and version checks.
 * @module tools/dev/capture_known_sheets
 * @remarks
 * Data handled: complete workbook grid values, formats and source metadata.
 * Access: authorized developer SDK wrapper only; receives connector proxies, never credentials.
 * Read-only, resumable capture of the already discovered native workbook cohort.
 * Receives official connector proxies from the execution sandbox; never credentials.
 * Captures all grid fields, checks Drive versions, and never evaluates formulas.
 */
import { createHash } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { readFile, writeFile, mkdir, rename, unlink } from "node:fs/promises";
import path from "node:path";

const ROOT = "generated-artifacts/source-census/sheets/portfolio";
const QUEUE = "generated-artifacts/queues/sheets-known-source-ids.json";
const STATE = "generated-artifacts/queues/sheets-capture-state.json";
const MAX_BYTES = 128 * 1024 * 1024;
const safeId = (id) =>
  typeof id === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(id);

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return fallback;
  }
}

async function saveJson(file, value) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file + ".tmp", JSON.stringify(value, null, 2) + "\n");
  await rename(file + ".tmp", file);
}

async function responseToFile(response, target) {
  const hash = createHash("sha256");
  let bytes = 0;
  const handle = await import("node:fs/promises").then((fs) =>
    fs.open(target, "w"),
  );
  try {
    if (!response.body?.getReader) {
      throw new Error("Connector did not expose a bounded streaming response.");
    }
    const reader = response.body.getReader();
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        bytes += next.value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          throw new Error("Response needs bounded grid-range capture.");
        }
        hash.update(next.value);
        await handle.writeFile(next.value);
      }
    } finally {
      reader.releaseLock();
    }
  } finally {
    await handle.close();
  }
  return { sha256: hash.digest("hex"), bytes };
}

export async function captureKnownSheets({ drive, sheets, limit = 20 }) {
  const queue = await readJson(QUEUE);
  const state = await readJson(STATE, { attempts: {}, lastSheetsReadAt: 0 });
  const result = {
    attempted: 0,
    captured: 0,
    reused: 0,
    unstable: 0,
    errors: [],
  };
  for (const source of queue.pending) {
    if (result.attempted >= limit) break;
    const id = source.id;
    if (!safeId(id))
      throw new Error("Invalid provider identity in saved census.");
    const folder = path.join(ROOT, id);
    const manifestPath = path.join(folder, "manifest.json");
    const manifest = await readJson(manifestPath, {
      sourceId: id,
      captureMethod:
        "Sheets full grid, all sheets; Drive versions before and after; no semantic review implied",
      observations: [],
    });
    if (manifest.sourceId !== id)
      throw new Error("Workbook identity mismatch.");
    if (!Array.isArray(manifest.observations)) {
      throw new Error("Invalid saved workbook observation list.");
    }
    const existing = manifest.observations.find(
      (x) => x.coherent === true && x.captureStatus === "full_grid_captured",
    );
    if (existing) {
      if (!/^[a-f0-9]{64}$/.test(existing.sha256)) {
        throw new Error("Invalid saved workbook byte identity.");
      }
      const raw = await readFile(path.join(folder, existing.sha256 + ".json"));
      if (
        raw.length !== existing.bytes ||
        createHash("sha256").update(raw).digest("hex") !== existing.sha256
      ) {
        throw new Error(
          "Saved workbook bytes do not match the prior observation.",
        );
      }
      const body = JSON.parse(raw.toString("utf8"));
      if (body.spreadsheetId !== id || !Array.isArray(body.sheets)) {
        throw new Error("Saved workbook content identity does not match.");
      }
      result.reused++;
      continue;
    }
    if ((state.attempts[id] ?? 0) >= 2) continue;
    result.attempted++;
    state.attempts[id] = (state.attempts[id] ?? 0) + 1;
    const temporary = path.join(folder, "pending-response.json");
    try {
      await mkdir(folder, { recursive: true });
      const endpoint =
        "/drive/v3/files/" +
        encodeURIComponent(id) +
        "?fields=id,mimeType,size,version,modifiedTime,trashed";
      const beforeResponse = await drive(endpoint);
      if (!beforeResponse.ok)
        throw new Error("Drive metadata HTTP " + beforeResponse.status);
      const before = await beforeResponse.json();
      if (before.id !== id || !/^\d{1,30}$/.test(before.version ?? "")) {
        throw new Error("Drive did not provide a bound workbook version.");
      }
      const delay = Math.max(0, 1250 - (Date.now() - state.lastSheetsReadAt));
      if (delay) await pause(delay);
      state.lastSheetsReadAt = Date.now();
      await saveJson(STATE, state);
      const response = await sheets(
        "/v4/spreadsheets/" + encodeURIComponent(id) + "?includeGridData=true",
      );
      if (!response.ok)
        throw new Error("Sheets full-grid HTTP " + response.status);
      const identity = await responseToFile(response, temporary);
      const body = await readJson(temporary);
      if (body.spreadsheetId !== id || !Array.isArray(body.sheets)) {
        throw new Error(
          "Full-grid response did not match the requested workbook.",
        );
      }
      const afterResponse = await drive(endpoint);
      if (!afterResponse.ok)
        throw new Error(
          "Drive post-read metadata HTTP " + afterResponse.status,
        );
      const after = await afterResponse.json();
      if (after.id !== id || !/^\d{1,30}$/.test(after.version ?? "")) {
        throw new Error("Drive post-read identity or version did not match.");
      }
      const coherent = before.version === after.version;
      const target = path.join(folder, identity.sha256 + ".json");
      await rename(temporary, target);
      await saveJson(
        path.join(
          folder,
          identity.sha256 +
            ".v" +
            before.version +
            "-v" +
            after.version +
            ".metadata.json",
        ),
        { before, after },
      );
      const observation = {
        ...identity,
        capturedAt: new Date().toISOString(),
        version: before.version,
        versionAfter: after.version,
        coherent,
        inspection: "discovered_unread",
        captureStatus: "full_grid_captured",
        sheets: body.sheets.map((sheet) => ({
          id: sheet.properties?.sheetId,
          title: sheet.properties?.title,
          hidden: sheet.properties?.hidden ?? false,
          allocatedGrid: sheet.properties?.gridProperties,
          returnedGridRowSlots: (sheet.data ?? []).reduce(
            (n, block) => n + (block.rowData?.length ?? 0),
            0,
          ),
        })),
      };
      if (
        !manifest.observations.some(
          (x) =>
            x.sha256 === identity.sha256 &&
            x.version === before.version &&
            x.versionAfter === after.version,
        )
      )
        manifest.observations.push(observation);
      await saveJson(manifestPath, manifest);
      if (coherent)
        state.errors = (state.errors ?? []).filter((x) => x.sourceId !== id);
      coherent ? result.captured++ : result.unstable++;
    } catch (error) {
      const entry = {
        sourceId: id,
        message: String(error.message),
        capturedAt: new Date().toISOString(),
      };
      result.errors.push(entry);
      state.errors = [
        ...(state.errors ?? []).filter((x) => x.sourceId !== id),
        entry,
      ];
      await unlink(temporary).catch((error) => {
        if (error.code !== "ENOENT") throw error;
      });
    }
    await saveJson(STATE, state);
  }
  return result;
}
