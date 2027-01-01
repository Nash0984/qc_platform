// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests document screening: a blurred test picture is flagged with a plain reason and a wrong document type is flagged for its item (X-5.1); PNG, JPEG, WebP, TIFF and HEIC pictures get the blank, blurry, too-small and damaged checks, and unsupported HEIC profiles go to manual review; a PNG decompression bomb and any picture over `documents.maxImagePixels` are refused from the header, on screening and on upload; a flag is advice that a non-uploader confirms or dismisses with who and when kept (X-5.2), and the checks are measured against a labelled sample whose result is on file (X-5.4).
 * @module document_screening.verify.test
 * @see X-5.1; X-5.2; X-5.4
 * @remarks
 * Data handled: synthetic picture bytes and short text files made in the test; nothing real.
 * Access: the tests run as a reviewer who uploads, a supervisor who decides flags and a director who records a measurement.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crc32, createDeflate, deflateSync } from "node:zlib";
import { Transformer } from "@napi-rs/image";
import { AgencyConfigSchema, loadStateConfig } from "../server/config.js";
import { bootWorld } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { DocumentService } from "../server/domain/documents/service.js";
import { DOC_TYPE_LABEL } from "../server/domain/documents/reference.js";
import { DocumentScreeningService } from "../server/domain/documents/screening.js";
import {
  pictureHeader,
  screenFile,
  tooManyPixels,
} from "../server/domain/documents/screen_file.js";

/** A grey 8-bit PNG of `n` by `n` pixels; `px(x, y)` gives each pixel's grey value. */
function png(n: number, px: (x: number, y: number) => number): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const t = Buffer.from(type, "latin1");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  const raw = Buffer.alloc((n + 1) * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) raw[y * (n + 1) + 1 + x] = px(x, y);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
const MAX_PIXELS = loadStateConfig().documents.maxImagePixels;
const CTX = { today: "2026-10-17", maxImagePixels: MAX_PIXELS };
// A smooth ramp has no edges (blurred); a 2-pixel checkerboard is all edges (sharp).
const blurred = png(640, (x) => Math.floor((x / 640) * 255));
const sharp = png(640, (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 230 : 20));
const heic8Bit = readFileSync(
  new URL("./fixtures/basic-8bit-srgb.heic", import.meta.url),
);
const heic10Bit = readFileSync(
  new URL("./fixtures/display-p3-10bit.heic", import.meta.url),
);
const heicRotated = readFileSync(
  new URL("./fixtures/orientation-6.heic", import.meta.url),
);

test("X-5.1: a blurred test image is flagged with a plain reason, a sharp one is not, and a wrong document type is flagged for its item", async () => {
  assert.deepEqual(await screenFile(blurred, "image/png", CTX), [
    {
      code: "blurry",
      reason:
        "The picture looks blurry: its edges are soft. Ask for a clearer copy.",
    },
  ]);
  assert.deepEqual(await screenFile(sharp, "image/png", CTX), []);
  assert.deepEqual(
    await screenFile(sharp, "image/png", {
      ...CTX,
      docType: "LEASE",
      acceptedTypes: ["PAYSTUB"],
      requirementTitle: "wages",
    }),
    [
      {
        code: "wrong_type",
        reason:
          "This kind of document (LEASE) is not on the list that proves wages.",
      },
    ],
  );
});

const b64 = (s: string) => Buffer.from(s).toString("base64");
async function world() {
  const env = await bootWorld();
  const scenario = await createCaseEligibilityScenario(env, { caseCount: 6 });
  const { cfg, db, audit, auth, svc } = env;
  const P = (role: keyof typeof scenario.ids) =>
    auth.principalOf(scenario.ids[role], 2, new Date());
  const docs = new DocumentService(db, cfg, audit, () => "2026-10-17");
  const screening = new DocumentScreeningService(
    db,
    cfg,
    audit,
    docs,
    () => "2026-10-17",
  );
  const r1 = await P("reviewerOne");
  const caseId = (await svc.list(r1))[0].id;
  const up = await docs.upload(r1, caseId, {
    docType: "PAYSTUB",
    title: "Short note",
    fileName: "note.txt",
    mediaType: "text/plain",
    contentBase64: b64("hi"),
  });
  return { db, cfg, audit, P, screening, r1, caseId, docId: up.documentId };
}

