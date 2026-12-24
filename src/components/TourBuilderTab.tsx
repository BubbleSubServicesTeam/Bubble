import { useEffect, useRef, useState } from 'react';
import {
  Check, ChevronDown, ChevronUp, Eye, GitBranch, Loader2, Plus, Rocket,
  Save, Trash2, Wand2, X,
} from 'lucide-react';
import { bubbleToast } from './BubblePopups';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import TourPlayer, { type Tour, type TourStep } from './TourPlayer';

export const TOUR_TARGETS = [
  { id: 'settings-button', label: 'Settings button (bottom bar)' },
  { id: 'feedback-button', label: 'Feedback flag (bottom bar)' },
  { id: 'new-chat-button', label: 'New chat button (top)' },
  { id: 'search-box', label: 'Search box' },
  { id: 'profile-avatar', label: 'Your profile picture' },
  { id: 'profile-first-name', label: 'First name field (settings)' },
  { id: 'profile-last-name', label: 'Last name field (settings)' },
  { id: 'profile-address', label: 'Street address field (settings)' },
  { id: 'profile-city', label: 'City field (settings)' },
  { id: 'profile-save', label: 'Save changes button (settings)' },
  { id: 'profile-status', label: 'Availability picker (settings)' },
  { id: '', label: 'No target — centered card (good for intro/outro)' },
] as const;

type EditTour = {
  id: string | null;
  title: string;
  description: string;
  show_to_new_accounts: boolean;
  is_active: boolean;
  steps: TourStep[];
};

const emptyTour = (): EditTour => ({
  id: null,
  title: '',
  description: '',
  show_to_new_accounts: false,
  is_active: true,
  steps: [],
});

function normalizeSteps(raw: unknown): TourStep[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s && typeof s === 'object' && typeof (s as any).text === 'string')
    .map((s) => ({
      target: typeof (s as any).target === 'string' ? (s as any).target : '',
      title: typeof (s as any).title === 'string' ? (s as any).title : undefined,
      text: (s as any).text,
    }));
}

