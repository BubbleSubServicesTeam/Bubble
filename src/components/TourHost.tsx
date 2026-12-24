import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Play, Sparkles, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import TourPlayer, { type Tour } from './TourPlayer';
import { RUN_TOUR_EVENT, hasAutoPlayedTour, markTourAutoPlayed } from '../lib/tourAutoPlay';

type TourRow = {
  id: string;
  title: string;
  description: string | null;
  steps: unknown;
  show_to_new_accounts: boolean;
  is_active: boolean;
};

function normalizeSteps(raw: unknown): Tour['steps'] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((s) => s && typeof s === 'object' && typeof (s as any).text === 'string')
    .map((s) => ({
      target: typeof (s as any).target === 'string' ? (s as any).target : '',
      title: typeof (s as any).title === 'string' ? (s as any).title : undefined,
      text: (s as any).text,
    }));
}

export default function TourHost() {
  const { user, profile } = useAuth();
  const [tour, setTour] = useState<Tour | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [rows, setRows] = useState<TourRow[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);

  // Auto-play: once per device, the first time the chat list loads with a tour
  // marked for new accounts. Admins building demos do not get interrupted.
  useEffect(() => {
    if (!user || !profile || profile.is_admin) return;
    if (hasAutoPlayedTour()) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('app_tours')
        .select('id, title, description, steps, show_to_new_accounts, is_active')
        .eq('is_active', true)
        .eq('show_to_new_accounts', true)
        .order('created_at', { ascending: true })
        .limit(1);
      if (cancelled || !data || data.length === 0) { markTourAutoPlayed(); return; }
      const row = data[0] as TourRow;
      markTourAutoPlayed();
      const steps = normalizeSteps(row.steps);
      if (steps.length === 0) return;
      setTour({ id: row.id, title: row.title, description: row.description, steps });
    })();
    return () => { cancelled = true; };
  }, [user, profile]);

  // Sparkle button on the chat list opens the picker; player events replay a tour.
  useEffect(() => {
    const openPicker = () => setPickerOpen(true);
    const runTour = (e: Event) => {
      const id = (e as CustomEvent).detail?.tourId;
      if (!id) return;
      (async () => {
        const { data } = await supabase
          .from('app_tours')
          .select('id, title, description, steps, is_active')
          .eq('id', id)
          .maybeSingle();
        const row = data as TourRow | null;
        if (!row || !row.is_active) return;
        const steps = normalizeSteps(row.steps);
        if (steps.length === 0) return;
        setTour({ id: row.id, title: row.title, description: row.description, steps });
      })();
    };
    window.addEventListener('bubble-open-tour-picker', openPicker);
    window.addEventListener(RUN_TOUR_EVENT, runTour);
    return () => {
      window.removeEventListener('bubble-open-tour-picker', openPicker);
      window.removeEventListener(RUN_TOUR_EVENT, runTour);
    };
  }, []);

  async function openPicker() {
    setPickerOpen(true);
    setLoadingRows(true);
    const { data } = await supabase
      .from('app_tours')
      .select('id, title, description, steps, show_to_new_accounts, is_active')
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    setRows((data ?? []) as TourRow[]);
    setLoadingRows(false);
  }

  const playable = rows.filter((r) => normalizeSteps(r.steps).length > 0);

  return createPortal(
    <>
      {pickerOpen && (
        <div
          className="fixed inset-0 z-[39000] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-6"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full sm:max-w-sm bg-white dark:bg-[#0d1420] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-5 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-sky-500/10 flex items-center justify-center">
                  <Sparkles size={16} className="text-sky-500" />
                </div>
                <div>
                  <h2 className="text-slate-900 dark:text-white font-semibold text-[15px] leading-tight">Demos</h2>
                  <p className="text-slate-500 dark:text-slate-400 text-[12px]">Take a quick guided tour</p>
                </div>
              </div>
              <button
                onClick={() => setPickerOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="px-5 pb-5 space-y-2 max-h-[50vh] overflow-y-auto">
              {loadingRows ? (
                <div className="flex justify-center py-6"><Loader2 size={20} className="animate-spin text-slate-400" /></div>
              ) : playable.length === 0 ? (
                <p className="text-slate-500 dark:text-slate-400 text-[13px] text-center py-6">
                  No demos are available right now. Check back soon!
                </p>
              ) : (
                playable.map((row) => (
                  <button
                    key={row.id}
                    onClick={() => {
                      setPickerOpen(false);
                      setTour({ id: row.id, title: row.title, description: row.description, steps: normalizeSteps(row.steps) });
                    }}
                    className="w-full flex items-center justify-between px-4 py-3.5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] hover:border-sky-400 dark:hover:border-sky-500/50 transition-all text-left gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-slate-900 dark:text-white font-medium text-[14px] truncate">{row.title}</p>
                      {row.description && (
                        <p className="text-slate-500 dark:text-slate-400 text-[12px] truncate">{row.description}</p>
                      )}
                    </div>
                    <Play size={15} className="text-sky-500 flex-shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
      {tour && (
        <TourPlayer
          key={tour.id + tour.steps.length}
          tour={tour}
          onClose={() => setTour(null)}
        />
      )}
    </>,
    document.body
  );
}
