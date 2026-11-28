import { BookOpen, CheckCircle2, FileText, GraduationCap, MessageSquare, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { signInWithGoogle } from '../services/firebase.ts';

export function AuthLanding({ authError }: { authError?: string | null }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(authError ?? null);

  async function handleSignIn() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-[#0B1528] text-white flex items-center justify-center">
              <GraduationCap className="w-4 h-4 text-violet-300" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#0B1528] font-display">
              Study Buddy
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#features" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#workflow" className="hover:text-[#0B1528] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
          </nav>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0B1528] hover:bg-[#172554] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-violet-700">
              Your Personal AI Study Assistant
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-[#0B1528] leading-[1.12] [text-wrap:balance] font-display">
              Turn dense textbooks and lecture PDFs into active mastery.
            </h1>
            <p className="text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl">
              Upload study materials once and access them from any device. Read your PDF side-by-side with AI summaries, exam topic guides, grounded Q&amp;A with page citations, adaptive quizzes, and flashcards.
            </p>

            {(error || authError) && (
              <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-800">
                {error || authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shadow-sm"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.35c-.23 1.48-1.73 4.35-5.35 4.35-3.22 0-5.84-2.66-5.84-5.93S8.78 6.57 12 6.57c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 4.02 14.54 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.79 0-.59-.06-1.04-.15-1.11z"
                  />
                </svg>
                {loading ? 'Connecting with Google...' : 'Continue with Google'}
              </button>
              <span className="text-xs text-slate-500">
                Cloud-synced PDFs · Private per-account storage
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 flex items-stretch">
            <div className="w-full rounded-xl overflow-hidden border border-slate-200 bg-[#0B1528] min-h-[320px]">
              <img
                src="/src/assets/images/hero_study_workspace_1795883821259.jpg"
                alt="Study desk with open textbook, notebook, and navy lamp glow"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </div>

        <section id="features" className="mt-16 pt-12 border-t border-slate-200">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <FileText className="w-5 h-5 text-[#1E3A8A]" />
              <h2 className="text-base font-semibold text-slate-900">Split-Screen PDF Studio</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Navigate original PDF pages alongside AI tools. Click any citation to jump directly to the source page.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <Sparkles className="w-5 h-5 text-[#6D28D9]" />
              <h2 className="text-base font-semibold text-slate-900">Adaptive AI Quizzes</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Practice MCQs, True/False, and Short Answer items with rubric-based partial credit and weak-topic focus.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <MessageSquare className="w-5 h-5 text-[#1E3A8A]" />
              <h2 className="text-base font-semibold text-slate-900">Grounded Chat with PDF</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ask questions answered strictly from your document with verified page references and zero guesswork.
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
              <BookOpen className="w-5 h-5 text-[#6D28D9]" />
              <h2 className="text-base font-semibold text-slate-900">Summaries &amp; Flashcards</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Generate short, detailed, and chapter-wise guides, simplify tough ideas, and flip active-recall cards.
              </p>
            </div>
          </div>
        </section>

        <section id="workflow" className="mt-12 bg-white border border-slate-200 rounded-xl p-6 lg:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold text-slate-900">
                Built for large textbooks and multi-device revision
              </h2>
              <p className="text-sm text-slate-600">
                Up to 50 MB and 500 pages per PDF · Secured under your private Google account
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-sm text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Firebase Storage Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                Weak Topic Tracking
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
