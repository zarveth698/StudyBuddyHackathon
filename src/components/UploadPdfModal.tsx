import { AlertCircle, CheckCircle2, FileUp, Loader2, RefreshCw, X } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  createStudyDocumentRecord,
  saveDocumentAnalysis,
  saveExtractedPageChunks,
  updateDocumentStatus,
  uploadPdfToFirebaseStorage,
} from '../services/firestoreSync.ts';
import { setCachedDocumentPages } from '../services/pdfCache.ts';
import {
  extractPdfPages,
  validatePdfFileMetadata,
} from '../services/pdfProcessor.ts';
import { requestDocumentAnalysis } from '../services/studyApi.ts';
import type {
  DocumentChapter,
  ExtractedPage,
  ImportantTopicItem,
  KeyConcept,
} from '../types.ts';

type UploadStage =
  | 'idle'
  | 'validating'
  | 'extracting'
  | 'syncing'
  | 'complete'
  | 'error';

interface AnalysisPayload {
  chapters: DocumentChapter[];
  keyConcepts: KeyConcept[];
  importantTopics: ImportantTopicItem[];
}

interface UploadPdfModalProps {
  open: boolean;
  uid: string;
  onClose: () => void;
  onUploaded: (docId: string) => void;
}

export function UploadPdfModal({ open, uid, onClose, onUploaded }: UploadPdfModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [stage, setStage] = useState<UploadStage>('idle');
  const [statusNote, setStatusNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [extractProgress, setExtractProgress] = useState({ current: 0, total: 0 });
  const [uploadPercent, setUploadPercent] = useState(0);

  // Retained context for step-level retry on partial failure
  const [pendingContext, setPendingContext] = useState<{
    docId: string;
    title: string;
    fileName: string;
    fileSizeBytes: number;
    bytes: Uint8Array;
    pageCount: number;
    pages: ExtractedPage[];
    storagePath?: string;
    docRecordCreated?: boolean;
    chunksSaved?: boolean;
    chunkCount?: number;
    analysisResult?: AnalysisPayload;
    failedStep: 'upload' | 'index' | 'analyze';
  } | null>(null);

  if (!open) return null;

  function resetState() {
    setStage('idle');
    setStatusNote('');
    setErrorMsg(null);
    setWarningMsg(null);
    setExtractProgress({ current: 0, total: 0 });
    setUploadPercent(0);
    setPendingContext(null);
  }

  async function processFile(file: File) {
    setErrorMsg(null);
    setWarningMsg(null);
    setStage('validating');
    setStatusNote('Checking PDF file format and size...');

    const metaCheck = validatePdfFileMetadata({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (!metaCheck.valid) {
      setStage('error');
      setErrorMsg(metaCheck.error || 'Invalid PDF file.');
      return;
    }

    let bytes: Uint8Array;
    try {
      const buffer = await file.arrayBuffer();
      bytes = new Uint8Array(buffer);
    } catch {
      setStage('error');
      setErrorMsg('Unable to read the selected file from your device.');
      return;
    }

    setStage('extracting');
    setStatusNote('Extracting text and page structure...');
    let pageCount = 0;
    let pages: ExtractedPage[] = [];
    let isLikelyScanned = false;

    try {
      const extracted = await extractPdfPages(bytes, (current, total) => {
        setExtractProgress({ current, total });
      });
      pageCount = extracted.pageCount;
      pages = extracted.pages;
      isLikelyScanned = extracted.isLikelyScanned;
      await extracted.pdfProxy.cleanup();
    } catch (err) {
      setStage('error');
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to parse PDF document.'
      );
      return;
    }

    if (isLikelyScanned) {
      setWarningMsg(
        'This PDF appears to be mostly scanned images with very little selectable text. AI answers will be limited to the readable text found.'
      );
    }

    const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Study Material';

    // Warm pages cache immediately so StudyWorkspace opens instantaneously
    void setCachedDocumentPages(uid, docId, pages);

    await runCloudPipeline({
      docId,
      title: cleanTitle.slice(0, 200),
      fileName: file.name.slice(0, 255),
      fileSizeBytes: file.size,
      bytes,
      pageCount,
      pages,
      docRecordCreated: false,
      chunksSaved: false,
    });
  }

  async function runCloudPipeline(ctx: {
    docId: string;
    title: string;
    fileName: string;
    fileSizeBytes: number;
    bytes: Uint8Array;
    pageCount: number;
    pages: ExtractedPage[];
    storagePath?: string;
    docRecordCreated?: boolean;
    chunksSaved?: boolean;
    chunkCount?: number;
    analysisResult?: AnalysisPayload;
  }) {
    const isFreshDoc = !ctx.docRecordCreated;
    let storagePath = ctx.storagePath || '';
    let docRecordCreated = Boolean(ctx.docRecordCreated);
    let chunksSaved = Boolean(ctx.chunksSaved);
    let chunkCount = ctx.chunkCount ?? 0;
    let analysisResult = ctx.analysisResult;

    try {
      setStage('syncing');
      setStatusNote('Syncing PDF, indexing pages & analyzing chapters in parallel...');
      setUploadPercent(storagePath ? 100 : 0);

      if (!docRecordCreated) {
        await createStudyDocumentRecord({
          uid,
          docId: ctx.docId,
          title: ctx.title,
          fileName: ctx.fileName,
          fileSizeBytes: ctx.fileSizeBytes,
          pageCount: ctx.pageCount,
          storagePath: '',
          processingStatus: 'analyzing',
        });
        docRecordCreated = true;
      }

      const [uploadSettled, indexSettled, analyzeSettled] = await Promise.allSettled([
        storagePath
          ? Promise.resolve(storagePath)
          : uploadPdfToFirebaseStorage(
              uid,
              ctx.docId,
              ctx.bytes,
              (pct) => setUploadPercent(pct),
              { skipCleanup: isFreshDoc }
            ),
        chunksSaved
          ? Promise.resolve(chunkCount)
          : saveExtractedPageChunks(uid, ctx.docId, ctx.pages, { skipCleanup: isFreshDoc }),
        analysisResult
          ? Promise.resolve(analysisResult)
          : requestDocumentAnalysis(ctx.title, ctx.pages),
      ]);

      if (uploadSettled.status === 'fulfilled') {
        storagePath = uploadSettled.value;
      }
      if (indexSettled.status === 'fulfilled') {
        chunkCount = indexSettled.value;
        chunksSaved = true;
      }
      if (analyzeSettled.status === 'fulfilled') {
        analysisResult = analyzeSettled.value;
      }

      if (uploadSettled.status === 'rejected') {
        throw { step: 'upload' as const, err: uploadSettled.reason };
      }
      if (indexSettled.status === 'rejected') {
        throw { step: 'index' as const, err: indexSettled.reason };
      }
      if (analyzeSettled.status === 'rejected' || !analysisResult) {
        throw {
          step: 'analyze' as const,
          err: analyzeSettled.status === 'rejected' ? analyzeSettled.reason : new Error('Document analysis failed.'),
        };
      }

      await saveDocumentAnalysis(uid, ctx.docId, analysisResult, {
        storagePath,
        chunkCount,
      });

      setStage('complete');
      setStatusNote('Study workspace ready.');
      setPendingContext(null);
      onUploaded(ctx.docId);
      resetState();
      onClose();
    } catch (caught: any) {
      const failedStep: 'upload' | 'index' | 'analyze' =
        caught?.step ?? (!storagePath ? 'upload' : !chunksSaved ? 'index' : 'analyze');
      const rawErr = caught?.err ?? caught;
      const msg = rawErr instanceof Error ? rawErr.message : 'Processing failed.';

      if (docRecordCreated) {
        try {
          await updateDocumentStatus(uid, ctx.docId, {
            processingStatus: 'failed',
            errorMessage: msg,
          });
        } catch {
          // ignore secondary status error
        }
      }

      setPendingContext({
        ...ctx,
        storagePath,
        docRecordCreated,
        chunksSaved,
        chunkCount,
        analysisResult,
        failedStep,
      });
      setStage('error');
      setErrorMsg(msg);
    }
  }

  async function handleRetry() {
    if (!pendingContext) return;
    setErrorMsg(null);
    await runCloudPipeline(pendingContext);
  }

  const isBusy = ['validating', 'extracting', 'syncing'].includes(stage);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
      <div className="bg-[#242424] border border-[#383838] rounded-xl max-w-xl w-full p-6 space-y-5 shadow-2xl text-[#F5F5F5]">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold font-display">
              <span className="text-brand-gradient">Upload Study Material</span>
            </h2>
            <p className="text-xs text-[#AEB4BC] mt-0.5">
              PDF up to 50 MB · Up to 500 pages · Fast parallel processing
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!isBusy) {
                resetState();
                onClose();
              }
            }}
            disabled={isBusy}
            aria-label="Close upload dialog"
            className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#2F2F2F] disabled:opacity-40 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {stage === 'idle' || stage === 'error' ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void processFile(f);
            }}
            className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
              dragOver
                ? 'border-[#FF9800] bg-[#FF9800]/10'
                : 'border-[#383838] bg-[#181818] hover:border-[#525252]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void processFile(f);
                e.target.value = '';
              }}
            />
            <FileUp className="w-8 h-8 text-[#FF9800] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#F5F5F5]">
              Drop your lecture notes or textbook PDF here
            </p>
            <p className="text-xs text-[#AEB4BC] mt-1 mb-4">
              Selectable text PDFs work best for AI analysis, page citations, and quizzes
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200"
            >
              Choose PDF File
            </button>
          </div>
        ) : (
          <div className="bg-[#181818] border border-[#383838] rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              {stage === 'complete' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              ) : (
                <Loader2 className="w-5 h-5 text-[#FF9800] animate-spin shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold font-secondary text-[#F5F5F5]">{statusNote}</div>
                {stage === 'extracting' && extractProgress.total > 0 && (
                  <div className="text-xs text-[#AEB4BC] font-mono tabular-nums mt-0.5">
                    Page {extractProgress.current} of {extractProgress.total}
                  </div>
                )}
                {stage === 'syncing' && (
                  <div className="text-xs text-[#AEB4BC] font-mono tabular-nums mt-0.5">
                    {uploadPercent > 0
                      ? `${uploadPercent}% synced · AI chapter extraction running`
                      : 'Indexing pages & analyzing with Gemini...'}
                  </div>
                )}
              </div>
            </div>

            <div className="w-full h-2 bg-[#383838] rounded-full overflow-hidden">
              <div
                className="h-full bg-brand-gradient transition-all duration-200"
                style={{
                  width:
                    stage === 'validating'
                      ? '12%'
                      : stage === 'extracting'
                        ? `${15 + Math.round((extractProgress.current / Math.max(1, extractProgress.total)) * 35)}%`
                        : stage === 'syncing'
                          ? `${55 + Math.round(uploadPercent * 0.4)}%`
                          : '100%',
                }}
              />
            </div>
          </div>
        )}

        {warningMsg && (
          <div className="p-3.5 rounded-lg border border-[#FFC107]/30 bg-[#FFC107]/10 text-xs text-[#FFC107]">
            {warningMsg}
          </div>
        )}

        {errorMsg && (
          <div className="p-4 rounded-lg border border-rose-500/30 bg-rose-500/10 space-y-3">
            <div className="flex items-start gap-2.5 text-sm text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
            {pendingContext && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry {pendingContext.failedStep === 'upload' ? 'Cloud Upload' : pendingContext.failedStep === 'index' ? 'Indexing' : 'AI Analysis'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