test("X-5.2: a flag is advice; a person other than the uploader dismisses it with a reason and the flag shows who and when", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const run = await w.screening.run(sup, w.docId, {});
  assert.deepEqual(
    run.flags.map((f) => f.code),
    ["too_short"],
  );
  const open = (await w.screening.forCase(sup, w.caseId)).flags;
  assert.equal(open.length, 1);
  assert.equal(open[0].status, "open");
  assert.equal(open[0].decidedBy, null);

  // The uploader cannot decide, and a dismissal needs a reason.
  await assert.rejects(
    () => w.screening.decide(w.r1, open[0].id, { outcome: "confirmed" }),
    (e: { code: string; status: number }) => e.status >= 400 && e.status < 500,
  );
  await assert.rejects(
    () => w.screening.decide(sup, open[0].id, { outcome: "dismissed" }),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "note_required" && e.status === 422,
  );
  assert.equal(
    (await w.screening.forCase(sup, w.caseId)).flags[0].status,
    "open",
  );
  await w.screening.decide(sup, open[0].id, {
    outcome: "dismissed",
    note: "A short note is enough for this item",
  });
  const done = (await w.screening.forCase(sup, w.caseId)).flags[0];
  assert.equal(done.status, "dismissed");
  assert.equal(done.decidedBy, "Test Supervisor");
  assert.ok(done.decidedAt);
  assert.equal(done.note, "A short note is enough for this item");
  await assert.rejects(
    () => w.screening.decide(sup, open[0].id, { outcome: "confirmed" }),
    (e: { code?: string }) => e.code === "already_decided",
  );
});

test("X-5.4: flags are not yet measured until a labelled sample is measured, and the measured agreement is on file", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const dir = await w.P("director");
  assert.equal((await w.screening.run(sup, w.docId, {})).measured, false);
  assert.equal(await w.screening.latestMeasurement(), null);

  const long = "This text file holds enough words to pass";
  const sample = (name: string, text: string, expected: string[]) => ({
    fileName: name,
    mediaType: "text/plain" as const,
    contentBase64: b64(text),
    expected,
  });
  const samples = [
    sample("a.txt", "hi", ["too_short"]),
    sample("b.txt", "ok", ["too_short"]),
    sample("c.txt", long, []),
    sample("d.txt", long + " again", []),
    sample("e.txt", "no", []), // the State expected no flag; the check raises one
  ];
  // Fewer than 5 samples are refused.
  await assert.rejects(() =>
    w.screening.measure(dir, { samples: samples.slice(0, 4) }),
  );
  const m = await w.screening.measure(dir, { samples });
  assert.equal(m.sampleSize, 5);
  assert.equal(m.agreement, 80);
  assert.deepEqual(m.byFlag, [
    {
      code: "too_short",
      expected: 2,
      raised: 3,
      matched: 2,
      missed: 0,
      extra: 1,
    },
  ]);
  assert.deepEqual(
    {
      ...(await w.screening.latestMeasurement()),
      id: undefined,
      runAt: undefined,
    },
    { id: undefined, runAt: undefined, sampleSize: 5, agreement: 80 },
  );
  assert.equal((await w.screening.run(sup, w.docId, {})).measured, true);
  // A supervisor cannot record a measurement.
  await assert.rejects(
    () => w.screening.measure(sup, { samples }),
    (e: { status?: number }) => e.status === 403,
  );
  // SEC-124: reject traversal names, invalid base64, and files over maxUploadBytes.
  await assert.rejects(() =>
    w.screening.measure(dir, {
      samples: samples.map((x, i) =>
        i === 0 ? { ...x, fileName: "../escape.txt" } : x,
      ),
    }),
  );
  await assert.rejects(
    () =>
      w.screening.measure(dir, {
        samples: samples.map((x, i) =>
          i === 0 ? { ...x, contentBase64: "not-valid!" } : x,
        ),
      }),
    (e: { code?: string; status?: number }) =>
      e.code === "bad_content" && e.status === 400,
  );
  const oldMax = w.cfg.documents.maxUploadBytes;
  w.cfg.documents.maxUploadBytes = 10;
  try {
    await assert.rejects(
      () => w.screening.measure(dir, { samples }),
      (e: { code?: string; status?: number }) =>
        e.code === "too_large" && e.status === 413,
    );
  } finally {
    w.cfg.documents.maxUploadBytes = oldMax;
  }
  const infectedDocs = new DocumentService(
    w.db,
    w.cfg,
    w.audit,
    () => "2026-10-17",
    {
      id: "fake-infected",
      scan: () =>
        Promise.resolve({ outcome: "virus_found", signatures: ["EICAR"] }),
      poll: () =>
        Promise.resolve({ outcome: "virus_found", signatures: ["EICAR"] }),
    },
  );
  const infectedScreening = new DocumentScreeningService(
    w.db,
    w.cfg,
    w.audit,
    infectedDocs,
    () => "2026-10-17",
  );
  await assert.rejects(
    () => infectedScreening.measure(dir, { samples }),
    (e: { code?: string; status?: number }) =>
      e.code === "virus_found" && e.status === 422,
  );
  const pendingDocs = new DocumentService(
    w.db,
    w.cfg,
    w.audit,
    () => "2026-10-17",
    {
      id: "fake-pending",
      scan: () => Promise.resolve({ outcome: "pending", reference: "job-123" }),
      poll: () => Promise.resolve({ outcome: "pending", reference: "job-123" }),
    },
  );
  const pendingScreening = new DocumentScreeningService(
    w.db,
    w.cfg,
    w.audit,
    pendingDocs,
    () => "2026-10-17",
  );
  await assert.rejects(
    () => pendingScreening.measure(dir, { samples }),
    (e: { code?: string; status?: number }) =>
      e.code === "async_scan_pending" && e.status === 409,
  );
});

