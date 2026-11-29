import {
  BarChart3,
  Bot,
  CalendarDays,
  FileText,
  GraduationCap,
  LogOut,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { StudyDocument, UserProfile } from '../types.ts';

interface SidebarProps {
  profile: UserProfile | null;
  documents: StudyDocument[];
  activeView: 'dashboard' | 'ai-tutor' | 'planner' | 'document';
  activeDocId: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectDashboard: () => void;
  onSelectAiTutor: () => void;
  onSelectPlanner: () => void;
  onSelectDocument: (docId: string) => void;
  onOpenUpload: () => void;
  onDeleteDocument: (doc: StudyDocument) => Promise<void>;
  onSignOut: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Sidebar({
  profile,
  documents,
  activeView,
  activeDocId,
  mobileOpen,
  onCloseMobile,
  onSelectDashboard,
  onSelectAiTutor,
  onSelectPlanner,
  onSelectDocument,
  onOpenUpload,
  onDeleteDocument,
  onSignOut,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredDocs = documents.filter((d) =>
    d.title.toLowerCase().includes(search.trim().toLowerCase()) ||
    d.fileName.toLowerCase().includes(search.trim().toLowerCase())
  );

  async function handleConfirmDelete(doc: StudyDocument) {
    setDeletingId(doc.id);
    try {
      await onDeleteDocument(doc);
    } finally {
      setDeletingId(null);
      setConfirmDeleteId(null);
    }
  }

  const sidebarContent = (
    <aside className="w-[272px] h-full bg-[#1E1E1E] text-[#F5F5F5] flex flex-col border-r border-[#383838] select-none">
      <div className="px-5 py-4 border-b border-[#383838] flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-brand-gradient text-[#121212] flex items-center justify-center shrink-0 shadow-sm">
            <GraduationCap className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-[#F5F5F5] tracking-tight font-display truncate">
              Study Buddy
            </div>
            <div className="text-[11px] text-[#AEB4BC] truncate">
              AI Study Assistant
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#242424] rounded-md transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-2">
        <button
          type="button"
          onClick={() => {
            onOpenUpload();
            onCloseMobile();
          }}
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap shadow-sm"
        >
          <Plus className="w-4 h-4" />
          Upload Study PDF
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectDashboard();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium font-body rounded-lg border transition-all duration-150 whitespace-nowrap ${
            activeView === 'dashboard'
              ? 'bg-[#242424] border-[#FF9800]/40 text-[#FFC107]'
              : 'border-transparent text-[#AEB4BC] hover:bg-[#242424] hover:text-[#F5F5F5]'
          }`}
        >
          <BarChart3
            className={`w-4 h-4 shrink-0 ${
              activeView === 'dashboard' ? 'text-[#FF9800]' : 'text-[#AEB4BC]'
            }`}
          />
          Progress Dashboard
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectAiTutor();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium font-body rounded-lg border transition-all duration-150 whitespace-nowrap ${
            activeView === 'ai-tutor'
              ? 'bg-[#242424] border-[#FF9800]/40 text-[#FFC107]'
              : 'border-transparent text-[#AEB4BC] hover:bg-[#242424] hover:text-[#F5F5F5]'
          }`}
        >
          <Bot
            className={`w-4 h-4 shrink-0 ${
              activeView === 'ai-tutor' ? 'text-[#FF9800]' : 'text-[#AEB4BC]'
            }`}
          />
          Study Buddy AI
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectPlanner();
            onCloseMobile();
          }}
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium font-body rounded-lg border transition-all duration-150 whitespace-nowrap ${
            activeView === 'planner'
              ? 'bg-[#242424] border-[#FF9800]/40 text-[#FFC107]'
              : 'border-transparent text-[#AEB4BC] hover:bg-[#242424] hover:text-[#F5F5F5]'
          }`}
        >
          <CalendarDays
            className={`w-4 h-4 shrink-0 ${
              activeView === 'planner' ? 'text-[#FF9800]' : 'text-[#AEB4BC]'
            }`}
          />
          Study Planner
        </button>
      </div>

      <div className="px-4 pb-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#AEB4BC] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter documents..."
            aria-label="Filter study documents"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#121212] border border-[#383838] rounded-md text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8] transition-colors"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        <div className="px-2 py-1 text-[11px] font-semibold font-secondary tracking-wide text-[#AEB4BC] flex items-center justify-between">
          <span>Study Library</span>
          <span className="font-mono tabular-nums">{documents.length}</span>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="px-2 py-6 text-xs text-[#8E959E] text-center">
            {documents.length === 0
              ? 'No PDFs uploaded yet.'
              : 'No matching documents.'}
          </div>
        ) : (
          filteredDocs.map((doc) => {
            const isSelected = activeView === 'document' && activeDocId === doc.id;
            const isConfirming = confirmDeleteId === doc.id;
            const isDeleting = deletingId === doc.id;

            return (
              <div
                key={doc.id}
                className={`group rounded-lg border transition-all duration-150 ${
                  isSelected
                    ? 'bg-[#242424] border-[#FF9800]/50'
                    : 'border-transparent hover:bg-[#242424]/70 hover:border-[#383838]'
                }`}
              >
                <div className="flex items-start gap-2.5 p-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDocument(doc.id);
                      onCloseMobile();
                    }}
                    className="flex-1 text-left min-w-0 flex items-start gap-2.5 font-body"
                  >
                    <FileText
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        isSelected ? 'text-[#FF9800]' : 'text-[#AEB4BC]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-medium truncate ${
                          isSelected ? 'text-[#F5F5F5]' : 'text-[#E2E4E8]'
                        }`}
                      >
                        {doc.title}
                      </div>
                      <div className="text-[11px] text-[#AEB4BC] mt-0.5 font-mono tabular-nums truncate">
                        {doc.pageCount}p · {formatBytes(doc.fileSizeBytes)}
                        {doc.processingStatus === 'failed' ? ' · Failed' : ''}
                      </div>
                    </div>
                  </button>

                  {!isConfirming ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(doc.id);
                      }}
                      aria-label={`Delete ${doc.title}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-[#AEB4BC] hover:text-rose-400 rounded transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>

                {isConfirming && (
                  <div className="px-2.5 pb-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-rose-300">Delete PDF &amp; notes?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                        className="px-2 py-0.5 rounded bg-[#383838] text-[#F5F5F5] hover:bg-[#4A4A4A] transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(doc)}
                        disabled={isDeleting}
                        className="px-2 py-0.5 rounded bg-rose-600 text-white hover:bg-rose-500 disabled:opacity-60 transition-colors"
                      >
                        {isDeleting ? '...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="p-4 border-t border-[#383838] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.fullName || profile.displayName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-[#383838] shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-[#242424] border border-[#383838] text-[#F5F5F5] text-xs font-semibold flex items-center justify-center shrink-0">
              {(profile?.fullName || profile?.displayName || 'S').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#F5F5F5] truncate">
              {profile?.fullName || profile?.displayName || 'Student'}
            </div>
            <div className="text-[11px] text-[#AEB4BC] truncate">
              {profile?.email || ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          title="Sign out"
          aria-label="Sign out"
          className="p-2 text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#242424] rounded-lg transition-colors shrink-0"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{sidebarContent}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
