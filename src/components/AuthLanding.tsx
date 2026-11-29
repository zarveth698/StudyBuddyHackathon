import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Lock,
  Mail,
  MessageSquare,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useMemo, useRef, useState } from 'react';
import {
  evaluatePasswordStrength,
  sanitizeUserFacingError,
  validateEmail,
  validateLoginForm,
  validateSignupForm,
} from '../services/authValidation.ts';
import {
  sendPasswordReset,
  signInWithEmail,
  signUpWithEmail,
} from '../services/firebase.ts';

type AuthMode = 'login' | 'signup' | 'forgot';
type ShowcaseTab = 'studio' | 'tutor' | 'planner';

const SHOWCASE_TABS: { id: ShowcaseTab; label: string }[] = [
  { id: 'studio', label: 'PDF Studio' },
  { id: 'tutor', label: 'AI Tutor' },
  { id: 'planner', label: 'Study Planner' },
];

export function AuthLanding({ authError }: { authError?: string | null }) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [showcaseTab, setShowcaseTab] = useState<ShowcaseTab>('studio');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    authError ? sanitizeUserFacingError(authError) : null
  );
  const [success, setSuccess] = useState<string | null>(null);

  const authCardRef = useRef<HTMLDivElement | null>(null);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const passwordsMatch = Boolean(confirmPassword) && password === confirmPassword;

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setError(null);
    setSuccess(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
    if (nextMode !== 'signup') {
      setConfirmPassword('');
    }
  }

  function focusAuthCard(targetMode: AuthMode) {
    switchMode(targetMode);
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateLoginForm({ email, password });
    if (!validation.valid) {
      setError(validation.error || 'Please check your email and password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail({
        email: validation.normalizedEmail,
        password,
        rememberMe,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? sanitizeUserFacingError(err.message, 'Unable to log in. Please try again.')
          : 'Unable to log in. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSignupSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateSignupForm({
      fullName,
      email,
      password,
      confirmPassword,
    });
    if (!validation.valid) {
      setError(validation.error || 'Please check all registration fields.');
      return;
    }

    setLoading(true);
    try {
      await signUpWithEmail({
        fullName: validation.normalizedFullName,
        email: validation.normalizedEmail,
        password,
      });
      setSuccess('Account created. Opening your Study Buddy workspace...');
    } catch (err) {
      setError(
        err instanceof Error
          ? sanitizeUserFacingError(err.message, 'Unable to create your account right now.')
          : 'Unable to create your account right now.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error || 'Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordReset(emailCheck.normalized);
      setSuccess(
        `Password reset link sent to ${emailCheck.normalized}. Check your inbox and spam folder.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? sanitizeUserFacingError(err.message, 'Could not send password reset email.')
          : 'Could not send password reset email.'
      );
    } finally {
      setLoading(false);
    }
  }

  const sanitizedPropError = authError ? sanitizeUserFacingError(authError) : null;
  const activeError = error || sanitizedPropError;

  return (
    <div className="min-h-screen bg-[#121212] text-[#F5F5F5] flex flex-col relative overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-40 right-[-8%] w-[620px] h-[620px] rounded-full bg-[radial-gradient(circle,rgba(255,152,0,0.09)_0%,rgba(255,193,7,0.03)_42%,transparent_72%)]" />
        <div className="absolute top-[28%] -left-48 w-[520px] h-[520px] rounded-full bg-[radial-gradient(circle,rgba(138,180,248,0.06)_0%,transparent_70%)]" />
      </div>

      <header className="w-full border-b border-[#2C2C2C] bg-[#121212]/90 backdrop-blur-md sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-brand-gradient text-[#121212] flex items-center justify-center shadow-sm">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#F5F5F5] font-display">
              Study Buddy
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#AEB4BC]">
            <a href="#features" className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#studio-preview" className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0">
              Study Studio
            </a>
            <a href="#planner-overview" className="hover:text-[#F5F5F5] transition-colors whitespace-nowrap shrink-0">
              Study Planner
            </a>
          </nav>

          <button
            type="button"
            onClick={() => focusAuthCard(mode === 'signup' ? 'login' : 'signup')}
            className="px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0"
          >
            {mode === 'signup' ? 'Log In' : 'Create Account'}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-6 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25 }}
            className="lg:col-span-7 flex flex-col space-y-7 lg:pt-2"
          >
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] font-secondary text-brand-gradient">
                AI Study Workspace
              </p>
              <h1 className="text-4xl sm:text-[2.75rem] lg:text-[3.1rem] font-bold tracking-tight text-[#F5F5F5] leading-[1.1] [text-wrap:balance] font-display">
                Master dense courses in one{' '}
                <span className="text-brand-gradient">focused workspace.</span>
              </h1>
              <p className="text-base lg:text-lg text-[#AEB4BC] font-body leading-relaxed max-w-xl">
                Turn lecture PDFs into cited answers, active-recall flashcards, adaptive quizzes, and a realistic study schedule built around your exam dates.
              </p>
            </div>

            <div
              id="studio-preview"
              className="bg-[#181818] border border-[#2F2F2F] rounded-2xl overflow-hidden shadow-xl"
            >
              <div className="px-4 py-3 border-b border-[#2B2B2B] bg-[#1E1E1E] flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-[#AEB4BC] font-secondary whitespace-nowrap">
                  Workspace Preview
                </span>
                <div className="flex items-center gap-1 bg-[#121212] border border-[#2E2E2E] rounded-lg p-1">
                  {SHOWCASE_TABS.map((tab) => {
                    const active = showcaseTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setShowcaseTab(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-[#252525] text-[#FFC107] border border-[#383838]'
                            : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 sm:p-6 min-h-[252px] flex flex-col justify-between">
                {showcaseTab === 'studio' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-[#121212] border border-[#2B2B2B] rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-xs text-[#AEB4BC] border-b border-[#242424] pb-2">
                        <span className="font-medium text-[#F5F5F5] truncate">
                          Operating Systems — Ch. 4
                        </span>
                        <span className="font-mono text-[11px] text-[#8AB4F8] shrink-0">
                          p. 14
                        </span>
                      </div>
                      <p className="text-xs text-[#AEB4BC] leading-relaxed">
                        Virtual memory decouples logical addresses from physical RAM frames using multi-level page tables and a Translation Lookaside Buffer (TLB).
                      </p>
                      <div className="text-[11px] font-mono text-[#FFC107] bg-[#1D1A12] border border-[#FF9800]/25 rounded-md px-2.5 py-1.5">
                        EMAT = h(TLB + Mem) + (1 − h)(TLB + 2·Mem)
                      </div>
                    </div>

                    <div className="bg-[#121212] border border-[#2B2B2B] rounded-xl p-4 space-y-3">
                      <div className="text-xs font-semibold font-secondary text-[#F5F5F5] flex items-center gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-[#8AB4F8] shrink-0" />
                        <span>Grounded Document Q&amp;A</span>
                      </div>
                      <div className="text-xs text-[#D5D9DF] bg-[#1C1C1C] border border-[#2C2C2C] rounded-lg px-3 py-2">
                        Why does a high TLB hit ratio reduce memory latency?
                      </div>
                      <p className="text-xs text-[#AEB4BC] leading-relaxed">
                        A TLB hit resolves the physical frame directly in cache without traversing page tables in main memory.{' '}
                        <span className="inline-block font-mono text-[11px] text-[#8AB4F8] bg-[#1A2433] border border-[#8AB4F8]/30 rounded px-1.5 py-0.5 whitespace-nowrap">
                          Page 14
                        </span>
                      </p>
                    </div>
                  </div>
                )}

                {showcaseTab === 'tutor' && (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#AEB4BC]">
                      <span className="font-secondary font-medium text-[#F5F5F5] flex items-center gap-2">
                        <Sparkles className="w-3.5 h-3.5 text-[#FF9800]" />
                        Study Buddy AI Tutor
                      </span>
                      <span className="text-[11px] text-[#8AB4F8]">
                        Text &amp; Screenshot Analysis
                      </span>
                    </div>
                    <div className="bg-[#121212] border border-[#2B2B2B] rounded-xl p-3.5 space-y-2">
                      <p className="text-xs text-[#AEB4BC]">
                        <span className="font-medium text-[#F5F5F5]">Student:</span> Why does this binary search loop hang when <code className="text-[#FFC107]">left == right - 1</code>?
                      </p>
                    </div>
                    <div className="bg-[#121212] border border-[#2B2B2B] rounded-xl p-3.5 space-y-2">
                      <p className="text-xs text-[#D5D9DF] leading-relaxed">
                        When computing <code className="text-[#FFC107]">mid = Math.floor((left + right) / 2)</code>, <code className="text-[#FFC107]">mid</code> equals <code className="text-[#FFC107]">left</code>. Setting <code className="text-[#FFC107]">left = mid</code> keeps the bounds identical. Use <code className="text-[#8AB4F8]">left = mid + 1</code> or upper-mid rounding to shrink the search space every iteration.
                      </p>
                    </div>
                  </div>
                )}

                {showcaseTab === 'planner' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-secondary font-medium text-[#F5F5F5] flex items-center gap-2">
                        <CalendarDays className="w-3.5 h-3.5 text-[#FF9800]" />
                        Weekly Exam Roadmap
                      </span>
                      <span className="text-[11px] text-[#AEB4BC]">
                        60 min/day target
                      </span>
                    </div>
                    <div className="space-y-2">
                      {[
                        {
                          day: 'Mon',
                          task: 'Database Normalization (3NF vs BCNF) Revision',
                          duration: '40 min',
                          done: true,
                        },
                        {
                          day: 'Tue',
                          task: 'Targeted SQL & Indexing Practice Quiz',
                          duration: '20 min',
                          done: true,
                        },
                        {
                          day: 'Wed',
                          task: 'Computer Networks — Congestion Control',
                          duration: '45 min',
                          done: false,
                        },
                      ].map((item) => (
                        <div
                          key={item.day}
                          className="flex items-center justify-between gap-3 bg-[#121212] border border-[#2B2B2B] rounded-lg px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                item.done
                                  ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                                  : 'border-[#3E3E3E] text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                            </span>
                            <span className="font-mono text-[11px] text-[#8AB4F8] shrink-0">
                              {item.day}
                            </span>
                            <span
                              className={`truncate ${
                                item.done ? 'text-[#8E959E] line-through' : 'text-[#F5F5F5]'
                              }`}
                            >
                              {item.task}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-[#AEB4BC] shrink-0">
                            {item.duration}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-4 mt-4 border-t border-[#262626] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#AEB4BC]">
                  <span>PDFs up to 50 MB &amp; 500 pages</span>
                  <span aria-hidden="true">·</span>
                  <span>Multi-image AI tutoring</span>
                  <span aria-hidden="true">·</span>
                  <span>Synced across devices</span>
                </div>
              </div>
            </div>
          </motion.div>

          <motion.div
            ref={authCardRef}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.05 }}
            className="lg:col-span-5 w-full max-w-md mx-auto lg:max-w-none lg:sticky lg:top-24"
          >
            <div className="bg-[#1A1A1A] border border-[#343434] rounded-2xl shadow-2xl overflow-hidden">
              <div className="h-[2px] w-full bg-brand-gradient" />

              <div className="p-6 sm:p-8 space-y-6">
                {mode !== 'forgot' ? (
                  <div className="flex items-center gap-1 p-1 bg-[#121212] border border-[#2C2C2C] rounded-xl">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`flex-1 py-2.5 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-[#242424] text-[#FFC107] border border-[#383838] shadow-sm'
                          : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`flex-1 py-2.5 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        mode === 'signup'
                          ? 'bg-[#242424] text-[#FFC107] border border-[#383838] shadow-sm'
                          : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4 border-b border-[#2E2E2E] pb-4">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8AB4F8] hover:text-[#A8C7FA] transition-colors whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Log In
                    </button>
                    <span className="text-xs text-[#AEB4BC] whitespace-nowrap">
                      Password Recovery
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <h2 className="text-2xl font-bold text-[#F5F5F5] font-display">
                    {mode === 'login'
                      ? 'Welcome back'
                      : mode === 'signup'
                        ? 'Create your account'
                        : 'Reset your password'}
                  </h2>
                  <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                    {mode === 'login'
                      ? 'Sign in to access your study library, AI tutor chats, and schedules.'
                      : mode === 'signup'
                        ? 'Start organizing textbooks, quizzes, flashcards, and study plans in one place.'
                        : 'Enter your account email and we will send you a password reset link.'}
                  </p>
                </div>

                {activeError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs sm:text-sm text-rose-300 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{activeError}</span>
                  </div>
                )}

                {success && (
                  <div
                    role="status"
                    className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs sm:text-sm text-emerald-300 flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                    <span>{success}</span>
                  </div>
                )}

                {mode === 'login' && (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="login-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@university.edu"
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="login-password" className="block text-xs font-medium text-[#CBD0D6]">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#8E959E] hover:text-[#F5F5F5] transition-colors"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 pt-0.5">
                      <label className="inline-flex items-center gap-2 text-xs text-[#AEB4BC] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="w-4 h-4 rounded border-[#383838] bg-[#121212] accent-[#FF9800]"
                        />
                        <span>Remember me</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => switchMode('forgot')}
                        className="text-xs font-medium text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline transition-colors whitespace-nowrap"
                      >
                        Forgot password?
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] py-2.5 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-xl transition-all duration-200 shadow-md whitespace-nowrap"
                    >
                      <span>{loading ? 'Logging in...' : 'Log In'}</span>
                      {!loading && <ArrowRight className="w-4 h-4" />}
                    </button>

                    <p className="text-center text-xs text-[#AEB4BC] pt-2 border-t border-[#282828]">
                      New to Study Buddy?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('signup')}
                        className="font-semibold text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline transition-colors"
                      >
                        Create an account
                      </button>
                    </p>
                  </form>
                )}

                {mode === 'signup' && (
                  <form onSubmit={handleSignupSubmit} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="signup-name" className="block text-xs font-medium text-[#CBD0D6]">
                        Full Name
                      </label>
                      <div className="relative">
                        <UserIcon className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-name"
                          type="text"
                          autoComplete="name"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Alex Rivera"
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="signup-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="alex@university.edu"
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="signup-password" className="block text-xs font-medium text-[#CBD0D6]">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Create a strong password"
                          className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#8E959E] hover:text-[#F5F5F5] transition-colors"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>

                      <div className="pt-1.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-[#AEB4BC]">Password strength</span>
                          <span
                            className={
                              passwordStrength.score >= 5
                                ? 'text-emerald-400 font-medium'
                                : passwordStrength.score >= 3
                                  ? 'text-[#FFC107] font-medium'
                                  : 'text-[#AEB4BC]'
                            }
                          >
                            {password ? passwordStrength.label : 'Enter password'}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {[1, 2, 3, 4, 5].map((bar) => (
                            <div
                              key={bar}
                              className={`h-1 rounded-sm transition-colors ${
                                passwordStrength.score >= bar
                                  ? passwordStrength.score >= 5
                                    ? 'bg-emerald-400'
                                    : passwordStrength.score >= 3
                                      ? 'bg-[#FF9800]'
                                      : 'bg-rose-400'
                                  : 'bg-[#333333]'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                          {[
                            { ok: passwordStrength.minLength, label: '8+ characters' },
                            { ok: passwordStrength.hasUpper, label: 'Uppercase letter' },
                            { ok: passwordStrength.hasLower, label: 'Lowercase letter' },
                            { ok: passwordStrength.hasNumber, label: 'Number (0-9)' },
                            { ok: passwordStrength.hasSpecial, label: 'Special symbol (!@#$)' },
                          ].map((rule) => (
                            <div
                              key={rule.label}
                              className={`flex items-center gap-1.5 ${
                                rule.ok ? 'text-emerald-400' : 'text-[#8E959E]'
                              }`}
                            >
                              <Check className="w-3 h-3 shrink-0" />
                              <span>{rule.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="signup-confirm-password"
                        className="block text-xs font-medium text-[#CBD0D6]"
                      >
                        Confirm Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="signup-confirm-password"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter your password"
                          className="w-full min-h-[44px] pl-10 pr-11 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((prev) => !prev)}
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#8E959E] hover:text-[#F5F5F5] transition-colors"
                        >
                          {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {confirmPassword && (
                        <p
                          className={`text-[11px] ${
                            passwordsMatch ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {passwordsMatch ? 'Passwords match.' : 'Passwords do not match yet.'}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] py-2.5 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-xl transition-all duration-200 shadow-md whitespace-nowrap"
                    >
                      <span>{loading ? 'Creating Account...' : 'Create Account'}</span>
                      {!loading && <ArrowRight className="w-4 h-4" />}
                    </button>

                    <p className="text-center text-xs text-[#AEB4BC] pt-2 border-t border-[#282828]">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-semibold text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline transition-colors"
                      >
                        Log in
                      </button>
                    </p>
                  </form>
                )}

                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reset-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Registered Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#8E959E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="reset-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@university.edu"
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] py-2.5 px-4 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-xl transition-all duration-200 shadow-md whitespace-nowrap"
                    >
                      {loading ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </motion.div>
        </div>

        <section id="features" className="mt-16 pt-12 border-t border-[#282828]">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-[#1A1A1A] border border-[#2E2E2E] hover:border-[#FF9800]/45 rounded-xl p-6 space-y-2.5 transition-colors">
              <FileText className="w-5 h-5 text-[#8AB4F8]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">
                Split-Screen PDF Studio
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Read original textbook pages alongside summaries, flashcards, and citations that jump straight to the source page.
              </p>
            </div>
            <div className="bg-[#1A1A1A] border border-[#2E2E2E] hover:border-[#FF9800]/45 rounded-xl p-6 space-y-2.5 transition-colors">
              <Sparkles className="w-5 h-5 text-[#FF9800]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">
                Study Buddy AI Tutor
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Ask academic questions, attach problem screenshots, debug code, and build custom practice drills in seconds.
              </p>
            </div>
            <div className="bg-[#1A1A1A] border border-[#2E2E2E] hover:border-[#FF9800]/45 rounded-xl p-6 space-y-2.5 transition-colors">
              <MessageSquare className="w-5 h-5 text-[#8AB4F8]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">
                Adaptive Quizzes
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Practice MCQs, True/False, and Short Answer questions with rubric grading and automatic weak-topic detection.
              </p>
            </div>
            <div className="bg-[#1A1A1A] border border-[#2E2E2E] hover:border-[#FF9800]/45 rounded-xl p-6 space-y-2.5 transition-colors">
              <BookOpen className="w-5 h-5 text-[#FFC107]" />
              <h2 className="text-base font-semibold font-secondary text-[#F5F5F5]">
                Summaries &amp; Flashcards
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Distill chapters into crisp exam guides, simplify tough ideas, and track mastery across active-recall decks.
              </p>
            </div>
          </div>
        </section>

        <section
          id="planner-overview"
          className="mt-10 bg-[#1A1A1A] border border-[#2E2E2E] rounded-2xl p-6 lg:p-8"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-2xl">
              <h2 className="text-lg font-semibold font-display text-[#F5F5F5]">
                Personalized planning built around your exam dates
              </h2>
              <p className="text-sm text-[#AEB4BC] font-body leading-relaxed">
                Combine your uploaded PDFs, quiz accuracy, and daily study budget into a dynamic calendar that adapts as you improve.
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => focusAuthCard('signup')}
                className="px-4 py-2.5 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-xl transition-all duration-200 whitespace-nowrap"
              >
                Get Started Free
              </button>
              <button
                type="button"
                onClick={() => focusAuthCard('login')}
                className="px-4 py-2.5 text-xs font-semibold text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:border-[#525252] rounded-xl transition-colors whitespace-nowrap"
              >
                Log In
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
