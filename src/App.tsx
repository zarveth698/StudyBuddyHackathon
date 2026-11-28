import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2, Menu, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AuthLanding } from './components/AuthLanding.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { StudyWorkspace } from './components/StudyWorkspace.tsx';
import { UploadPdfModal } from './components/UploadPdfModal.tsx';
import { auth, signOutUser } from './services/firebase.ts';
import {
  deleteStudyDocumentFull,
  ensureUserProfile,
  subscribeDocuments,
  subscribeQuizzes,
  subscribeUserProfile,
} from './services/firestoreSync.ts';
import type { StudyDocument, StudyQuiz, StudyStudioTab, UserProfile } from './types.ts';

function StudyBuddyApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [quizzes, setQuizzes] = useState<StudyQuiz[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<'dashboard' | 'document'>('dashboard');
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudyStudioTab>('overview');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          setAuthError(
            err instanceof Error ? err.message : 'Failed to initialize user profile.'
          );
        }
      } else {
        setProfile(null);
        setDocuments([]);
        setQuizzes([]);
        setActiveView('dashboard');
        setActiveDocId(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    setSyncError(null);
    const unsubProfile = subscribeUserProfile(
      user.uid,
      (p) => setProfile(p),
      (err) => setSyncError(err.message)
    );
    const unsubDocs = subscribeDocuments(
      user.uid,
      (docs) => setDocuments(docs),
      (err) => setSyncError(err.message)
    );
    const unsubQuizzes = subscribeQuizzes(
      user.uid,
      (q) => setQuizzes(q),
      (err) => setSyncError(err.message)
    );

    return () => {
      unsubProfile();
      unsubDocs();
      unsubQuizzes();
    };
  }, [user]);

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  function handleOpenDocument(docId: string, initialTab: StudyStudioTab = 'overview') {
    setActiveDocId(docId);
    setActiveTab(initialTab);
    setActiveView('document');
  }

  async function handleDeleteDocument(docItem: StudyDocument) {
    if (!user) return;
    await deleteStudyDocumentFull(user.uid, docItem);
    if (activeDocId === docItem.id) {
      setActiveDocId(null);
      setActiveView('dashboard');
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="w-6 h-6 animate-spin text-[#6D28D9]" />
        <span className="text-sm font-medium">Loading Study Buddy...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding authError={authError} />;
  }

  return (
    <div className="h-screen flex bg-slate-50 overflow-hidden">
      <Sidebar
        profile={profile}
        documents={documents}
        activeView={activeView}
        activeDocId={activeDocId}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectDashboard={() => setActiveView('dashboard')}
        onSelectDocument={(docId) => handleOpenDocument(docId, 'overview')}
        onOpenUpload={() => setUploadOpen(true)}
        onDeleteDocument={handleDeleteDocument}
        onSignOut={signOutUser}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-600 truncate">
              {activeView === 'dashboard'
                ? 'Overview / Progress Dashboard'
                : `Study Studio / ${activeDocument?.title ?? 'Document'}`}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1528] hover:bg-[#172554] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload PDF
          </button>
        </header>

        {syncError && (
          <div className="mx-4 mt-3 p-3 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800">
            {syncError}
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-y-auto">
          {activeView === 'document' && activeDocument ? (
            <StudyWorkspace
              uid={user.uid}
              profile={profile}
              document={activeDocument}
              allQuizzes={quizzes}
              activeTab={activeTab}
              onTabChange={setActiveTab}
            />
          ) : (
            <DashboardView
              profile={profile}
              documents={documents}
              quizzes={quizzes}
              onOpenUpload={() => setUploadOpen(true)}
              onOpenDocument={handleOpenDocument}
            />
          )}
        </main>
      </div>

      <UploadPdfModal
        open={uploadOpen}
        uid={user.uid}
        onClose={() => setUploadOpen(false)}
        onUploaded={(docId) => handleOpenDocument(docId, 'overview')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudyBuddyApp />
    </ErrorBoundary>
  );
}
