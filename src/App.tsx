import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2, Menu, Plus } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { AuthLanding } from './components/AuthLanding.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { sanitizeUserFacingError } from './services/authValidation.ts';
import { auth, signOutUser } from './services/firebase.ts';
import {
  deleteStudyDocumentFull,
  ensureUserProfile,
  subscribeDocuments,
  subscribeQuizzes,
  subscribeStudyPlans,
  subscribeUserProfile,
} from './services/firestoreSync.ts';
import type {
  StudyDocument,
  StudyPlan,
  StudyQuiz,
  StudyStudioTab,
  UserProfile,
} from './types.ts';

const StudyBuddyAiView = lazy(() =>
  import('./components/StudyBuddyAiView.tsx').then((m) => ({ default: m.StudyBuddyAiView }))
);
const StudyPlannerView = lazy(() =>
  import('./components/StudyPlannerView.tsx').then((m) => ({ default: m.StudyPlannerView }))
);
const StudyWorkspace = lazy(() =>
  import('./components/StudyWorkspace.tsx').then((m) => ({ default: m.StudyWorkspace }))
);
const UploadPdfModal = lazy(() =>
  import('./components/UploadPdfModal.tsx').then((m) => ({ default: m.UploadPdfModal }))
);

function ViewLoadingFallback() {
  return (
    <div className="h-full min-h-[260px] flex items-center justify-center gap-2.5 text-[#AEB4BC]">
      <Loader2 className="w-5 h-5 animate-spin text-[#FF9800]" />
      <span className="text-xs font-medium">Loading workspace...</span>
    </div>
  );
}

function StudyBuddyApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [documents, setDocuments] = useState<StudyDocument[]>([]);
  const [quizzes, setQuizzes] = useState<StudyQuiz[]>([]);
  const [studyPlans, setStudyPlans] = useState<StudyPlan[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<'dashboard' | 'ai-tutor' | 'planner' | 'document'>(
    'dashboard'
  );
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<StudyStudioTab>('overview');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
        } catch (err) {
          setAuthError(
            sanitizeUserFacingError(
              err instanceof Error ? err.message : null,
              'Unable to initialize your account right now. Please try signing in again.'
            )
          );
        }
      } else {
        setProfile(null);
        setDocuments([]);
        setQuizzes([]);
        setStudyPlans([]);
        setActiveView('dashboard');
        setActiveDocId(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    setSyncError(null);
    const handleSyncFailure = (err: Error) => {
      setSyncError(
        sanitizeUserFacingError(
          err?.message,
          'Unable to sync your study workspace right now. Please refresh to reconnect.'
        )
      );
    };
    const unsubProfile = subscribeUserProfile(
      user.uid,
      (p) => setProfile(p),
      handleSyncFailure
    );
    const unsubDocs = subscribeDocuments(
      user.uid,
      (docs) => setDocuments(docs),
      handleSyncFailure
    );
    const unsubQuizzes = subscribeQuizzes(
      user.uid,
      (q) => setQuizzes(q),
      handleSyncFailure
    );
    const unsubPlans = subscribeStudyPlans(
      user.uid,
      (plans) => setStudyPlans(plans),
      handleSyncFailure
    );

    return () => {
      unsubProfile();
      unsubDocs();
      unsubQuizzes();
      unsubPlans();
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const prefetch = () => {
      void import('./components/StudyBuddyAiView.tsx');
      void import('./components/StudyPlannerView.tsx');
      void import('./components/StudyWorkspace.tsx');
      void import('./components/UploadPdfModal.tsx');
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(prefetch, { timeout: 1200 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 600);
    return () => window.clearTimeout(timer);
  }, [user]);

  const activeDocument = useMemo(
    () => documents.find((d) => d.id === activeDocId) ?? null,
    [documents, activeDocId]
  );

  const activePlan = useMemo(
    () => studyPlans.find((p) => p.status === 'active') ?? studyPlans[0] ?? null,
    [studyPlans]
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
      <div className="min-h-screen bg-[#121212] flex flex-col items-center justify-center gap-3 text-[#AEB4BC]">
        <Loader2 className="w-6 h-6 animate-spin text-[#FF9800]" />
        <span className="text-sm font-medium">Loading Study Buddy...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding authError={authError} />;
  }

  return (
    <div className="h-screen flex bg-[#121212] text-[#F5F5F5] overflow-hidden">
      <Sidebar
        profile={profile}
        documents={documents}
        activeView={activeView}
        activeDocId={activeDocId}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectDashboard={() => setActiveView('dashboard')}
        onSelectAiTutor={() => setActiveView('ai-tutor')}
        onSelectPlanner={() => setActiveView('planner')}
        onSelectDocument={(docId) => handleOpenDocument(docId, 'overview')}
        onOpenUpload={() => setUploadOpen(true)}
        onDeleteDocument={handleDeleteDocument}
        onSignOut={signOutUser}
      />

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 bg-[#1E1E1E] border-b border-[#383838] px-4 lg:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#242424] rounded-lg transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-[#AEB4BC] truncate">
              {activeView === 'dashboard'
                ? 'Dashboard'
                : activeView === 'ai-tutor'
                  ? 'Study Buddy AI'
                  : activeView === 'planner'
                    ? 'Study Planner'
                    : activeDocument?.title ?? 'Study Studio'}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload PDF
          </button>
        </header>

        {syncError && (
          <div className="mx-4 mt-3 p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300">
            {syncError}
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-y-auto">
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeView === 'document' && activeDocument ? (
              <StudyWorkspace
                uid={user.uid}
                profile={profile}
                document={activeDocument}
                allQuizzes={quizzes}
                activeTab={activeTab}
                onTabChange={setActiveTab}
              />
            ) : activeView === 'ai-tutor' ? (
              <StudyBuddyAiView uid={user.uid} profile={profile} />
            ) : activeView === 'planner' ? (
              <StudyPlannerView
                uid={user.uid}
                profile={profile}
                documents={documents}
                quizzes={quizzes}
                activePlan={activePlan}
                onOpenDocument={handleOpenDocument}
              />
            ) : (
              <DashboardView
                profile={profile}
                documents={documents}
                quizzes={quizzes}
                activePlan={activePlan}
                onOpenUpload={() => setUploadOpen(true)}
                onOpenAiTutor={() => setActiveView('ai-tutor')}
                onOpenPlanner={() => setActiveView('planner')}
                onOpenDocument={handleOpenDocument}
              />
            )}
          </Suspense>
        </main>
      </div>

      {uploadOpen && (
        <Suspense fallback={null}>
          <UploadPdfModal
            open={uploadOpen}
            uid={user.uid}
            onClose={() => setUploadOpen(false)}
            onUploaded={(docId) => handleOpenDocument(docId, 'overview')}
          />
        </Suspense>
      )}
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
