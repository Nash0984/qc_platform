// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A dialog that shows a PDF the server builds (one letter, or all letters in a batch) with page, zoom, download and print controls.
 * @module components/pdf_viewer
 * @remarks
 * Data handled: The PDF bytes of letters (household head name, mailing address, letter text). The file is fetched with the person's session, held in browser memory while the dialog is open, and dropped when it closes; nothing is stored in the browser.
 * Access: none of its own. The server checks `letter:send` and case access when the page asks for the PDF; the caller decides who sees the button.
 */
import {useEffect, useState} from 'react';
import {Button} from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {ApiError, errText} from '@/lib/api';
import {Loading} from '@/components/app/bits';

type PdfRenderer = typeof import('react-pdf');
type PdfWorker = InstanceType<PdfRenderer['pdfjs']['PDFWorker']>;
type PdfReader = Pick<PdfRenderer, 'Document' | 'Page'> & {
  options: {worker: PdfWorker};
};

// Keep React-PDF and its worker out of the dialog shell's first download.
const workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

async function loadPdfReader(): Promise<PdfReader> {
  const {Document, Page, pdfjs} = await import('react-pdf');
  // React-PDF requires this to be configured beside the components that render pages.
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
  const worker = new pdfjs.PDFWorker();
  return {Document, Page, options: {worker}};
}

/** Page width at 100% zoom, in CSS pixels. A US Letter page is 8.5 inches wide, 96 pixels to the inch. */
const PAGE_WIDTH_100 = 816;
const PERCENT = 100;
const ZOOM_DEFAULT = PERCENT;
/** Zoom steps, in percent: half size up to double size. */
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2].map(x => x * PERCENT);

interface Props {
  /** The server address of the PDF, for example /api/letters/<id>/letter.pdf. Null keeps the dialog closed. */
  url: string | null;
  /** What the dialog title says, for example "Letter for case 24-0113". */
  title: string;
  /** The name the file gets when the person downloads it. */
  filename: string;
  onClose: () => void;
}

/** Asks for the PDF with the person's session. A refusal becomes the server's own message. */
async function fetchPdf(url: string, signal: AbortSignal): Promise<Blob> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    signal,
  });
  if (res.ok) return res.blob();
  const body: {message?: string; error?: string} | null = await res
    .json()
    .catch(() => null);
  throw new ApiError(
    body?.message ?? 'The letter could not be shown. Try again.',
    res.status,
    body?.error,
  );
}

function PdfViewer({url, title, filename, onClose}: Props) {
  const [file, setFile] = useState<Blob | null>(null);
  const [reader, setReader] = useState<PdfReader | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);

  useEffect(() => {
    if (!url) return undefined;
    let current = true;
    let claimed = false;
    let disposed = false;
    let loadedReader: PdfReader | null = null;
    const controller = new AbortController();
    const disposeReader = (next: PdfReader) => {
      if (disposed) return;
      disposed = true;
      void next.options.worker.destroy();
    };
    const readerPromise = loadPdfReader().then(next => {
      loadedReader = next;
      if (!current) disposeReader(next);
      return next;
    });
    const load = async () => {
      try {
        const [blob, nextReader] = await Promise.all([
          fetchPdf(url, controller.signal),
          readerPromise,
        ]);
        if (current) {
          claimed = true;
          setFile(blob);
          setReader(nextReader);
        } else {
          disposeReader(nextReader);
        }
      } catch (e) {
        if (current) setFailed(errText(e));
        if (loadedReader) disposeReader(loadedReader);
        else void readerPromise.then(disposeReader, () => undefined);
      }
    };
    void load();
    return () => {
      current = false;
      controller.abort();
      if (!claimed) {
        if (loadedReader) disposeReader(loadedReader);
        else void readerPromise.then(disposeReader, () => undefined);
      }
    };
  }, [url]);

  const download = () => {
    if (!file) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // The browser's own print dialog prints a PDF at full quality; a hidden frame holds the file for it.
  const print = () => {
    if (!file) return;
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = URL.createObjectURL(file);
    frame.onload = () => {
      frame.contentWindow?.print();
    };
    document.body.appendChild(frame);
    // Safe to remove after the person finishes with the print dialog.
    frame.contentWindow?.addEventListener('afterprint', () => {
      URL.revokeObjectURL(frame.src);
      frame.remove();
    });
  };

  const zoomIndex = ZOOM_STEPS.indexOf(zoom);
  const lastZoom = ZOOM_STEPS.length - 1;

  return (
    <Dialog open={url !== null} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            This is the saved letter. Use the buttons to move between pages,
            zoom, download or print it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2" role="toolbar">
          <Button
            size="sm"
            variant="outline"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            Go to the previous page
          </Button>
          <span aria-live="polite">
            Page {page} of {pages || '…'}
          </span>
          <Button
            size="sm"
            variant="outline"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            Go to the next page
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={zoomIndex <= 0}
            onClick={() => setZoom(ZOOM_STEPS[zoomIndex - 1])}
          >
            Make it smaller
          </Button>
          <span aria-live="polite">{zoom}%</span>
          <Button
            size="sm"
            variant="outline"
            disabled={zoomIndex >= lastZoom}
            onClick={() => setZoom(ZOOM_STEPS[zoomIndex + 1])}
          >
            Make it larger
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!file}
            onClick={download}
          >
            Download the PDF
          </Button>
          <Button size="sm" variant="outline" disabled={!file} onClick={print}>
            Print the PDF
          </Button>
        </div>
        <div className="overflow-auto border" style={{maxHeight: '65vh'}}>
          {failed && (
            <p role="alert" className="p-4">
              {failed}
            </p>
          )}
          {!failed && !file && <Loading />}
          {!failed && file && reader && (
            <reader.Document
              file={file}
              options={reader.options}
              loading={<Loading />}
              error={
                <p role="alert" className="p-4">
                  The PDF could not be opened. Download it instead.
                </p>
              }
              onLoadSuccess={d => setPages(d.numPages)}
            >
              <reader.Page
                pageNumber={page}
                width={(PAGE_WIDTH_100 * zoom) / PERCENT}
              />
            </reader.Document>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** The default export lets a page load the viewer, and the PDF reader behind it, only when someone opens a letter. */
export default PdfViewer;
