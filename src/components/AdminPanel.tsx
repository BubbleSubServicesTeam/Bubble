import { useEffect, useMemo, useState } from 'react';
import {
  Ban, Bug, CheckCircle2, ChevronDown, ChevronUp, ExternalLink, Flag, HelpCircle, Inbox,
  Loader2, Mail, MessageCircleHeart, Search, Shield, Sparkles, Trash2, Users, Wrench,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

type AdminUser = {
  user_id: string;
  email: string | null;
  display_name: string | null;
  is_admin: boolean;
  is_suspended: boolean;
  suspended_at: string | null;
  created_at: string;
};

type MaintenanceState = { enabled: boolean; message: string };

type FeedbackRow = {
  id: string;
  kind: string;
  message: string;
  screenshot_url: string | null;
  status: string;
  created_at: string;
  sender_user_id: string;
  sender_name: string | null;
  sender_email: string | null;
  sender_joined_at: string | null;
};

type KindCounts = Record<string, number>;

const GENERIC_ERROR = 'That action could not be completed. Please try again.';

const KIND_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  suggestion: { label: 'Suggestions', icon: <Sparkles size={13} />, color: 'text-sky-500' },
  bug: { label: 'Bugs', icon: <Bug size={13} />, color: 'text-red-500' },
  question: { label: 'Questions', icon: <HelpCircle size={13} />, color: 'text-amber-500' },
  praise: { label: 'Praise', icon: <MessageCircleHeart size={13} />, color: 'text-emerald-500' },
  other: { label: 'Other', icon: <Inbox size={13} />, color: 'text-slate-400' },
};

