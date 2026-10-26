// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks one uploaded file and says in plain words what looks wrong: cut off or damaged, blank, too small to read, blurry, wrong kind of document for the item, or too old. It uses only the file's bytes and the item's rules; nothing leaves the system.
 * @module domain/documents/screen_file
 * @see X-5.1
 * @remarks
 * Data handled: the bytes of an uploaded document, read in memory only; it returns flag codes and reasons, never file content.
 * Access: none of its own; the screening service decides who may run it. A flag is advice and never changes a document.
 */
import {inflateSync} from 'node:zlib';
import {DOC_TYPE_LABEL} from './reference.js';

export type Flag = {code: string; reason: string};
export type ScreenContext = {
  docType?: string;
  acceptedTypes?: string[];
  requirementTitle?: string;
  maxAgeDays?: number | null;
  periodEnd?: string | null;
  today: string;
};

export const FLAG_CODES = [
  'damaged',
  'blank',
  'low_resolution',
  'blurry',
  'low_detail',
  'too_short',
  'wrong_type',
  'out_of_date',
  'no_period',
] as const;
const MIN_SIDE = 600;
const BLUR_BELOW = 40;
const BLANK_SPREAD_BELOW = 5;
const LOW_DETAIL_BYTES_PER_PIXEL = 0.08;

function jpegSize(b: Buffer): {w: number; h: number} | null {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) {
      i++;
      continue;
    }
    const m = b[i + 1];
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc)
      return {h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7)};
    i += 2 + len;
  }
  return null;
}

type Grey =
  | {width: number; height: number; grey: Float32Array}
  | {width: number; height: number; grey: null};

/** Reads a PNG's size and, for plain 8-bit files, its grey values. Throws on a file that is cut off or damaged. */
function readPng(b: Buffer): Grey {
  let i = 8;
  let w = 0,
    h = 0,
    depth = 0,
    ctype = 0,
    interlace = 0;
  const idat: Buffer[] = [];
  let end = false;
  while (i + 12 <= b.length) {
    const len = b.readUInt32BE(i);
    const type = b.toString('latin1', i + 4, i + 8);
    const body = b.subarray(i + 8, i + 8 + len);
    if (body.length < len) throw new Error('cut off');
    if (type === 'IHDR') {
      w = body.readUInt32BE(0);
      h = body.readUInt32BE(4);
      depth = body[8];
      ctype = body[9];
      interlace = body[12];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') {
      end = true;
      break;
    }
    i += 12 + len;
  }
  if (!end || !w || !h) throw new Error('cut off');
  const channels = ({0: 1, 2: 3, 4: 2, 6: 4} as Record<number, number>)[ctype];
  if (depth !== 8 || !channels || interlace)
    return {width: w, height: h, grey: null};
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  if (raw.length < (stride + 1) * h) throw new Error('cut off');
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[y * stride + x - channels] : 0;
      const up = y ? px[(y - 1) * stride + x] : 0;
      const c = x >= channels && y ? px[(y - 1) * stride + x - channels] : 0;
      let v = row[x];
      if (f === 1) v += a;
      else if (f === 2) v += up;
      else if (f === 3) v += (a + up) >> 1;
      else if (f === 4) {
        const pp = a + up - c;
        const pa = Math.abs(pp - a),
          pb = Math.abs(pp - up),
          pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
      }
      px[y * stride + x] = v & 255;
    }
  }
  const grey = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++)
    grey[k] =
      channels >= 3
        ? 0.299 * px[k * channels] +
          0.587 * px[k * channels + 1] +
          0.114 * px[k * channels + 2]
        : px[k * channels];
  return {width: w, height: h, grey};
}