test("a wrong kind is named in words, not by its code", async () => {
  const r = await screenFile(sharp, "image/png", {
    ...CTX,
    docType: "PAYSTUB",
    acceptedTypes: ["W2"],
    requirementTitle: "wages",
  });
  assert.equal(
    r[0].reason,
    `This kind of document (${DOC_TYPE_LABEL.PAYSTUB}) is not on the list that proves wages.`,
  );
});

/** A raw grey picture of `n` by `n` pixels in the given output format. */
async function picture(
  n: number,
  px: (x: number, y: number) => number,
  format: "jpeg" | "webp" | "tiff",
): Promise<Buffer> {
  const raw = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const offset = (y * n + x) * 4;
      const value = px(x, y);
      raw[offset] = value;
      raw[offset + 1] = value;
      raw[offset + 2] = value;
      raw[offset + 3] = 255;
    }
  const image = Transformer.fromRgbaPixels(raw, n, n);
  if (format === "jpeg") return image.jpeg(95);
  return format === "webp" ? image.webp() : image.tiff();
}
const codes = async (b: Buffer, type: string, ctx = CTX) =>
  (await screenFile(b, type, ctx)).map((f) => f.code);

test("JPEG pictures are measured, not guessed: blank and blurry are flagged, a sharp one passes, a cut-off one is damaged", async () => {
  const flat = await picture(640, () => 128, "jpeg");
  assert.deepEqual(await screenFile(flat, "image/jpeg", CTX), [
    {
      code: "blank",
      reason: "The picture looks blank: almost every part is the same shade.",
    },
  ]);
  const ramp = await picture(640, (x) => Math.floor((x / 640) * 255), "jpeg");
  assert.deepEqual(await codes(ramp, "image/jpeg"), ["blurry"]);
  const crisp = await picture(
    640,
    (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 230 : 20),
    "jpeg",
  );
  assert.deepEqual(await codes(crisp, "image/jpeg"), []);
  const small = await picture(
    300,
    (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 230 : 20),
    "jpeg",
  );
  assert.deepEqual(await screenFile(small, "image/jpeg", CTX), [
    {
      code: "low_resolution",
      reason:
        "The picture is only 300 by 300 pixels. Small print may not be readable.",
    },
  ]);
  assert.deepEqual(
    await screenFile(crisp.subarray(0, crisp.length - 400), "image/jpeg", CTX),
    [
      {
        code: "damaged",
        reason:
          "The picture file is cut off before its end. Ask for a new copy.",
      },
    ],
  );
  // A phone picture carries a small preview with an end marker of its own, so a marker inside the file does not prove the file is whole.
  const preview = Buffer.concat([
    Buffer.from([0xff, 0xe1, 0, 14]),
    Buffer.from("Exif\0\0"),
    Buffer.from([0xff, 0xd8, 0, 0, 0xff, 0xd9]),
  ]);
  const phone = Buffer.concat([
    crisp.subarray(0, 2),
    preview,
    crisp.subarray(2),
  ]);
  assert.deepEqual(await codes(phone, "image/jpeg"), []);
  assert.deepEqual(
    await codes(phone.subarray(0, phone.length >> 1), "image/jpeg"),
    ["damaged"],
  );
  // Bytes after the end marker are common and harmless.
  assert.deepEqual(
    await codes(Buffer.concat([crisp, Buffer.from("extra")]), "image/jpeg"),
    [],
  );
  // Stray bytes between segments do not stop a decoder, so they are not damage.
  const scan = crisp.indexOf(Buffer.from([0xff, 0xda]));
  for (const stray of [[0x00], [0xff, 0x00], [0xff]])
    assert.deepEqual(
      await codes(
        Buffer.concat([
          crisp.subarray(0, scan),
          Buffer.from(stray),
          crisp.subarray(scan),
        ]),
        "image/jpeg",
      ),
      [],
    );
  // Damage that breaks the segment list is caught at each place it can break.
  for (const [name, broken] of [
    ["a segment without its marker", [0xff, 0xd8, 0x00, 0x00, 0xff, 0xd9]],
    [
      "a restart marker outside picture data",
      [0xff, 0xd8, 0xff, 0xd0, 0xff, 0xd9],
    ],
    ["a segment with no length", [0xff, 0xd8, 0xff, 0xff, 0xe0]],
    ["a length too short", [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x01, 0xff, 0xd9]],
  ] as const)
    assert.deepEqual(
      await codes(
        Buffer.concat([Buffer.from(broken), crisp.subarray(2)]),
        "image/jpeg",
      ),
      ["damaged"],
      name,
    );
  assert.deepEqual(
    await screenFile(Buffer.from("not a picture"), "image/jpeg", CTX),
    [
      {
        code: "damaged",
        reason: "The picture file has no readable size. Ask for a new copy.",
      },
    ],
  );
});

