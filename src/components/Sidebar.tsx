import {
  BarChart3,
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
  activeView: 'dashboard' | 'document';
  activeDocId: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectDashboard: () => void;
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
    <aside className="w-[272px] h-full bg-[#0B1528] text-slate-100 flex flex-col border-r border-slate-800/80 select-none">
      <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-violet-600/20 border border-violet-500/30 flex items-center justify-center shrink-0">
            <GraduationCap className="w-4 h-4 text-violet-300" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold text-white tracking-tight font-display truncate">
              Study Buddy
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              AI Study Assistant
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded-md"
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
          className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-lg transition-colors whitespace-nowrap"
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
          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
            activeView === 'dashboard'
              ? 'bg-slate-800/90 text-white'
              : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
          }`}
        >
          <BarChart3 className="w-4 h-4 text-violet-300 shrink-0" />
          Progress Dashboard
        </button>
      </div>

      <div className="px-4 pb-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter documents..."
            aria-label="Filter study documents"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-900/90 border border-slate-700/80 rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-violet-500"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1">
        <div className="px-2 py-1 text-[11px] font-medium text-slate-400 flex items-center justify-between">
          <span>Study Library</span>
          <span className="font-mono tabular-nums">{documents.length}</span>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="px-2 py-6 text-xs text-slate-500 text-center">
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
                className={`group rounded-lg border transition-colors ${
                  isSelected
                    ? 'bg-slate-800/90 border-violet-500/40'
                    : 'border-transparent hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-start gap-2.5 p-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectDocument(doc.id);
                      onCloseMobile();
                    }}
                    className="flex-1 text-left min-w-0 flex items-start gap-2.5"
                  >
                    <FileText
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        isSelected ? 'text-violet-300' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-slate-100 truncate">
                        {doc.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums truncate">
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
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-slate-400 hover:text-red-400 rounded transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  ) : null}
                </div>

                {isConfirming && (
                  <div className="px-2.5 pb-2.5 flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-red-300">Delete PDF &amp; notes?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        disabled={isDeleting}
                        className="px-2 py-0.5 rounded bg-slate-700 text-slate-200 hover:bg-slate-600"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConfirmDelete(doc)}
                        disabled={isDeleting}
                        className="px-2 py-0.5 rounded bg-red-600 text-white hover:bg-red-500 disabled:opacity-60"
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

      <div className="p-4 border-t border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName || 'User avatar'}
              referrerPolicy="no-referrer"
              className="w-8 h-8 rounded-full object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-8 h-8 rounded-full bg-slate-800 text-slate-200 text-xs font-semibold flex items-center justify-center shrink-0">
              {(profile?.displayName || 'S').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">
              {profile?.displayName || 'Student'}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {profile?.email || ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          title="Sign out"
          aria-label="Sign out"
          className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors shrink-0"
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
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
