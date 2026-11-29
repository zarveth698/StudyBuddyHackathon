import {
  AlertCircle,
  BookOpen,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Layers,
  ListChecks,
  Loader2,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { sanitizeUserFacingError } from '../services/authValidation.ts';
import { loadAllDocumentPages } from '../services/firestoreSync.ts';
import type {
  ExtractedPage,
  StudyDocument,
  StudyQuiz,
  StudyStudioTab,
  UserProfile,
} from '../types.ts';
import { ChatWithPdfTab } from './ChatWithPdfTab.tsx';
import { FlashcardsTab } from './FlashcardsTab.tsx';
import { ImportantTopicsTab } from './ImportantTopicsTab.tsx';
import { OverviewAndSummariesTab } from './OverviewAndSummariesTab.tsx';
import { PdfPreviewPane } from './PdfPreviewPane.tsx';
import { QuizTab } from './QuizTab.tsx';

interface StudyWorkspaceProps {
  uid: string;
  profile: UserProfile | null;
  document: StudyDocument;
  allQuizzes: StudyQuiz[];
  activeTab: StudyStudioTab;
  onTabChange: (tab: StudyStudioTab) => void;
}

const STUDIO_TABS: Array<{ id: StudyStudioTab; label: string; icon: typeof BookOpen }> = [
  { id: 'overview', label: 'Analysis', icon: BookOpen },
  { id: 'summaries', label: 'Summaries', icon: Sparkles },
  { id: 'topics', label: 'Topics', icon: ListChecks },
  { id: 'quiz', label: 'Quiz', icon: HelpCircle },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'chat', label: 'Chat PDF', icon: MessageSquare },
];

export function StudyWorkspace({
  uid,
  profile,
  document,
  allQuizzes,
  activeTab,
  onTabChange,
}: StudyWorkspaceProps) {
  const [pages, setPages] = useState<ExtractedPage[]>([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [pagesError, setPagesError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [showPdfDesktop, setShowPdfDesktop] = useState(true);
  const [mobilePane, setMobilePane] = useState<'studio' | 'pdf'>('studio');

  useEffect(() => {
    let cancelled = false;
    setCurrentPage(1);
    setLoadingPages(true);
    setPagesError(null);

    loadAllDocumentPages(uid, document.id)
      .then((loaded) => {
        if (!cancelled) setPages(loaded);
      })
      .catch((err) => {
        if (!cancelled) {
          setPagesError(
            sanitizeUserFacingError(
              err instanceof Error ? err.message : null,
              'Failed to load document pages.'
            )
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPages(false);
      });

    return () => {
      cancelled = true;
    };
  }, [uid, document.id]);

  function handleJumpToPage(page: number) {
    const clamped = Math.max(1, Math.min(document.pageCount || 1, page));
    setCurrentPage(clamped);
    setShowPdfDesktop(true);
    if (window.innerWidth < 1024) {
      setMobilePane('pdf');
    }
  }

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#121212]">
      <div className="bg-[#1E1E1E] border-b border-[#383838] px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-base font-semibold text-[#F5F5F5] truncate font-display">
            {document.title}
          </h1>
          <div className="text-xs text-[#AEB4BC] font-mono tabular-nums truncate">
            {document.pageCount} pages · {document.fileName}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex lg:hidden items-center gap-1 p-1 bg-[#121212] rounded-lg border border-[#383838]">
            <button
              type="button"
              onClick={() => setMobilePane('studio')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                mobilePane === 'studio'
                  ? 'bg-[#242424] text-[#FFC107]'
                  : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
              }`}
            >
              AI Tools
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('pdf')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                mobilePane === 'pdf'
                  ? 'bg-[#242424] text-[#FFC107]'
                  : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
              }`}
            >
              PDF ({currentPage})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPdfDesktop((v) => !v)}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] rounded-lg transition-colors whitespace-nowrap"
          >
            {showPdfDesktop ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[#AEB4BC]" />
                Hide PDF Preview
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5 text-[#8AB4F8]" />
                Show PDF Preview
              </>
            )}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        <div
          className={`${
            showPdfDesktop ? 'lg:w-[46%] lg:block' : 'lg:hidden'
          } ${mobilePane === 'pdf' ? 'block flex-1 min-h-0' : 'hidden'} h-full min-h-0`}
        >
          <PdfPreviewPane
            uid={uid}
            document={document}
            pages={pages}
            currentPage={currentPage}
            onPageChange={setCurrentPage}
          />
        </div>

        <div
          className={`flex-1 flex flex-col min-w-0 min-h-0 bg-[#121212] ${
            mobilePane === 'studio' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="bg-[#1E1E1E] border-b border-[#383838] px-4 py-2 overflow-x-auto">
            <div className="flex items-center gap-1 min-w-max">
              {STUDIO_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onTabChange(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-[#FF9800]/15 text-[#FFC107] border-[#FF9800]/40'
                        : 'text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#242424] border-transparent'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${isActive ? 'text-[#FF9800]' : ''}`} />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 lg:p-6">
            {loadingPages ? (
              <div className="flex flex-col items-center justify-center py-20 text-[#AEB4BC] space-y-3">
                <Loader2 className="w-6 h-6 animate-spin text-[#FF9800]" />
                <span className="text-xs font-medium">Loading document page index...</span>
              </div>
            ) : pagesError ? (
              <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/10 text-sm text-rose-300 flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{pagesError}</span>
              </div>
            ) : pages.length === 0 ? (
              <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-2">
                <FileText className="w-7 h-7 text-[#AEB4BC] mx-auto" />
                <div className="text-sm font-semibold text-[#F5F5F5]">
                  No extracted text found for this PDF
                </div>
                <p className="text-xs text-[#AEB4BC]">
                  {document.errorMessage || 'Re-upload a text-based PDF to use AI study tools.'}
                </p>
              </div>
            ) : (
              <>
                {(activeTab === 'overview' || activeTab === 'summaries') && (
                  <OverviewAndSummariesTab
                    mode={activeTab}
                    uid={uid}
                    document={document}
                    pages={pages}
                    onJumpToPage={handleJumpToPage}
                  />
                )}
                {activeTab === 'topics' && (
                  <ImportantTopicsTab document={document} onJumpToPage={handleJumpToPage} />
                )}
                {activeTab === 'quiz' && (
                  <QuizTab
                    uid={uid}
                    profile={profile}
                    document={document}
                    pages={pages}
                    allQuizzes={allQuizzes}
                    onJumpToPage={handleJumpToPage}
                  />
                )}
                {activeTab === 'flashcards' && (
                  <FlashcardsTab
                    uid={uid}
                    document={document}
                    pages={pages}
                    onJumpToPage={handleJumpToPage}
                  />
                )}
                {activeTab === 'chat' && (
                  <ChatWithPdfTab
                    uid={uid}
                    document={document}
                    pages={pages}
                    onJumpToPage={handleJumpToPage}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
