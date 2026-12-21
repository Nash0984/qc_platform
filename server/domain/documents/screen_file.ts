// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks one uploaded file and says in plain words what looks wrong: cut off or damaged, too many pixels to open, blank, too small to read, blurry, wrong kind of document for the item, or too old. Pictures (PNG, JPEG, WebP, TIFF, HEIC/HEIF) are opened with sharp under the jurisdiction's pixel limit; it uses only the file's bytes and the item's rules, and nothing leaves the system.
 * @module domain/documents/screen_file
 * @see X-5.1
 * @remarks
 * Data handled: the bytes of an uploaded document, read in memory only; it returns flag codes and reasons, never file content.
 * Access: none of its own; the screening service decides who may run it. A flag is advice and never changes a document.
 */
import sharp from "sharp";
import { DOC_TYPE_LABEL } from "./reference.js";

export interface Flag {
  code: string;
  reason: string;
}
export interface ScreenContext {
  docType?: string;
  acceptedTypes?: string[];
  requirementTitle?: string;
  maxAgeDays?: number | null;
  periodEnd?: string | null;
  today: string;
  /** The jurisdiction's `documents.maxImagePixels`: a picture with more pixels is not opened (sharp `limitInputPixels`). */
  maxImagePixels: number;
}

export const FLAG_CODES = [
  "damaged",
  "blank",
  "low_resolution",
  "blurry",
  /** No longer raised: sharp measures JPEG sharpness directly. Kept so flags stored before that still read. */
  "low_detail",
  "too_short",
  "wrong_type",
  "out_of_date",
  "no_period",
] as const;
/** Each picture media type an upload may declare, and the format name sharp reports for its bytes. */
export const IMAGE_FORMATS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "image/tiff": "tiff",
  "image/heic": "heif",
  "image/heif": "heif",
};
const MIN_SIDE = 600;
const BLUR_BELOW = 40;
const BLANK_SPREAD_BELOW = 5;
const DAMAGED =
  "The picture file is damaged or cut off, so it cannot be read. Ask for a new copy.";

/** The plain-words answer for a picture with more pixels than the jurisdiction allows. */
export function tooManyPixels(pixels: number, max: number): string {
  return `The picture has ${pixels.toLocaleString("en-US")} pixels, more than the limit of ${max.toLocaleString("en-US")}. Scan it again at a lower resolution, such as 300 dots per inch.`;
}

/** A picture's format and size from its header alone; no pixel is decoded. Null when sharp cannot read the header. */
export async function pictureHeader(
  bytes: Buffer,
): Promise<{ format: string; width: number; height: number } | null> {
  try {
    const m = await sharp(bytes, { limitInputPixels: false }).metadata();
    return m.width && m.height
      ? { format: m.format, width: m.width, height: m.height }
      : null;
  } catch {
    return null;
  }
}

type Picture =
  | { ok: true; width: number; height: number; grey: Uint8Array }
  | { ok: false; flag: Flag };

/**
 * Opens a picture with sharp (libvips) and returns its size and one grey value per pixel.
 * The header is read first, and a picture over `maxPixels` is refused before any pixel is decoded,
 * so a small file that claims a huge size (a decompression bomb) never fills memory.
 * sharp's `limitInputPixels` repeats the limit on the decode.
 */
async function readPicture(
  bytes: Buffer,
  mediaType: string,
  maxPixels: number,
): Promise<Picture> {
  const head = await pictureHeader(bytes);
  if (!head)
    return {
      ok: false,
      flag: {
        code: "damaged",
        reason:
          mediaType === "image/jpeg"
            ? "The picture file has no readable size. Ask for a new copy."
            : DAMAGED,
      },
    };
  if (head.width * head.height > maxPixels)
    return {
      ok: false,
      flag: {
        code: "damaged",
        reason: tooManyPixels(head.width * head.height, maxPixels),
      },
    };
  try {
    const { data, info } = await sharp(bytes, {
      limitInputPixels: maxPixels,
      failOn: "warning",
    })
      .removeAlpha()
      .toColourspace("b-w")
      .raw({ depth: "uchar" })
      .toBuffer({ resolveWithObject: true });
    const grey =
      info.channels === 1
        ? new Uint8Array(data.buffer, data.byteOffset, data.length)
        : Uint8Array.from(
            { length: info.width * info.height },
            (_, k) => data[k * info.channels],
          );
    return { ok: true, width: info.width, height: info.height, grey };
  } catch {
    return {
      ok: false,
      flag: {
        code: "damaged",
        reason:
          mediaType === "image/jpeg"
            ? "The picture file is cut off before its end. Ask for a new copy."
            : DAMAGED,
      },
    };
  }
}

