import { useState, type FormEvent } from 'react';
import {
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff, Loader2, MailCheck, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { setLocalAuthSession, type LocalSessionUser } from '../lib/authSession.ts';
import { auth, googleProvider } from '../lib/firebase.ts';
import { isApiUnavailableResponse, viteLogin, viteRegister } from '../lib/viteFallbackEngine.ts';
import { BrandMark } from './BrandMark.tsx';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthPageProps {
  currentUser: User | null;
  onBackToLanding: () => void;
  onVerifiedSuccess: () => void;
  onLocalSessionLogin: (sessionUser: LocalSessionUser) => void;
}

function mapFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email address or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Sign in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment before trying again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in popup closed before finishing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site and retry.';
    case 'auth/unauthorized-domain':
      return 'This domain is not yet authorized in Firebase Authentication settings.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email exists under a different sign-in method.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is disabled in Firebase Console. Sign in immediately with Google above or enable Email/Password.';
    default:
      return error instanceof Error ? error.message : 'Unable to authenticate right now.';
  }
}

export function AuthPage({
  currentUser,
  onBackToLanding,
  onVerifiedSuccess,
  onLocalSessionLogin,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const needsEmailVerification = Boolean(currentUser && !currentUser.emailVerified);

  const passwordStrength =
    password.length === 0
      ? 0
      : password.length < 6
        ? 1
        : password.length >= 10 && /[0-9!@#$%^&*]/.test(password)
          ? 3
          : 2;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    if (mode !== 'reset' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        let loginResp: Response | null = null;
        try {
          loginResp = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: trimmedEmail, password }),
          });
        } catch {
          loginResp = null;
        }

        if (loginResp && loginResp.ok) {
          const data = (await loginResp.json()) as { token: string; user: LocalSessionUser };
          setLocalAuthSession(data.token, data.user);
          onLocalSessionLogin(data.user);
          return;
        }

        if (!loginResp || isApiUnavailableResponse(loginResp)) {
          const viteResult = await viteLogin(trimmedEmail, password);
          if (viteResult.status === 'ok') {
            setLocalAuthSession(viteResult.token, viteResult.user);
            onLocalSessionLogin(viteResult.user);
            return;
          }
          if (viteResult.status === 'invalid_password') {
            setError('Incorrect email address or password.');
            return;
          }
        } else {
          const errData = (await loginResp.json().catch(() => ({}))) as { error?: string };
          setError(errData.error || 'Incorrect email address or password.');
          return;
        }

        const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (cred.user.emailVerified) {
          onVerifiedSuccess();
        }
      } else if (mode === 'signup') {
        let regResp: Response | null = null;
        try {
          regResp = await fetch('/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: trimmedEmail,
              password,
              displayName: fullName.trim().slice(0, 120),
            }),
          });
        } catch {
          regResp = null;
        }

        if (!regResp || isApiUnavailableResponse(regResp)) {
          const reg = await viteRegister({
            email: trimmedEmail,
            password,
            displayName: fullName.trim().slice(0, 120),
          });
          if (reg.ok === false) {
            setError(reg.error);
            return;
          }
          setLocalAuthSession(reg.token, reg.user);
          onLocalSessionLogin(reg.user);
          return;
        }

        const regData = (await regResp.json().catch(() => ({}))) as {
          token?: string;
          user?: LocalSessionUser;
          error?: string;
        };
        if (!regResp.ok || !regData.token || !regData.user) {
          setError(regData.error || 'Unable to create account right now.');
          return;
        }
        setLocalAuthSession(regData.token, regData.user);
        onLocalSessionLogin(regData.user);
      } else {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice('Password reset instructions sent to your email.');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      googleProvider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, googleProvider);
      onVerifiedSuccess();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (!currentUser) return;
    setSubmitting(true);
    setError(null);
    try {
      await currentUser.reload();
      await currentUser.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        onVerifiedSuccess();
      } else {
        setError('Email is still unverified. Click the link in your inbox first.');
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!currentUser) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await sendEmailVerification(currentUser);
      setNotice('Verification email resent.');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full h-10 px-3.5 text-sm bg-white/85 dark:bg-[#081A11]/85 text-[#111827] dark:text-[#ECFDF5] border border-[#D1D5DB] dark:border-[#1E4D34] rounded-lg focus:outline-none focus:border-[#166534] dark:focus:border-[#4ADE80] focus:ring-2 focus:ring-[#166534]/15 transition-colors';

  const cardKey = needsEmailVerification ? 'verify' : mode;

  return (
    <div className="min-h-screen bg-[#F7F8F5] dark:bg-[#06160E] bg-canopy-mesh grid lg:grid-cols-12">
      {/* Left canopy showcase */}
      <div className="hidden lg:flex lg:col-span-5 relative bg-[#0B2B1C] text-white overflow-hidden flex-col justify-between p-10">
        <img
          src="/src/assets/images/auth_forest_canopy_1796916129198.jpg"
          alt="Temperate forest canopy"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#061A10]/70 via-[#061A10]/45 to-[#061A10]/92" />

        <div className="relative z-10">
          <BrandMark variant="light" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 max-w-md space-y-4"
        >
          <div className="p-5 rounded-xl bg-white/10 backdrop-blur-md border border-white/15 space-y-3">
            <h2 className="font-display text-xl font-semibold leading-snug text-white">
              Clear visibility into credit commitments and delivery risk.
            </h2>
            <p className="text-xs text-white/80 leading-relaxed">
              Organize reports, carbon logs, certificates, and contracts per project with instant shortfall forecasting.
            </p>
            <div className="pt-2 border-t border-white/15 flex items-center gap-2 text-[11px] text-[#A7F3D0]">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Verified sessions · Encrypted document vault</span>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Right frosted glass auth panel */}
      <div className="lg:col-span-7 flex flex-col justify-between p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-2 text-sm text-[#4B5563] dark:text-[#A7C4B5] hover:text-[#0B2B1C] dark:hover:text-[#4ADE80] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to home</span>
          </button>
          <div className="lg:hidden">
            <BrandMark />
          </div>
        </div>

        <div className="max-w-md w-full mx-auto my-auto py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={cardKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="glass-surface rounded-2xl p-7 sm:p-8"
            >
              {needsEmailVerification ? (
                <div className="space-y-5">
                  <div className="w-10 h-10 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] border border-[#A7F3D0] dark:border-[#1E4D34] flex items-center justify-center text-[#166534] dark:text-[#4ADE80]">
                    <MailCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-xl font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1.5">
                      Verify your email
                    </h1>
                    <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5] leading-relaxed">
                      Confirm the link sent to{' '}
                      <span className="font-medium text-[#111827] dark:text-[#ECFDF5]">
                        {currentUser?.email}
                      </span>{' '}
                      to enter your workspace.
                    </p>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-lg bg-[#FEF2F2] dark:bg-[#3F1515]/80 border border-[#FECACA] dark:border-[#991B1B] text-xs text-[#991B1B] dark:text-[#FCA5A5]"
                    >
                      {error}
                    </div>
                  )}
                  {notice && (
                    <div className="p-3.5 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] border border-[#A7F3D0] dark:border-[#1E4D34] text-xs text-[#166534] dark:text-[#4ADE80]">
                      {notice}
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleRefreshVerification}
                      disabled={submitting}
                      className="w-full py-2.5 px-4 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {submitting ? 'Checking...' : "I've verified my email"}
                    </button>
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={submitting}
                      className="w-full py-2.5 px-4 text-sm font-medium text-[#0B2B1C] dark:text-[#ECFDF5] glass-subtle rounded-lg hover:bg-[#F7F8F5] dark:hover:bg-[#143624] transition-colors cursor-pointer"
                    >
                      Resend verification link
                    </button>
                    <button
                      type="button"
                      onClick={() => signOut(auth)}
                      className="w-full py-2 text-xs text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer"
                    >
                      Sign out and switch account
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-6">
                    <h1 className="font-display text-2xl font-semibold text-[#111827] dark:text-[#ECFDF5] mb-1">
                      {mode === 'signin'
                        ? 'Sign in'
                        : mode === 'signup'
                          ? 'Create account'
                          : 'Reset password'}
                    </h1>
                    <p className="text-sm text-[#4B5563] dark:text-[#A7C4B5]">
                      {mode === 'signin'
                        ? 'Enter your CarbonFlow workspace.'
                        : mode === 'signup'
                          ? 'Start forecasting credit risk in minutes.'
                          : 'Receive reset instructions via email.'}
                    </p>
                  </div>

                  {mode !== 'reset' && (
                    <>
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={submitting || googleLoading}
                        className="w-full h-10 px-4 flex items-center justify-center gap-2.5 text-sm font-medium text-[#111827] dark:text-[#ECFDF5] glass-subtle rounded-lg hover:bg-white dark:hover:bg-[#143624] transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {googleLoading ? (
                          <Loader2 className="w-4 h-4 animate-spin text-[#166534] dark:text-[#4ADE80]" />
                        ) : (
                          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              fill="#4285F4"
                              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                            />
                            <path
                              fill="#34A853"
                              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                            />
                            <path
                              fill="#FBBC05"
                              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                            />
                            <path
                              fill="#EA4335"
                              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                            />
                          </svg>
                        )}
                        <span>{googleLoading ? 'Connecting Google...' : 'Continue with Google'}</span>
                      </button>

                      <div className="relative my-5 flex items-center">
                        <div className="flex-1 border-t border-[#E5E7EB] dark:border-[#163B27]" />
                        <span className="px-3 text-xs text-[#6B7280] dark:text-[#8FB8A2]">
                          or with email
                        </span>
                        <div className="flex-1 border-t border-[#E5E7EB] dark:border-[#163B27]" />
                      </div>
                    </>
                  )}

                  {error && (
                    <div
                      role="alert"
                      className="mb-4 p-3 rounded-lg bg-[#FEF2F2] dark:bg-[#3F1515]/80 border border-[#FECACA] dark:border-[#991B1B] text-xs text-[#991B1B] dark:text-[#FCA5A5] leading-relaxed"
                    >
                      {error}
                    </div>
                  )}

                  {notice && (
                    <div className="mb-4 p-3 rounded-lg bg-[#ECFDF5] dark:bg-[#143624] border border-[#A7F3D0] dark:border-[#1E4D34] text-xs text-[#166534] dark:text-[#4ADE80] leading-relaxed">
                      {notice}
                    </div>
                  )}

                  <form onSubmit={handleSubmit} className="space-y-4">
                    {mode === 'signup' && (
                      <div>
                        <label
                          htmlFor="auth-name"
                          className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5"
                        >
                          Full name
                        </label>
                        <input
                          id="auth-name"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Alex Mercer"
                          autoComplete="name"
                          className={inputClass}
                        />
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="auth-email"
                        className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5] mb-1.5"
                      >
                        Work email
                      </label>
                      <input
                        id="auth-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@company.com"
                        autoComplete="email"
                        className={inputClass}
                      />
                    </div>

                    {mode !== 'reset' && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="auth-password"
                            className="block text-xs font-medium text-[#374151] dark:text-[#D1FAE5]"
                          >
                            Password
                          </label>
                          {mode === 'signin' && (
                            <button
                              type="button"
                              onClick={() => {
                                setMode('reset');
                                setError(null);
                                setNotice(null);
                              }}
                              className="text-xs text-[#166534] dark:text-[#4ADE80] hover:underline cursor-pointer"
                            >
                              Forgot password?
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <input
                            id="auth-password"
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#6B7280] dark:text-[#8FB8A2] hover:text-[#111827] dark:hover:text-[#ECFDF5] cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        {mode === 'signup' && password.length > 0 && (
                          <div className="mt-2 flex items-center gap-1.5">
                            {[1, 2, 3].map((level) => (
                              <span
                                key={level}
                                className={`h-1 flex-1 rounded-full transition-colors ${
                                  passwordStrength >= level
                                    ? passwordStrength === 3
                                      ? 'bg-[#166534] dark:bg-[#4ADE80]'
                                      : passwordStrength === 2
                                        ? 'bg-[#D97706]'
                                        : 'bg-[#DC2626]'
                                    : 'bg-[#E5E7EB] dark:bg-[#163B27]'
                                }`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <motion.button
                      whileTap={{ scale: 0.99 }}
                      type="submit"
                      disabled={submitting || googleLoading}
                      className="w-full h-10 px-4 flex items-center justify-center gap-2 text-sm font-medium text-white bg-[#0B2B1C] dark:bg-[#166534] rounded-lg hover:bg-[#13422B] dark:hover:bg-[#15803D] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {mode === 'signin'
                          ? 'Sign in'
                          : mode === 'signup'
                            ? 'Create account'
                            : 'Send reset link'}
                      </span>
                    </motion.button>
                  </form>

                  <div className="mt-5 pt-4 border-t border-[#EEF1EC] dark:border-[#163B27] text-center text-xs text-[#4B5563] dark:text-[#A7C4B5]">
                    {mode === 'signin' ? (
                      <span>
                        New to CarbonFlow?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('signup');
                            setError(null);
                            setNotice(null);
                          }}
                          className="font-medium text-[#0B2B1C] dark:text-[#4ADE80] hover:underline cursor-pointer"
                        >
                          Create account
                        </button>
                      </span>
                    ) : (
                      <span>
                        Already have an account?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setMode('signin');
                            setError(null);
                            setNotice(null);
                          }}
                          className="font-medium text-[#0B2B1C] dark:text-[#4ADE80] hover:underline cursor-pointer"
                        >
                          Sign in
                        </button>
                      </span>
                    )}
                  </div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <p className="text-xs text-[#9CA3AF] dark:text-[#6B9E82] text-center">
          Protected workspace · Verified Firebase sessions
        </p>
      </div>
    </div>
  );
}
