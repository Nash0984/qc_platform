// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns merged letter text into tagged US Letter PDFs with a shared headless Chromium (playwright-core), joins PDFs into one file (pdf-lib), and fingerprints a PDF with SHA-256. Also holds the HTML for one letter, shared with the mail-house print file.
 * @module domain/letters_pdf
 * @remarks
 * Data handled: Letter text, household head name and mailing address pass through memory to the browser and back as PDF bytes; nothing is written to disk and no network is used (JavaScript is off in the browser).
 * Access: none - helper code; the callers in domain/letters check `letter:send` and case access before asking for a PDF.
 */
import {createHash} from 'node:crypto';
import {PDFDocument, PDFName} from 'pdf-lib';
import {chromium, type Browser} from 'playwright-core';
import {DomainError} from './errors.js';

const HTTP_SERVICE_UNAVAILABLE = 503;

/** Runs `fn` on each item one after another, in order, and returns the results in that order. */
const inOrder = <T, R>(
  items: T[],
  fn: (x: T, i: number) => Promise<R>,
): Promise<R[]> =>
  items.reduce<Promise<R[]>>(
    async (done, x, i) => [...(await done), await fn(x, i)],
    Promise.resolve([]),
  );

/** What one letter page needs. The text is already merged and checked; nothing is looked up here. */
export type LetterPage = {
  /** The document title a screen reader announces and a PDF viewer shows, for example "Verification request". */
  title: string;
  language: string;
  rtl: boolean;
  returnAddress: string;
  address: string | null;
  rendered: string;
};

/** Makes text safe inside HTML: `<b>` becomes `&lt;b&gt;`. Each pattern matches one character, `&`, `<`, `>` or `"`; "a" has none to change. */
export const esc = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** One letter as a block of HTML. The mail-house print file and the PDF share it, so the two cannot differ. */
export function letterBlockHtml(l: LetterPage): string {
  return `<div class="l" lang="${esc(l.language)}" dir="${l.rtl ? 'rtl' : 'ltr'}"><div>${esc(l.returnAddress)}</div><br><div>${esc(l.address ?? '')}</div><br>${esc(l.rendered)}</div>`;
}

/** Fonts that cover the scripts of the agency's languages. The server needs them installed (Noto Sans, Noto Sans CJK, Noto Naskh Arabic). */
export const LETTER_FONTS =
  "'Noto Sans','Noto Sans CJK SC','Noto Naskh Arabic',serif";

/** One whole HTML document for one letter, sized for US Letter paper with 1 inch margins. The page language and direction are the letter's, so the PDF names its language correctly. */
function pdfDocumentHtml(l: LetterPage): string {
  return `<!doctype html><html lang="${esc(l.language)}" dir="${l.rtl ? 'rtl' : 'ltr'}"><meta charset="utf-8"><title>${esc(l.title)}</title><style>@page{size:Letter;margin:1in}body{margin:0}.l{white-space:pre-wrap;font:12pt ${LETTER_FONTS}}</style><body>${letterBlockHtml(l)}</body></html>`;
}

let browserPromise: Promise<Browser> | undefined;
/** One browser serves every request. It starts on first use and starts again if it has closed. */
async function browser(): Promise<Browser> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => undefined);
    if (b?.isConnected()) return b;
    browserPromise = undefined;
  }
  // Playwright finds the browser itself, in PLAYWRIGHT_BROWSERS_PATH when that is set.
  browserPromise = chromium.launch({headless: true});
  try {
    return await browserPromise;
  } catch (e) {
    browserPromise = undefined;
    throw new DomainError(
      'pdf_unavailable',
      'Letters cannot be made as PDFs on this server yet. Ask your administrator to install the PDF browser (see the agency setup guide).',
      HTTP_SERVICE_UNAVAILABLE,
      {cause: String((e as Error).message).split('\n')[0]},
    );
  }
}

/** Closes the shared browser. Tests and shutdown call this. */
export async function closePdfBrowser(): Promise<void> {
  const b = await browserPromise?.catch(() => undefined);
  browserPromise = undefined;
  await b?.close();
}

/**
 * Adds the XMP metadata block that PDF/UA-1 (ISO 14289-1, clause 7.1) requires: the title, the language and the claim `pdfuaid:part 1`.
 * Chromium writes the tags, the title and the language but not this block. veraPDF 1.28.2 passes the result.
 */
async function withPdfUaMetadata(
  pdf: Uint8Array,
  l: LetterPage,
): Promise<Buffer> {
  const doc = await PDFDocument.load(pdf);
  const xmp = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">${esc(l.title)}</rdf:li></rdf:Alt></dc:title><dc:language><rdf:Bag><rdf:li>${esc(l.language)}</rdf:li></rdf:Bag></dc:language><pdfuaid:part>1</pdfuaid:part></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;
  const stream = doc.context.stream(xmp, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(stream));
  return Buffer.from(await doc.save({useObjectStreams: false}));
}

/** Letters per browser page at one time. Each page is a small, short job. */
const PARALLEL_PAGES = 4;

/**
 * Makes one tagged PDF per letter, in the same order. Tagged PDFs carry headings and reading order for screen readers (Section 508).
 * Library: playwright-core 1.64.1, `page.pdf({tagged: true})`; the PDF/UA-1 metadata block is added with pdf-lib 1.17.1.
 * A merged batch PDF (mergePdfs) loses the tags, so each saved letter PDF is the tagged record and the batch PDF is a copy for printing.
 */
export async function makeLetterPdfs(letters: LetterPage[]): Promise<Buffer[]> {
  if (!letters.length) return [];
  const b = await browser();
  // Lane n takes letters n, n + 4, n + 8 and so on, each lane on its own browser page.
  const lanes = Array.from(
    {length: Math.min(PARALLEL_PAGES, letters.length)},
    (_, n) =>
      letters.map((l, i) => ({l, i})).filter(({i}) => i % PARALLEL_PAGES === n),
  );
  const made = await Promise.all(
    lanes.map(async lane => {
      const ctx = await b.newContext({javaScriptEnabled: false});
      try {
        const page = await ctx.newPage();
        return await inOrder(lane, async ({l, i}) => {
          await page.setContent(pdfDocumentHtml(l), {
            waitUntil: 'load',
          });
          const printed = await page.pdf({
            format: 'Letter',
            preferCSSPageSize: true,
            printBackground: false,
            tagged: true,
          });
          return {i, pdf: await withPdfUaMetadata(printed, l)};
        });
      } finally {
        await ctx.close();
      }
    }),
  );
  return made
    .flat()
    .sort((a, b2) => a.i - b2.i)
    .map(x => x.pdf);
}

/** Joins finished PDFs into one, in the order given. */
export async function mergePdfs(parts: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  await inOrder(parts, async part => {
    const doc = await PDFDocument.load(part);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach(pg => merged.addPage(pg));
  });
  return merged.save();
}

/** The fingerprint saved with each PDF: `sha256:` and 64 hex digits. */
export const pdfHash = (pdf: Uint8Array): string =>
  `sha256:${createHash('sha256').update(pdf).digest('hex')}`;
