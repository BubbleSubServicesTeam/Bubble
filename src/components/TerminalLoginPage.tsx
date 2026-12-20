import { useEffect, useState } from 'react';
import { Check, Terminal, X } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { useTheme, getLogoUrl } from '../lib/theme';
import BubbleLoader from './BubbleLoader';

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/terminal-auth`;

type Status = 'loading' | 'ready' | 'approving' | 'denying' | 'approved' | 'denied' | 'error';

export default function TerminalLoginPage({ deviceCode }: { deviceCode: string }) {
  const { user, profile } = useAuth();
  const { resolvedTheme } = useTheme();
  const [status, setStatus] = useState<Status>('ready');
  const [error, setError] = useState('');

  async function decide(approve: boolean) {
    setStatus(approve ? 'approving' : 'denying');
    setError('');
    try {
      // Refresh the session token first — a stale token was making Approve
      // requests fail even though the user is clearly signed in.
      let { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        const { data: { session: refreshed } } = await supabase.auth.refreshSession();
        session = refreshed;
      }
      if (!session) throw new Error('no session');

      const call = async () => {
        const res = await fetch(`${FUNCTION_URL}?device_code=${encodeURIComponent(deviceCode)}&approve=${approve ? '1' : '0'}`, {
          headers: { Authorization: `Bearer ${session!.access_token}` },
        });
        const body: unknown = await res.json().catch(() => null);
        return { res, body: body as { error?: string } | null };
      };

      let { res, body } = await call();
      // One automatic retry: refresh the token and try again before erroring.
      if (!res.ok || body?.error) {
        const { data: { session: fresh } } = await supabase.auth.refreshSession();
        if (fresh) {
          session = fresh;
          ({ res, body } = await call());
        }
      }
      if (!res.ok || body?.error) {
        throw new Error(body?.error ?? 'failed');
      }
      setStatus(approve ? 'approved' : 'denied');
    } catch (err) {
      setStatus('error');
      if (err instanceof Error && err.message === 'Code already used or expired') {
        setError('This login code was already used or has expired. Run "bubble login" in your terminal again.');
      } else {
        setError('Could not complete this request. The code may have expired — run "bubble login" in your terminal again.');
      }
    }
  }

  const accountName = profile?.display_name ?? user?.email ?? 'your account';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 transition-colors duration-300">
      <div className="w-full max-w-md bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] rounded-3xl p-8 shadow-xl space-y-6">
        <div className="flex items-center gap-3">
          <img src={getLogoUrl(resolvedTheme)} alt="Bubble" className="w-9 h-9 rounded-xl" />
          <span className="text-slate-900 dark:text-white font-semibold text-[15px]">Terminal sign-in</span>
        </div>

        {status === 'approved' ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
              <Check size={24} className="text-emerald-500" />
            </div>
            <h1 className="text-slate-900 dark:text-white font-semibold text-[20px] leading-tight">Terminal signed in</h1>
            <p className="text-slate-500 dark:text-slate-400 text-[14px] leading-relaxed">
              Your terminal is now signed in as <span className="font-medium text-slate-800 dark:text-slate-200">{accountName}</span>. You can close this page and start using Bubble there.
            </p>
          </div>
        ) : status === 'denied' ? (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-500/10 flex items-center justify-center">
              <X size={24} className="text-red-500" />
            </div>
            <h1 className="text-slate-900 dark:text-white font-semibold text-[20px] leading-tight">Sign-in denied</h1>
            <p className="text-slate-500 dark:text-slate-400 text-[14px]">The terminal was not signed in. You can close this page.</p>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-sky-500/10 flex items-center justify-center">
                <Terminal size={22} className="text-sky-500" />
              </div>
              <h1 className="text-slate-900 dark:text-white font-semibold text-[20px] leading-tight">Sign in to Bubble in your terminal</h1>
              <p className="text-slate-500 dark:text-slate-400 text-[14px] leading-relaxed">
                A terminal wants to sign in to your Bubble account. Make sure the code below matches the one shown in your terminal.
              </p>
            </div>

            <div className="bg-slate-100 dark:bg-white/[0.04] rounded-2xl p-4 text-center">
              <p className="text-slate-500 dark:text-slate-400 text-[11px] font-medium uppercase tracking-wide mb-2">Device code</p>
              <p className="text-slate-900 dark:text-white font-mono font-bold text-[28px] tracking-[0.2em]">{deviceCode}</p>
            </div>

            <p className="text-slate-500 dark:text-slate-400 text-[13px]">
              Signed in as <span className="font-medium text-slate-800 dark:text-slate-200">{accountName}</span>
            </p>

            {(error || status === 'error') && (
              <div className="bg-red-500/[0.08] border border-red-500/[0.18] rounded-xl px-4 py-3">
                <p className="text-red-500 dark:text-red-400 text-[13px] leading-snug">{error}</p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => decide(false)}
                disabled={status === 'approving' || status === 'denying'}
                className="py-3 rounded-xl border border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-200 font-semibold text-[14px] hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 transition-all flex items-center justify-center gap-2"
              >
                <X size={16} /> Deny
              </button>
              <button
                onClick={() => decide(true)}
                disabled={status === 'approving' || status === 'denying'}
                className="py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-[14px] shadow-lg shadow-sky-500/20 disabled:bg-sky-500/30 transition-all flex items-center justify-center gap-2"
              >
                {status === 'approving' ? <BubbleLoader size={20} /> : <><Check size={16} /> Approve</>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
