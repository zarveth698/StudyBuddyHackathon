import {
  AlertCircle,
  BookOpen,
  Lightbulb,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import {
  saveDocumentAnalysis,
  saveDocumentSummaries,
} from '../services/firestoreSync.ts';
import {
  requestConceptSimplification,
  requestDocumentAnalysis,
  requestDocumentSummaries,
} from '../services/studyApi.ts';
import type { ExtractedPage, StudyDocument } from '../types.ts';

interface OverviewAndSummariesTabProps {
  mode: 'overview' | 'summaries';
  uid: string;
  document: StudyDocument;
  pages: ExtractedPage[];
  onJumpToPage: (page: number) => void;
}

export function OverviewAndSummariesTab({
  mode,
  uid,
  document,
  pages,
  onJumpToPage,
}: OverviewAndSummariesTabProps) {
  const [summaryType, setSummaryType] = useState<'short' | 'detailed' | 'chapters'>('short');
  const [analyzing, setAnalyzing] = useState(false);
  const [generatingSummaries, setGeneratingSummaries] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [conceptInput, setConceptInput] = useState('');
  const [simplifying, setSimplifying] = useState(false);
  const [simplifiedResult, setSimplifiedResult] = useState<{
    concept: string;
    simpleExplanation: string;
    analogy: string;
    keyTakeaways: string[];
    citations: Array<{ page: number; excerpt: string }>;
    grounded: boolean;
  } | null>(null);

  async function handleRunAnalysis() {
    if (pages.length === 0) return;
    setAnalyzing(true);
    setErrorMsg(null);
    try {
      const analysis = await requestDocumentAnalysis(document.title, pages);
      await saveDocumentAnalysis(uid, document.id, analysis);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleGenerateSummaries() {
    if (pages.length === 0) return;
    setGeneratingSummaries(true);
    setErrorMsg(null);
    try {
      const summaries = await requestDocumentSummaries(document.title, pages);
      await saveDocumentSummaries(uid, document.id, summaries);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      setGeneratingSummaries(false);
    }
  }

  async function handleSimplifyConcept(targetConcept?: string) {
    const term = (targetConcept ?? conceptInput).trim();
    if (!term || pages.length === 0) return;
    setConceptInput(term);
    setSimplifying(true);
    setErrorMsg(null);
    try {
      const res = await requestConceptSimplification(document.title, pages, term);
      setSimplifiedResult({ concept: term, ...res });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not simplify concept.');
    } finally {
      setSimplifying(false);
    }
  }

  if (mode === 'overview') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 font-display">
              Document Structure &amp; Key Concepts
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chapters, core definitions, and foundational ideas extracted from your PDF
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunAnalysis}
            disabled={analyzing || pages.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1528] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {analyzing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {document.chapters.length > 0 ? 'Re-Analyze PDF' : 'Analyze Document'}
          </button>
        </div>

        {errorMsg && (
          <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {analyzing ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#6D28D9] mx-auto" />
            <p className="text-sm font-medium text-slate-900">Analyzing document structure...</p>
          </div>
        ) : document.chapters.length === 0 && document.keyConcepts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">Analysis not generated yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Run AI Document Analysis to map out chapters, definitions, and high-yield exam topics.
            </p>
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={pages.length === 0}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-lg"
            >
              Analyze Now
            </button>
          </div>
        ) : (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Chapters &amp; Sections ({document.chapters.length})
              </h3>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {document.chapters.map((ch, idx) => (
                  <div key={`${ch.title}_${idx}`} className="p-4 space-y-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-semibold text-slate-900">
                        {idx + 1}. {ch.title}
                      </div>
                      <button
                        type="button"
                        onClick={() => onJumpToPage(ch.startPage)}
                        className="text-xs font-mono tabular-nums text-[#6D28D9] hover:underline whitespace-nowrap shrink-0"
                      >
                        pp. {ch.startPage}–{ch.endPage}
                      </button>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{ch.summary}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Key Concepts &amp; Definitions ({document.keyConcepts.length})
              </h3>
              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                {document.keyConcepts.map((kc, idx) => (
                  <div key={`${kc.term}_${idx}`} className="p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-slate-900">{kc.term}</div>
                      <div className="flex items-center gap-3 text-xs shrink-0">
                        <span
                          className={
                            kc.importance === 'high' ? 'text-[#6D28D9] font-medium' : 'text-slate-500'
                          }
                        >
                          {kc.importance === 'high' ? 'High Priority' : 'Core'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToPage(kc.pageRef)}
                          className="font-mono tabular-nums text-[#1E3A8A] hover:underline"
                        >
                          Page {kc.pageRef}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{kc.definition}</p>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    );
  }

  // Summaries + Simplify Concept mode
  const hasSummaries =
    Boolean(document.shortSummary) ||
    Boolean(document.detailedSummary) ||
    document.chapterSummaries.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 font-display">
            AI Study Summaries
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Short overviews, detailed study guides, and chapter-by-chapter breakdowns
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateSummaries}
          disabled={generatingSummaries || pages.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
        >
          {generatingSummaries ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {hasSummaries ? 'Regenerate Summaries' : 'Generate Summaries'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {generatingSummaries ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#6D28D9] mx-auto" />
          <p className="text-sm font-medium text-slate-900">
            Generating short, detailed, and chapter-wise summaries...
          </p>
        </div>
      ) : !hasSummaries ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <BookOpen className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">No summaries generated yet</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create concise executive summaries, in-depth study notes, and chapter-by-chapter takeaways.
          </p>
          <button
            type="button"
            onClick={handleGenerateSummaries}
            disabled={pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-lg"
          >
            Generate Summaries
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
            {(
              [
                { id: 'short', label: 'Short Summary' },
                { id: 'detailed', label: 'Detailed Study Guide' },
                { id: 'chapters', label: `Chapter-Wise (${document.chapterSummaries.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSummaryType(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  summaryType === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {summaryType === 'short' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {document.shortSummary}
            </div>
          )}

          {summaryType === 'detailed' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {document.detailedSummary}
            </div>
          )}

          {summaryType === 'chapters' && (
            <div className="space-y-3">
              {document.chapterSummaries.map((cs, idx) => (
                <div
                  key={`${cs.chapterTitle}_${idx}`}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      {idx + 1}. {cs.chapterTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onJumpToPage(cs.startPage)}
                      className="text-xs font-mono tabular-nums text-[#6D28D9] hover:underline whitespace-nowrap shrink-0"
                    >
                      pp. {cs.startPage}–{cs.endPage}
                    </button>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{cs.summary}</p>
                  {cs.keyTakeaways.length > 0 && (
                    <ul className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-600 list-disc pl-4">
                      {cs.keyTakeaways.map((kt, i) => (
                        <li key={i}>{kt}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[#6D28D9]" />
          <h3 className="text-sm font-semibold text-slate-900">
            Explain a Difficult Concept Simply
          </h3>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSimplifyConcept();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={conceptInput}
            onChange={(e) => setConceptInput(e.target.value)}
            placeholder="Type any topic, formula, or term from this PDF..."
            className="flex-1 px-3.5 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
          />
          <button
            type="submit"
            disabled={simplifying || !conceptInput.trim() || pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1528] hover:bg-[#172554] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
          >
            {simplifying ? 'Explaining...' : 'Explain Simply'}
          </button>
        </form>

        {document.keyConcepts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Quick pick:</span>
            {document.keyConcepts.slice(0, 5).map((kc, i) => (
              <button
                key={i}
                type="button"
                onClick={() => void handleSimplifyConcept(kc.term)}
                className="text-xs font-medium text-[#1E3A8A] hover:text-[#6D28D9] underline underline-offset-2"
              >
                {kc.term}
              </button>
            ))}
          </div>
        )}

        {simplifiedResult && (
          <div className="pt-3 border-t border-slate-100 space-y-3 text-sm">
            <div className="font-semibold text-slate-900">
              Plain-Language Guide: {simplifiedResult.concept}
            </div>
            <p className="text-slate-700 leading-relaxed">{simplifiedResult.simpleExplanation}</p>
            {simplifiedResult.analogy && (
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs text-slate-700">
                <span className="font-semibold text-slate-900">Everyday Analogy: </span>
                {simplifiedResult.analogy}
              </div>
            )}
            {simplifiedResult.keyTakeaways.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                {simplifiedResult.keyTakeaways.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
            {simplifiedResult.citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>Source:</span>
                {simplifiedResult.citations.map((c) => (
                  <button
                    key={c.page}
                    type="button"
                    onClick={() => onJumpToPage(c.page)}
                    className="font-mono tabular-nums text-[#6D28D9] hover:underline"
                  >
                    [Page {c.page}]
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
