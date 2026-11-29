import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ExtractedPage } from '../types.ts';
import {
  hasPdfMagicHeader,
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  validatePdfFileMetadata,
  type PdfValidationResult,
} from './pdfValidation.ts';

export {
  hasPdfMagicHeader,
  MAX_PDF_BYTES,
  MAX_PDF_PAGES,
  validatePdfFileMetadata,
  type PdfValidationResult,
};

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function extractPdfPages(
  bytes: Uint8Array,
  onProgress?: (currentPage: number, totalPages: number) => void
): Promise<{
  pageCount: number;
  pages: ExtractedPage[];
  isLikelyScanned: boolean;
  pdfProxy: PDFDocumentProxy;
}> {
  if (!hasPdfMagicHeader(bytes)) {
    throw new Error('This file is not a valid PDF document (invalid PDF header).');
  }

  let pdfProxy: PDFDocumentProxy;
  try {
    // Pass a copy because PDF.js transfers the underlying buffer to its worker
    const loadingTask = getDocument({
      data: bytes.slice(),
      disableFontFace: true,
      useSystemFonts: false,
    });
    pdfProxy = await loadingTask.promise;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException' || msg.toLowerCase().includes('password')) {
      throw new Error(
        'This PDF is password-protected. Please remove the password protection and try again.'
      );
    }
    throw new Error(
      'This PDF appears corrupted or unreadable. Please verify the file opens cleanly and retry.'
    );
  }

  const pageCount = pdfProxy.numPages;
  if (pageCount < 1) {
    throw new Error('This PDF contains zero pages.');
  }
  if (pageCount > MAX_PDF_PAGES) {
    throw new Error(
      `This PDF has ${pageCount} pages, exceeding the ${MAX_PDF_PAGES}-page limit per document.`
    );
  }

  const pages: ExtractedPage[] = new Array(pageCount);
  let totalCharacters = 0;
  let completedPages = 0;
  let lastReportedAt = 0;

  async function extractSinglePage(pageNum: number): Promise<void> {
    const page = await pdfProxy.getPage(pageNum);
    const textContent = await page.getTextContent();
    const lines: string[] = [];
    const headings: string[] = [];

    let currentLine = '';
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const str = item.str;
      currentLine += str;
      if (item.hasEOL) {
        const trimmed = currentLine.trim();
        if (trimmed) {
          lines.push(trimmed);
          // Heuristic for heading extraction (short title-like lines or larger font transform)
          const fontHeight = Math.abs(item.transform?.[3] ?? 0);
          if (trimmed.length >= 4 && trimmed.length <= 90 && fontHeight >= 13) {
            headings.push(trimmed);
          }
        }
        currentLine = '';
      } else if (!str.endsWith(' ')) {
        currentLine += ' ';
      }
    }
    if (currentLine.trim()) {
      lines.push(currentLine.trim());
    }

    const pageText = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    totalCharacters += pageText.length;

    pages[pageNum - 1] = {
      pageNumber: pageNum,
      text: pageText,
      headings: headings.slice(0, 8),
    };

    completedPages += 1;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      onProgress &&
      (completedPages === pageCount || completedPages === 1 || now - lastReportedAt >= 60)
    ) {
      lastReportedAt = now;
      onProgress(completedPages, pageCount);
    }
  }

  const concurrency = Math.min(8, pageCount);
  let nextPage = 1;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (true) {
        const current = nextPage;
        nextPage += 1;
        if (current > pageCount) break;
        await extractSinglePage(current);
      }
    })
  );

  const avgCharsPerPage = totalCharacters / pageCount;
  const isLikelyScanned = totalCharacters < 30 || avgCharsPerPage < 15;

  return {
    pageCount,
    pages,
    isLikelyScanned,
    pdfProxy,
  };
}
