import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  FileText,
  Loader2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import { useEffect, useRef, useState } from 'react';
import { sanitizeUserFacingError } from '../services/authValidation.ts';
import { fetchPdfBytesWithCloudFallback } from '../services/firestoreSync.ts';
import type { ExtractedPage, StudyDocument } from '../types.ts';

interface PdfPreviewPaneProps {
  uid: string;
  document: StudyDocument;
  pages: ExtractedPage[];
  currentPage: number;
  onPageChange: (page: number) => void;
}

export function PdfPreviewPane({
  uid,
  document,
  pages,
  currentPage,
  onPageChange,
}: PdfPreviewPaneProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [pdfProxy, setPdfProxy] = useState<PDFDocumentProxy | null>(null);
  const [sourceType, setSourceType] = useState<'cache' | 'cloud' | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(true);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>('pdf');
  const [scale, setScale] = useState(1.1);
  const [pageInput, setPageInput] = useState(String(currentPage));

  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  useEffect(() => {
    let cancelled = false;
    let activeProxy: PDFDocumentProxy | null = null;

    async function loadPdf() {
      setLoadingPdf(true);
      setPdfError(null);
      setPdfProxy(null);
      try {
        const { bytes, source } = await fetchPdfBytesWithCloudFallback(
          uid,
          document.id,
          document.storagePath
        );
        if (cancelled) return;
        setSourceType(source);
        const task = getDocument({ data: bytes.slice() });
        const proxy = await task.promise;
        if (cancelled) {
          await proxy.cleanup();
          return;
        }
        activeProxy = proxy;
        setPdfProxy(proxy);
      } catch (err) {
        if (cancelled) return;
        const msg = sanitizeUserFacingError(
          err instanceof Error ? err.message : null,
          'Could not load original PDF from cloud storage.'
        );
        setPdfError(msg);
      } finally {
        if (!cancelled) setLoadingPdf(false);
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (activeProxy) {
        void activeProxy.cleanup();
      }
    };
  }, [uid, document.id, document.storagePath]);

  useEffect(() => {
    if (!pdfProxy || viewMode !== 'pdf') return;
    let cancelled = false;

    async function renderPage() {
      const canvas = canvasRef.current;
      if (!canvas || !pdfProxy) return;

      const safePage = Math.max(1, Math.min(pdfProxy.numPages, currentPage));
      const page = await pdfProxy.getPage(safePage);
      if (cancelled) return;

      const viewport = page.getViewport({ scale });
      const outputScale = window.devicePixelRatio || 1;
      canvas.width = Math.floor(viewport.width * outputScale);
      canvas.height = Math.floor(viewport.height * outputScale);
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
      }

      const task = page.render({
        canvas,
        canvasContext: ctx,
        viewport,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
      });
      renderTaskRef.current = task;
      try {
        await task.promise;
      } catch {
        // Ignore cancellation errors on rapid page flips
      }
    }

    void renderPage();
    return () => {
      cancelled = true;
    };
  }, [pdfProxy, currentPage, scale, viewMode]);

  const totalPages = pdfProxy?.numPages || document.pageCount || pages.length || 1;
  const activeTextPage = pages.find((p) => p.pageNumber === currentPage);

  function commitPageInput() {
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(totalPages, parsed));
      onPageChange(clamped);
      setPageInput(String(clamped));
    } else {
      setPageInput(String(currentPage));
    }
  }

  return (
    <div className="flex flex-col h-full bg-[#181818] border-r border-[#383838]">
      <div className="bg-[#1E1E1E] border-b border-[#383838] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className="p-1.5 rounded-md border border-[#383838] text-[#F5F5F5] hover:bg-[#242424] disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitPageInput();
            }}
            className="flex items-center gap-1.5 text-xs text-[#F5F5F5] font-mono tabular-nums"
          >
            <input
              type="text"
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageInput}
              aria-label="Current PDF page"
              className="w-11 text-center py-1 px-1.5 border border-[#383838] rounded bg-[#121212] text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
            />
            <span className="text-[#AEB4BC]">/ {totalPages}</span>
          </form>

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
            disabled={currentPage >= totalPages}
            aria-label="Next page"
            className="p-1.5 rounded-md border border-[#383838] text-[#F5F5F5] hover:bg-[#242424] disabled:opacity-40 transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 p-0.5 bg-[#121212] rounded-md border border-[#383838]">
            <button
              type="button"
              onClick={() => setViewMode('pdf')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                viewMode === 'pdf'
                  ? 'bg-[#242424] text-[#FFC107]'
                  : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
              }`}
            >
              PDF
            </button>
            <button
              type="button"
              onClick={() => setViewMode('text')}
              className={`px-2 py-1 text-[11px] font-medium rounded transition-colors ${
                viewMode === 'text'
                  ? 'bg-[#242424] text-[#FFC107]'
                  : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
              }`}
            >
              Text
            </button>
          </div>

          {viewMode === 'pdf' && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setScale((s) => Math.max(0.65, Number((s - 0.15).toFixed(2))))}
                aria-label="Zoom out"
                className="p-1.5 rounded-md border border-[#383838] text-[#F5F5F5] hover:bg-[#242424] transition-colors"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[#AEB4BC] w-10 text-center">
                {Math.round(scale * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setScale((s) => Math.min(2.0, Number((s + 0.15).toFixed(2))))}
                aria-label="Zoom in"
                className="p-1.5 rounded-md border border-[#383838] text-[#F5F5F5] hover:bg-[#242424] transition-colors"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {sourceType === 'cloud' && !loadingPdf && !pdfError && (
        <div className="px-3 py-1 bg-[#1E1E1E] border-b border-[#383838] text-[11px] text-[#AEB4BC] flex items-center gap-1.5">
          <CloudDownload className="w-3.5 h-3.5 text-[#8AB4F8]" />
          <span>Synced from cloud library</span>
        </div>
      )}

      <div className="flex-1 overflow-auto p-4 flex justify-center items-start">
        {viewMode === 'text' || pdfError ? (
          <div className="w-full max-w-2xl bg-[#242424] border border-[#383838] rounded-xl p-6 space-y-4">
            {pdfError && viewMode === 'pdf' && (
              <div className="p-3 rounded-lg border border-[#FFC107]/30 bg-[#FFC107]/10 text-xs text-[#FFC107] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">PDF binary unavailable; showing indexed page text</div>
                  <div className="mt-0.5 text-[#F5F5F5]/80">{pdfError}</div>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between border-b border-[#383838] pb-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[#AEB4BC] font-mono tabular-nums">
                <FileText className="w-4 h-4 text-[#FF9800]" />
                Extracted Page {currentPage}
              </div>
            </div>
            <div className="text-sm font-body text-[#F5F5F5] leading-[1.65] whitespace-pre-wrap">
              {activeTextPage?.text || 'No selectable text extracted on this page.'}
            </div>
          </div>
        ) : loadingPdf ? (
          <div className="flex flex-col items-center justify-center py-20 text-[#AEB4BC] space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF9800]" />
            <span className="text-xs font-medium">Loading PDF from cloud storage...</span>
          </div>
        ) : (
          <div className="bg-white border border-[#383838] shadow-lg rounded-md overflow-hidden">
            <canvas ref={canvasRef} className="block max-w-full h-auto" />
          </div>
        )}
      </div>
    </div>
  );
}
