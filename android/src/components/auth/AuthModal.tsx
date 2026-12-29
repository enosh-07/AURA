import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Mail,
  User,
  Loader2,
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ArrowRight,
  RotateCcw,
  Cloud,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    setAuthModalOpen,
    sendEmailOtp,
    verifyEmailOtp,
    googleLogin,
    isLoading,
    isSyncingData,
    error,
    setError,
    notificationMessage,
    setNotificationMessage,
  } = useAuthStore();

  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  // Reset form errors/cooldown cleanly on modal open/close
  useEffect(() => {
    if (!isAuthModalOpen) {
      setStep('email');
      setOtpCode('');
      setResendCooldown(0);
      setIsGoogleLoading(false);
    }
  }, [isAuthModalOpen]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = setTimeout(() => setResendCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendCooldown]);

  if (!isAuthModalOpen) return null;

  const handleClose = () => {
    setError(null);
    setNotificationMessage(null);
    setAuthModalOpen(false);
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    const ok = await sendEmailOtp(email.trim(), name.trim() || undefined);
    if (ok) {
      setStep('otp');
      setOtpCode('');
      setResendCooldown(30);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || !email.trim()) return;
    const ok = await sendEmailOtp(email.trim(), name.trim() || undefined);
    if (ok) {
      setResendCooldown(30);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || otpCode.trim().length < 6) return;
    await verifyEmailOtp(email.trim(), otpCode.trim());
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsGoogleLoading(true);
    try {
      await googleLogin({});
    } finally {
      setIsGoogleLoading(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="absolute inset-0 bg-black/80 backdrop-blur-xl"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 18 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 18 }}
          transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          className="relative w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-white/[0.1] bg-[#0d0f16] p-6 sm:p-7 shadow-2xl text-white overflow-hidden"
          style={{ paddingBottom: 'max(var(--safe-area-bottom, 0px), 24px)' }}
        >
          {/* Mobile sheet indicator */}
          <div className="w-10 h-1 bg-white/15 rounded-full mx-auto mb-4 sm:hidden" />

          {/* Header Bar */}
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--aura-accent,#00e5ff)]">
                <Cloud className="w-3.5 h-3.5" /> AURA Cloud Account
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-1">
                {step === 'email' ? 'Sign in to AURA' : 'Verify your email'}
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {step === 'email'
                  ? 'Instantly restore your liked songs, custom playlists, and listening profile across devices.'
                  : `Enter the 6-digit verification code sent to ${email.trim().toLowerCase()}`}
              </p>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] text-slate-400 hover:text-white transition-colors shrink-0"
              aria-label="Close Sign In"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Status Feedback */}
          {notificationMessage && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notificationMessage}</span>
            </div>
          )}

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{error}</span>
            </div>
          )}

          {/* OPTION 1: EMAIL OTP SIGN-IN */}
          {step === 'email' ? (
            <form onSubmit={handleSendOtp} className="flex flex-col gap-3.5">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    Option 1 • Email Sign-In (OTP)
                  </label>
                </div>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="you@example.com"
                    autoComplete="email"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#131620] border border-white/[0.1] text-white text-sm placeholder:text-slate-500 focus:outline-none focus:border-[var(--aura-accent,#00e5ff)] transition-colors"
                  />
                </div>
              </div>

              <div className="relative">
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Display name (optional for new accounts)"
                  autoComplete="name"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#131620] border border-white/[0.08] text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-[var(--aura-accent,#00e5ff)] transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={isLoading || isGoogleLoading || !email.trim()}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-sm hover:brightness-105 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
              >
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : (
                  <>
                    <span>Send 6-Digit Login Code</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="flex flex-col gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                    One-Time Verification Code
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setOtpCode('');
                      setError(null);
                      setNotificationMessage(null);
                    }}
                    className="text-[11px] text-[var(--aura-accent,#00e5ff)] hover:underline"
                  >
                    Change email
                  </button>
                </div>

                <div className="relative">
                  <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    required
                    autoFocus
                    value={otpCode}
                    onChange={(e) => {
                      setOtpCode(e.target.value.replace(/[^0-9]/g, ''));
                      if (error) setError(null);
                    }}
                    placeholder="000000"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#131620] border border-white/[0.14] text-white text-center text-lg font-mono font-bold tracking-[0.45em] placeholder:text-slate-600 focus:outline-none focus:border-[var(--aura-accent,#00e5ff)] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || otpCode.trim().length < 6}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-[var(--aura-accent,#00e5ff)] text-black font-bold text-sm hover:brightness-105 active:scale-[0.99] transition-all disabled:opacity-50 cursor-pointer"
              >
                {isLoading || isSyncingData ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-black" />
                    <span>{isSyncingData ? 'Syncing Liked Songs...' : 'Verifying Code...'}</span>
                  </>
                ) : (
                  <span>Verify & Retrieve Library</span>
                )}
              </button>

              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Didn&apos;t receive the email?</span>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={resendCooldown > 0 || isLoading}
                  className="inline-flex items-center gap-1 font-mono text-[var(--aura-accent,#00e5ff)] disabled:text-slate-500 hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend Code'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Divider */}
          <div className="relative flex items-center justify-center my-5">
            <div className="border-t border-white/[0.08] w-full" />
            <span className="bg-[#0d0f16] px-3 text-[10px] font-mono uppercase tracking-widest text-slate-500 whitespace-nowrap">
              Option 2 • Fast OAuth
            </span>
            <div className="border-t border-white/[0.08] w-full" />
          </div>

          {/* OPTION 2: GOOGLE AUTHENTICATION */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isLoading || isGoogleLoading}
            className="w-full flex items-center justify-center gap-3 px-4 py-3 rounded-xl bg-white hover:bg-neutral-100 text-neutral-900 font-semibold text-sm transition-all shadow-sm active:scale-[0.99] disabled:opacity-60 cursor-pointer"
          >
            {isGoogleLoading ? (
              <Loader2 className="w-5 h-5 animate-spin text-neutral-700" />
            ) : (
              <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <p className="mt-4 text-center text-[10px] font-mono text-slate-500">
            Encrypted session · Likes, playlists & EQ preferences sync automatically
          </p>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
