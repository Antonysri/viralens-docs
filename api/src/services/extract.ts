import { PDFDocument } from "pdf-lib";
import { AppError } from "../middleware/error.js";
import { PageMarkdown } from "./chunk.js";
import { getGemini } from "./gemini.js";

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 50;

export async function validatePdfBuffer(buffer: Buffer): Promise<number> {
  if (!buffer || buffer.length === 0) {
    throw new AppError(400, "EMPTY_FILE", "Uploaded file is empty.");
  }
  if (buffer.length > MAX_PDF_BYTES) {
    throw new AppError(413, "FILE_TOO_LARGE", "PDF exceeds the 20 MB maximum size.");
  }

  const header = buffer.subarray(0, 5).toString("ascii");
  if (header !== "%PDF-") {
    throw new AppError(400, "INVALID_PDF", "Only valid PDF files (%PDF- header) are supported.");
  }

  let pdfDoc: PDFDocument;
  try {
    pdfDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  } catch {
    throw new AppError(400, "INVALID_PDF", "Could not parse PDF. It may be corrupted or encrypted.");
  }

  const pageCount = pdfDoc.getPageCount();
  if (pageCount < 1) {
    throw new AppError(400, "EMPTY_PDF", "PDF contains no pages.");
  }
  if (pageCount > MAX_PDF_PAGES) {
    throw new AppError(
      400,
      "TOO_MANY_PAGES",
      `PDF has ${pageCount} pages; maximum allowed is ${MAX_PDF_PAGES} pages.`
    );
  }

  return pageCount;
}

export async function splitPdfIntoPages(buffer: Buffer): Promise<Array<{ page: number; bytes: Buffer }>> {
  const srcDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  const totalPages = srcDoc.getPageCount();
  const pages: Array<{ page: number; bytes: Buffer }> = [];

  for (let i = 0; i < totalPages; i += 1) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(srcDoc, [i]);
    single.addPage(copied);
    const bytes = Buffer.from(await single.save());
    pages.push({ page: i + 1, bytes });
  }

  return pages;
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runNext(): Promise<void> {
    while (true) {
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runNext());
  await Promise.all(workers);
  return results;
}

export async function extractDocumentPages(buffer: Buffer): Promise<PageMarkdown[]> {
  const pages = await splitPdfIntoPages(buffer);
  const gemini = getGemini();

  const extracted = await mapWithConcurrency(pages, 2, async (entry) => {
    const markdown = await gemini.extractPageMarkdown(entry.bytes);
    return { page: entry.page, markdown };
  });

  return extracted;
}
