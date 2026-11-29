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
            <h2 className="text-lg font-semibold font-display">
              <span className="text-brand-gradient">Document Structure &amp; Key Concepts</span>
            </h2>
            <p className="text-xs text-[#AEB4BC] mt-0.5">
              Chapters, core definitions, and foundational ideas extracted from your PDF
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunAnalysis}
            disabled={analyzing || pages.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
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
          <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {analyzing ? (
          <div className="bg-[#242424] border border-[#383838] rounded-xl p-10 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[#FF9800] mx-auto" />
            <p className="text-sm font-medium text-[#F5F5F5]">Analyzing document structure...</p>
          </div>
        ) : document.chapters.length === 0 && document.keyConcepts.length === 0 ? (
          <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-3">
            <BookOpen className="w-7 h-7 text-[#FF9800] mx-auto" />
            <div className="text-sm font-semibold text-[#F5F5F5]">Analysis not generated yet</div>
            <p className="text-xs text-[#AEB4BC] max-w-md mx-auto">
              Run AI Document Analysis to map out chapters, definitions, and high-yield exam topics.
            </p>
            <button
              type="button"
              onClick={handleRunAnalysis}
              disabled={pages.length === 0}
              className="px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200"
            >
              Analyze Now
            </button>
          </div>
        ) : (
          <>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Chapters &amp; Sections ({document.chapters.length})
              </h3>
              <div className="bg-[#242424] border border-[#383838] rounded-xl divide-y divide-[#383838]">
                {document.chapters.map((ch, idx) => (
                  <div
                    key={`${ch.title}_${idx}`}
                    className="p-4 space-y-1.5 hover:bg-[#2A2A2A] transition-colors first:rounded-t-xl last:rounded-b-xl"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-semibold font-secondary text-[#F5F5F5]">
                        {idx + 1}. {ch.title}
                      </div>
                      <button
                        type="button"
                        onClick={() => onJumpToPage(ch.startPage)}
                        className="text-xs font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline whitespace-nowrap shrink-0"
                      >
                        pp. {ch.startPage}–{ch.endPage}
                      </button>
                    </div>
                    <p className="text-xs font-body text-[#AEB4BC] leading-[1.6]">{ch.summary}</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                Key Concepts &amp; Definitions ({document.keyConcepts.length})
              </h3>
              <div className="bg-[#242424] border border-[#383838] rounded-xl divide-y divide-[#383838]">
                {document.keyConcepts.map((kc, idx) => (
                  <div
                    key={`${kc.term}_${idx}`}
                    className="p-4 space-y-1.5 hover:bg-[#2A2A2A] transition-colors first:rounded-t-xl last:rounded-b-xl"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-semibold font-secondary text-[#F5F5F5]">{kc.term}</div>
                      <div className="flex items-center gap-3 text-xs shrink-0">
                        <span
                          className={
                            kc.importance === 'high' ? 'text-[#FFC107] font-medium font-secondary' : 'text-[#AEB4BC]'
                          }
                        >
                          {kc.importance === 'high' ? 'High Priority' : 'Core'}
                        </span>
                        <button
                          type="button"
                          onClick={() => onJumpToPage(kc.pageRef)}
                          className="font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline"
                        >
                          Page {kc.pageRef}
                        </button>
                      </div>
                    </div>
                    <p className="text-xs font-body text-[#AEB4BC] leading-[1.6]">{kc.definition}</p>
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
          <h2 className="text-lg font-semibold font-display">
            <span className="text-brand-gradient">AI Study Summaries</span>
          </h2>
          <p className="text-xs text-[#AEB4BC] mt-0.5">
            Short overviews, detailed study guides, and chapter-by-chapter breakdowns
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerateSummaries}
          disabled={generatingSummaries || pages.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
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
        <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {generatingSummaries ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-10 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin text-[#FF9800] mx-auto" />
          <p className="text-sm font-medium text-[#F5F5F5]">
            Generating short, detailed, and chapter-wise summaries...
          </p>
        </div>
      ) : !hasSummaries ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-3">
          <BookOpen className="w-7 h-7 text-[#FF9800] mx-auto" />
          <div className="text-sm font-semibold text-[#F5F5F5]">No summaries generated yet</div>
          <p className="text-xs text-[#AEB4BC] max-w-md mx-auto">
            Create concise executive summaries, in-depth study notes, and chapter-by-chapter takeaways.
          </p>
          <button
            type="button"
            onClick={handleGenerateSummaries}
            disabled={pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200"
          >
            Generate Summaries
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-[#181818] rounded-lg border border-[#383838]">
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
                    ? 'bg-[#242424] text-[#FFC107]'
                    : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {summaryType === 'short' && (
            <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 text-sm font-body text-[#F5F5F5] leading-[1.65] whitespace-pre-wrap">
              {document.shortSummary}
            </div>
          )}

          {summaryType === 'detailed' && (
            <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 text-sm font-body text-[#F5F5F5] leading-[1.65] whitespace-pre-wrap">
              {document.detailedSummary}
            </div>
          )}

          {summaryType === 'chapters' && (
            <div className="space-y-3">
              {document.chapterSummaries.map((cs, idx) => (
                <div
                  key={`${cs.chapterTitle}_${idx}`}
                  className="bg-[#242424] border border-[#383838] hover:border-[#4D4D4D] rounded-xl p-5 space-y-3 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#F5F5F5]">
                      {idx + 1}. {cs.chapterTitle}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onJumpToPage(cs.startPage)}
                      className="text-xs font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline whitespace-nowrap shrink-0"
                    >
                      pp. {cs.startPage}–{cs.endPage}
                    </button>
                  </div>
                  <p className="text-sm text-[#AEB4BC] leading-relaxed">{cs.summary}</p>
                  {cs.keyTakeaways.length > 0 && (
                    <ul className="pt-2 border-t border-[#383838] space-y-1 text-xs text-[#AEB4BC] list-disc pl-4">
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

      <section className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-[#FFC107]" />
          <h3 className="text-sm font-semibold text-[#F5F5F5]">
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
            className="flex-1 px-3.5 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8]"
          />
          <button
            type="submit"
            disabled={simplifying || !conceptInput.trim() || pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
          >
            {simplifying ? 'Explaining...' : 'Explain Simply'}
          </button>
        </form>

        {document.keyConcepts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#AEB4BC]">
            <span>Quick pick:</span>
            {document.keyConcepts.slice(0, 5).map((kc, i) => (
              <button
                key={i}
                type="button"
                onClick={() => void handleSimplifyConcept(kc.term)}
                className="text-xs font-medium text-[#8AB4F8] hover:text-[#A8C7FA] underline underline-offset-2"
              >
                {kc.term}
              </button>
            ))}
          </div>
        )}

        {simplifiedResult && (
          <div className="pt-3 border-t border-[#383838] space-y-3 text-sm font-body">
            <div className="font-semibold font-secondary text-[#FFC107]">
              Plain-Language Guide: {simplifiedResult.concept}
            </div>
            <p className="text-[#F5F5F5] leading-[1.65]">{simplifiedResult.simpleExplanation}</p>
            {simplifiedResult.analogy && (
              <div className="p-3 bg-[#181818] rounded-lg border border-[#383838] text-xs text-[#AEB4BC] leading-relaxed">
                <span className="font-semibold font-secondary text-[#FF9800]">Everyday Analogy: </span>
                {simplifiedResult.analogy}
              </div>
            )}
            {simplifiedResult.keyTakeaways.length > 0 && (
              <ul className="space-y-1 text-xs text-[#AEB4BC] list-disc pl-4">
                {simplifiedResult.keyTakeaways.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
            {simplifiedResult.citations.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#AEB4BC]">
                <span>Source:</span>
                {simplifiedResult.citations.map((c) => (
                  <button
                    key={c.page}
                    type="button"
                    onClick={() => onJumpToPage(c.page)}
                    className="font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline"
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
