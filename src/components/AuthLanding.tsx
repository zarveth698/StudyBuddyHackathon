import { BookOpen, CheckCircle2, FileText, GraduationCap, MessageSquare, Sparkles } from 'lucide-react';
import { motion } from 'motion/react';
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
    <div className="min-h-screen bg-[#121212] text-[#F5F5F5] flex flex-col">
      <header className="w-full border-b border-[#383838] bg-[#1E1E1E]/95 backdrop-blur-sm sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-brand-gradient text-[#121212] flex items-center justify-center shadow-sm">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#F5F5F5] font-display">
              Study Buddy
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#AEB4BC]">
            <a href="#features" className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#workflow" className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
          </nav>

          <button
            type="button"
            onClick={handleSignIn}
            disabled={loading}
            className="px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-6 py-12 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-6 flex flex-col justify-center space-y-6"
          >
            <p className="text-xs font-semibold tracking-wide font-secondary text-brand-gradient">
              Your Personal AI Study Assistant
            </p>
            <h1 className="text-4xl lg:text-5xl font-bold tracking-tight text-[#F5F5F5] leading-[1.12] [text-wrap:balance] font-display">
              Turn dense textbooks and lecture PDFs into{' '}
              <span className="text-brand-gradient">active mastery.</span>
            </h1>
            <p className="text-base lg:text-lg text-[#AEB4BC] font-body leading-relaxed max-w-xl">
              Upload study materials once and access them from any device. Read your PDF side-by-side with AI summaries, exam topic guides, grounded Q&amp;A with page citations, adaptive quizzes, and flashcards.
            </p>

            {(error || authError) && (
              <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-sm text-rose-300">
                {error || authError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={loading}
                className="inline-flex items-center justify-center gap-3 px-6 py-3 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-lg transition-all duration-200 whitespace-nowrap shadow-md"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.35c-.23 1.48-1.73 4.35-5.35 4.35-3.22 0-5.84-2.66-5.84-5.93S8.78 6.57 12 6.57c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.68 4.02 14.54 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.2 0 8.65-3.65 8.65-8.79 0-.59-.06-1.04-.15-1.11z"
                  />
                </svg>
                {loading ? 'Connecting with Google...' : 'Continue with Google'}
              </button>
              <span className="text-xs text-[#AEB4BC]">
                Cloud-synced PDFs · Private per-account storage
              </span>
            </div>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: 0.06 }}
            className="lg:col-span-6 flex items-stretch"
          >
            <div className="relative w-full rounded-xl overflow-hidden border border-[#383838] bg-[#1E1E1E] min-h-[320px]">
              <img
                src="/src/assets/images/hero_study_workspace_1795883821259.jpg"
                alt="Study desk with open textbook, notebook, and warm workspace light"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#121212]/70 via-transparent to-transparent pointer-events-none" />
            </div>
          </motion.div>
        </div>

        <section id="features" className="mt-16 pt-12 border-t border-[#383838]">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] rounded-xl p-6 space-y-2.5 transition-all duration-200">
              <FileText className="w-5 h-5 text-[#8AB4F8]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">Split-Screen PDF Studio</h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Navigate original PDF pages alongside AI tools. Click any citation to jump directly to the source page.
              </p>
            </div>
            <div className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] rounded-xl p-6 space-y-2.5 transition-all duration-200">
              <Sparkles className="w-5 h-5 text-[#FF9800]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">Adaptive AI Quizzes</h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Practice MCQs, True/False, and Short Answer items with rubric-based partial credit and weak-topic focus.
              </p>
            </div>
            <div className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] rounded-xl p-6 space-y-2.5 transition-all duration-200">
              <MessageSquare className="w-5 h-5 text-[#8AB4F8]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">Grounded Chat with PDF</h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Ask questions answered strictly from your document with verified page references and zero guesswork.
              </p>
            </div>
            <div className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] rounded-xl p-6 space-y-2.5 transition-all duration-200">
              <BookOpen className="w-5 h-5 text-[#FFC107]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">Summaries &amp; Flashcards</h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Generate short, detailed, and chapter-wise guides, simplify tough ideas, and flip active-recall cards.
              </p>
            </div>
          </div>
        </section>

        <section id="workflow" className="mt-12 bg-[#242424] border border-[#383838] rounded-xl p-6 lg:p-8">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold font-display text-[#F5F5F5]">
                Built for large textbooks and multi-device revision
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body">
                Up to 50 MB and 500 pages per PDF · Secured under your private Google account
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-6 text-sm font-secondary font-medium text-[#F5F5F5]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Cloud Library Sync
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#FFC107]" />
                Weak Topic Tracking
              </span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