test("WebP and TIFF pictures get the same blank and blurry checks", async () => {
  for (const [format, type] of [
    ["webp", "image/webp"],
    ["tiff", "image/tiff"],
  ] as const) {
    const flat = await picture(640, () => 128, format);
    assert.deepEqual(await codes(flat, type), ["blank"], format);
    const ramp = await picture(640, (x) => Math.floor((x / 640) * 255), format);
    assert.deepEqual(await codes(ramp, type), ["blurry"], format);
  }
});

test("HEIC 8-bit images are screened; unsupported 10-bit images are sent for manual review", async () => {
  assert.deepEqual(pictureHeader(heic8Bit), {
    format: "heif",
    width: 1600,
    height: 1200,
  });
  assert.deepEqual(await codes(heic8Bit, "image/heic"), []);
  assert.deepEqual(pictureHeader(heicRotated), {
    format: "heif",
    width: 1200,
    height: 800,
  });
  const rotatedFlags = await codes(heicRotated, "image/heic");
  assert.equal(rotatedFlags.includes("manual_review"), false);
  assert.equal(rotatedFlags.includes("damaged"), false);
  assert.deepEqual(await screenFile(heic10Bit, "image/heic", CTX), [
    {
      code: "manual_review",
      reason:
        "The picture uses a format the automatic checker cannot safely read. A reviewer must check it manually.",
    },
  ]);
});