/** Spread of grey values and the variance of the Laplacian: a low second number means few sharp edges. */
function sharpness(
  g: ArrayLike<number> & Iterable<number>,
  w: number,
  h: number,
): { spread: number; lap: number } {
  let sum = 0,
    sq = 0;
  for (const v of g) {
    sum += v;
    sq += v * v;
  }
  const mean = sum / g.length;
  const spread = Math.sqrt(Math.max(0, sq / g.length - mean * mean));
  let ls = 0,
    lq = 0,
    n = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const v =
        4 * g[y * w + x] -
        g[y * w + x - 1] -
        g[y * w + x + 1] -
        g[(y - 1) * w + x] -
        g[(y + 1) * w + x];
      ls += v;
      lq += v * v;
      n++;
    }
  const lm = n ? ls / n : 0;
  return { spread, lap: n ? lq / n - lm * lm : 0 };
}

const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86_400_000,
  );

/** What looks wrong with this file, if anything. Same bytes and context always give the same flags. */
export async function screenFile(
  bytes: Buffer,
  mediaType: string,
  ctx: ScreenContext,
): Promise<Flag[]> {
  const out: Flag[] = [];
  if (mediaType in IMAGE_FORMATS) {
    const pic = await readPicture(bytes, mediaType, ctx.maxImagePixels);
    if (!pic.ok) out.push(pic.flag);
    else {
      if (pic.width < MIN_SIDE || pic.height < MIN_SIDE)
        out.push({
          code: "low_resolution",
          reason: `The picture is only ${pic.width} by ${pic.height} pixels. Small print may not be readable.`,
        });
      const s = sharpness(pic.grey, pic.width, pic.height);
      if (s.spread < BLANK_SPREAD_BELOW)
        out.push({
          code: "blank",
          reason:
            "The picture looks blank: almost every part is the same shade.",
        });
      else if (s.lap < BLUR_BELOW)
        out.push({
          code: "blurry",
          reason:
            "The picture looks blurry: its edges are soft. Ask for a clearer copy.",
        });
    }
  } else if (mediaType === "application/pdf") {
    const text = bytes.toString("latin1");
    if (!/%%EOF\s*$/.test(text.slice(-1024)))
      out.push({
        code: "damaged",
        reason: "The PDF is cut off before its end. Ask for a new copy.",
      });
    if (!/\/Font|\/Image|\/XObject/.test(text))
      out.push({
        code: "blank",
        reason: "The PDF has no text or pictures that could be found.",
      });
  } else if (mediaType === "text/plain") {
    if (bytes.toString("utf8").replace(/\s/g, "").length < 20)
      out.push({
        code: "too_short",
        reason: "The text file has almost no words in it.",
      });
  }
  if (
    ctx.acceptedTypes?.length &&
    ctx.docType &&
    !ctx.acceptedTypes.includes(ctx.docType)
  )
    out.push({
      code: "wrong_type",
      reason: `This kind of document (${DOC_TYPE_LABEL[ctx.docType] ?? ctx.docType}) is not on the list that proves ${ctx.requirementTitle ?? "this item"}.`,
    });
  if (ctx.maxAgeDays) {
    if (!ctx.periodEnd)
      out.push({
        code: "no_period",
        reason:
          "The document has no dates entered, so its age cannot be checked.",
      });
    else if (daysBetween(ctx.periodEnd, ctx.today) > ctx.maxAgeDays)
      out.push({
        code: "out_of_date",
        reason: `The document ends ${daysBetween(ctx.periodEnd, ctx.today)} days ago. The limit for this item is ${ctx.maxAgeDays} days.`,
      });
  }
  return out;
}
