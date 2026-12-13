import { useState } from 'react';
import { X, FileText, Users } from 'lucide-react';
import Avatar from './Avatar';
import { smartName, type Profile } from '../lib/supabase';

type Props = {
  members: Profile[];
  currentUserId: string;
  onCreate: (title: string, editorIds: string[]) => void;
  onClose: () => void;
};

export default function DocCreator({ members, currentUserId, onCreate, onClose }: Props) {
  const [title, setTitle] = useState('Untitled doc');
  const [editors, setEditors] = useState<string[]>([]);
  const candidates = members.filter(m => m.id !== currentUserId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/5">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 flex items-center justify-center">
              <FileText size={17} className="text-indigo-500" />
            </div>
            <h2 className="text-slate-900 dark:text-white font-bold text-[16px]">New shared doc</h2>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 block">Title</label>
            <input
              autoFocus
              value={title}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && onCreate(title.trim() || 'Untitled doc', editors)}
              className="w-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-2.5 text-slate-900 dark:text-white text-[14px] focus:outline-none focus:border-indigo-500/60 transition-all"
            />
          </div>

          <div>
            <label className="text-[12px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1.5 flex items-center gap-1">
              <Users size={11} /> Who can edit
            </label>
            {candidates.length === 0 ? (
              <p className="text-[12px] text-slate-400 py-2">No other people in this chat — only you will be able to edit.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto scrollbar-thin divide-y divide-slate-100 dark:divide-white/5">
                {candidates.map(m => (
                  <label key={m.id} className="flex items-center gap-3 py-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editors.includes(m.id)}
                      onChange={() => setEditors(prev => prev.includes(m.id) ? prev.filter(id => id !== m.id) : [...prev, m.id])}
                      className="w-4 h-4 accent-indigo-500"
                    />
                    <Avatar profile={m} size="xs" />
                    <span className="text-[13px] text-slate-900 dark:text-white">{smartName(m)}</span>
                  </label>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400 mt-1">Everyone can always read the doc; you choose who can write.</p>
          </div>

          <button
            onClick={() => onCreate(title.trim() || 'Untitled doc', editors)}
            className="w-full py-3 bg-indigo-500 hover:bg-indigo-400 text-white font-semibold text-[14px] rounded-xl transition-all"
          >
            Create & share
          </button>
        </div>
      </div>
    </div>
  );
}