/** A grey PNG that says it is `n` by `n` pixels, built row by row so the test never holds the decoded size. */
async function bomb(n: number): Promise<Buffer> {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  const z = createDeflate({ level: 9 });
  const parts: Buffer[] = [];
  z.on("data", (c: Buffer) => parts.push(c));
  const done = new Promise((r) => z.on("end", r));
  const row = Buffer.alloc(n + 1);
  for (let y = 0; y < n; y++) z.write(row);
  z.end();
  await done;
  const chunk = (type: string, body: Buffer) => {
    const t = Buffer.from(type, "latin1");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", Buffer.concat(parts)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

test("a PNG decompression bomb (small file, huge pixel count) is refused without decoding it", async () => {
  const n = 12_000;
  const b = await bomb(n);
  assert.ok(b.length < 1_000_000, `the file is small (${b.length} bytes)`);
  const before = process.memoryUsage().rss;
  const flags = await screenFile(b, "image/png", CTX);
  const grew = process.memoryUsage().rss - before;
  assert.deepEqual(flags, [
    { code: "damaged", reason: tooManyPixels(n * n, MAX_PIXELS) },
  ]);
  assert.match(flags[0].reason, /Scan it again at a lower resolution/);
  assert.deepEqual(
    await screenFile(b, "image/png", {
      ...CTX,
      maxImagePixels: 268_402_689,
    }),
    [
      {
        code: "manual_review",
        reason:
          "The picture uses a format the automatic checker cannot safely read. A reviewer must check it manually.",
      },
    ],
  );
  // Decoding would need n * n = 144,000,000 bytes; refusing from the header needs almost none.
  assert.ok(grew < 32_000_000, `memory grew by ${grew} bytes`);
});

test("documents.maxImagePixels: the default, an override, a refused value, and the limit applied to a picture", async () => {
  const base = loadStateConfig();
  assert.equal(base.documents.maxImagePixels, 100_000_000);
  const ok = AgencyConfigSchema.safeParse({
    ...base,
    documents: { ...base.documents, maxImagePixels: 20_000_000 },
  });
  assert.equal(ok.success && ok.data.documents.maxImagePixels, 20_000_000);
  for (const bad of [1000, 300_000_000])
    assert.equal(
      AgencyConfigSchema.safeParse({
        ...base,
        documents: { ...base.documents, maxImagePixels: bad },
      }).success,
      false,
      String(bad),
    );
  const side = 640 * 640;
  assert.deepEqual(
    await codes(sharp, "image/png", { ...CTX, maxImagePixels: side }),
    [],
  );
  assert.deepEqual(
    await screenFile(sharp, "image/png", { ...CTX, maxImagePixels: side - 1 }),
    [{ code: "damaged", reason: tooManyPixels(side, side - 1) }],
  );
});

test("an upload over the pixel limit is refused with words that ask for a lower resolution", async () => {
  const env = await bootWorld((c) => {
    c.documents.maxImagePixels = 360_000;
  });
  const { cfg, db, audit, auth, svc } = env;
  const scenario = await createCaseEligibilityScenario(env, { caseCount: 6 });
  const r1 = await auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  const docs = new DocumentService(db, cfg, audit, () => "2026-10-17");
  const caseId = (await svc.list(r1))[0].id;
  const up = (mediaType: string, b: Buffer) =>
    docs.upload(r1, caseId, {
      docType: "PAYSTUB",
      title: "Pay stub",
      fileName: "stub",
      mediaType,
      contentBase64: b.toString("base64"),
    });
  await assert.rejects(
    up("image/png", sharp),
    (e: { status?: number; message?: string }) =>
      e.status === 413 && e.message === tooManyPixels(640 * 640, 360_000),
  );
  await assert.rejects(
    up("image/webp", sharp),
    /do not match the declared type/,
  );
  const ok = await up(
    "image/png",
    png(600, (x, y) => ((x + y) % 2 ? 230 : 20)),
  );
  assert.equal(ok.version, 1);
});

test("age, dates, a cut-off PDF, one short side and a wrong format are flagged", async () => {
  const c = async (b: Buffer, type: string, over = {}) =>
    (await screenFile(b, type, { ...CTX, ...over })).map((f) => f.code);
  const limit = { maxAgeDays: 30 };
  assert.deepEqual(await c(sharp, "image/png", limit), ["no_period"]);
  assert.deepEqual(
    await c(sharp, "image/png", { ...limit, periodEnd: "2026-09-17" }),
    [],
  );
  assert.deepEqual(
    await c(sharp, "image/png", { ...limit, periodEnd: "2026-09-16" }),
    ["out_of_date"],
  );
  assert.deepEqual(await c(Buffer.from("%PDF-1.7 /Font"), "application/pdf"), [
    "damaged",
  ]);
  assert.deepEqual(await c(sharp, "image/jpeg"), ["damaged"]);
  assert.deepEqual(await c(sharp, "image/webp"), ["damaged"]);
  const wide = new Uint8Array(1000 * 300 * 4).map((_, i) =>
    i % 4 === 3 ? 255 : (i >> 3) % 2 ? 230 : 20,
  );
  assert.deepEqual(
    await c(
      await Transformer.fromRgbaPixels(wide, 1000, 300).png(),
      "image/png",
    ),
    ["low_resolution"],
  );
});
