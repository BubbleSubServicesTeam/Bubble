import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { AUTH_ROUTES, ROUTES, currentPath } from '../lib/routes';
import { ArrowLeft, Mail, CheckCircle, Camera, Keyboard, Eye, EyeOff } from 'lucide-react';
import BubbleLoader from './BubbleLoader';
import KeyboardPassword from './KeyboardPassword';
import TrustedRecoveryPanel from './TrustedRecoveryPanel';
import { LANGUAGES } from '../lib/translate';
import { getLogoUrl, useTheme } from '../lib/theme';

type Screen = 'signin' | 'signup' | 'verify' | 'forgot' | 'forgot_sent' | 'reset';

const SCREEN_ROUTES: Partial<Record<Screen, string>> = {
  signin: ROUTES.login,
  signup: ROUTES.signup,
  forgot: ROUTES.forgotPassword,
};

function ErrorBox({ msg }: { msg: string }) {
  return (
    <div className="flex items-start gap-2.5 bg-red-500/[0.08] border border-red-500/[0.18] rounded-xl px-4 py-3">
      <div className="w-4 h-4 rounded-full bg-red-500/20 flex items-center justify-center flex-shrink-0 mt-0.5">
        <span className="text-red-400 text-[10px] font-bold">!</span>
      </div>
      <p className="text-red-400 text-[13px] leading-snug">{msg}</p>
    </div>
  );
}

function PrimaryButton({ children, loading, onClick, type = 'button', disabled }: {
  children: React.ReactNode; loading?: boolean; onClick?: () => void;
  type?: 'button' | 'submit'; disabled?: boolean;
}) {
  return (
    <button type={type} onClick={onClick} disabled={loading || disabled}
      className="w-full bg-sky-500 hover:bg-sky-400 active:bg-sky-600 disabled:bg-sky-500/30 disabled:cursor-not-allowed text-white font-semibold text-[15px] py-3.5 rounded-xl transition-all duration-150 flex items-center justify-center gap-2 shadow-lg shadow-sky-500/20">
      {loading
        ? <BubbleLoader size={26} />
        : children}
    </button>
  );
}

