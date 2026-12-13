import { useEffect, useRef, useState } from 'react';
import { X, FileText, Loader2, Pencil, Users } from 'lucide-react';
import { supabase, Profile, SENDER_PROFILE_COLUMNS, smartName } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import Avatar from './Avatar';

export type ChatDoc = {
  id: string;
  conversation_id: string;
  title: string;
  body: string;
  created_by: string;
  updated_at: string;
  editors?: { user_id: string }[];
  creator?: Profile;
};

type Props = {
  doc: ChatDoc;
  members: Profile[];
  onClose: () => void;
};

export default function DocCollab({ doc: initialDoc, members, onClose }: Props) {
  const { user } = useAuth();
  const [title, setTitle] = useState(initialDoc.title);
  const [body, setBody] = useState(initialDoc.body);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [editors, setEditors] = useState<string[]>(
    (initialDoc.editors ?? []).map(e => e.user_id),
  );
  const [showEditorPicker, setShowEditorPicker] = useState(false);
  const lastSynced = useRef({ title: initialDoc.title, body: initialDoc.body });
  const docRef = useRef(initialDoc);
  docRef.current = { ...initialDoc, title, body };

  const isCreator = user?.id === initialDoc.created_by;
  const canEdit = isCreator || editors.includes(user?.id ?? '');

  // Realtime: keep the doc in sync while others type.
  useEffect(() => {
    const channel = supabase
      .channel(`chat_doc_${initialDoc.id}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'chat_docs',
        filter: `id=eq.${initialDoc.id}`,
      }, payload => {
        const row = payload.new as { title: string; body: string; updated_at: string };
        // Ignore echoes of my own write while I'm mid-edit.
        if (row.title === lastSynced.current.title && row.body === lastSynced.current.body) return;
        lastSynced.current = { title: row.title, body: row.body };
        setTitle(row.title);
        setBody(row.body);
        setSavedAt(row.updated_at);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [initialDoc.id]);

  // Debounced save
  useEffect(() => {
    if (!canEdit) return;
    if (title === lastSynced.current.title && body === lastSynced.current.body) return;
    const timer = setTimeout(async () => {
      setSaving(true);
      const { error } = await supabase
        .from('chat_docs')
        .update({ title, body, updated_at: new Date().toISOString() })
        .eq('id', initialDoc.id);
      setSaving(false);
      if (!error) {
        lastSynced.current = { title, body };
        setSavedAt(new Date().toISOString());
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [title, body, canEdit, initialDoc.id]);

  async function toggleEditor(userId: string) {
    if (!isCreator) return;
    if (editors.includes(userId)) {
      await supabase.from('chat_doc_editors').delete()
        .eq('doc_id', initialDoc.id).eq('user_id', userId);
      setEditors(prev => prev.filter(id => id !== userId));
    } else {
      await supabase.from('chat_doc_editors').insert({ doc_id: initialDoc.id, user_id: userId });
      setEditors(prev => [...prev, userId]);
    }
  }

  const editorProfiles = members.filter(m => editors.includes(m.id) && m.id !== initialDoc.created_by);
  const pickerCandidates = members.filter(m => m.id !== user?.id);

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-6" onClick={onClose}>
      <div
        className="w-full max-w-4xl h-[85vh] bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-white/10 flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/80">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 flex items-center justify-center flex-shrink-0">
            <FileText size={17} className="text-sky-500" />
          </div>
          <input
            value={title}
            onChange={e => canEdit && setTitle(e.target.value)}
            readOnly={!canEdit}
            className="flex-1 min-w-0 bg-transparent font-semibold text-slate-900 dark:text-white text-[16px] focus:outline-none rounded-lg px-2 py-1 -ml-2 hover:bg-slate-100 dark:hover:bg-white/5 focus:bg-slate-100 dark:focus:bg-white/5 transition-colors"
          />
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5 flex-shrink-0">
            {saving ? (
              <><Loader2 size={12} className="animate-spin" /> Saving…</>
            ) : savedAt ? (
              <>Saved</>
            ) : null}
          </span>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors flex-shrink-0">
            <X size={16} />
          </button>
        </div>

        {isCreator && (
          <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setShowEditorPicker(s => !s)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[12px] font-semibold hover:bg-sky-500/20 transition-colors"
            >
              <Pencil size={13} /> Who can edit
            </button>
            {editorProfiles.length > 0 && (
              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                <Users size={12} />
                {editorProfiles.map(p => smartName(p)).join(', ')} can edit
              </span>
            )}
            {editorProfiles.length === 0 && (
              <span className="text-[11px] text-slate-400">Only you can edit right now</span>
            )}
          </div>
        )}

        {isCreator && showEditorPicker && (
          <div className="px-5 py-3 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/60 max-h-48 overflow-y-auto">
            {pickerCandidates.length === 0 && (
              <p className="text-[12px] text-slate-400">No other people in this chat.</p>
            )}
            {pickerCandidates.map(m => (
              <label key={m.id} className="flex items-center gap-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editors.includes(m.id)}
                  onChange={() => toggleEditor(m.id)}
                  className="w-4 h-4 accent-sky-500"
                />
                <Avatar profile={m} size="xs" />
                <span className="text-[13px] text-slate-900 dark:text-white">{smartName(m)}</span>
              </label>
            ))}
          </div>
        )}

        <textarea
          value={body}
          onChange={e => canEdit && setBody(e.target.value)}
          readOnly={!canEdit}
          placeholder={canEdit ? 'Start writing — everyone you picked sees changes live…' : 'This doc is view-only for you.'}
          className="flex-1 w-full resize-none bg-transparent px-5 py-4 text-[15px] leading-[1.7] text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none scrollbar-thin"
        />

        {!canEdit && (
          <div className="px-5 py-2 text-[11px] text-slate-400 border-t border-slate-200 dark:border-white/10">
            View only — {initialDoc.creator ? smartName(initialDoc.creator) : 'the sender'} hasn't given you edit access.
          </div>
        )}
      </div>
    </div>
  );
}
