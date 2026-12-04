import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import { BrandImage } from './BrandImage';
import { PWAInstallButton } from './PWAInstallButton';

const COVER_IMAGE_URL = '/assets/aistudio/file_0000000020108212859f93ba7ee59ab4_371c8eac.png';

type AuthMode = 'signin' | 'register' | 'reset';

export const AuthScreen: React.FC = () => {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const mapAuthError = (err: unknown): string => {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). Enable Email/Password or sign in with Google below.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email or password. Please check your credentials or reset your password.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Switch to Sign In.';
    }
    if (code === 'auth/weak-password') {
      return 'Password must be at least 6 characters long.';
    }
    if (code === 'auth/popup-closed-by-user') {
      return 'Google sign-in popup was closed before completing.';
    }
    return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      const cleanEmail = email.trim();
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg('Password reset link sent to your email address.');
      } else if (mode === 'register') {
        if (!fullName.trim()) {
          setErrorMsg('Please enter your full name.');
          setLoading(false);
          return;
        }
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: fullName.trim() });
        sessionStorage.setItem(
          'dope_pending_reg',
          JSON.stringify({ fullName: fullName.trim(), phone: phone.trim() })
        );
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Verification email delivery may fail on throttled accounts; user can resend inside app
        }
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#05070D] text-white flex flex-col">
      {/* Top 3-zone header */}
      <header className="w-full border-b border-[#087BFF]/15 bg-[#05070D]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandImage
              src={COVER_IMAGE_URL}
              alt="DOPE CLOUD TRADING Cover"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg object-cover border border-[#087BFF]/40 shrink-0"
              fallbackLabel="DOPE"
            />
            <span className="font-display text-sm sm:text-lg font-bold tracking-tight text-white truncate">
              DOPE CLOUD TRADING
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact variant="header" />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left column: Robot Showcase */}
        <section className="lg:col-span-7 dope-card overflow-hidden flex flex-col justify-between">
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-center gap-2 text-xs font-medium text-[#00B7FF]">
              <span>DOPE FOREVER SCALPER EA</span>
              <span aria-hidden="true" className="text-[#C5D0DF]/40">·</span>
              <span className="text-[#C5D0DF]">Android &amp; iOS Mobile Cloud Robot</span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.12] tracking-tight text-white [text-wrap:balance]">
              Automated Forex &amp; Gold Trading Robot for Android &amp; iOS
            </h1>

            <p className="text-sm sm:text-base text-[#C5D0DF] max-w-xl leading-relaxed">
              Start, stop, and configure risk, lot sizing, and Forex/Gold strategies directly from your
              Android or iPhone, linked seamlessly to your 24/7 MT4 or MT5 Cloud EA Host.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-white/10">
              <div>
                <p className="text-xs text-[#C5D0DF]">Mobile Platforms</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">Android &amp; iOS + MT4/MT5</p>
              </div>
              <div>
                <p className="text-xs text-[#C5D0DF]">Primary Markets</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">Forex Majors &amp; XAUUSD</p>
              </div>
              <div>
                <p className="text-xs text-[#C5D0DF]">Credential Policy</p>
                <p className="mt-1 font-mono text-sm font-semibold text-emerald-400">Zero Broker Passwords</p>
              </div>
            </div>
          </div>

          <div className="relative bg-[#05070D] border-t border-[#087BFF]/20 p-4 sm:p-6 flex items-center justify-center">
            <BrandImage
              src={COVER_IMAGE_URL}
              alt="DOPE CLOUD TRADING — DOPE FOREVER SCALPER Cover Art"
              className="w-full max-w-[440px] aspect-square rounded-2xl object-contain border border-[#087BFF]/35 shadow-[0_0_40px_rgba(8,123,255,0.22)]"
              fallbackLabel="DOPE FOREVER SCALPER EA"
            />
          </div>
        </section>

        {/* Right column: Auth Form */}
        <section className="lg:col-span-5 dope-card-elevated p-6 sm:p-8 flex flex-col justify-center">
          <div className="flex items-center gap-3 mb-6">
            <BrandImage
              src={COVER_IMAGE_URL}
              alt="DOPE Emblem"
              className="w-11 h-11 rounded-xl object-cover border border-[#087BFF]/40"
              fallbackLabel="DOPE"
            />
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                {mode === 'signin'
                  ? 'Secure Trader Sign-In'
                  : mode === 'register'
                  ? 'Create Trading Account'
                  : 'Reset Account Password'}
              </h2>
              <p className="text-xs text-[#C5D0DF]">
                Protected by Firebase Authentication
              </p>
            </div>
          </div>

          {/* Segmented control */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#05070D] border border-[#087BFF]/20 mb-6">
            <button
              type="button"
              onClick={() => { setMode('signin'); setErrorMsg(null); setInfoMsg(null); }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors min-h-[40px] whitespace-nowrap ${
                mode === 'signin'
                  ? 'bg-[#087BFF] text-white'
                  : 'text-[#C5D0DF] hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setMode('register'); setErrorMsg(null); setInfoMsg(null); }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors min-h-[40px] whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#087BFF] text-white'
                  : 'text-[#C5D0DF] hover:text-white'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => { setMode('reset'); setErrorMsg(null); setInfoMsg(null); }}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors min-h-[40px] whitespace-nowrap ${
                mode === 'reset'
                  ? 'bg-[#087BFF] text-white'
                  : 'text-[#C5D0DF] hover:text-white'
              }`}
            >
              Reset
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200 leading-relaxed">
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 leading-relaxed">
              {infoMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#C5D0DF]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      id="auth-name"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Tebogo Montwedi"
                      className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="auth-phone" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                    WhatsApp Number (Optional)
                  </label>
                  <input
                    id="auth-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+27 82 000 0000"
                    className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 px-4 py-3 text-sm text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#C5D0DF]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="trader@domain.com"
                  className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-[#C5D0DF] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#C5D0DF]/60 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={6}
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl bg-[#05070D] border border-[#087BFF]/25 pl-10 pr-4 py-3 text-sm text-white placeholder:text-[#C5D0DF]/40 focus:outline-none focus:border-[#00B7FF]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="dope-btn-primary w-full rounded-xl py-3 text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[48px] disabled:opacity-60"
            >
              {mode === 'reset' ? <KeyRound className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              <span>
                {loading
                  ? 'Processing...'
                  : mode === 'signin'
                  ? 'Sign In to Cloud Terminal'
                  : mode === 'register'
                  ? 'Create Customer Account'
                  : 'Send Password Reset Email'}
              </span>
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-white/10" />
            <span className="text-xs text-[#C5D0DF]/60">or continue with</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full rounded-xl border border-[#087BFF]/30 bg-[#05070D] hover:border-[#00B7FF]/60 hover:bg-[#0A1224] py-3 text-sm font-medium text-white transition-colors inline-flex items-center justify-center gap-2.5 min-h-[48px]"
          >
            <ShieldCheck className="w-4 h-4 text-[#00B7FF]" />
            <span>Continue with Google</span>
          </button>

          <p className="mt-5 text-xs text-[#C5D0DF]/80 leading-relaxed text-center">
            New customer accounts require prepaid plan payment verification and owner approval before live terminal activation.
          </p>
        </section>
      </main>
    </div>
  );
};