function SecureInput({ label, value, onChange, placeholder, onSubmit, type = 'text', show, onToggleShow }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; onSubmit?: () => void; type?: string;
  show?: boolean; onToggleShow?: () => void;
}) {
  const isPassword = type === 'password';
  return (
    <div className="space-y-1.5">
      <label className="block text-[13px] font-medium text-slate-400">{label}</label>
      <div className="relative">
        <input
          type={isPassword ? (show ? 'text' : 'password') : type}
          value={value}
          onChange={e => onChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && onSubmit) onSubmit(); }}
          placeholder={placeholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize={isPassword ? 'off' : undefined}
          spellCheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          data-form-type="off"
          className="w-full h-[54px] bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] rounded-xl px-4 text-slate-900 dark:text-white text-[15px] focus:outline-none focus:border-sky-500/60 focus:ring-2 focus:ring-sky-500/20 transition-all"
          style={isPassword && onToggleShow ? { paddingRight: '2.75rem' } : undefined}
        />
        {isPassword && onToggleShow && (
          <button
            type="button"
            onClick={onToggleShow}
            tabIndex={-1}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300"
            title={show ? 'Hide' : 'Show'}
          >
            {show ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
    </div>
  );
}

function NativeKeyboardToggle({ useNative, onToggle }: { useNative: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-center gap-1.5 text-[13px] text-sky-500 hover:text-sky-400 transition-colors pt-1"
    >
      <Keyboard size={14} />
      {useNative ? 'Use Bubble keyboard' : 'Use phone keyboard'}
    </button>
  );
}

export default function AuthPage({ initialScreen = 'signin', notice }: { initialScreen?: 'signin' | 'signup' | 'forgot'; notice?: string }) {
  const { signIn, signUp, sendPasswordReset } = useAuth();
  const { resolvedTheme } = useTheme();
  const [screen, setScreen] = useState<Screen>(initialScreen);

  useEffect(() => {
    const route = SCREEN_ROUTES[screen];
    if (route && AUTH_ROUTES.includes(currentPath())) window.history.replaceState(null, '', route);
  }, [screen]);

  // Sign in
  const [siEmail, setSiEmail] = useState('');
  const [siPassword, setSiPassword] = useState('');
  const [siError, setSiError] = useState('');
  const [siLoading, setSiLoading] = useState(false);

  // Sign up
  const [suFirstName, setSuFirstName] = useState('');
  const [suLastName, setSuLastName] = useState('');
  const [suLanguage, setSuLanguage] = useState('');
  const [suEmail, setSuEmail] = useState('');
  const [suPassword, setSuPassword] = useState('');
  const [suConfirm, setSuConfirm] = useState('');
  const [suError, setSuError] = useState('');
  const [suLoading, setSuLoading] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState('');
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  // Avatar during signup
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // OTP verification
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpKeyboardOpen, setOtpKeyboardOpen] = useState(false);

  // Forgot password
  const [fpEmail, setFpEmail] = useState('');
  const [recoveryMethod, setRecoveryMethod] = useState<'email' | 'trusted'>('email');
  const [fpError, setFpError] = useState('');
  const [fpLoading, setFpLoading] = useState(false);

  // Reset password (from email link)
  const [rpPassword, setRpPassword] = useState('');
  const [rpConfirm, setRpConfirm] = useState('');
  const [rpError, setRpError] = useState('');
  const [rpLoading, setRpLoading] = useState(false);
  const [rpDone, setRpDone] = useState(false);

  // Track which keyboard field is active (only one keyboard visible at a time)
  const [activeField, setActiveField] = useState<string | null>(null);
  const [useNativeKeyboard, setUseNativeKeyboard] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  function moveAuthField(shiftKey: boolean) {
    const fields: Record<string, string[]> = {
      signin: ['siEmail', 'siPassword'],
      signup: ['suFirstName', 'suLastName', 'suEmail', 'suPassword', 'suConfirm'],
      forgot: ['fpEmail'],
      reset: ['rpPassword', 'rpConfirm'],
    };
    const order = fields[screen] ?? [];
    const index = Math.max(0, order.indexOf(activeField ?? order[0]));
    const next = (index + (shiftKey ? -1 : 1) + order.length) % order.length;
    setActiveField(order[next] ?? null);
  }

  function handleVerifyOTPWrapper() {
    handleVerifyOTP({ preventDefault: () => {} } as unknown as React.FormEvent);
  }

  function handleAvatarPick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { setSuError('Please select an image file.'); return; }
    if (f.size > 5 * 1024 * 1024) { setSuError('Image must be under 5 MB.'); return; }
    setAvatarFile(f);
    setAvatarPreview(URL.createObjectURL(f));
  }

  async function uploadAvatarForUser(userId: string): Promise<string | null> {
    if (!avatarFile) return null;
    setUploadingAvatar(true);
    try {
      const ext = avatarFile.name.split('.').pop() ?? 'jpg';
      const path = `avatars/${userId}/avatar.${ext}`;
      const { error } = await supabase.storage.from('media').upload(path, avatarFile, { contentType: avatarFile.type, upsert: true });
      if (error) return null;
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      return data.publicUrl;
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setSiError('');
    setSiLoading(true);
    try {
      const err = await signIn(siEmail, siPassword);
      if (err) setSiError(typeof err === 'string' && err ? err : 'Sign in failed. Please check your credentials.');
    } catch (err: any) {
      setSiError(typeof err?.message === 'string' ? err.message : 'Sign in failed. Please try again.');
    }
    setSiLoading(false);
  }

  function normalizeName(value: string) {
    return value.trim().replace(/\s+/g, ' ').split(' ').map(word => word ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : '').join(' ');
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setSuError('');
    const normalizedFirstName = normalizeName(suFirstName);
    const normalizedLastName = normalizeName(suLastName);
    setSuFirstName(normalizedFirstName);
    setSuLastName(normalizedLastName);
    if (!normalizedFirstName) { setSuError('First name is required.'); return; }
    if (!normalizedLastName) { setSuError('Last name is required.'); return; }
    if (suPassword.length < 6) { setSuError('Password must be at least 6 characters.'); return; }
    if (suPassword !== suConfirm) { setSuError('Passwords do not match.'); return; }
    if (!suLanguage) { setSuError('Please choose your language.'); return; }
    setSuLoading(true);
    const { error, needsVerification, userId } = await signUp(suEmail, suPassword, normalizedFirstName, normalizedLastName, suLanguage);
    if (error) {
      setSuError(error);
    } else {
      setVerifyEmail(suEmail);
      if (userId) setPendingUserId(userId);
      if (needsVerification) {
        setScreen('verify');
      } else {
        setScreen('signin');
      }
    }
    setSuLoading(false);
  }

  async function handleVerifyOTP(e: React.FormEvent) {
    e.preventDefault();
    setOtpError('');
    if (!otpCode.trim()) { setOtpError('Please enter the 6-digit code from your email.'); return; }
    setOtpLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        email: verifyEmail,
        token: otpCode.trim(),
        type: 'email',
      });
      if (error) {
        setOtpError(error.message);
        setOtpLoading(false);
        return;
      }
      // Upload avatar if provided
      const uid = data.user?.id ?? pendingUserId;
      if (uid && avatarFile) {
        const avatarUrl = await uploadAvatarForUser(uid);
        if (avatarUrl) {
          await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('user_id', uid);
        }
      }
    } catch (err: any) {
      setOtpError(err.message ?? 'Verification failed');
    }
    setOtpLoading(false);
  }

  async function handleResendCode() {
    await supabase.auth.resend({ type: 'signup', email: verifyEmail });
    setOtpError('');
    setOtpCode('');
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    setFpError('');
    setFpLoading(true);
    const err = await sendPasswordReset(fpEmail);
    if (err) setFpError(err);
    else setScreen('forgot_sent');
    setFpLoading(false);
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setRpError('');
    if (rpPassword.length < 6) { setRpError('Password must be at least 6 characters.'); return; }
    if (rpPassword !== rpConfirm) { setRpError('Passwords do not match.'); return; }
    setRpLoading(true);
    const { error } = await supabase.auth.updateUser({ password: rpPassword });
    if (error) {
      setRpError(error.message);
    } else {
      setRpDone(true);
    }
    setRpLoading(false);
  }

  return (
    <div className="fixed inset-x-0 top-0 flex flex-col items-center p-4 bg-slate-50 dark:bg-[#080c14] overflow-y-auto overscroll-contain transition-colors duration-300" style={{ height: 'calc(100dvh - var(--kbd-h, 0px))', scrollPaddingBottom: 24 }}>

      <div className="w-full max-w-[420px] relative z-10 my-auto py-6">
        {/* Heading — Bubble logo + text */}
        <div className={`flex flex-col items-center transition-all duration-200 ${activeField ? 'mb-4' : 'mb-10'}`}>
          <img src={getLogoUrl(resolvedTheme)} alt="Bubble logo" className={`shadow-xl shadow-sky-500/25 transition-all duration-200 ${activeField ? 'w-14 h-14 rounded-2xl mb-2' : 'w-[96px] h-[96px] rounded-[28px] mb-4'}`} />
          <h1 className="text-[28px] font-bold text-slate-950 dark:text-white tracking-tight">Bubble</h1>
          <p className="text-slate-500 mt-1 text-[14px]">
            {screen === 'signin' && 'Welcome back'}
            {screen === 'signup' && 'Create your account'}
            {screen === 'verify' && 'Check your email'}
            {screen === 'forgot' && 'Reset your password'}
            {screen === 'forgot_sent' && 'Email sent'}
            {screen === 'reset' && (rpDone ? 'Password updated' : 'Set new password')}
          </p>
        </div>

        <div className="bg-white dark:bg-white/[0.03] backdrop-blur-2xl border border-slate-200 dark:border-white/[0.07] rounded-3xl shadow-2xl overflow-y-auto scrollbar-thin" style={{ maxHeight: 'calc(100dvh - var(--kbd-h, 0px) - 12rem)' }}>
          {notice && (
            <div className="px-7 pt-5">
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.08] px-4 py-3 text-[12px] leading-relaxed text-sky-700 dark:text-sky-300">{notice}</div>
            </div>
          )}

          {/* ──── SIGN IN ──── */}
          {screen === 'signin' && (
            <div className="p-7">
              <div className="flex bg-slate-100 dark:bg-white/[0.04] rounded-2xl p-1 mb-7 gap-1">
                <button className="flex-1 py-2.5 rounded-xl text-[13px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm">Sign In</button>
                <button onClick={() => { setScreen('signup'); setSiError(''); setActiveField(null); }}
                  className="flex-1 py-2.5 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors">
                  Create Account
                </button>
              </div>
              <form onSubmit={handleSignIn} className="space-y-4">
                {useNativeKeyboard ? (
                  <>
                    <SecureInput label="Email" value={siEmail} onChange={setSiEmail} placeholder="you@example.com" type="email" />
                    <SecureInput label="Password" value={siPassword} onChange={setSiPassword} placeholder="Enter your password" type="password" show={showPasswords} onToggleShow={() => setShowPasswords(s => !s)} onSubmit={() => handleSignIn({ preventDefault: () => {} } as any)} />
                  </>
                ) : (
                  <>
                    <KeyboardPassword label="Email" value={siEmail} onChange={setSiEmail} placeholder="you@example.com" isEmail active={activeField === 'siEmail'} onActivate={() => setActiveField('siEmail')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                    <KeyboardPassword label="Password" value={siPassword} onChange={setSiPassword} onSubmit={() => handleSignIn({ preventDefault: () => {} } as any)} active={activeField === 'siPassword'} onActivate={() => setActiveField('siPassword')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                  </>
                )}
                {siError && <ErrorBox msg={siError} />}
                <PrimaryButton type="submit" loading={siLoading}>Sign In</PrimaryButton>
                <NativeKeyboardToggle useNative={useNativeKeyboard} onToggle={() => setUseNativeKeyboard(v => !v)} />
                <button type="button" onClick={() => { setScreen('forgot'); setFpEmail(siEmail); setFpError(''); }}
                  className="w-full text-center text-[13px] text-slate-500 hover:text-slate-300 transition-colors pt-1">
                  Forgot password?
                </button>
              </form>


            </div>
          )}

          {/* ──── SIGN UP ──── */}
          {screen === 'signup' && (
            <div className="p-7 overflow-y-auto">
              <div className="flex bg-slate-100 dark:bg-white/[0.04] rounded-2xl p-1 mb-7 gap-1">
                <button onClick={() => { setScreen('signin'); setSuError(''); setActiveField('siEmail'); }}
                  className="flex-1 py-2.5 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors">
                  Sign In
                </button>
                <button className="flex-1 py-2.5 rounded-xl text-[13px] font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm">Create Account</button>
              </div>
              <form onSubmit={handleSignUp} className="space-y-4">
                {/* Avatar picker */}
                <div className="flex flex-col items-center gap-2 pb-1">
                  <div
                    onClick={() => avatarInputRef.current?.click()}
                    className="relative w-20 h-20 rounded-full cursor-pointer group"
                  >
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar preview" className="w-20 h-20 rounded-full object-cover ring-2 ring-sky-500/40" />
                    ) : (
                      <div className="w-20 h-20 rounded-full bg-slate-100 dark:bg-white/[0.06] border-2 border-dashed border-slate-300 dark:border-white/[0.15] flex flex-col items-center justify-center gap-1">
                        <Camera size={20} className="text-slate-400 dark:text-slate-500" />
                        <span className="text-[10px] text-slate-500 dark:text-slate-600">Add photo</span>
                      </div>
                    )}
                    <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Camera size={18} className="text-white" />
                    </div>
                    <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarPick} />
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-600">Optional profile picture</p>
                </div>

                {useNativeKeyboard ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <SecureInput label="First Name" value={suFirstName} onChange={setSuFirstName} placeholder="Alex" type="text" />
                      <SecureInput label="Last Name" value={suLastName} onChange={setSuLastName} placeholder="Johnson" type="text" />
                    </div>
                    <SecureInput label="Email" value={suEmail} onChange={setSuEmail} placeholder="you@example.com" type="email" />
                    <SecureInput label="Password" value={suPassword} onChange={setSuPassword} placeholder="At least 6 characters" type="password" show={showPasswords} onToggleShow={() => setShowPasswords(s => !s)} />
                    <SecureInput label="Confirm Password" value={suConfirm} onChange={setSuConfirm} placeholder="Re-enter password" type="password" show={showPasswords} onToggleShow={() => setShowPasswords(s => !s)} />
                  </>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <KeyboardPassword label="First Name" value={suFirstName} onChange={setSuFirstName} placeholder="Alex" plaintext active={activeField === 'suFirstName'} onActivate={() => setActiveField('suFirstName')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                      <KeyboardPassword label="Last Name" value={suLastName} onChange={setSuLastName} placeholder="Johnson" plaintext active={activeField === 'suLastName'} onActivate={() => setActiveField('suLastName')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                    </div>
                    <KeyboardPassword label="Email" value={suEmail} onChange={setSuEmail} placeholder="you@example.com" isEmail active={activeField === 'suEmail'} onActivate={() => setActiveField('suEmail')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                    <KeyboardPassword label="Password" value={suPassword} onChange={setSuPassword} placeholder="At least 6 characters" onSubmit={() => handleSignUp({ preventDefault: () => {} } as any)} active={activeField === 'suPassword'} onActivate={() => setActiveField('suPassword')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                    <KeyboardPassword label="Confirm Password" value={suConfirm} onChange={setSuConfirm} active={activeField === 'suConfirm'} onActivate={() => setActiveField('suConfirm')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                  </>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="su-language" className="block text-[13px] font-medium text-slate-400">Your language</label>
                  <select
                    id="su-language"
                    value={suLanguage}
                    onChange={e => setSuLanguage(e.target.value)}
                    className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] hover:border-slate-300 dark:hover:border-white/[0.14] focus:border-sky-500/60 rounded-xl px-4 py-3 text-slate-900 dark:text-white text-[15px] focus:outline-none focus:ring-2 focus:ring-sky-500/20 transition-all duration-200"
                  >
                    <option value="" disabled>Choose a language</option>
                    {LANGUAGES.map(lang => (
                      <option key={lang.code} value={lang.code}>{lang.name}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-600">Messages from others will be translated into this language.</p>
                </div>
                {suError && <ErrorBox msg={suError} />}
                <PrimaryButton type="submit" loading={suLoading || uploadingAvatar}>
                  {uploadingAvatar && <BubbleLoader size={22} />}
                  Create Account
                </PrimaryButton>
                <NativeKeyboardToggle useNative={useNativeKeyboard} onToggle={() => setUseNativeKeyboard(v => !v)} />
                <p className="text-[12px] text-slate-500 dark:text-slate-600 text-center pt-1">
                  A verification code will be sent to your email
                </p>
              </form>

            </div>
          )}

          {/* ──── EMAIL VERIFY (OTP) ──── */}
          {screen === 'verify' && (
            <div className="p-7">
              <div className="flex flex-col items-center mb-6">
                <div className="w-14 h-14 rounded-2xl bg-sky-500/10 flex items-center justify-center mb-4">
                  <Mail size={26} className="text-sky-400" />
                </div>
                <h2 className="text-slate-900 dark:text-white font-bold text-[18px] mb-1">Verify your email</h2>
                <p className="text-slate-500 dark:text-slate-400 text-[13px] text-center">
                  We sent a 6-digit code to<br />
                  <span className="text-slate-900 dark:text-white font-semibold">{verifyEmail}</span>
                </p>
              </div>
              <form onSubmit={handleVerifyOTP} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[13px] font-medium text-slate-400">Verification Code</label>
                  <KeyboardPassword label="" value={otpCode} onChange={v => setOtpCode(v.replace(/\D/g, '').slice(0, 6))} placeholder="123456" numeric showField={false} active={otpKeyboardOpen} onActivate={() => setOtpKeyboardOpen(true)} onDismiss={() => setOtpKeyboardOpen(false)} onSubmit={handleVerifyOTPWrapper} />
                </div>
                {otpError && <ErrorBox msg={otpError} />}
                <PrimaryButton type="submit" loading={otpLoading}>
                  <CheckCircle size={16} />
                  Verify Account
                </PrimaryButton>
              </form>
              <div className="mt-5 text-center space-y-2">
                <button onClick={handleResendCode}
                  className="text-[13px] text-sky-400 hover:text-sky-300 transition-colors">
                  Resend code
                </button>
                <br />
                <button onClick={() => setScreen('signup')}
                  className="text-[12px] text-slate-500 hover:text-slate-300 transition-colors">
                  Use a different email
                </button>
              </div>
            </div>
          )}

          {/* ──── FORGOT PASSWORD ──── */}
          {screen === 'forgot' && (
            <div className="p-7">
              <button onClick={() => setScreen('signin')}
                className="flex items-center gap-1.5 text-slate-500 hover:text-slate-300 text-[13px] mb-6 transition-colors">
                <ArrowLeft size={14} /> Back to sign in
              </button>
              <h2 className="text-slate-900 dark:text-white font-bold text-[18px] mb-1">Reset password</h2>
              <p className="text-slate-500 dark:text-slate-500 text-[13px] mb-6">Enter your account email, then choose how to get the reset link.</p>
              <div className="space-y-4">
                <KeyboardPassword label="Email" value={fpEmail} onChange={setFpEmail} placeholder="you@example.com" isEmail onSubmit={() => handleForgotPassword({ preventDefault: () => {} } as any)} active={activeField === 'fpEmail'} onActivate={() => setActiveField('fpEmail')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 dark:bg-white/[0.04] p-1">
                  {([['email', 'Email me the link'], ['trusted', 'Trusted person']] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setRecoveryMethod(key)}
                      className={`rounded-lg py-2 text-[13px] font-medium transition-all ${
                        recoveryMethod === key
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {recoveryMethod === 'email' ? (
                  <form onSubmit={handleForgotPassword} className="space-y-4">
                    {fpError && <ErrorBox msg={fpError} />}
                    <PrimaryButton type="submit" loading={fpLoading}>Send Reset Link</PrimaryButton>
                  </form>
                ) : fpEmail.includes('@') ? (
                  <TrustedRecoveryPanel email={fpEmail.trim()} />
                ) : (
                  <p className="text-slate-500 text-[13px] text-center py-2">Enter your account email to see your trusted people.</p>
                )}
              </div>
            </div>
          )}

          {/* ──── FORGOT SENT ──── */}
          {screen === 'forgot_sent' && (
            <div className="p-8 text-center">
              <div className="w-16 h-16 rounded-2xl bg-green-500/10 flex items-center justify-center mx-auto mb-5">
                <CheckCircle size={28} className="text-green-400" />
              </div>
              <h2 className="text-slate-900 dark:text-white font-bold text-[18px] mb-2">Check your inbox</h2>
              <p className="text-slate-500 dark:text-slate-400 text-[14px] mb-1">Reset link sent to</p>
              <p className="text-slate-900 dark:text-white font-semibold text-[15px] mb-6">{fpEmail}</p>
              <p className="text-slate-500 dark:text-slate-500 text-[13px] mb-6">Click the link in the email to set a new password.</p>
              <PrimaryButton onClick={() => setScreen('signin')}>Back to Sign In</PrimaryButton>
            </div>
          )}
          {/* ──── RESET PASSWORD (from email link) ──── */}
          {screen === 'reset' && (
            <div className="p-7">
              {rpDone ? (
                <div className="text-center">
                  <div className="w-16 h-16 rounded-2xl bg-green-500/10 flex items-center justify-center mx-auto mb-5">
                    <CheckCircle size={28} className="text-green-400" />
                  </div>
                  <h2 className="text-slate-900 dark:text-white font-bold text-[18px] mb-2">Password updated</h2>
                  <p className="text-slate-500 dark:text-slate-400 text-[14px] mb-6">Your password has been changed. You can now sign in with your new password.</p>
                  <PrimaryButton onClick={() => setScreen('signin')}>Back to Sign In</PrimaryButton>
                </div>
              ) : (
                <>
                  <h2 className="text-slate-900 dark:text-white font-bold text-[18px] mb-1">Set a new password</h2>
                  <p className="text-slate-500 dark:text-slate-500 text-[13px] mb-6">Enter your new password below.</p>
                  <form onSubmit={handleResetPassword} className="space-y-4">
                    {useNativeKeyboard ? (
                      <>
                        <SecureInput label="New Password" value={rpPassword} onChange={setRpPassword} placeholder="At least 6 characters" type="password" show={showPasswords} onToggleShow={() => setShowPasswords(s => !s)} />
                        <SecureInput label="Confirm Password" value={rpConfirm} onChange={setRpConfirm} placeholder="Re-enter password" type="password" show={showPasswords} onToggleShow={() => setShowPasswords(s => !s)} />
                      </>
                    ) : (
                      <>
                        <KeyboardPassword label="New Password" value={rpPassword} onChange={setRpPassword} placeholder="At least 6 characters" active={activeField === 'rpPassword'} onActivate={() => setActiveField('rpPassword')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                        <KeyboardPassword label="Confirm Password" value={rpConfirm} onChange={setRpConfirm} active={activeField === 'rpConfirm'} onActivate={() => setActiveField('rpConfirm')} onDismiss={() => setActiveField(null)} onTab={moveAuthField} />
                      </>
                    )}
                    {rpError && <ErrorBox msg={rpError} />}
                    <PrimaryButton type="submit" loading={rpLoading}>Update Password</PrimaryButton>
                    <NativeKeyboardToggle useNative={useNativeKeyboard} onToggle={() => setUseNativeKeyboard(v => !v)} />
                  </form>
                </>
              )}
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
