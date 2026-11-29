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
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { motion } from 'motion/react';
import { type FormEvent, useMemo, useState } from 'react';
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

const CORE_CAPABILITIES = [
  { icon: FileText, label: 'PDF summaries, topics & page-cited Q&A' },
  { icon: Sparkles, label: 'AI Tutor with multi-screenshot analysis' },
  { icon: BookOpen, label: 'Adaptive quizzes & active-recall flashcards' },
  { icon: CalendarDays, label: 'Personalized daily & weekly study planner' },
];

export function AuthLanding({ authError }: { authError?: string | null }) {
  const [mode, setMode] = useState<AuthMode>('login');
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
      setSuccess('Account created. Opening your workspace...');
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
      setSuccess(`Reset link sent to ${emailCheck.normalized}. Check your inbox.`);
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
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 right-[-8%] w-[560px] h-[560px] rounded-full bg-[radial-gradient(circle,rgba(255,152,0,0.08)_0%,transparent_70%)]" />
      </div>

      <header className="w-full border-b border-[#2A2A2A] bg-[#121212]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <div className="w-8 h-8 rounded-lg bg-brand-gradient text-[#121212] flex items-center justify-center shadow-sm">
              <GraduationCap className="w-4 h-4" />
            </div>
            <span className="text-lg font-bold tracking-tight text-[#F5F5F5] font-display">
              Study Buddy
            </span>
          </div>

          <button
            type="button"
            onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}
            className="px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0"
          >
            {mode === 'signup' ? 'Log In' : 'Create Account'}
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-6 py-10 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="space-y-3">
              <h1 className="text-4xl sm:text-[2.75rem] font-bold tracking-tight text-[#F5F5F5] leading-[1.12] [text-wrap:balance] font-display">
                Study smarter from your{' '}
                <span className="text-brand-gradient">PDFs and notes.</span>
              </h1>
              <p className="text-base text-[#AEB4BC] font-body leading-relaxed max-w-md">
                One clean workspace for document Q&amp;A, fast AI tutoring, practice quizzes, and exam planning.
              </p>
            </div>

            <ul className="space-y-3 pt-2">
              {CORE_CAPABILITIES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 text-sm text-[#D5D9DF] font-body">
                  <Icon className="w-4 h-4 text-[#FF9800] shrink-0" />
                  <span>{label}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, delay: 0.04 }}
            className="lg:col-span-6 w-full max-w-md mx-auto lg:ml-auto lg:mr-0"
          >
            <div className="bg-[#1A1A1A] border border-[#343434] rounded-2xl shadow-2xl overflow-hidden">
              <div className="h-[2px] w-full bg-brand-gradient" />

              <div className="p-6 sm:p-7 space-y-5">
                {mode !== 'forgot' ? (
                  <div className="flex items-center gap-1 p-1 bg-[#121212] border border-[#2C2C2C] rounded-xl">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        mode === 'login'
                          ? 'bg-[#242424] text-[#FFC107] border border-[#383838]'
                          : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      Log In
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('signup')}
                      className={`flex-1 py-2 px-3 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        mode === 'signup'
                          ? 'bg-[#242424] text-[#FFC107] border border-[#383838]'
                          : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-4 border-b border-[#2E2E2E] pb-3.5">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8AB4F8] hover:text-[#A8C7FA] transition-colors whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to Log In
                    </button>
                    <span className="text-xs text-[#AEB4BC] whitespace-nowrap">Reset Password</span>
                  </div>
                )}

                <h2 className="text-xl font-bold text-[#F5F5F5] font-display">
                  {mode === 'login'
                    ? 'Sign in to continue'
                    : mode === 'signup'
                      ? 'Create your student account'
                      : 'Send password reset link'}
                </h2>

                {activeError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs sm:text-sm text-rose-300 flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{activeError}</span>
                  </div>
                )}

                {success && (
                  <div
                    role="status"
                    className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-xs sm:text-sm text-emerald-300 flex items-start gap-2.5"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                    <span>{success}</span>
                  </div>
                )}

                {mode === 'login' && (
                  <form onSubmit={handleLoginSubmit} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="login-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Email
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

                    <div className="flex items-center justify-between gap-4">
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
                  </form>
                )}

                {mode === 'signup' && (
                  <form onSubmit={handleSignupSubmit} noValidate className="space-y-3.5">
                    <div className="space-y-1">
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
                          className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="signup-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Email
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
                          className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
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
                          placeholder="8+ chars, upper, lower, number, symbol"
                          className="w-full min-h-[42px] pl-10 pr-11 py-2 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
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

                      {password && (
                        <div className="space-y-1.5 pt-0.5">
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
                          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                            {[
                              { ok: passwordStrength.minLength, label: '8+ chars' },
                              { ok: passwordStrength.hasUpper, label: 'Upper' },
                              { ok: passwordStrength.hasLower, label: 'Lower' },
                              { ok: passwordStrength.hasNumber, label: 'Number' },
                              { ok: passwordStrength.hasSpecial, label: 'Symbol' },
                            ].map((rule) => (
                              <span
                                key={rule.label}
                                className={`inline-flex items-center gap-1 ${
                                  rule.ok ? 'text-emerald-400' : 'text-[#8E959E]'
                                }`}
                              >
                                <Check className="w-2.5 h-2.5" />
                                {rule.label}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="signup-confirm-password" className="block text-xs font-medium text-[#CBD0D6]">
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
                          placeholder="Re-enter password"
                          className="w-full min-h-[42px] pl-10 pr-11 py-2 text-sm bg-[#121212] border border-[#333333] rounded-xl text-[#F5F5F5] placeholder:text-[#6E7680] focus:outline-none focus:border-[#8AB4F8] transition-colors"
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
                        <p className={`text-[11px] ${passwordsMatch ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {passwordsMatch ? 'Passwords match' : 'Passwords do not match'}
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
                  </form>
                )}

                {mode === 'forgot' && (
                  <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="reset-email" className="block text-xs font-medium text-[#CBD0D6]">
                        Registered Email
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
                      {loading ? 'Sending...' : 'Send Reset Link'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
