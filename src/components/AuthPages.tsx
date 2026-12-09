import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import {
  HandDrawnArrow,
  HandDrawnSpark,
  HandDrawnUnderline,
  OrganicTerracottaShape,
} from './EditorialArt';

export function AuthPages() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [resetCode, setResetCode] = useState('');
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function openForgotPassword() {
    setMode('forgot');
    setForgotStep('request');
    setResetCode('');
    setIssuedCode(null);
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
    setNotice(null);
  }

  function backToLogin() {
    setMode('login');
    setForgotStep('request');
    setError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'forgot') {
      if (forgotStep === 'request') {
        if (!email.trim()) {
          setError('Please enter your registered email address.');
          return;
        }
        setSubmitting(true);
        try {
          const res = await api.requestPasswordReset(email.trim());
          setIssuedCode(res.reset_code);
          setForgotStep('reset');
          setNotice(
            res.reset_code
              ? `Verification code ready (valid for ${res.expires_in_minutes} minutes).`
              : res.message,
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to start password reset.');
        } finally {
          setSubmitting(false);
        }
        return;
      }

      if (!resetCode.trim()) {
        setError('Please enter your verification code.');
        return;
      }
      if (newPassword.length < 6) {
        setError('New password must be at least 6 characters.');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        await api.resetPassword(email.trim(), resetCode.trim(), newPassword);
        setPassword('');
        setResetCode('');
        setIssuedCode(null);
        setNewPassword('');
        setConfirmPassword('');
        setMode('login');
        setForgotStep('request');
        setNotice('Password updated successfully. Sign in with your new password.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Password reset failed.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register' && name.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F1E5DA] text-[#171714]">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Asymmetrical Editorial & Organic Art Showcase (7 cols) */}
        <section className="lg:col-span-7 relative overflow-hidden bg-[#F1E5DA] px-7 py-10 sm:px-12 lg:px-16 lg:py-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#DECDBF]">
          {/* Large Organic Terracotta Abstract Shape framing the floating preview cards */}
          <OrganicTerracottaShape
            variant="hero"
            className="w-[340px] sm:w-[440px] lg:w-[500px] absolute top-1/2 -translate-y-1/2 -right-28 sm:-right-20 opacity-85"
          />
          <OrganicTerracottaShape
            variant="accent"
            className="w-32 absolute -top-8 -left-12 opacity-15"
          />

          {/* Editorial Masthead */}
          <div className="relative z-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-08_at_2.23.48_PM_3a26e83c.jpeg"
                alt="PDFGPT logo"
                className="w-10 h-10 rounded-xl object-cover border border-[#CBB5A1] shadow-xs shrink-0"
              />
              <div>
                <span className="font-playfair font-bold text-xl tracking-tight text-[#171714] block leading-none">
                  PDFGPT
                </span>
                <span className="font-cormorant italic text-sm font-semibold text-[#B84929] block mt-0.5">
                  Ask Your PDFs Anything
                </span>
              </div>
            </div>
            <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.18em] text-[#817A72]">
              Vol. 01 · Study Studio
            </span>
          </div>

          {/* Asymmetrical Typography + Floating Preview Composition */}
          <div className="relative z-10 my-10 lg:my-8 grid grid-cols-1 xl:grid-cols-12 gap-8 items-center">
            <div className="xl:col-span-7 space-y-5">
              <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#B84929] font-semibold">
                Citation-Grounded Reading
              </p>
              <h1 className="font-playfair text-4xl sm:text-5xl xl:text-[52px] font-bold tracking-tight text-[#171714] leading-[1.06]">
                Turn workshop notes into{' '}
                <span className="font-cormorant italic font-semibold text-[#D95732] relative inline-block pr-1">
                  living
                  <HandDrawnUnderline className="w-full h-3.5 absolute -bottom-1.5 left-0" />
                </span>{' '}
                knowledge.
              </h1>
              <p className="text-base text-[#5E5851] leading-relaxed max-w-md pt-1">
                Upload multi-file PDFs, ask follow-ups anchored to exact page numbers, generate concept mind maps, and pace daily exam revision.
              </p>

              {/* Hand-drawn arrow pointing toward the floating UI preview */}
              <div className="hidden xl:flex items-center gap-3 pt-2 pl-8">
                <span className="font-cormorant italic text-base text-[#635D56]">
                  Verified page excerpts
                </span>
                <HandDrawnArrow direction="right-down" color="#171714" className="w-24 h-14 -mt-2" />
              </div>
            </div>

            {/* Floating Editorial UI Preview Cards */}
            <div className="xl:col-span-5 relative space-y-4">
              <div className="bg-white border border-[#E4D4C6] rounded-2xl p-5 shadow-[0_18px_40px_rgba(23,23,20,0.10)] transform xl:-rotate-1 transition-transform duration-300 hover:rotate-0">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#817A72]">
                  <span>CITATION EXCERPT</span>
                  <span className="text-[#B84929] font-semibold">p. 14</span>
                </div>
                <p className="mt-2 font-cormorant italic text-lg text-[#171714] leading-snug">
                  &ldquo;Slow Start doubles the congestion window each RTT until reaching ssthresh.&rdquo;
                </p>
                <div className="mt-3 pt-2.5 border-t border-[#EFE3D7] flex items-center justify-between text-xs text-[#635D56]">
                  <span className="font-medium text-[#171714]">Networking_Notes.pdf</span>
                  <span className="font-mono text-[#B84929]">98% match</span>
                </div>
              </div>

              <div className="bg-[#E8D8CA] border border-[#D4C0AE] rounded-2xl p-4 shadow-[0_14px_30px_rgba(23,23,20,0.08)] sm:ml-8 transform xl:rotate-1 transition-transform duration-300 hover:rotate-0">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#817A72]">
                      Daily Cadence
                    </p>
                    <p className="font-playfair text-xl font-bold text-[#171714] mt-0.5">
                      12d Streak · <span className="font-cormorant italic text-[#B84929]">4 maps</span>
                    </p>
                  </div>
                  <HandDrawnSpark color="#D95732" className="w-7 h-7 shrink-0" />
                </div>
              </div>
            </div>
          </div>

          {/* Editorial Footer Specifications */}
          <dl className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-5 pt-6 border-t border-[#DECDBF]">
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-[#B84929] font-semibold">
                01 · Source Grounding
              </dt>
              <dd className="mt-1 text-sm text-[#171714]">
                Page-cited answers &amp; excerpts
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-[#B84929] font-semibold">
                02 · Visual Mapping
              </dt>
              <dd className="mt-1 text-sm text-[#171714]">
                Mind maps, decks &amp; adaptive quizzes
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-[#B84929] font-semibold">
                03 · Private Vault
              </dt>
              <dd className="mt-1 text-sm text-[#171714]">
                Personal deadlines &amp; study streaks
              </dd>
            </div>
          </dl>
        </section>

        {/* Right Cream Canvas & Auth Card (5 cols) */}
        <main className="lg:col-span-5 bg-[#E8D8CA] flex items-center justify-center px-6 py-12 sm:px-10">
          <div className="w-full max-w-md bg-white border border-[#DECDBF] rounded-3xl p-8 shadow-[0_18px_46px_rgba(23,23,20,0.08)]">
            {mode !== 'forgot' ? (
              <div className="flex items-center gap-1 p-1 bg-[#F1E5DA] border border-[#DECDBF] rounded-xl mb-6">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    mode === 'login'
                      ? 'bg-white text-[#171714] shadow-xs'
                      : 'text-[#635D56] hover:text-[#171714]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setNotice(null);
                  }}
                  className={`flex-1 py-2 px-3 text-sm font-medium rounded-lg transition-all whitespace-nowrap ${
                    mode === 'register'
                      ? 'bg-white text-[#171714] shadow-xs'
                      : 'text-[#635D56] hover:text-[#171714]'
                  }`}
                >
                  Create Account
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={backToLogin}
                className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#B84929] hover:underline whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Sign In</span>
              </button>
            )}

            <h2 className="font-playfair text-2xl font-bold text-[#171714]">
              {mode === 'login'
                ? 'Welcome back'
                : mode === 'register'
                  ? 'Begin your workspace'
                  : forgotStep === 'request'
                    ? 'Reset your password'
                    : 'Enter verification code'}
            </h2>
            <p className="mt-1.5 text-sm text-[#635D56]">
              {mode === 'login'
                ? 'Sign in to access your uploaded workshop PDFs and study progress.'
                : mode === 'register'
                  ? 'Create a private student account for citation-grounded study.'
                  : forgotStep === 'request'
                    ? 'Enter your account email to generate a 15-minute reset verification code.'
                    : `Set a new password for ${email}.`}
            </p>

            {notice && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"
              >
                <p>{notice}</p>
                {mode === 'forgot' && forgotStep === 'reset' && issuedCode && (
                  <div className="mt-2 flex items-center justify-between gap-2 pt-2 border-t border-emerald-200">
                    <span className="text-xs">
                      Code:{' '}
                      <strong className="font-mono tracking-wider text-emerald-950">
                        {issuedCode}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setResetCode(issuedCode)}
                      className="px-2.5 py-1 text-xs font-medium bg-white border border-emerald-200 rounded-lg text-emerald-900 hover:bg-emerald-100/60 whitespace-nowrap"
                    >
                      Use Code
                    </button>
                  </div>
                )}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-sm font-medium text-[#171714] mb-1.5"
                  >
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon
                      className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm editorial-input rounded-xl"
                    />
                  </div>
                </div>
              )}

              {(mode !== 'forgot' || forgotStep === 'request') && (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-sm font-medium text-[#171714] mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="student@university.edu"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm editorial-input rounded-xl"
                    />
                  </div>
                </div>
              )}

              {mode !== 'forgot' && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-sm font-medium text-[#171714]"
                    >
                      Password
                    </label>
                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={openForgotPassword}
                        className="text-xs font-medium text-[#B84929] hover:underline whitespace-nowrap shrink-0"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type="password"
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      required
                      className="w-full pl-10 pr-3.5 py-2.5 text-sm editorial-input rounded-xl"
                    />
                  </div>
                </div>
              )}

              {mode === 'forgot' && forgotStep === 'reset' && (
                <>
                  <div>
                    <label
                      htmlFor="reset-code"
                      className="block text-sm font-medium text-[#171714] mb-1.5"
                    >
                      Verification Code
                    </label>
                    <div className="relative">
                      <KeyRound
                        className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-code"
                        type="text"
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                        placeholder="e.g., A1B2C3D4"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase tracking-wider editorial-input rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-sm font-medium text-[#171714] mb-1.5"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-new-password"
                        type="password"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm editorial-input rounded-xl"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-sm font-medium text-[#171714] mb-1.5"
                    >
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[#817A72] absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-confirm-password"
                        type="password"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Repeat new password"
                        required
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm editorial-input rounded-xl"
                      />
                    </div>
                  </div>
                </>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 editorial-btn-primary disabled:opacity-60 text-sm font-medium rounded-xl whitespace-nowrap"
              >
                {submitting
                  ? mode === 'login'
                    ? 'Signing In...'
                    : mode === 'register'
                      ? 'Creating Account...'
                      : forgotStep === 'request'
                        ? 'Generating Code...'
                        : 'Updating Password...'
                  : mode === 'login'
                    ? 'Sign In'
                    : mode === 'register'
                      ? 'Create Account'
                      : forgotStep === 'request'
                        ? 'Send Reset Code'
                        : 'Update Password'}
              </button>

              {mode === 'forgot' && forgotStep === 'reset' && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep('request');
                      setIssuedCode(null);
                      setNotice(null);
                      setError(null);
                    }}
                    className="text-xs font-medium text-[#635D56] hover:text-[#B84929] hover:underline"
                  >
                    Request a new code
                  </button>
                </div>
              )}
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
