import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Flag, ImagePlus, Loader2, Send, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';

const KINDS = [
  { id: 'suggestion', label: 'Suggestion' },
  { id: 'bug', label: 'Bug' },
  { id: 'question', label: 'Question' },
  { id: 'praise', label: 'Praise' },
  { id: 'other', label: 'Other' },
] as const;

type Kind = (typeof KINDS)[number]['id'];

export default function FeedbackModal({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [kind, setKind] = useState<Kind | null>(null);
  const [message, setMessage] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const canSend = !!kind && message.trim().length > 0 && !sending;

  async function handleSend() {
    if (!kind || !message.trim() || !user) return;
    setSending(true);
    setError('');
    try {
      let screenshotUrl: string | null = null;
      if (file) {
        const ext = file.name.split('.').pop() ?? 'png';
        const path = `${user.id}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('feedback-screenshots')
          .upload(path, file, { contentType: file.type, upsert: false });
        if (upErr) throw new Error('Could not upload the screenshot.');
        const { data } = supabase.storage.from('feedback-screenshots').getPublicUrl(path);
        screenshotUrl = data.publicUrl;
      }
      const { error: dbErr } = await supabase.from('feedback').insert({
        kind,
        message: message.trim().slice(0, 5000),
        screenshot_url: screenshotUrl,
      });
      if (dbErr) throw new Error('Could not send feedback. Try again.');
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setSending(false);
    }
  }

  function pickFile(f: File | null | undefined) {
    setFile(f ?? null);
    setPreview(f ? URL.createObjectURL(f) : null);
  }

  return createPortal(
    <div className="fixed inset-0 z-[40000] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-6" onClick={onClose}>
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#0d1420] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {sent ? (
          <div className="p-8 flex flex-col items-center text-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 flex items-center justify-center">
              <Check size={26} className="text-emerald-500" />
            </div>
            <h2 className="text-slate-900 dark:text-white font-bold text-[18px]">Thank you!</h2>
            <p className="text-slate-500 dark:text-slate-400 text-[13px] leading-relaxed">
              Your feedback is on its way to the Bubble team.
            </p>
            <button
              onClick={onClose}
              className="mt-2 px-6 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-semibold text-[14px] hover:opacity-90 transition-opacity"
            >
              Done
            </button>
          </div>
        ) : (
          <div className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-sky-500/10 flex items-center justify-center flex-shrink-0">
                <Flag size={16} className="text-sky-500" />
              </div>
              <div className="flex-1">
                <h2 className="text-slate-900 dark:text-white font-semibold text-[15px]">Send feedback</h2>
                <p className="text-slate-500 dark:text-slate-400 text-[12px]">Tell us what is working and what is not.</p>
              </div>
              <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                <X size={18} />
              </button>
            </div>

            {!kind ? (
              <div className="space-y-2">
                {KINDS.map(k => (
                  <button
                    key={k.id}
                    onClick={() => setKind(k.id)}
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] hover:border-sky-400 dark:hover:border-sky-500/50 transition-all"
                  >
                    <span className="text-slate-900 dark:text-white font-medium text-[14px]">{k.label}</span>
                    <span className="text-slate-300 dark:text-slate-600">→</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  onClick={() => { setKind(null); setError(''); }}
                  className="text-[12px] font-medium text-sky-500 hover:text-sky-400 transition-colors flex items-center gap-1"
                >
                  ← {KINDS.find(k => k.id === kind)?.label}
                </button>

                <textarea
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder={kind === 'bug'
                    ? 'What happened, and what did you expect? (required)'
                    : 'Write your feedback… (required)'}
                  rows={5}
                  maxLength={5000}
                  className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-2xl px-4 py-3 text-slate-900 dark:text-white text-[14px] leading-relaxed placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 resize-none"
                />

                <div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => pickFile(e.target.files?.[0])}
                  />
                  {preview ? (
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-white/[0.08]">
                      <img src={preview} alt="Screenshot preview" className="w-full max-h-48 object-cover" />
                      <button
                        onClick={() => pickFile(null)}
                        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => fileRef.current?.click()}
                      className="flex items-center gap-2 text-[13px] font-medium text-sky-500 hover:text-sky-400 transition-colors"
                    >
                      <ImagePlus size={15} /> Attach a screenshot (optional)
                    </button>
                  )}
                </div>

                {error && (
                  <div className="bg-red-500/[0.08] border border-red-500/[0.18] rounded-xl px-4 py-3">
                    <p className="text-red-500 text-[13px]">{error}</p>
                  </div>
                )}

                <button
                  onClick={handleSend}
                  disabled={!canSend}
                  className="w-full py-3 rounded-2xl bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 dark:disabled:bg-white/[0.06] disabled:text-slate-400 text-white font-semibold text-[14px] shadow-lg shadow-sky-500/20 transition-all flex items-center justify-center gap-2"
                >
                  {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
                  {sending ? 'Sending…' : 'Send feedback'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
