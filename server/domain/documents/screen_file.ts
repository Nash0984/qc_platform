// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks one uploaded file and says in plain words what looks wrong: cut off or damaged, too many pixels to open, blank, too small to read, blurry, wrong kind of document for the item, or too old. Pictures (PNG, JPEG, WebP, TIFF, HEIC/HEIF) are checked locally under the jurisdiction's pixel limit; unsupported profiles go to manual review, and nothing leaves the system.
 * @module domain/documents/screen_file
 * @see X-5.1
 * @remarks
 * Data handled: the bytes of an uploaded document, read in memory only; it returns flag codes and reasons, never file content.
 * Access: none of its own; the screening service decides who may run it. A flag is advice and never changes a document.
 */
import { JsColorType, Transformer } from "@napi-rs/image";
import {
  decodeHeic,
  getHeicMetadata,
  isHeic,
  type HeicMetadata,
} from "@stacksjs/ts-heic";
import { imageSize } from "image-size";
import { endianness } from "node:os";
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
  /** The jurisdiction's `documents.maxImagePixels`: a picture with more pixels is not opened. */
  maxImagePixels: number;
}

export const FLAG_CODES = [
  "damaged",
  "blank",
  "low_resolution",
  "blurry",
  /** No longer raised: current checks measure sharpness from decoded pixels. Kept so older flags still read. */
  "low_detail",
  "too_short",
  "wrong_type",
  "out_of_date",
  "no_period",
  "manual_review",
] as const;
/** Each picture media type an upload may declare, and the format name its bytes must contain. */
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
/** Keep decoded pixel buffers below the native decoder's 512 MiB safety ceiling. */
const MAX_AUTOMATIC_DECODE_PIXELS = 100_000_000;
const DAMAGED =
  "The picture file is damaged or cut off, so it cannot be read. Ask for a new copy.";
const MANUAL_REVIEW =
  "The picture uses a format the automatic checker cannot safely read. A reviewer must check it manually.";
const CUT_OFF =
  "The picture file is cut off before its end. Ask for a new copy.";

/**
 * True when a JPEG's own segments run through to its end marker (ITU-T T.81, annex B). The decoder fills a missing
 * part with grey instead of failing, and a phone picture holds a small preview with an end marker of its own, so
 * finding an end marker somewhere in the file proves nothing. An unknown marker inside the picture data also fails.
 */
function jpegIsWhole(bytes: Buffer): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let at = 2;
  while (at + 1 < bytes.length) {
    // Decoders skip stray bytes before a marker, so they do not count as damage.
    at = bytes.indexOf(0xff, at);
    if (at < 0 || at + 1 >= bytes.length) return false;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++; // fill byte before a marker
      continue;
    }
    if (marker === 0x00) {
      at += 2; // a stray byte, not a marker
      continue;
    }
    if (marker === 0xd9) return true;
    // Only segments from SOF0 (C0) to COM (FE) carry a length; restart markers belong inside picture data.
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8)) return false;
    if (at + 4 > bytes.length) return false;
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2) return false;
    at += 2 + length;
    if (marker !== 0xda) continue;
    // Picture data: FF 00 is a plain FF byte and FF D0 to FF D7 are restart markers. Any other marker ends the scan.
    for (;;) {
      at = bytes.indexOf(0xff, at);
      if (at < 0 || at + 1 >= bytes.length) return false;
      const next = bytes[at + 1];
      if (next !== 0x00 && (next < 0xd0 || next > 0xd7)) break;
      at += 2;
    }
  }
  return false;
}

/** The plain-words answer for a picture with more pixels than the jurisdiction allows. */
export function tooManyPixels(pixels: number, max: number): string {
  return `The picture has ${pixels.toLocaleString("en-US")} pixels, more than the limit of ${max.toLocaleString("en-US")}. Scan it again at a lower resolution, such as 300 dots per inch.`;
}

interface PictureHeader {
  format: string;
  width: number;
  height: number;
  heic?: HeicMetadata;
}

/** Reads format and dimensions without decoding pixels. */
function inspectPictureHeader(bytes: Buffer): PictureHeader | null {
  try {
    if (isHeic(bytes)) {
      const heic = getHeicMetadata(bytes);
      const quarterTurn = heic.rotation % 2 === 1;
      return heic.width > 0 && heic.height > 0
        ? {
            format: "heif",
            width: quarterTurn ? heic.height : heic.width,
            height: quarterTurn ? heic.width : heic.height,
            heic,
          }
        : null;
    }
    const metadata = imageSize(bytes);
    if (!metadata.type) return null;
    const format =
      metadata.type === "jpg"
        ? "jpeg"
        : metadata.type === "heic" ||
            metadata.type === "heif" ||
            metadata.type === "avif"
          ? "heif"
          : metadata.type;
    return metadata.width > 0 && metadata.height > 0
      ? {
          format,
          width: metadata.width,
          height: metadata.height,
        }
      : null;
  } catch {
    return null;
  }
}

/** A picture's format and size from its header alone; no pixel is decoded. */
export function pictureHeader(
  bytes: Buffer,
): { format: string; width: number; height: number } | null {
  const header = inspectPictureHeader(bytes);
  return header
    ? { format: header.format, width: header.width, height: header.height }
    : null;
}