/** Spread of grey values and the variance of the Laplacian: a low second number means few sharp edges. */
function sharpness(
  g: Float32Array,
  w: number,
  h: number,
): {spread: number; lap: number} {
  let sum = 0,
    sq = 0;
  for (let i = 0; i < g.length; i++) {
    sum += g[i];
    sq += g[i] * g[i];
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
  return {spread, lap: n ? lq / n - lm * lm : 0};
}

const daysBetween = (a: string, b: string) =>
  Math.round(
    (Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000,
  );

/** What looks wrong with this file, if anything. Same bytes and context always give the same flags. */
export function screenFile(
  bytes: Buffer,
  mediaType: string,
  ctx: ScreenContext,
): Flag[] {
  const out: Flag[] = [];
  if (mediaType === 'image/png') {
    let png: Grey | null = null;
    try {
      png = readPng(bytes);
    } catch {
      out.push({
        code: 'damaged',
        reason:
          'The picture file is damaged or cut off, so it cannot be read. Ask for a new copy.',
      });
    }
    if (png) {
      if (png.width < MIN_SIDE || png.height < MIN_SIDE)
        out.push({
          code: 'low_resolution',
          reason: `The picture is only ${png.width} by ${png.height} pixels. Small print may not be readable.`,
        });
      if (png.grey) {
        const s = sharpness(png.grey, png.width, png.height);
        if (s.spread < BLANK_SPREAD_BELOW)
          out.push({
            code: 'blank',
            reason:
              'The picture looks blank: almost every part is the same shade.',
          });
        else if (s.lap < BLUR_BELOW)
          out.push({
            code: 'blurry',
            reason:
              'The picture looks blurry: its edges are soft. Ask for a clearer copy.',
          });
      }
    }
  } else if (mediaType === 'image/jpeg') {
    const tail = bytes.subarray(Math.max(0, bytes.length - 8));
    const eoi = tail.indexOf(Buffer.from([0xff, 0xd9]));
    if (eoi < 0)
      out.push({
        code: 'damaged',
        reason:
          'The picture file is cut off before its end. Ask for a new copy.',
      });
    const sz = jpegSize(bytes);
    if (!sz)
      out.push({
        code: 'damaged',
        reason: 'The picture file has no readable size. Ask for a new copy.',
      });
    else {
      if (sz.w < MIN_SIDE || sz.h < MIN_SIDE)
        out.push({
          code: 'low_resolution',
          reason: `The picture is only ${sz.w} by ${sz.h} pixels. Small print may not be readable.`,
        });
      if (bytes.length / (sz.w * sz.h) < LOW_DETAIL_BYTES_PER_PIXEL)
        out.push({
          code: 'low_detail',
          reason:
            'The picture holds very little detail for its size, which can mean it is blurry or blank. Sharpness could not be measured directly for this kind of file.',
        });
    }
  } else if (mediaType === 'application/pdf') {
    const text = bytes.toString('latin1');
    if (!/%%EOF\s*$/.test(text.slice(-1024)))
      out.push({
        code: 'damaged',
        reason: 'The PDF is cut off before its end. Ask for a new copy.',
      });
    if (!/\/Font|\/Image|\/XObject/.test(text))
      out.push({
        code: 'blank',
        reason: 'The PDF has no text or pictures that could be found.',
      });
  } else if (mediaType === 'text/plain') {
    if (bytes.toString('utf8').replace(/\s/g, '').length < 20)
      out.push({
        code: 'too_short',
        reason: 'The text file has almost no words in it.',
      });
  }
  if (
    ctx.acceptedTypes?.length &&
    ctx.docType &&
    !ctx.acceptedTypes.includes(ctx.docType)
  )
    out.push({
      code: 'wrong_type',
      reason: `This kind of document (${DOC_TYPE_LABEL[ctx.docType] ?? ctx.docType}) is not on the list that proves ${ctx.requirementTitle ?? 'this item'}.`,
    });
  if (ctx.maxAgeDays) {
    if (!ctx.periodEnd)
      out.push({
        code: 'no_period',
        reason:
          'The document has no dates entered, so its age cannot be checked.',
      });
    else if (daysBetween(ctx.periodEnd, ctx.today) > ctx.maxAgeDays)
      out.push({
        code: 'out_of_date',
        reason: `The document ends ${daysBetween(ctx.periodEnd, ctx.today)} days ago. The limit for this item is ${ctx.maxAgeDays} days.`,
      });
  }
  return out;
}
