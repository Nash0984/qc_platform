// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns merged letter text into tagged US Letter PDFs with a shared headless Chromium (playwright-core), joins PDFs into one file (pdf-lib), and fingerprints a PDF with SHA-256. Also holds the HTML for one letter (return address, letter date, household head name and mailing address, then the text), shared with the mail-house print file.
 * @module domain/letters_pdf
 * @remarks
 * Data handled: Letter text, household head name and mailing address pass through memory to the browser and back as PDF bytes; nothing is written to disk. The browser gets only the environment it needs to run (no secrets), JavaScript is off, each page is offline and every request for anything but the page's own content is aborted.
 * Access: none - helper code; the callers in domain/letters check `letter:send` and case access before asking for a PDF.
 */
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { PDFDocument, PDFName } from "pdf-lib";
import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { DomainError } from "./errors.js";

const HTTP_SERVICE_UNAVAILABLE = 503;

/** Runs `fn` serially and keeps results in input order without copying the growing result array. */
async function inOrder<T, R>(
  items: readonly T[],
  fn: (x: T, i: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (const [i, item] of items.entries()) results.push(await fn(item, i));
  return results;
}

/** What one letter page needs. The text is already merged and checked; nothing is looked up here. */
export interface LetterPage {
  /** The document title a screen reader announces and a PDF viewer shows, for example "Verification request". */
  title: string;
  language: string;
  rtl: boolean;
  returnAddress: string;
  /** The household head's name, printed above the mailing address. */
  name: string | null;
  address: string | null;
  /** The letter's date, written out in its language ("November 17, 2026"). */
  date: string;
  rendered: string;
}

/** Makes text safe inside HTML: `<b>` becomes `&lt;b&gt;`. Each pattern matches one character, `&`, `<`, `>` or `"`; "a" has none to change. */
export const esc = (s: string): string =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** One letter as a block of HTML. The mail-house print file and the PDF share it, so the two cannot differ. */
export function letterBlockHtml(l: LetterPage): string {
  return `<div class="l" lang="${esc(l.language)}" dir="${l.rtl ? "rtl" : "ltr"}"><div>${esc(l.returnAddress)}</div><br><div>${esc(l.date)}</div><br><div>${esc(l.name ?? "")}</div><div>${esc(l.address ?? "")}</div><br>${esc(l.rendered)}</div>`;
}

/** Fonts that cover the scripts of the agency's languages. The server needs them installed (Noto Sans, Noto Sans CJK, Noto Naskh Arabic). */
export const LETTER_FONTS =
  "'Noto Sans','Noto Sans CJK SC','Noto Naskh Arabic',serif";

/** One whole HTML document for one letter, sized for US Letter paper with 1 inch margins. The page language and direction are the letter's, so the PDF names its language correctly. */
function pdfDocumentHtml(l: LetterPage): string {
  return `<!doctype html><html lang="${esc(l.language)}" dir="${l.rtl ? "rtl" : "ltr"}"><meta charset="utf-8"><title>${esc(l.title)}</title><style>@page{size:Letter;margin:1in}body{margin:0}.l{white-space:pre-wrap;font:12pt ${LETTER_FONTS}}</style><body>${letterBlockHtml(l)}</body></html>`;
}

/**
 * The only environment variables the browser may see. Chromium needs a search path, a home and temp folder for its profile,
 * the locale and time zone, and the fontconfig and XDG folders to find the letter fonts. Everything else, such as QCP_DATA_KEY,
 * DATABASE_URL or a token, stays out of the browser process. playwright-core 1.64.1 passes `launch({env})` to the process
 * in place of `process.env`.
 */
const BROWSER_ENV = [
  "PATH",
  "HOME",
  "TMPDIR",
  "LANG",
  "LANGUAGE",
  "LC_ALL",
  "LC_CTYPE",
  "TZ",
  "FONTCONFIG_FILE",
  "FONTCONFIG_PATH",
  "XDG_CACHE_HOME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_DIRS",
  "XDG_DATA_HOME",
  "XDG_RUNTIME_DIR",
] as const;

/** The browser's environment: the names in BROWSER_ENV that are set in `from`, and nothing else. */
export function browserEnv(
  from: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const keep = new Set<string>(BROWSER_ENV);
  return Object.fromEntries(
    Object.entries(from).filter(
      (e): e is [string, string] => keep.has(e[0]) && e[1] !== undefined,
    ),
  );
}

/** Explicit system-browser configuration, or Playwright's bundled browser when unset. Never silently falls back from a bad override. */
export function pdfBrowserOptions(from: NodeJS.ProcessEnv = process.env) {
  const executablePath = from.QCP_PDF_BROWSER_EXECUTABLE;
  if (executablePath !== undefined && !isAbsolute(executablePath))
    throw new DomainError(
      "pdf_unavailable",
      "The PDF browser configuration needs an absolute executable path. Ask your administrator to correct QCP_PDF_BROWSER_EXECUTABLE.",
      HTTP_SERVICE_UNAVAILABLE,
    );
  return {
    headless: true,
    env: browserEnv(from),
    ...(executablePath !== undefined ? { executablePath } : {}),
  };
}

/**
 * A page context for letters: JavaScript off, offline, and every request aborted except the page's own content
 * (`about:` and `data:` addresses). A letter that names an outside picture, font or style sheet still prints, without it.
 */
async function letterContext(b: Browser): Promise<BrowserContext> {
  const ctx = await b.newContext({ javaScriptEnabled: false, offline: true });
  await ctx.route("**/*", (route) =>
    /^(about|data):/.test(route.request().url())
      ? route.continue()
      : route.abort("blockedbyclient"),
  );
  return ctx;
}

let browserPromise: Promise<Browser> | undefined;
/** One browser serves every request. It starts on first use and starts again if it has closed. */
async function browser(): Promise<Browser> {
  if (browserPromise) {
    const b = await browserPromise.catch(() => undefined);
    if (b?.isConnected()) return b;
    browserPromise = undefined;
  }
  // An explicit system browser is supported; otherwise Playwright uses its
  // own installed browser (and PLAYWRIGHT_BROWSERS_PATH, when configured).
  browserPromise = chromium.launch(pdfBrowserOptions());
  try {
    return await browserPromise;
  } catch (e) {
    browserPromise = undefined;
    throw new DomainError(
      "pdf_unavailable",
      "Letters cannot be made as PDFs on this server yet. Ask your administrator to install the PDF browser (see the agency setup guide).",
      HTTP_SERVICE_UNAVAILABLE,
      { cause: String((e as Error).message).split("\n")[0] },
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
    Type: "Metadata",
    Subtype: "XML",
  });
  doc.catalog.set(PDFName.of("Metadata"), doc.context.register(stream));
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

/** Letters per browser page at one time. Each page is a small, short job. */
const PARALLEL_PAGES = 4;

/**
 * Prints each whole HTML document as a tagged US Letter PDF, in the same order, in letter contexts (offline, outside requests aborted).
 * Library: playwright-core 1.64.1, `page.pdf({tagged: true})`.
 */
export async function printHtmlPdfs(docs: string[]): Promise<Uint8Array[]> {
  if (!docs.length) return [];
  const b = await browser();
  // Lane n takes documents n, n + 4, n + 8 and so on, each lane on its own browser page.
  const lanes = Array.from(
    { length: Math.min(PARALLEL_PAGES, docs.length) },
    (_, n) =>
      docs
        .map((html, i) => ({ html, i }))
        .filter(({ i }) => i % PARALLEL_PAGES === n),
  );
  const made = await Promise.all(
    lanes.map(async (lane) => {
      const ctx = await letterContext(b);
      try {
        const page = await ctx.newPage();
        return await inOrder(lane, async ({ html, i }) => {
          await page.setContent(html, { waitUntil: "load" });
          const pdf = await page.pdf({
            format: "Letter",
            preferCSSPageSize: true,
            printBackground: false,
            tagged: true,
          });
          return { i, pdf };
        });
      } finally {
        await ctx.close();
      }
    }),
  );
  return made
    .flat()
    .sort((a, b2) => a.i - b2.i)
    .map((x) => x.pdf);
}

/**
 * Makes one tagged PDF per letter, in the same order. Tagged PDFs carry headings and reading order for screen readers (Section 508).
 * The PDF/UA-1 metadata block is added with pdf-lib 1.17.1.
 * A merged batch PDF (mergePdfs) loses the tags, so each saved letter PDF is the tagged record and the batch PDF is a copy for printing.
 */
export async function makeLetterPdfs(letters: LetterPage[]): Promise<Buffer[]> {
  const printed = await printHtmlPdfs(letters.map(pdfDocumentHtml));
  return Promise.all(
    letters.map((l, i) => withPdfUaMetadata(printed.at(i)!, l)),
  );
}

/** Joins finished PDFs into one, in the order given. */
export async function mergePdfs(parts: Uint8Array[]): Promise<Uint8Array> {
  const merged = await PDFDocument.create();
  await inOrder(parts, async (part) => {
    const doc = await PDFDocument.load(part);
    const pages = await merged.copyPages(doc, doc.getPageIndices());
    pages.forEach((pg) => merged.addPage(pg));
  });
  return merged.save();
}

/** The fingerprint saved with each PDF: `sha256:` and 64 hex digits. */
export const pdfHash = (pdf: Uint8Array): string =>
  `sha256:${createHash("sha256").update(pdf).digest("hex")}`;