const STATUS_META: Record<string, { label: string; cls: string }> = {
  new: { label: 'New', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400' },
  in_review: { label: 'In review', cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400' },
  done: { label: 'Done', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' },
};

function isAdminUserArray(value: unknown): value is AdminUser[] {
  return Array.isArray(value) && value.every((row) => row && typeof row === 'object' && 'user_id' in row);
}

function isFeedbackArray(value: unknown): value is FeedbackRow[] {
  return Array.isArray(value) && value.every((row) => row && typeof row === 'object' && 'id' in row && 'kind' in row);
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export default function AdminPanel({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [maintenance, setMaintenance] = useState<MaintenanceState | null>(null);
  const [maintenanceDraft, setMaintenanceDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Feedback state
  const [feedback, setFeedback] = useState<FeedbackRow[]>([]);
  const [loadingFeedback, setLoadingFeedback] = useState(true);
  const [openKind, setOpenKind] = useState<string | null>(null);
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);

  // People list state
  const [peopleSearch, setPeopleSearch] = useState('');
  const [peopleSort, setPeopleSort] = useState<'alpha' | 'newest' | 'oldest'>('alpha');
  const [joinFilter, setJoinFilter] = useState<'all' | 'today' | 'week' | 'month' | 'older'>('all');

  async function loadUsers() {
    setLoadingUsers(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_users');
    if (rpcError || !isAdminUserArray(data)) {
      if (rpcError) console.error('admin_list_users failed', rpcError);
      setError(GENERIC_ERROR);
      setUsers([]);
    } else {
      setUsers(data);
    }
    setLoadingUsers(false);
  }

  async function loadFeedback() {
    setLoadingFeedback(true);
    const { data, error: rpcError } = await supabase.rpc('admin_list_feedback');
    if (rpcError) {
      console.error('admin_list_feedback failed', rpcError);
      setFeedback([]);
    } else if (isFeedbackArray(data)) {
      setFeedback(data);
    } else {
      setFeedback([]);
    }
    setLoadingFeedback(false);
  }

  async function loadMaintenance() {
    const { data, error: queryError } = await supabase
      .from('maintenance_settings')
      .select('enabled, message')
      .eq('id', 1)
      .maybeSingle();
    if (queryError || !data) {
      if (queryError) console.error('maintenance load failed', queryError);
      setError(GENERIC_ERROR);
      return;
    }
    setMaintenance({ enabled: Boolean(data.enabled), message: String(data.message ?? '') });
    setMaintenanceDraft(String(data.message ?? ''));
  }

  useEffect(() => {
    setError(null);
    loadUsers();
    loadFeedback();
    loadMaintenance();
  }, []);

  async function updateFeedbackStatus(id: string, status: string) {
    setBusyFeedbackId(id);
    const { error: rpcError } = await supabase.rpc('admin_update_feedback_status', { p_id: id, p_status: status });
    setBusyFeedbackId(null);
    if (rpcError) {
      console.error('admin_update_feedback_status failed', rpcError);
      setError(GENERIC_ERROR);
      return;
    }
    setFeedback((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)));
  }

  async function runUserAction(userId: string, action: () => Promise<{ error: unknown }>) {
    setBusyId(userId);
    setError(null);
    const { error: actionError } = await action();
    setBusyId(null);
    if (actionError) {
      console.error('admin action failed', actionError);
      setError(GENERIC_ERROR);
      return;
    }
    await loadUsers();
  }

  function toggleSuspended(target: AdminUser) {
    return runUserAction(target.user_id, () =>
      supabase.rpc('admin_set_suspended', { p_user_id: target.user_id, p_suspended: !target.is_suspended }),
    );
  }

  async function deleteUser(target: AdminUser) {
    setConfirmDeleteId(null);
    await runUserAction(target.user_id, () => supabase.rpc('admin_delete_user', { p_user_id: target.user_id }));
  }

  async function setMaintenanceMode(enabled: boolean) {
    setError(null);
    const { error: rpcError } = await supabase.rpc('admin_set_maintenance', {
      p_enabled: enabled,
      p_message: maintenanceDraft,
    });
    if (rpcError) {
      console.error('admin_set_maintenance failed', rpcError);
      setError(GENERIC_ERROR);
      return;
    }
    await loadMaintenance();
  }

  // Feedback counts per kind
  const kindCounts: KindCounts = useMemo(() => {
    const counts: KindCounts = {};
    Object.keys(KIND_META).forEach((k) => { counts[k] = 0; });
    feedback.forEach((f) => { counts[f.kind] = (counts[f.kind] ?? 0) + 1; });
    return counts;
  }, [feedback]);

  // People list filtering + sorting
  const filteredUsers = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    let list = users;
    if (q) {
      list = list.filter(
        (u) =>
          (u.display_name ?? '').toLowerCase().includes(q) ||
          (u.email ?? '').toLowerCase().includes(q),
      );
    }
    if (joinFilter !== 'all') {
      const now = new Date();
      list = list.filter((u) => {
        const d = new Date(u.created_at);
        if (isNaN(d.getTime())) return false;
        const days = (now.getTime() - d.getTime()) / 86_400_000;
        if (joinFilter === 'today') return days < 1;
        if (joinFilter === 'week') return days < 7;
        if (joinFilter === 'month') return days < 31;
        return days >= 31; // older
      });
    }
    const sorted = [...list];
    if (peopleSort === 'alpha') {
      sorted.sort((a, b) =>
        (a.display_name ?? a.email ?? '').localeCompare(b.display_name ?? b.email ?? '', undefined, { sensitivity: 'base' }),
      );
    } else if (peopleSort === 'newest') {
      sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    } else {
      sorted.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    }
    return sorted;
  }, [users, peopleSearch, peopleSort, joinFilter]);

  const openList = openKind ? feedback.filter((f) => f.kind === openKind) : [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-2">
        <Shield size={16} className="text-sky-500" />
        <h3 className="text-[15px] font-semibold text-slate-900 dark:text-white">Admin panel</h3>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-[12px]">
          {error}
        </div>
      )}

      {/* ===================== Feedback ===================== */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[13px] font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Flag size={13} className="text-sky-500" /> Feedback
          </p>
          <span className="text-[11px] text-slate-500">{feedback.length} total</span>
        </div>

        {loadingFeedback ? (
          <div className="flex justify-center py-6"><Loader2 size={18} className="animate-spin text-slate-400" /></div>
        ) : (
          <>
            {/* Kind chips with counts */}
            <div className="flex flex-wrap gap-2">
              {Object.entries(KIND_META).map(([kind, meta]) => (
                <button
                  key={kind}
                  onClick={() => setOpenKind(openKind === kind ? null : kind)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[12px] font-medium transition-all border ${
                    openKind === kind
                      ? 'bg-sky-500/10 border-sky-400 text-slate-900 dark:text-white'
                      : 'bg-slate-50 dark:bg-white/[0.03] border-slate-200 dark:border-white/[0.06] text-slate-600 dark:text-slate-300 hover:border-sky-300'
                  }`}
                >
                  <span className={meta.color}>{meta.icon}</span>
                  {meta.label}
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-slate-200 dark:bg-white/[0.08] text-[10px] font-bold flex items-center justify-center">
                    {kindCounts[kind] ?? 0}
                  </span>
                </button>
              ))}
            </div>

            {/* Selected kind list, oldest → newest */}
            {openKind && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {KIND_META[openKind]?.label} — oldest first
                  </p>
                  <button onClick={() => setOpenKind(null)} className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                    Close
                  </button>
                </div>
                {openList.length === 0 ? (
                  <p className="text-[12px] text-slate-500">No feedback of this type yet.</p>
                ) : (
                  openList.map((f) => (
                    <div key={f.id} className="rounded-xl border border-slate-200 dark:border-white/[0.08] p-3 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                            {f.sender_name || 'Unknown'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Joined {formatDate(f.sender_joined_at)}
                          </p>
                          {f.sender_email ? (
                            <a
                              href={`mailto:${f.sender_email}`}
                              className="text-[11px] text-sky-500 hover:text-sky-400 hover:underline break-all"
                            >
                              {f.sender_email}
                            </a>
                          ) : (
                            <p className="text-[11px] text-slate-400">No email on file</p>
                          )}
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0">
                          {/* Status control */}
                          <select
                            value={f.status}
                            disabled={busyFeedbackId === f.id}
                            onChange={(e) => updateFeedbackStatus(f.id, e.target.value)}
                            className={`px-2 py-1 rounded-lg text-[11px] font-medium border-0 focus:outline-none focus:ring-2 focus:ring-sky-500/40 cursor-pointer ${STATUS_META[f.status]?.cls ?? 'bg-slate-100 text-slate-600'}`}
                          >
                            <option value="new">New</option>
                            <option value="in_review">In review</option>
                            <option value="done">Done</option>
                          </select>
                        </div>
                      </div>
                      <p className="text-[13px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                        {f.message}
                      </p>
                      {f.screenshot_url && (
                        <a href={f.screenshot_url} target="_blank" rel="noreferrer" className="block">
                          <img
                            src={f.screenshot_url}
                            alt="Feedback screenshot"
                            className="max-h-40 rounded-lg border border-slate-200 dark:border-white/[0.08] object-cover hover:opacity-90 transition-opacity"
                          />
                        </a>
                      )}
                      <p className="text-[10px] text-slate-400">{formatDate(f.created_at)}</p>
                    </div>
                  ))
                )}
              </div>
            )}

            {!openKind && feedback.length === 0 && (
              <p className="text-[12px] text-slate-500">No feedback yet. When people send some from the flag button, it shows up here.</p>
            )}
          </>
        )}
      </section>

      {/* ===================== Maintenance ===================== */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02] p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Wrench size={13} /> Maintenance mode
            </p>
            <p className="text-[12px] text-slate-500 dark:text-slate-400">
              Everyone except admins sees the maintenance message instead of Bubble.
            </p>
          </div>
          <button
            onClick={() => setMaintenanceMode(!maintenance?.enabled)}
            disabled={!maintenance}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all disabled:opacity-50 ${
              maintenance?.enabled
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-slate-100 dark:bg-white/[0.06] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/[0.1]'
            }`}
          >
            {maintenance?.enabled ? 'Turn off' : 'Turn on'}
          </button>
        </div>
        <textarea
          value={maintenanceDraft}
          onChange={(e) => setMaintenanceDraft(e.target.value)}
          rows={2}
          maxLength={300}
          className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-[13px] text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500/40"
        />
        <button
          onClick={() => setMaintenanceMode(maintenance?.enabled ?? false)}
          disabled={!maintenance}
          className="text-[12px] font-medium text-sky-600 dark:text-sky-400 hover:underline disabled:opacity-50"
        >
          Save message
        </button>
      </section>

      {/* ===================== People ===================== */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Users size={14} className="text-slate-500" />
          <h4 className="text-[13px] font-semibold text-slate-900 dark:text-white">People</h4>
          <span className="text-[11px] text-slate-500">{filteredUsers.length}{filteredUsers.length !== users.length ? ` of ${users.length}` : ''}</span>
        </div>

        {/* Search + sort + filter */}
        <div className="space-y-2">
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={peopleSearch}
              onChange={(e) => setPeopleSearch(e.target.value)}
              placeholder="Search people by name or email"
              className="w-full bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.05] rounded-xl pl-8 pr-3 py-2 text-[13px] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={peopleSort}
              onChange={(e) => setPeopleSort(e.target.value as typeof peopleSort)}
              className="bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.05] rounded-lg px-2.5 py-1.5 text-[12px] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
              aria-label="Sort people"
            >
              <option value="alpha">A → Z</option>
              <option value="newest">Newest joined first</option>
              <option value="oldest">Oldest joined first</option>
            </select>
            <select
              value={joinFilter}
              onChange={(e) => setJoinFilter(e.target.value as typeof joinFilter)}
              className="bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.05] rounded-lg px-2.5 py-1.5 text-[12px] text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500/40"
              aria-label="Filter by join date"
            >
              <option value="all">Any join date</option>
              <option value="today">Joined today</option>
              <option value="week">Joined this week</option>
              <option value="month">Joined this month</option>
              <option value="older">Joined a month+ ago</option>
            </select>
          </div>
        </div>

        {loadingUsers ? (
          <p className="text-[12px] text-slate-500">Loading people...</p>
        ) : filteredUsers.length === 0 ? (
          <p className="text-[12px] text-slate-500">No people match your search or filter.</p>
        ) : (
          <ul className="space-y-2">
            {filteredUsers.map((u) => {
              const isSelf = u.user_id === currentUserId;
              const protectedAccount = u.is_admin || isSelf;
              return (
                <li
                  key={u.user_id}
                  className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-white/[0.02]"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-slate-900 dark:text-white truncate">
                      {u.display_name || 'No name'}
                      {u.is_admin && <span className="ml-2 text-[10px] text-sky-600 dark:text-sky-400">Admin</span>}
                      {u.is_suspended && <span className="ml-2 text-[10px] text-amber-600 dark:text-amber-400">Suspended</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">{u.email ?? 'No email on file'}</p>
                    <p className="text-[10px] text-slate-400 dark:text-slate-500">Joined {formatDate(u.created_at)}</p>
                  </div>

                  {!protectedAccount && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => toggleSuspended(u)}
                        disabled={busyId === u.user_id}
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50"
                        aria-label={u.is_suspended ? 'Unsuspend account' : 'Suspend account'}
                        title={u.is_suspended ? 'Unsuspend' : 'Suspend'}
                      >
                        {u.is_suspended ? <CheckCircle2 size={15} /> : <Ban size={15} />}
                      </button>
                      {confirmDeleteId === u.user_id ? (
                        <button
                          onClick={() => deleteUser(u)}
                          disabled={busyId === u.user_id}
                          className="px-2.5 py-1 rounded-lg bg-red-500 text-white text-[11px] font-medium hover:bg-red-600 disabled:opacity-50"
                        >
                          Confirm delete
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteId(u.user_id)}
                          disabled={busyId === u.user_id}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                          aria-label="Delete account"
                          title="Delete"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