export default function TourBuilderTab() {
  const { user, profile } = useAuth();
  const [tours, setTours] = useState<Tour[]>([]);
  const [extra, setExtra] = useState<Record<string, { show_to_new_accounts: boolean; is_active: boolean }>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState<EditTour | null>(null);
  const [saving, setSaving] = useState(false);
  const [previewSteps, setPreviewSteps] = useState<TourStep[] | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [openTargets, setOpenTargets] = useState<Record<number, boolean>>({});
  const listRef = useRef<HTMLDivElement>(null);

  const isAdmin = Boolean(profile?.is_admin);
  void isAdmin;

  async function load() {
    setLoading(true);
    setLoadError('');
    const { data, error } = await supabase
      .from('app_tours')
      .select('id, title, description, steps, show_to_new_accounts, is_active, created_at')
      .order('created_at', { ascending: true });
    if (error) {
      console.error('app_tours load failed', error);
      setLoadError('Could not load demos. Try again.');
      setTours([]);
    } else {
      const rows = (data ?? []) as any[];
      const list: Tour[] = rows.map((r) => ({
        id: r.id,
        title: r.title,
        description: r.description,
        steps: normalizeSteps(r.steps),
      }));
      const flags: Record<string, { show_to_new_accounts: boolean; is_active: boolean }> = {};
      rows.forEach((r) => {
        flags[r.id] = { show_to_new_accounts: Boolean(r.show_to_new_accounts), is_active: Boolean(r.is_active) };
      });
      setTours(list);
      setExtra(flags);
    }
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function save() {
    if (!editing) return;
    if (!editing.title.trim()) { bubbleToast('Give your demo a name first.', 'error'); return; }
    setSaving(true);
    const payload: Record<string, unknown> = {
      title: editing.title.trim().slice(0, 120),
      description: editing.description.trim().slice(0, 300) || null,
      steps: editing.steps,
      show_to_new_accounts: editing.show_to_new_accounts,
      is_active: editing.is_active,
    };
    let error;
    if (editing.id) {
      ({ error } = await supabase.from('app_tours').update(payload).eq('id', editing.id));
    } else {
      ({ error } = await supabase.from('app_tours').insert(payload));
    }
    setSaving(false);
    if (error) {
      console.error('app_tours save failed', error);
      bubbleToast(isAdmin ? 'Could not save. Try again.' : 'Only admins can save demos.', 'error');
      return;
    }
    bubbleToast('Demo saved!', 'success');
    setEditing(null);
    await load();
  }

  async function remove(id: string) {
    const { error } = await supabase.from('app_tours').delete().eq('id', id);
    if (error) {
      console.error('app_tours delete failed', error);
      bubbleToast('Could not delete. Try again.', 'error');
      return;
    }
    await load();
  }

  async function toggleFlag(id: string, key: 'show_to_new_accounts' | 'is_active', value: boolean) {
    setExtra((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));
    const { error } = await supabase.from('app_tours').update({ [key]: value, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) {
      console.error('app_tours toggle failed', error);
      bubbleToast('Could not save that switch. Try again.', 'error');
      await load();
    }
  }

  function runPreview(steps: TourStep[], title: string) {
    setPreviewSteps(steps);
    setPreviewTitle(title);
  }

  function addStep() {
    if (!editing) return;
    setEditing({ ...editing, steps: [...editing.steps, { target: '', text: '' }] });
    setOpenTargets((prev) => ({ ...prev, [editing.steps.length]: true }));
    window.setTimeout(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }), 60);
  }

  function updateStep(idx: number, patch: Partial<TourStep>) {
    if (!editing) return;
    const steps = editing.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    setEditing({ ...editing, steps });
  }

  function moveStep(idx: number, dir: -1 | 1) {
    if (!editing) return;
    const to = idx + dir;
    if (to < 0 || to >= editing.steps.length) return;
    const steps = [...editing.steps];
    [steps[idx], steps[to]] = [steps[to], steps[idx]];
    setEditing({ ...editing, steps });
  }

  function removeStep(idx: number) {
    if (!editing) return;
    setEditing({ ...editing, steps: editing.steps.filter((_, i) => i !== idx) });
  }

  // ---- Build a starter demo with one click ----
  function createStarter() {
    setEditing({
      id: null,
      title: 'Welcome to Bubble',
      description: 'A quick tour of the important spots.',
      show_to_new_accounts: true,
      is_active: true,
      steps: [
        { target: '', title: 'Hi there!', text: 'This quick tour shows you around Bubble. Click Next to begin.' },
        { target: 'new-chat-button', title: 'Start a chat', text: 'Tap the plus button to start a new conversation with anyone.' },
        { target: 'search-box', title: 'Find things fast', text: 'Use search to jump straight to any of your chats.' },
        { target: 'settings-button', title: 'Your settings', text: 'This is where all of your personalization lives — profile, theme, security and more.' },
        { target: 'profile-first-name', title: 'Make it yours', text: 'Filling out your profile helps friends recognize you. Add your name here!' },
        { target: 'profile-address', title: 'Helpful details', text: 'Optional details like your city and address are only shared with the people you choose.' },
        { target: '', title: "You're all set!", text: 'That is the end of the tour. Enjoy Bubble!' },
      ],
    });
  }

  if (previewSteps) {
    const tour: Tour = { id: 'preview', title: previewTitle || 'Preview', description: null, steps: previewSteps };
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
            <Eye size={14} /> Previewing — this is exactly what visitors will see. Click outside the highlighted area (or the X) to come back.
          </p>
          <button
            onClick={() => setPreviewSteps(null)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-semibold flex-shrink-0"
          >
            Stop preview
          </button>
        </div>
        <PlayerHost tour={tour} onDone={() => setPreviewSteps(null)} />
      </div>
    );
  }

  if (editing) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button onClick={() => setEditing(null)} className="text-[13px] text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors flex items-center gap-1">
            <X size={14} /> Discard
          </button>
          <div className="flex items-center gap-2">
            <button
              onClick={() => runPreview(editing.steps, editing.title)}
              disabled={editing.steps.length === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 text-[12px] font-medium disabled:opacity-40 flex items-center gap-1.5 transition-all"
            >
              <Eye size={13} /> Preview
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-white text-[12px] font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-all shadow-lg shadow-sky-500/20"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
            </button>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] p-4">
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">Demo name</label>
            <input
              value={editing.title}
              onChange={(e) => setEditing({ ...editing, title: e.target.value })}
              placeholder="e.g. Getting started with Bubble"
              className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white text-[14px] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-[12px] font-medium text-slate-500 dark:text-slate-400">Short description (optional)</label>
            <input
              value={editing.description}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
              placeholder="Shown next to the demo in this list"
              className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white text-[13px] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
            />
          </div>
          <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer select-none">
            <span className="text-[13px] text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Rocket size={14} className="text-sky-500" />
              Show automatically to brand-new accounts (each person sees it once)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={editing.show_to_new_accounts}
              onClick={() => setEditing({ ...editing, show_to_new_accounts: !editing.show_to_new_accounts })}
              className={`relative w-10 h-6 rounded-full transition-colors flex-shrink-0 ${editing.show_to_new_accounts ? 'bg-sky-500' : 'bg-slate-300 dark:bg-white/[0.15]'}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${editing.show_to_new_accounts ? 'left-[18px]' : 'left-0.5'}`} />
            </button>
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
            <span className="text-[13px] text-slate-700 dark:text-slate-200 flex items-center gap-2">
              <Check size={14} className="text-emerald-500" />
              Active (people can see this demo)
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={editing.is_active}
              onClick={() => setEditing({ ...editing, is_active: !editing.is_active })}
              className={`relative w-10 h-6 rounded-full transition-colors flex-shrink-0 ${editing.is_active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/[0.15]'}`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${editing.is_active ? 'left-[18px]' : 'left-0.5'}`} />
            </button>
          </label>
        </div>

        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold text-slate-900 dark:text-white">Steps</p>
          <button
            onClick={addStep}
            className="px-3 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 text-[12px] font-semibold flex items-center gap-1 transition-all"
          >
            <Plus size={13} /> Add step
          </button>
        </div>

        <div ref={listRef} className="space-y-3">
          {editing.steps.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] p-6 text-center">
              <p className="text-slate-500 dark:text-slate-400 text-[13px] mb-3">No steps yet. Add your first step, or start from a ready-made demo.</p>
              <button
                onClick={createStarter}
                className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[12px] font-semibold inline-flex items-center gap-2"
              >
                <Wand2 size={13} /> Start from "Welcome to Bubble"
              </button>
            </div>
          )}
          {editing.steps.map((step, idx) => (
            <div key={idx} className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 dark:bg-white/[0.03]">
                <button
                  onClick={() => setOpenTargets((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="flex items-center gap-2 text-[12px] font-semibold text-slate-700 dark:text-slate-200"
                >
                  Step {idx + 1}
                  {openTargets[idx] ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
                <div className="flex items-center gap-1">
                  <button onClick={() => moveStep(idx, -1)} disabled={idx === 0} className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30" aria-label="Move up"><ChevronUp size={14} /></button>
                  <button onClick={() => moveStep(idx, 1)} disabled={idx === editing.steps.length - 1} className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white disabled:opacity-30" aria-label="Move down"><ChevronDown size={14} /></button>
                  <button onClick={() => removeStep(idx)} className="p-1 rounded text-red-400 hover:text-red-500" aria-label="Remove step"><Trash2 size={13} /></button>
                </div>
              </div>
              {openTargets[idx] !== false && (
                <div className="p-4 space-y-3">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Where should the arrow point?</label>
                    <select
                      value={step.target}
                      onChange={(e) => updateStep(idx, { target: e.target.value })}
                      className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-xl px-3 py-2.5 text-slate-900 dark:text-white text-[13px] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    >
                      {TOUR_TARGETS.map((t) => (
                        <option key={t.id || 'none'} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">Heading (optional)</label>
                    <input
                      value={step.title ?? ''}
                      onChange={(e) => updateStep(idx, { title: e.target.value })}
                      placeholder="e.g. Your settings"
                      className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-xl px-3 py-2 text-slate-900 dark:text-white text-[13px] focus:outline-none focus:ring-2 focus:ring-sky-500/20"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">What should the tooltip say? (required)</label>
                    <textarea
                      value={step.text}
                      onChange={(e) => updateStep(idx, { text: e.target.value })}
                      rows={2}
                      maxLength={400}
                      placeholder="e.g. This is where all of your personalization is"
                      className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] focus:border-sky-500/60 rounded-xl px-3 py-2 text-slate-900 dark:text-white text-[13px] focus:outline-none focus:ring-2 focus:ring-sky-500/20 resize-none"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-5">
      <div className="flex items-center gap-2">
        <GitBranch size={16} className="text-sky-500" />
        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">Demo builder</h3>
      </div>
      <p className="text-[13px] text-slate-500 dark:text-slate-400 leading-relaxed">
        Create guided demos that point at real parts of Bubble with your own words. Turn one on for brand-new accounts, or let people play them from the sparkle button on the chat list.
      </p>

      {loadError && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-[12px]">{loadError}</div>
      )}

      {loading ? (
        <div className="flex justify-center py-8"><Loader2 size={22} className="animate-spin text-slate-400" /></div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setEditing(emptyTour())}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-[13px] font-semibold flex items-center gap-1.5 shadow-lg shadow-sky-500/20 transition-all"
            >
              <Plus size={14} /> New demo
            </button>
            <button
              onClick={createStarter}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-700 dark:text-slate-200 text-[13px] font-medium flex items-center gap-1.5 transition-all"
            >
              <Wand2 size={14} /> Start from "Welcome to Bubble"
            </button>
          </div>

          {tours.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-white/[0.12] p-6 text-center">
              <p className="text-slate-500 dark:text-slate-400 text-[13px]">No demos yet. Create your first one above.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {tours.map((tour) => {
                const flags = extra[tour.id] ?? { show_to_new_accounts: false, is_active: true };
                return (
                  <li key={tour.id} className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">{tour.title}</p>
                        {tour.description && <p className="text-[12px] text-slate-500 dark:text-slate-400 truncate">{tour.description}</p>}
                        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                          {tour.steps.length} step{tour.steps.length === 1 ? '' : 's'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button
                          onClick={() => runPreview(tour.steps, tour.title)}
                          disabled={tour.steps.length === 0}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 text-[11px] font-medium flex items-center gap-1 disabled:opacity-40 transition-all"
                          title="Preview this demo"
                        >
                          <Eye size={12} /> Preview
                        </button>
                        <button
                          onClick={() => {
                            setEditing({
                              id: tour.id,
                              title: tour.title,
                              description: tour.description ?? '',
                              show_to_new_accounts: flags.show_to_new_accounts,
                              is_active: flags.is_active,
                              steps: tour.steps,
                            });
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-600 dark:text-sky-400 text-[11px] font-medium transition-all"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => remove(tour.id)}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 hover:text-red-500 transition-all"
                          aria-label="Delete demo"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 pt-1 border-t border-slate-100 dark:border-white/[0.05]">
                      <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={flags.show_to_new_accounts}
                          onClick={() => toggleFlag(tour.id, 'show_to_new_accounts', !flags.show_to_new_accounts)}
                          className={`relative w-9 h-5 rounded-full transition-colors ${flags.show_to_new_accounts ? 'bg-sky-500' : 'bg-slate-300 dark:bg-white/[0.15]'}`}
                        >
                          <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${flags.show_to_new_accounts ? 'left-[18px]' : 'left-0.5'}`} />
                        </button>
                        New accounts
                      </label>
                      <label className="flex items-center gap-2 text-[12px] text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={flags.is_active}
                          onClick={() => toggleFlag(tour.id, 'is_active', !flags.is_active)}
                          className={`relative w-9 h-5 rounded-full transition-colors ${flags.is_active ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-white/[0.15]'}`}
                        >
                          <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${flags.is_active ? 'left-[18px]' : 'left-0.5'}`} />
                        </button>
                        Active
                      </label>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function PlayerHost({ tour, onDone }: { tour: Tour; onDone: () => void }) {
  return <TourPlayer tour={tour} onClose={onDone} onComplete={onDone} />;
}