type Picture =
  | { ok: true; width: number; height: number; grey: Uint8Array }
  | { ok: false; flag: Flag };

/**
 * Returns one grey value per pixel. Header checks happen before pixel decoding,
 * so a small file that claims a huge size never fills memory.
 */
async function readPicture(
  bytes: Buffer,
  mediaType: string,
  maxPixels: number,
): Promise<Picture> {
  const head = inspectPictureHeader(bytes);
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
  if (head.format !== IMAGE_FORMATS[mediaType])
    return {
      ok: false,
      flag: { code: "damaged", reason: DAMAGED },
    };
  if (head.width * head.height > maxPixels)
    return {
      ok: false,
      flag: {
        code: "damaged",
        reason: tooManyPixels(head.width * head.height, maxPixels),
      },
    };
  if (head.width * head.height > MAX_AUTOMATIC_DECODE_PIXELS)
    return {
      ok: false,
      flag: { code: "manual_review", reason: MANUAL_REVIEW },
    };
  if (mediaType === "image/jpeg" && !jpegIsWhole(bytes))
    return { ok: false, flag: { code: "damaged", reason: CUT_OFF } };
  try {
    if (head.heic) {
      if (head.heic.bitDepth !== 8 || head.heic.hvcC?.chromaFormatIdc !== 1)
        return {
          ok: false,
          flag: { code: "manual_review", reason: MANUAL_REVIEW },
        };
      const decoded = decodeHeic(bytes, { strict: true });
      if (
        decoded.bitDepth !== 8 ||
        decoded.width !== head.width ||
        decoded.height !== head.height ||
        decoded.data.length !== decoded.width * decoded.height * 4
      )
        return {
          ok: false,
          flag: { code: "manual_review", reason: MANUAL_REVIEW },
        };
      const grey = new Uint8Array(decoded.width * decoded.height);
      for (let i = 0; i < grey.length; i++) {
        const offset = i * 4;
        grey[i] = Math.round(
          decoded.data[offset] * 0.2126 +
            decoded.data[offset + 1] * 0.7152 +
            decoded.data[offset + 2] * 0.0722,
        );
      }
      return { ok: true, width: decoded.width, height: decoded.height, grey };
    }

    const image = new Transformer(bytes).grayscale();
    const metadata = await image.metadata();
    const data = await image.rawPixels();
    const pixels = metadata.width * metadata.height;
    if (metadata.width !== head.width || metadata.height !== head.height)
      return {
        ok: false,
        flag: { code: "manual_review", reason: MANUAL_REVIEW },
      };
    const grey = new Uint8Array(pixels);
    const littleEndian = endianness() === "LE";
    const read16 = (offset: number) =>
      littleEndian ? data.readUInt16LE(offset) : data.readUInt16BE(offset);
    switch (metadata.colorType) {
      case JsColorType.L8:
        if (data.length !== pixels) break;
        grey.set(data);
        return { ok: true, width: head.width, height: head.height, grey };
      case JsColorType.La8:
        if (data.length !== pixels * 2) break;
        for (let i = 0; i < pixels; i++) grey[i] = data[i * 2];
        return { ok: true, width: head.width, height: head.height, grey };
      case JsColorType.L16:
        if (data.length !== pixels * 2) break;
        for (let i = 0; i < pixels; i++)
          grey[i] = Math.round(read16(i * 2) / 257);
        return { ok: true, width: head.width, height: head.height, grey };
      case JsColorType.La16:
        if (data.length !== pixels * 4) break;
        for (let i = 0; i < pixels; i++)
          grey[i] = Math.round(read16(i * 4) / 257);
        return { ok: true, width: head.width, height: head.height, grey };
      case JsColorType.Rgb8:
      case JsColorType.Rgba8: {
        const channels = metadata.colorType === JsColorType.Rgb8 ? 3 : 4;
        if (data.length !== pixels * channels) break;
        for (let i = 0; i < pixels; i++) {
          const offset = i * channels;
          grey[i] = Math.round(
            data[offset] * 0.2126 +
              data[offset + 1] * 0.7152 +
              data[offset + 2] * 0.0722,
          );
        }
        return { ok: true, width: head.width, height: head.height, grey };
      }
      case JsColorType.Rgb16:
      case JsColorType.Rgba16: {
        const channels = metadata.colorType === JsColorType.Rgb16 ? 3 : 4;
        if (data.length !== pixels * channels * 2) break;
        for (let i = 0; i < pixels; i++) {
          const offset = i * channels * 2;
          grey[i] = Math.round(
            (read16(offset) * 0.2126 +
              read16(offset + 2) * 0.7152 +
              read16(offset + 4) * 0.0722) /
              257,
          );
        }
        return { ok: true, width: head.width, height: head.height, grey };
      }
      default:
        break;
    }
    return {
      ok: false,
      flag: { code: "manual_review", reason: MANUAL_REVIEW },
    };
  } catch {
    if (
      head.heic ||
      mediaType === "image/tiff" ||
      mediaType === "image/heic" ||
      mediaType === "image/heif"
    )
      return {
        ok: false,
        flag: { code: "manual_review", reason: MANUAL_REVIEW },
      };
    return {
      ok: false,
      flag: {
        code: "damaged",
        reason: mediaType === "image/jpeg" ? CUT_OFF : DAMAGED,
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
