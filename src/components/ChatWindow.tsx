import { useState, useEffect, useRef, useCallback } from 'react';
import KeyboardPassword from './KeyboardPassword';
import { useMessageKeyboard, useBubbleKeyboardHeight } from '../lib/messageKeyboard';
import TextEffectText from './TextEffectText';
import { applyTextEffectSpan, remapTextEffectSpans, type TextEffect, type TextEffectSpan, type TextRange } from '../lib/textEffects';
import { supabase, Conversation, Profile, Message, MessagePin, smartName, effectiveStatus, SENDER_PROFILE_COLUMNS } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useCall } from '../lib/calls';
import { getBrowserTranslationLang, translateBatchFull } from '../lib/translate';
import { uploadMedia } from '../lib/mediaUpload';
import { GifMedia, isVideoUrl } from './GifStudio';
import Avatar from './Avatar';
import ProfileModal from './ProfileModal';
import { Bell, Languages, Pin, NotebookPen, Pencil } from 'lucide-react';
import GifPicker from './GifPicker';
import GroupInfoModal from './GroupInfoModal';
import AttachMenu from './AttachMenu';
import { ROUTES, absoluteUrl } from '../lib/routes';
import PollCreator, { PollData } from './PollCreator';
import FormCreator, { FormData as FormCreatorData } from './FormCreator';
import IframeModal from './IframeModal';
import CodePreviewModal from './CodePreviewModal';
import SelfieModal from './SelfieModal';
import SendMoneyModal from './SendMoneyModal';
import VoiceRecorder from './VoiceRecorder';
import PollMessage from './PollMessage';
import FormMessage from './FormMessage';
import ConversationSummaryModal from './ConversationSummaryModal';
import {
  Send, Smile, Mic, Phone, Video,
  X, Edit2, Trash2, Reply, Play, Pause,
  ChevronDown, Check, Users, User, ArrowLeft,
  MoreVertical, Trash, LogOut, Ban, Camera,
  Paperclip, Copy, Download, FileText,
  DollarSign, Link, BarChart2, ExternalLink, Eye,
  Code2, Link2, MessageCircle, Sparkles, Maximize2, Minimize2, BookOpen, ScanText,
  Bookmark, BookmarkCheck, FolderOpen, Palette, Star, StarOff
} from 'lucide-react';
import { useNotifications } from '../lib/notifications';
import { useAppLang } from '../lib/i18n';
import BubbleLoader from './BubbleLoader';
import FilesViewer from './FilesViewer';
import NotificationSettings from './NotificationSettings';
import WallpaperPicker from './WallpaperPicker';
import { getWallpaperCss } from '../lib/wallpapers';
import { LocationMap, LocationPicker } from './LocationMap';
import { detectContactInfo, hasNewInfo } from '../lib/contactAutofill';
import { fetchContactDetails, saveContactDetails, CONTACT_DETAIL_FIELDS, type ContactDetails } from '../lib/contactDetails';
import { fetchImportMeta, fetchImportState, type ImportMeta, type ImportState } from '../lib/whatsappImport';
import DocCollab, { type ChatDoc } from './DocCollab';
import DocCreator from './DocCreator';
import { bubbleToast } from './BubblePopups';

type Props = {
  conversation: Conversation;
  onOpenGifStudio: () => void;
  onBack?: () => void;
  onLeave?: (convId: string) => void;
  onTrash?: (convId: string) => void;
  onMembersChanged?: () => void;
};

const TYPING_IDLE_MS = 1000;
const TYPING_REFRESH_MS = 1500;
const TYPING_STALE_MS = 3000;

const EMOJI_LIST = [
  '❤️','👍','👎','🔥','💧','🙏','🧻','✔','❌','🤣',
  '😭','🙄','😬','🤫','🤔','👿','😈','😂','☠','😮',
  '😩','🤧','🤮','😢','🌐','🗑','⌚','🚫','⚠️','🎉'
];

type LensRect = { left: number; top: number; right: number; bottom: number };
type LensEdge = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
type LensDrag = { edge: LensEdge; startX: number; startY: number; startRect: LensRect; latest: LensRect };
type LensHit = { id: string; text: string; mine: boolean };

const LENS_HANDLES: { edge: Exclude<LensEdge, 'move'>; pos: string; cursor: string }[] = [
  { edge: 'nw', pos: 'left-0 top-0 -translate-x-1/2 -translate-y-1/2', cursor: 'nwse-resize' },
  { edge: 'n', pos: 'left-1/2 top-0 -translate-x-1/2 -translate-y-1/2', cursor: 'ns-resize' },
  { edge: 'ne', pos: 'right-0 top-0 translate-x-1/2 -translate-y-1/2', cursor: 'nesw-resize' },
  { edge: 'e', pos: 'right-0 top-1/2 translate-x-1/2 -translate-y-1/2', cursor: 'ew-resize' },
  { edge: 'se', pos: 'right-0 bottom-0 translate-x-1/2 translate-y-1/2', cursor: 'nwse-resize' },
  { edge: 's', pos: 'left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2', cursor: 'ns-resize' },
  { edge: 'sw', pos: 'left-0 bottom-0 -translate-x-1/2 translate-y-1/2', cursor: 'nesw-resize' },
  { edge: 'w', pos: 'left-0 top-1/2 -translate-x-1/2 -translate-y-1/2', cursor: 'ew-resize' },
];

function moveLensRect(drag: LensDrag, dx: number, dy: number, width: number, height: number): LensRect {
  const s = drag.startRect;
  const clampX = (v: number) => Math.min(Math.max(v, 0), width);
  const clampY = (v: number) => Math.min(Math.max(v, 0), height);
  if (drag.edge === 'move') {
    const w = s.right - s.left;
    const h = s.bottom - s.top;
    const left = Math.min(Math.max(s.left + dx, 0), Math.max(width - w, 0));
    const top = Math.min(Math.max(s.top + dy, 0), Math.max(height - h, 0));
    return { left, top, right: left + w, bottom: top + h };
  }
  let { left, top, right, bottom } = s;
  if (drag.edge.includes('w')) left = clampX(s.left + dx);
  if (drag.edge.includes('e')) right = clampX(s.right + dx);
  if (drag.edge.includes('n')) top = clampY(s.top + dy);
  if (drag.edge.includes('s')) bottom = clampY(s.bottom + dy);
  return {
    left: Math.min(left, right),
    top: Math.min(top, bottom),
    right: Math.max(left, right),
    bottom: Math.max(top, bottom),
  };
}

export default function ChatWindow({ conversation, onOpenGifStudio, onBack, onLeave, onTrash, onMembersChanged }: Props) {
  const { user, profile } = useAuth();
  const { startCall } = useCall();
  const { sendNotification } = useNotifications();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showProfile, setShowProfile] = useState<Profile | null>(null);
  const [nudged, setNudged] = useState(false);
  const { t } = useAppLang();
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [replyExcerpt, setReplyExcerpt] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showEmojiFor, setShowEmojiFor] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const dictationActiveRef = useRef(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkError, setLinkError] = useState('');

  async function copyChatLink() {
    if (!conversation.is_group) return;
    setLinkError('');
    const { data, error } = await supabase.rpc('create_conversation_invite', { p_conversation_id: conversation.id });
    if (error || typeof data !== 'string') {
      setLinkError('Could not create an invite link. Try again.');
      return;
    }
    await navigator.clipboard.writeText(absoluteUrl(ROUTES.join(data)));
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  }
  const [showEditInfo, setShowEditInfo] = useState(false);
  const [editName, setEditName] = useState(conversation.name ?? '');
  const [editAvatarUrl, setEditAvatarUrl] = useState(conversation.avatar_url ?? '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [touchMsgId, setTouchMsgId] = useState<string | null>(null);
  const touchStartedAtRef = useRef(0);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [showFormCreator, setShowFormCreator] = useState(false);
  const [showIframeModal, setShowIframeModal] = useState(false);
  const [showDocCreator, setShowDocCreator] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);
  const [showSendMoney, setShowSendMoney] = useState(false);
  const [showVoiceRecorder, setShowVoiceRecorder] = useState(false);
  const [showCodePreview, setShowCodePreview] = useState(false);
  const [undoDelete, setUndoDelete] = useState<{ msg: Message; index: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [undoEdit, setUndoEdit] = useState<{ messageId: string; previousContent: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [typingUsers, setTypingUsers] = useState<Profile[]>([]);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingBroadcastAtRef = useRef(0);
  const draftSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pastedCode, setPastedCode] = useState('');
  const [pastedLang, setPastedLang] = useState('');
  const [codeViewModes, setCodeViewModes] = useState<Record<string, 'preview' | 'raw'>>({});
  const [fullscreenCode, setFullscreenCode] = useState<{ code: string; language: string; note: string | null } | null>(null);
  const [myPayPalEmail, setMyPayPalEmail] = useState<string | null>(null);
  const [recipientPayPalEmail, setRecipientPayPalEmail] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [lastReadAt, setLastReadAt] = useState<string | null>(null);
  const [lastReadLoaded, setLastReadLoaded] = useState(false);
  const [savedMsgIds, setSavedMsgIds] = useState<Set<string>>(new Set());
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [showFilesViewer, setShowFilesViewer] = useState(false);
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const [showWallpaperPicker, setShowWallpaperPicker] = useState(false);
  const [showChatViewSettings, setShowChatViewSettings] = useState(false);
  const [openPosition, setOpenPosition] = useState<'last_read' | 'bottom'>('last_read');
  const [openPositionLoaded, setOpenPositionLoaded] = useState(false);
  const [wallpaper, setWallpaper] = useState(() => {
    try { return localStorage.getItem(`bubble-wallpaper-${conversation.id}`) ?? 'none'; } catch { return 'none'; }
  });
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [importMetaMap, setImportMetaMap] = useState<Map<string, ImportMeta>>(new Map());
  const [importState, setImportState] = useState<ImportState | null>(null);
  const [autofillSuggestion, setAutofillSuggestion] = useState<{
    senderId: string;
    senderName: string;
    info: Record<string, string | null>;
  } | null>(null);
  const [activeDoc, setActiveDoc] = useState<ChatDoc | null>(null);
  const [pins, setPins] = useState<MessagePin[]>([]);
  const [pinPrompt, setPinPrompt] = useState<Message | null>(null);
  const [pinOrderPrompt, setPinOrderPrompt] = useState<{ msg: Message; scope: 'self' | 'everyone' } | null>(null);
  // Undo stack for pins/reactions: each entry restores prior state when Ctrl+Z fires.
  const undoStackRef = useRef<{ label: string; run: () => Promise<void> | void }[]>([]);

  // Reply selection box
  const [lensActive, setLensActive] = useState(false);
  const [lensRect, setLensRect] = useState<LensRect | null>(null);
  const [lensHits, setLensHits] = useState<LensHit[]>([]);
  const [lensScope, setLensScope] = useState<'all' | 'mine'>('all');
  const lensDragRef = useRef<LensDrag | null>(null);
  const lensSelected = lensHits.filter(h => lensScope === 'all' || h.mine);

  function startLensReply() {
    setLensActive(true);
    setLensRect(null);
    setLensHits([]);
    setLensScope('all');
  }

  function closeLens() {
    setLensActive(false);
    setLensRect(null);
    setLensHits([]);
    lensDragRef.current = null;
  }

  function lensPoint(e: React.PointerEvent) {
    const rect = scrollRef.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  }

  function beginLensDrag(e: React.PointerEvent<HTMLElement>, edge: LensEdge, startRect: LensRect) {
    const p = lensPoint(e);
    lensDragRef.current = { edge, startX: p.x, startY: p.y, startRect, latest: startRect };
    setLensRect(startRect);
    setLensHits([]);
    scrollRef.current?.setPointerCapture(e.pointerId);
  }

  function onLensPointerDown(e: React.PointerEvent<HTMLElement>) {
    const p = lensPoint(e);
    beginLensDrag(e, 'se', { left: p.x, top: p.y, right: p.x, bottom: p.y });
  }

  function onLensPointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = lensDragRef.current;
    if (!drag) return;
    const p = lensPoint(e);
    const el = scrollRef.current;
    const next = moveLensRect(drag, p.x - drag.startX, p.y - drag.startY, el?.clientWidth ?? 0, el?.clientHeight ?? 0);
    drag.latest = next;
    setLensRect(next);
  }

  function onLensPointerUp() {
    const drag = lensDragRef.current;
    if (!drag) return;
    lensDragRef.current = null;
    const { latest } = drag;
    if (latest.right - latest.left < 10 || latest.bottom - latest.top < 10) {
      setLensRect(null);
      setLensHits([]);
      return;
    }
    const el = scrollRef.current;
    if (!el) return;
    const origin = el.getBoundingClientRect();
    const hits: LensHit[] = [];
    el.querySelectorAll<HTMLElement>('[data-msg-text]').forEach(node => {
      const text = node.dataset.msgText?.trim();
      const id = node.dataset.msgId;
      if (!text || !id) return;
      const r = node.getBoundingClientRect();
      const overlaps =
        r.right - origin.left > latest.left &&
        r.left - origin.left < latest.right &&
        r.bottom - origin.top > latest.top &&
        r.top - origin.top < latest.bottom;
      if (overlaps) hits.push({ id, text, mine: messages.find(m => m.id === id)?.sender_id === user?.id });
    });
    setLensHits(hits);
  }

  function stopLensTouch(e: React.TouchEvent) {
    e.stopPropagation();
  }

  function confirmLensReply() {
    if (lensSelected.length === 0) return;
    const first = messages.find(m => m.id === lensSelected[0].id);
    if (first) {
      setReplyTo(first);
      setReplyExcerpt(lensSelected.map(hit => hit.text).join('\n').slice(0, 1200));
    }
    closeLens();
  }

  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const messageKeyboard = useMessageKeyboard();
  const [bubbleKeyboardOpen, setBubbleKeyboardOpen] = useState(false);

  const bubbleKbdHeight = useBubbleKeyboardHeight(messageKeyboard === 'bubble' && bubbleKeyboardOpen);
  // When the Bubble keyboard opens, the app shrinks — keep the newest message
  // pinned directly above the keyboard instead of scrolling out of view.
  useEffect(() => {
    if (bubbleKbdHeight > 0) requestAnimationFrame(() => scrollToBottom('auto', true));
  }, [bubbleKbdHeight]);
  const [textEffect, setTextEffect] = useState<TextEffect | null>(null);
  const [textEffectSpans, setTextEffectSpans] = useState<TextEffectSpan[]>([]);
  const [selection, setSelection] = useState<TextRange | null>(null);

  function applyComposerEffect(effect: TextEffect | null, range: TextRange | null) {
    if (range) setTextEffectSpans(prev => applyTextEffectSpan(prev, range.start, range.end, effect));
    else setTextEffect(effect);
  }

  function handleComposerChange(value: string) {
    setTextEffectSpans(prev => remapTextEffectSpans(prev, text, value));
    setSelection(null);
    setText(value);
    const nowMs = Date.now();
    if (nowMs - typingBroadcastAtRef.current > TYPING_REFRESH_MS) {
      typingBroadcastAtRef.current = nowMs;
      broadcastTyping();
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      clearTyping();
    }, TYPING_IDLE_MS);
  }
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastScrollTopRef = useRef(0);
  const initialPositionKeyRef = useRef<string | null>(null);
  const audioRefs = useRef<Record<string, HTMLAudioElement>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const otherProfile = !conversation.is_group && !conversation.is_self_chat
    ? conversation.members?.find(m => m.user_id !== user?.id) ?? null
    : null;

  // Load the cloud draft first, with the local copy as an immediate fallback.
  useEffect(() => {
    let cancelled = false;
    const draftKey = `bubble-draft-${conversation.id}`;
    const localDraft = localStorage.getItem(draftKey) ?? '';
    setText(localDraft);
    if (!user) return () => { cancelled = true; };
    supabase
      .from('conversation_notification_settings')
      .select('draft_text')
      .eq('user_id', user.id)
      .eq('conversation_id', conversation.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancelled && data?.draft_text !== undefined) setText(data.draft_text ?? '');
      });
    return () => { cancelled = true; };
  }, [user?.id, conversation.id]);

  useEffect(() => {
    const draftKey = `bubble-draft-${conversation.id}`;
    if (text) localStorage.setItem(draftKey, text);
    else localStorage.removeItem(draftKey);
    if (draftSaveTimeoutRef.current) clearTimeout(draftSaveTimeoutRef.current);
    draftSaveTimeoutRef.current = setTimeout(async () => {
      if (!user) return;
      // Upsert in one round trip (no select-then-update) and skip saves when
      // the stored draft already matches, so typing never queues DB work.
      const { data: existing } = await supabase
        .from('conversation_notification_settings')
        .select('id, draft_text')
        .eq('user_id', user.id)
        .eq('conversation_id', conversation.id)
        .maybeSingle();
      if (existing) {
        if ((existing.draft_text ?? '') === text) return;
        await supabase.from('conversation_notification_settings').update({ draft_text: text }).eq('id', existing.id);
      } else {
        if (!text) return;
        await supabase.from('conversation_notification_settings').insert({ user_id: user.id, conversation_id: conversation.id, draft_text: text });
      }
    }, 2000);
    return () => {
      if (draftSaveTimeoutRef.current) clearTimeout(draftSaveTimeoutRef.current);
    };
  }, [text, user?.id, conversation.id]);

  function resizeComposer(textarea: HTMLTextAreaElement) {
    const maxHeight = Math.max(160, Math.floor(window.innerHeight * 0.6));
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`;
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }

  useEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    resizeComposer(textarea);
  }, [text]);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('paypal_connections')
      .select('paypal_email')
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => setMyPayPalEmail(data?.paypal_email ?? null));
  }, [user?.id]);

  // Check if the other person has PayPal connected (for DMs only)
  useEffect(() => {
    if (!otherProfile?.user_id) { setRecipientPayPalEmail(null); return; }
    supabase
      .rpc('get_recipient_paypal', { p_user_id: otherProfile.user_id })
      .then(({ data }) => {
        const row = Array.isArray(data) ? data[0] : null;
        setRecipientPayPalEmail(row?.paypal_email ?? null);
      });
  }, [otherProfile?.user_id]);

  // Fetch last_read_at for the summary "what you missed" feature
  useEffect(() => {
    if (!user || !conversation.id) return;
    setLastReadLoaded(false);
    supabase
      .from('conversation_members')
      .select('last_read_at')
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => { setLastReadAt(data?.last_read_at ?? null); setLastReadLoaded(true); });
  }, [user, conversation.id]);

  // Load saved message IDs for this conversation
  useEffect(() => {
    if (!user || !conversation.id) return;
    supabase
      .from('saved_messages')
      .select('message_id')
      .eq('user_id', user.id)
      .eq('conversation_id', conversation.id)
      .then(({ data }) => {
        setSavedMsgIds(new Set((data ?? []).map(d => d.message_id).filter(Boolean) as string[]));
      });
  }, [user, conversation.id]);

  // Load chat opening preference + wallpaper in one parallel pass so everything
  // is ready together by the time messages render.
  useEffect(() => {
    initialPositionKeyRef.current = null;
    setOpenPositionLoaded(false);
    if (!user || !conversation.id) return;
    (async () => {
      const [positionRes, wallpaperRes] = await Promise.all([
        supabase
          .from('conversation_notification_settings')
          .select('open_position')
          .eq('user_id', user.id)
          .eq('conversation_id', conversation.id)
          .maybeSingle(),
        supabase
          .from('chat_wallpapers')
          .select('wallpaper')
          .eq('user_id', user.id)
          .eq('conversation_id', conversation.id)
          .maybeSingle(),
      ]);
      setOpenPosition(positionRes.data?.open_position === 'bottom' ? 'bottom' : 'last_read');
      setOpenPositionLoaded(true);
      const nextWallpaper = wallpaperRes.data?.wallpaper ?? 'none';
      setWallpaper(nextWallpaper);
      try { localStorage.setItem(`bubble-wallpaper-${conversation.id}`, nextWallpaper); } catch { /* ignore */ }
    })();
  }, [user?.id, conversation.id]);

  async function toggleSaveMessage(msg: Message) {
    if (!user) return;
    const isSaved = savedMsgIds.has(msg.id);
    // Optimistic: flip the bookmark immediately, revert if the write fails
    setSavedMsgIds(prev => {
      const n = new Set(prev);
      if (isSaved) n.delete(msg.id); else n.add(msg.id);
      return n;
    });
    const { error } = isSaved
      ? await supabase.from('saved_messages').delete().eq('user_id', user.id).eq('message_id', msg.id)
      : await supabase.from('saved_messages').insert({ user_id: user.id, message_id: msg.id, conversation_id: conversation.id });
    if (error) {
      setSavedMsgIds(prev => {
        const n = new Set(prev);
        if (isSaved) n.add(msg.id); else n.delete(msg.id);
        return n;
      });
    }
  }

  // ---- Pinning ----
  const [pinnedMessages, setPinnedMessages] = useState<Message[]>([]);
  const loadPins = useCallback(async () => {
    const { data } = await supabase
      .from('message_pins')
      .select('*')
      .eq('conversation_id', conversation.id)
      .order('pin_order', { ascending: true });
    if (!data) return;
    setPins(data as MessagePin[]);
    const ids = (data as MessagePin[]).map((p) => p.message_id);
    if (ids.length === 0) { setPinnedMessages([]); return; }
    const { data: rows } = await supabase
      .from('messages')
      .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_PROFILE_COLUMNS})`)
      .in('id', ids)
      .is('deleted_at', null);
    setPinnedMessages((rows as Message[]) ?? []);
  }, [conversation.id]);

  useEffect(() => { void loadPins(); }, [loadPins]);

  useEffect(() => {
    const channel = supabase
      .channel(`pins_${conversation.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_pins', filter: `conversation_id=eq.${conversation.id}` }, () => { void loadPins(); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [conversation.id, loadPins]);

  // Pins I can see: mine (any scope) plus other people's 'everyone' pins.
  const myVisiblePins = pins
    .filter(p => p.pinned_by === user?.id || p.scope === 'everyone')
    // If the same message is pinned by multiple people, keep the highest-priority row
    .filter((p, i, arr) => arr.findIndex(q => q.message_id === p.message_id) === i)
    .sort((a, b) => a.pin_order - b.pin_order || new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const pinnedTray = myVisiblePins
    .map(p => {
      const msg = messages.find(m => m.id === p.message_id) ?? pinnedMessages.find(m => m.id === p.message_id);
      return { pin: p, msg };
    })
    .filter((e): e is { pin: MessagePin; msg: Message } => Boolean(e.msg));

  function pushUndo(label: string, run: () => Promise<void> | void) {
    undoStackRef.current.push({ label, run });
    if (undoStackRef.current.length > 25) undoStackRef.current.shift();
    setUndoToast(label);
  }

  const [undoToast, setUndoToast] = useState<string | null>(null);

  async function pinMessage(msg: Message, scope: 'self' | 'everyone', order?: number) {
    if (!user) return;
    const existing = pins.find(p => p.message_id === msg.id && p.pinned_by === user.id);
    if (existing) return;
    let finalOrder = order;
    if (finalOrder == null) {
      // Default: append after my current pins
      const myOrders = pins.filter(p => p.pinned_by === user.id).map(p => p.pin_order);
      finalOrder = (myOrders.length > 0 ? Math.max(...myOrders) : 0) + 1;
    }
    const { error } = await supabase.from('message_pins').insert({
      message_id: msg.id,
      conversation_id: conversation.id,
      scope,
      pin_order: finalOrder,
    });
    if (error) { bubbleToast('Could not pin this message. Try again.', 'error'); return; }
    void loadPins();
    pushUndo('Message pinned', async () => {
      await supabase.from('message_pins').delete().eq('message_id', msg.id).eq('pinned_by', user.id);
      void loadPins();
    });
    setPinPrompt(null);
    setPinOrderPrompt(null);
  }

  async function unpinMessage(pin: MessagePin) {
    const { error } = await supabase.from('message_pins').delete().eq('id', pin.id);
    if (error) return;
    void loadPins();
    pushUndo('Message unpinned', async () => {
      await supabase.from('message_pins').insert({
        message_id: pin.message_id,
        conversation_id: pin.conversation_id,
        pinned_by: pin.pinned_by,
        scope: pin.scope,
        pin_order: pin.pin_order,
      });
      void loadPins();
    });
  }

  async function movePin(pin: MessagePin, direction: -1 | 1) {
    const siblings = myVisiblePins;
    const idx = siblings.findIndex(p => p.id === pin.id);
    const swap = siblings[idx + direction];
    if (!swap) return;
    await supabase.from('message_pins').update({ pin_order: swap.pin_order }).eq('id', pin.id);
    if (swap.pinned_by === user?.id) {
      await supabase.from('message_pins').update({ pin_order: pin.pin_order }).eq('id', swap.id);
    }
    void loadPins();
  }

  async function handleCreateDoc(title: string, editorIds: string[]) {
    if (!user) return;
    const { data, error } = await supabase
      .from('chat_docs')
      .insert({ conversation_id: conversation.id, title, created_by: user.id })
      .select()
      .maybeSingle();
    if (error || !data) { bubbleToast('Could not create the doc. Try again.', 'error'); return; }
    if (editorIds.length > 0) {
      await supabase.from('chat_doc_editors').insert(editorIds.map(uid => ({ doc_id: data.id, user_id: uid })));
    }
    sendMessage('doc', { content: data.title, doc_id: data.id }, { file_name: data.title });
  }

  const displayProfile = conversation.is_self_chat ? profile : otherProfile;

  const allPeers = conversation.members?.filter(m => m.user_id !== user?.id) ?? [];

  async function handleStartCall(type: 'audio' | 'video') {
    if (conversation.is_self_chat) return;
    const peerIds = allPeers.map(m => m.user_id);
    if (peerIds.length === 0) return;
    const peer = !conversation.is_group ? otherProfile : null;
    await startCall({
      conversationId: conversation.id,
      conversationName: convName,
      conversationAvatarUrl: conversation.avatar_url,
      isGroup: conversation.is_group,
      type,
      peer,
      peerIds,
    });
    if (user) {
      const senderName = profile?.display_name ?? 'Someone';
      sendNotificationToMembers(
        `${senderName} is calling`,
        type === 'video' ? 'Incoming FaceTime call' : 'Incoming voice call',
        'call'
      );
    }
  }

  const convName = conversation.is_self_chat
    ? 'My Notes'
    : conversation.is_group
    ? (conversation.name ?? 'Group Chat')
    : smartName(otherProfile, allPeers);

  // Check block status
  useEffect(() => {
    if (!user || !otherProfile) return;
    const loadBlockStatus = () => {
      supabase
        .from('user_blocks')
        .select('id')
        .eq('blocker_id', user.id)
        .eq('blocked_id', otherProfile.user_id)
        .maybeSingle()
        .then(({ data }) => setIsBlocked(!!data));
    };
    loadBlockStatus();
    const channel = supabase
      .channel(`chat_block_status_${user.id}_${otherProfile.user_id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_blocks' }, loadBlockStatus)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, otherProfile?.user_id]);

  // Subscribe to typing indicators from other members
  useEffect(() => {
    let rows: { user_id: string; updated_at: string }[] = [];
    const profileCache = new Map<string, Profile>();
    const requestedProfiles = new Set<string>();

    const publish = async () => {
      const cutoff = Date.now() - TYPING_STALE_MS;
      const active = rows.filter(t => new Date(t.updated_at).getTime() >= cutoff);
      const missing = active.map(t => t.user_id).filter(id => !requestedProfiles.has(id));
      if (missing.length > 0) {
        missing.forEach(id => requestedProfiles.add(id));
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, user_id, display_name, first_name, last_name, avatar_url')
          .in('user_id', missing);
        (profilesData ?? []).forEach(p => profileCache.set(p.user_id, p as Profile));
      }
      setTypingUsers(
        active.map(t => profileCache.get(t.user_id)).filter((p): p is Profile => Boolean(p)),
      );
    };

    const load = async () => {
      const { data: typingData } = await supabase
        .from('typing_indicators')
        .select('user_id, updated_at')
        .eq('conversation_id', conversation.id)
        .neq('user_id', user?.id ?? '');
      if (!typingData) return;
      rows = typingData;
      await publish();
    };

    const typingChannel = supabase
      .channel(`typing_${conversation.id}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'typing_indicators',
        filter: `conversation_id=eq.${conversation.id}`,
      }, load)
      .subscribe();
    // Load the current state right away — without this, someone already
    // typing when you open the chat stays invisible until the next event.
    void load();
    // The ticker keeps stale entries from lingering; this poll keeps the list
    // correct even when realtime events are missed.
    const refresh = setInterval(() => { void load(); }, 3000);
    const ticker = setInterval(publish, 1000);
    return () => {
      clearInterval(ticker);
      clearInterval(refresh);
      supabase.removeChannel(typingChannel);
    };
  }, [conversation.id, user?.id]);

  async function broadcastTyping() {
    if (!user) return;
    await supabase
      .from('typing_indicators')
      .upsert({ conversation_id: conversation.id, user_id: user.id, updated_at: new Date().toISOString() },
        { onConflict: 'conversation_id,user_id' });
  }

  async function clearTyping() {
    typingBroadcastAtRef.current = 0;
    if (!user) return;
    await supabase
      .from('typing_indicators')
      .delete()
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id);
  }

  // Merge a freshly fetched message into the list, deduping optimistic sends.
  // Returns true only when a genuinely new message was added.
  function mergeIncomingMessage(data: Message): boolean {
    const prev = messagesRef.current;
    if (prev.some(m => m.id === data.id)) return false;
    // Also dedup optimistic messages: same sender + same content within 5 seconds
    const dupIndex = prev.findIndex(m =>
      m.id.startsWith('temp-') &&
      m.sender_id === data.sender_id &&
      m.message_type === data.message_type &&
      m.content === data.content &&
      Math.abs(new Date(m.created_at).getTime() - new Date(data.created_at).getTime()) < 5000
    );
    if (dupIndex >= 0) {
      const next = [...prev];
      next[dupIndex] = { ...prev[dupIndex], ...data, id: data.id } as Message;
      setMessages(next);
      return true;
    }
    setMessages([...prev, data]);
    return true;
  }

  // Safety net when the realtime websocket is dead (sleep/wake, network
  // switch, flaky mobile): fetch anything newer than the newest known message.
  async function pollNewMessages() {
    if (loadingMessages || document.visibilityState !== 'visible') return;
    const current = messagesRef.current;
    const latest = [...current].reverse().find(m => !m.id.startsWith('temp-'));
    if (!latest) return;
    const { data } = await supabase
      .from('messages')
      .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_PROFILE_COLUMNS})`)
      .eq('conversation_id', conversation.id)
      .gt('created_at', latest.created_at)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(20);
    if (!data || data.length === 0) return;
    let added = false;
    for (const row of data as Message[]) {
      if (mergeIncomingMessage(row)) added = true;
    }
    if (added) {
      requestAnimationFrame(() => scrollToBottom('auto'));
      if (document.visibilityState === 'visible') markAsRead();
    }
  }

  useEffect(() => {
    loadMessages();
    const channel = supabase
      .channel(`messages_${conversation.id}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${conversation.id}`
      }, async (payload) => {
        const { data: row } = await supabase
          .from('messages')
          .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_PROFILE_COLUMNS})`)
          .eq('id', payload.new.id)
          .maybeSingle();
        if (row) {
          const data = row as Message;
          const added = mergeIncomingMessage(data);
          if (added) {
            requestAnimationFrame(() => scrollToBottom('auto'));
            // Mark as read when a new message arrives AND the chat is visible
            if (document.visibilityState === 'visible') markAsRead();
          }

          // Contact info autofill: detect phone/address in incoming text messages
          if (data.message_type === 'text' && data.content && data.sender_id !== user?.id) {
            const detected = detectContactInfo(data.content);
            if (detected) {
              const existingDetails = user ? await fetchContactDetails(user.id, data.sender_id) : null;
              if (hasNewInfo(detected, existingDetails ?? {})) {
                setAutofillSuggestion({
                  senderId: data.sender_id,
                  senderName: (data.sender as any)?.display_name ?? 'Someone',
                  info: detected as Record<string, string | null>,
                });
              }
            }
          }
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${conversation.id}`
      }, async (payload) => {
        const updated = payload.new as Message;
        if (updated.deleted_at) {
          setMessages(prev => prev.filter(m => m.id !== updated.id));
        } else {
          // An undone delete arrives as an update for a message already
          // removed from the list — re-insert it in time order.
          setMessages(prev => {
            if (!prev.some(m => m.id === updated.id)) {
              return [...prev, updated].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
            }
            return prev.map(m => m.id === updated.id ? { ...m, ...updated } : m);
          });
        }
      })
      .subscribe();
    // Fallback poll: realtime events drive instant delivery, this guarantees
    // messages still arrive if the socket quietly dies.
    const pollInterval = setInterval(() => { void pollNewMessages(); }, 5000);
    return () => { clearInterval(pollInterval); supabase.removeChannel(channel); };
  }, [conversation.id]);

  // Mark messages as read only when the chat is actually visible on screen
  const markAsRead = useCallback(() => {
    if (!user || initialPositionKeyRef.current !== conversation.id) return;
    supabase
      .from('conversation_members')
      .update({ last_read_at: new Date().toISOString() })
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id)
      .then(() => {
        // Update read_by locally so receipts update instantly
        setMessages(prev => prev.map(m => {
          if (m.sender_id === user.id) return m;
          if (m.read_by?.includes(user.id)) return m;
          return { ...m, read_by: [...(m.read_by ?? []), user.id] };
        }));
      });
  }, [user, conversation.id]);

  // Fire markAsRead when: messages load, the tab becomes visible, or new messages arrive while visible
  useEffect(() => {
    if (!user || messages.length === 0) return;
    if (document.visibilityState === 'visible') {
      markAsRead();
    }
  }, [messages.length, user, markAsRead]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') markAsRead();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [markAsRead]);

  const [messageLoadError, setMessageLoadError] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(() => {
    try { return !localStorage.getItem(`bubble-msgs-${conversation.id}`); } catch { return true; }
  });
  // Older messages load page-by-page when scrolling up (like WhatsApp) so a
  // long chat never holds its entire history in memory at once.
  const PAGE_SIZE = 50;
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [noMoreOlder, setNoMoreOlder] = useState(false);
  // Refs mirror the paging state so rapid scroll events can't fire overlapping
  // fetches before a re-render refreshes the closure.
  const loadingOlderRef = useRef(false);
  const noMoreOlderRef = useRef(false);
  const messagesRef = useRef<Message[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [meta, state] = await Promise.all([
        fetchImportMeta(conversation.id),
        fetchImportState(conversation.id),
      ]);
      if (cancelled) return;
      setImportMetaMap(new Map(meta.map(m => [m.message_id, m])));
      setImportState(state);
    })();
    return () => { cancelled = true; };
  }, [conversation.id]);

  async function loadMessages() {
    const cacheKey = `bubble-msgs-${conversation.id}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const cachedMsgs = JSON.parse(cached) as Message[];
        setMessages(cachedMsgs);
        setLoadingMessages(false);
      }
    } catch { /* ignore */ }

    // Newest page only — older history loads on demand when scrolling up.
    const [msgResult, membersResult] = await Promise.all([
      supabase
        .from('messages')
        .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_PROFILE_COLUMNS})`)
        .eq('conversation_id', conversation.id)
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE),
      supabase
        .from('conversation_members')
        .select('user_id, last_read_at')
        .eq('conversation_id', conversation.id),
    ]);

    if (msgResult.error) {
      console.error('Failed to load messages:', msgResult.error);
      setMessageLoadError(true);
      setLoadingMessages(false);
      return;
    }
    setMessageLoadError(false);
    if (msgResult.data) {
      const msgs = (msgResult.data as Message[]).reverse();
      if (msgs.length < PAGE_SIZE) {
        noMoreOlderRef.current = true;
        setNoMoreOlder(true);
      }
      if (membersResult.data) {
        for (const msg of msgs) {
          const msgTime = new Date(msg.created_at).getTime();
          const readers = membersResult.data
            .filter(m => m.user_id !== msg.sender_id && m.last_read_at && new Date(m.last_read_at).getTime() >= msgTime)
            .map(m => m.user_id);
          (msg as any).read_by = readers;
        }
      }
      setMessages(previous => {
        const unchanged = previous.length === msgs.length && previous.every((message, index) => {
          const next = msgs[index];
          return message.id === next.id && message.content === next.content && message.edited_at === next.edited_at && message.deleted_at === next.deleted_at;
        });
        return unchanged ? previous : msgs;
      });
      try {
        if (msgs.length >= PAGE_SIZE) {
          // Cache only the newest page so localStorage stays small.
          localStorage.setItem(cacheKey, JSON.stringify(msgs.slice(-PAGE_SIZE)));
        } else {
          localStorage.setItem(cacheKey, JSON.stringify(msgs));
        }
      } catch { /* ignore */ }
    }
    setLoadingMessages(false);
    setTimeout(() => inputRef.current?.focus(), 200);
  }

  async function loadOlderMessages() {
    if (loadingOlderRef.current || noMoreOlderRef.current || loadingMessages) return;
    const current = messagesRef.current;
    if (current.length === 0) return;
    const oldest = current[0];
    if (oldest.id.startsWith('temp-')) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const { data, error } = await supabase
        .from('messages')
        .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_PROFILE_COLUMNS})`)
        .eq('conversation_id', conversation.id)
        .is('deleted_at', null)
        .lt('created_at', oldest.created_at)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
      if (!error && data) {
        const older = (data as Message[]).reverse();
        if (older.length < PAGE_SIZE) {
          noMoreOlderRef.current = true;
          setNoMoreOlder(true);
        }
        if (older.length > 0) {
          const el = scrollRef.current;
          const prevHeight = el?.scrollHeight ?? 0;
          const prevTop = el?.scrollTop ?? 0;
          // Dedupe against what's already rendered so overlapping loads can
          // never show the same message twice.
          setMessages(prev => {
            const known = new Set(prev.map(m => m.id));
            const fresh = older.filter(m => !known.has(m.id));
            return fresh.length > 0 ? [...fresh, ...prev] : prev;
          });
          // Keep the viewport anchored on the same messages after prepending.
          requestAnimationFrame(() => {
            if (el && prevHeight) el.scrollTop = el.scrollHeight - prevHeight + prevTop;
          });
        }
      }
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
      // If the user is still parked near the top after this page, keep going
      // (WhatsApp-style) instead of waiting for another scroll gesture.
      const el = scrollRef.current;
      if (el && el.scrollTop < 300 && !noMoreOlderRef.current) {
        requestAnimationFrame(() => { void loadOlderMessages(); });
      }
    }
  }

  // Remember this conversation's scroll position before the window unmounts
  // (e.g. when the PIN lock screen replaces the app), so unlocking returns the
  // user to exactly where they were instead of jumping to the bottom.
  useEffect(() => {
    return () => {
      const key = `bubble-scroll-${conversation.id}`;
      const top = lastScrollTopRef.current;
      try {
        if (top > 0) sessionStorage.setItem(key, String(top));
        else sessionStorage.removeItem(key);
      } catch { /* ignore */ }
    };
  }, [conversation.id]);

  useEffect(() => {
    if (!openPositionLoaded || !lastReadLoaded || loadingMessages || messages.length === 0 || initialPositionKeyRef.current === conversation.id) return;
    const el = scrollRef.current;
    if (!el) return;
    initialPositionKeyRef.current = conversation.id;
    markAsRead();

    // Restore a saved scroll position (after the PIN lock screen) first.
    try {
      const saved = sessionStorage.getItem(`bubble-scroll-${conversation.id}`);
      if (saved != null) {
        const top = Number(saved);
        if (Number.isFinite(top) && top > 0) {
          el.scrollTop = top;
          requestAnimationFrame(() => { el.scrollTop = top; });
          return;
        }
      }
    } catch { /* ignore */ }

    if (openPosition === 'last_read' && lastReadAt) {
      const firstUnread = messages.find(message => new Date(message.created_at).getTime() > new Date(lastReadAt).getTime());
      const target = firstUnread ? el.querySelector<HTMLElement>(`[data-message-id="${firstUnread.id}"]`) : null;
      if (target) {
        el.scrollTop = Math.max(0, target.offsetTop - el.offsetTop);
        return;
      }
    }

    // Set the position in the same render pass so opening a chat never shows the top first.
    el.scrollTop = el.scrollHeight;
    requestAnimationFrame(() => {
      if (initialPositionKeyRef.current === conversation.id) el.scrollTop = el.scrollHeight;
    });
  }, [openPositionLoaded, lastReadLoaded, loadingMessages, messages.length, openPosition, lastReadAt, conversation.id]);

  async function saveOpenPosition(position: 'last_read' | 'bottom') {
    if (!user) return;
    setOpenPosition(position);
    const { data: existing } = await supabase
      .from('conversation_notification_settings')
      .select('id')
      .eq('user_id', user.id)
      .eq('conversation_id', conversation.id)
      .maybeSingle();
    if (existing) {
      await supabase.from('conversation_notification_settings').update({ open_position: position }).eq('id', existing.id);
    } else {
      await supabase.from('conversation_notification_settings').insert({ user_id: user.id, conversation_id: conversation.id, open_position: position });
    }
  }

  function scrollToBottom(behavior: ScrollBehavior = 'smooth', force = false) {
    const el = scrollRef.current;
    if (!el) return;
    // Don't yank the view when the user has scrolled up to read history
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (!force && distanceFromBottom > 400) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    lastScrollTopRef.current = el.scrollTop;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
    if (el.scrollTop < 300) void loadOlderMessages();
  }

  async function sendMessage(type: Message['message_type'] = 'text', extra: Partial<Message> = {}, display: Partial<Message> = {}) {
    if (!user) return;
    if (type === 'text' && !text.trim()) return;
    // A sent message ends the dictation session so spoken words can't leak
    // into the next message
    if (dictationActiveRef.current) {
      dictationActiveRef.current = false;
      recognitionRef.current?.stop();
      setListening(false);
    }
    // Send push notification to other members for text messages
    if (type === 'text') {
      const senderName = profile?.display_name ?? 'Someone';
      sendNotificationToMembers(
        `${senderName} in ${convName}`,
        'New message',
        'message'
      );
    }
    setSending(true);
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const displayContent = type === 'text' ? text.trim() : (extra.content ?? null);
    const payload: any = {
      conversation_id: conversation.id,
      sender_id: user.id,
      message_type: type,
      reply_to: replyTo?.id ?? null,
      reply_excerpt: replyExcerpt || null,
      reactions: {},
      text_effect: type === 'text' ? textEffect : null,
      text_effect_spans: type === 'text' && textEffectSpans.length > 0 ? textEffectSpans : null,
      sender_language: profile?.native_language ?? null,
      ...extra,
      content: displayContent,
    };
    // Optimistic insert — show immediately
    const optimisticMsg: Message = {
      ...payload,
      content: displayContent,
      ...display,
      id: tempId,
      created_at: new Date().toISOString(),
      edited_at: null,
      deleted_at: null,
      duration_seconds: null,
      sender: profile ?? undefined,
    };
    setMessages(prev => [...prev, optimisticMsg]);
    setText('');
    setTextEffect(null);
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    clearTyping();
    setTextEffectSpans([]);
    // Reset textarea height after clearing text
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
    // Clear draft after sending
    localStorage.removeItem(`bubble-draft-${conversation.id}`);
    setReplyTo(null);
    setReplyExcerpt('');
    requestAnimationFrame(() => scrollToBottom('auto'));
    const { data, error } = await supabase.from('messages').insert(payload).select('id').single();
    if (error) {
      // Remove optimistic message on failure
      setMessages(prev => prev.filter(m => m.id !== tempId));
      setText(type === 'text' ? (displayContent ?? '') : text);
      setSending(false);
      return;
    }
    // Replace temp message with real one
    if (data) {
      setMessages(prev => prev.map(m => m.id === tempId ? { ...m, id: data.id } : m));
    }
    await supabase.from('conversations').update({ updated_at: new Date().toISOString() }).eq('id', conversation.id);
    setSending(false);
  }

  async function sendGif(url: string) {
    if (!user) return;
    setShowGifPicker(false);
    setUploadingFile(true);
    try {
      const res = await fetch(url);
      const blob = await res.blob();
      // GIF-picker URLs are real .gif files now; keep the true mime so they
      // download as GIFs, not videos.
      const mime = blob.type || (url.toLowerCase().includes('.gif') ? 'image/gif' : isVideoUrl(url) ? 'video/mp4' : 'image/gif');
      const ext = mime.includes('gif') ? 'gif' : mime.includes('mp4') ? 'mp4' : mime.includes('webm') ? 'webm' : 'gif';
      await sendSealedMedia('gif', 'gifs', blob, { file_name: `gif.${ext}`, file_mime: mime }, {});
    } catch {
      bubbleToast('Could not send this GIF. Try another one.', 'error');
    } finally {
      setUploadingFile(false);
    }
  }

  async function sendNotificationToMembers(title: string, body: string, type: 'message' | 'call') {
    if (!user) return;
    const peers = allPeers;
    await Promise.all(peers.map(peer =>
      supabase.from('notifications').insert({
        recipient_id: peer.user_id,
        sender_id: user.id,
        notification_type: type === 'message' ? 'message' : 'call',
        title,
        body,
        conversation_id: conversation.id,
      })
    ));
  }

  async function handleSendPoll(data: PollData) {
    if (!user) return;
    setShowPollCreator(false);
    const { data: pollRow, error } = await supabase
      .from('polls')
      .insert({
        conversation_id: conversation.id,
        creator_id: user.id,
        question: data.question,
        options: data.options,
        votes: {},
        allows_multiple: data.allowsMultiple,
        max_choices: data.allowsMultiple ? data.maxChoices : null,
      })
      .select('id')
      .single();
    if (error || !pollRow) return;
    await sendMessage('poll', { content: pollRow.id });
  }

  async function handleSendForm(data: FormCreatorData) {
    if (!user) return;
    setShowFormCreator(false);
    const { data: formRow, error } = await supabase
      .from('forms')
      .insert({
        conversation_id: conversation.id,
        creator_id: user.id,
        title: data.title,
        description: data.description || null,
        fields: data.fields,
      })
      .select('id')
      .single();
    if (error || !formRow) return;
    await sendMessage('form', { content: formRow.id });
  }

  async function handleSendIframe(url: string, title: string, message: string) {
    setShowIframeModal(false);
    // Send the caption first (oldest first, like WhatsApp), then the embed.
    // The embed's insert returns its row so the caption is never overtaken by
    // realtime arriving out of order and vanishing.
    if (message) {
      const { error: captionError } = await supabase.from('messages').insert({
        conversation_id: conversation.id,
        sender_id: user!.id,
        message_type: 'text',
        content: message,
        sender_language: profile?.native_language ?? null,
        reply_to: replyTo?.id ?? null,
        reply_excerpt: replyExcerpt || null,
        reactions: {},
      });
      if (captionError) console.error('Caption insert failed:', captionError);
      // Optimistically show the caption right away so the chat feels instant.
      setMessages(prev => [...prev, {
        id: `temp-${Date.now()}-cap`,
        conversation_id: conversation.id,
        sender_id: user!.id,
        message_type: 'text',
        content: message,
        reactions: {},
        created_at: new Date(Date.now() - 1000).toISOString(),
        edited_at: null,
        deleted_at: null,
        sender: profile ?? undefined,
      } as Message]);
    }
    await sendMessage('iframe', { content: url, file_name: title });
  }

  function detectLanguage(code: string): string {
    const trimmed = code.trim();
    if (/^<iframe[\s>]/i.test(trimmed)) return 'iframe';
    if (/^<(!doctype|html|div|section|body|head|script|style|span|p|a|ul|ol|table|form|header|footer|main|nav)\b[^>]*>/i.test(trimmed) && /<\/[a-z]+>|\/>/i.test(trimmed)) return 'html';
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try { JSON.parse(trimmed); return 'json'; } catch {}
    }
    if (/^\s*(import|export)\s.+\sfrom\s['"]|^\s*(const|let|var)\s+\w+\s*=|^\s*function\s+\w+\s*\(|=>\s*[{(]|console\.log\(/m.test(trimmed) && /[;{}()]/.test(trimmed)) return 'javascript';
    if (/^\s*def\s+\w+\s*\(.*\)\s*:\s*$|^\s*(from\s+\w+\s+import|import\s+\w+\s*$)/m.test(trimmed)) return 'python';
    if (/^\s*#include\s*[<"]|\bint\s+main\s*\(|\bstd::/m.test(trimmed)) return 'cpp';
    if (/\bpublic\s+class\s+\w+|System\.out\.print/.test(trimmed)) return 'java';
    if (/^\s*(SELECT\s.+\sFROM\s|INSERT\s+INTO\s|UPDATE\s+\w+\s+SET\s|DELETE\s+FROM\s|CREATE\s+TABLE\s)/im.test(trimmed)) return 'sql';
    if (/^[^{}]*\{\s*[\w-]+\s*:\s*[^;{}]+;[\s\S]*\}\s*$/m.test(trimmed) && !/^\s*</.test(trimmed)) return 'css';
    return 'text';
  }

  function handlePaste(e: React.ClipboardEvent) {
    const pasted = e.clipboardData.getData('text');
    if (!pasted || pasted.length < 10) return;
    const lang = detectLanguage(pasted);
    // Only intercept code-like content, not regular text
    if (lang === 'iframe' || lang === 'html' || lang === 'json' || lang === 'javascript' || lang === 'css' || lang === 'python' || lang === 'sql') {
      e.preventDefault();
      setPastedCode(pasted);
      setPastedLang(lang);
      setShowCodePreview(true);
    }
  }

  async function handleSendCode(code: string, language: string, message: string) {
    setShowCodePreview(false);
    if (language === 'iframe') {
      const srcMatch = code.match(/src=["']([^"']+)["']/i);
      const url = srcMatch ? srcMatch[1] : code.trim();
      const titleMatch = code.match(/title=["']([^"']+)["']/i);
      const title = titleMatch ? titleMatch[1] : '';
      await handleSendIframe(url, title || getAutoTitle(url), message);
      return;
    }
    await sendMessage('code', { content: code, code_language: language, file_name: message || null });
    setPastedCode('');
    setPastedLang('');
  }

  function getAutoTitle(u: string) {
    if (u.includes('spotify.com')) return 'Spotify';
    if (u.includes('youtube.com') || u.includes('youtu.be')) return 'YouTube';
    if (u.includes('soundcloud.com')) return 'SoundCloud';
    if (u.includes('tiktok.com')) return 'TikTok';
    if (u.includes('vimeo.com')) return 'Vimeo';
    try { return new URL(u).hostname.replace('www.', ''); } catch { return 'Embed'; }
  }

  async function sendSealedMedia(
    type: 'image' | 'gif' | 'file' | 'voicemail',
    folder: string,
    blob: Blob,
    meta: { file_name: string; file_mime: string },
    extra: Partial<Message>,
  ) {
    if (!user) return;
    const uploaded = await uploadMedia(user.id, folder, blob, meta);
    await sendMessage(
      type,
      { ...extra, media_url: uploaded.media_url, file_name: uploaded.file_name, file_mime: uploaded.file_mime, file_size: uploaded.file_size },
      { media_url: URL.createObjectURL(blob), file_name: meta.file_name, file_mime: meta.file_mime, file_size: blob.size },
    );
  }

  async function handleSelfieCapture(dataUrl: string) {
    if (!user) return;
    setShowSelfieModal(false);
    setUploadingFile(true);
    try {
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      await sendSealedMedia('image', 'uploads', blob, { file_name: 'selfie.jpg', file_mime: 'image/jpeg' }, {});
    } catch (err: any) {
      bubbleToast(err.message ?? 'Upload failed', 'error');
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleMoneyDone(amount: number, note: string, recipientPayPalEmail: string) {
    setShowSendMoney(false);
    const label = note ? `${amount} — ${note}` : `${amount}`;
    await sendMessage('money', { content: label, file_name: recipientPayPalEmail });
  }

  async function handleVoiceSend(blob: Blob, durationSeconds: number) {
    if (!user) return;
    setShowVoiceRecorder(false);
    setUploadingFile(true);
    try {
      const mime = blob.type || 'audio/webm';
      const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      await sendSealedMedia('voicemail', 'voicemails', blob, { file_name: `voice.${ext}`, file_mime: mime }, { duration_seconds: durationSeconds });
    } catch (err: any) {
      bubbleToast(err.message ?? 'Upload failed', 'error');
    } finally {
      setUploadingFile(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.size > 100 * 1024 * 1024) { bubbleToast('File must be 100 MB or smaller.', 'error'); return; }
    setUploadingFile(true);
    try {
      const isImage = file.type.startsWith('image/');
      const isVideo = file.type.startsWith('video/');
      const type = isImage ? 'image' : isVideo ? 'gif' : 'file';
      await sendSealedMedia(type, 'uploads', file, {
        file_name: file.name,
        file_mime: file.type || 'application/octet-stream',
      }, isVideo ? { content: file.name } : {});
    } catch (err: any) {
      bubbleToast(err.message ?? 'Upload failed', 'error');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function saveEdit() {
    if (!editingId || !editText.trim()) return;
    const message = messages.find(m => m.id === editingId);
    if (!message || editText.trim() === message.content?.trim()) {
      setEditingId(null);
      setEditText('');
      return;
    }
    const previousContent = message.content ?? '';
    const nextContent = editText.trim();
    if (!user) return;
    const { error } = await supabase.from('messages').update({
      content: nextContent,
      edited_at: new Date().toISOString(),
    }).eq('id', editingId);
    if (error) return;
    setMessages(prev => prev.map(m => m.id === editingId ? { ...m, content: nextContent, edited_at: new Date().toISOString() } : m));
    if (undoEdit) clearTimeout(undoEdit.timer);
    const timer = setTimeout(() => setUndoEdit(null), 120000);
    setUndoEdit({ messageId: editingId, previousContent, timer });
    setEditingId(null);
    setEditText('');
  }

  async function undoEditMessage() {
    if (!undoEdit) return;
    clearTimeout(undoEdit.timer);
    const { error } = user
      ? await supabase.from('messages').update({
          content: undoEdit.previousContent,
              edited_at: null,
        }).eq('id', undoEdit.messageId)
      : { error: new Error('Not signed in') };
    if (!error) {
      setMessages(prev => prev.map(m => m.id === undoEdit.messageId ? { ...m, content: undoEdit.previousContent, edited_at: null } : m));
    }
    setUndoEdit(null);
  }

  async function deleteMessage(id: string) {
    const msg = messages.find(m => m.id === id);
    const index = messages.findIndex(m => m.id === id);
    if (!msg) return;
    setMessages(prev => prev.filter(m => m.id !== id));
    const { error } = await supabase.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', id);
    if (error) {
      loadMessages();
      return;
    }
    const timer = setTimeout(() => setUndoDelete(null), 120000);
    setUndoDelete({ msg, index, timer });
  }

  function undoDeleteMessage() {
    if (!undoDelete) return;
    clearTimeout(undoDelete.timer);
    setMessages(prev => {
      const arr = [...prev];
      arr.splice(Math.min(undoDelete.index, arr.length), 0, undoDelete.msg);
      return arr;
    });
    supabase.from('messages').update({ deleted_at: null }).eq('id', undoDelete.msg.id);
    setUndoDelete(null);
  }

  // Translation state: per-message translation results
  const [translations, setTranslations] = useState<Record<string, { translatedText: string; detectedLangName: string | null; targetLangName: string | null }>>({});
  const [translatingIds, setTranslatingIds] = useState<Set<string>>(new Set());
  const [translationErrors, setTranslationErrors] = useState<Set<string>>(new Set());
  const [showOriginalIds, setShowOriginalIds] = useState<Set<string>>(new Set());
  const nativeLang = profile?.native_language ?? getBrowserTranslationLang();
  const [translationLang, setTranslationLang] = useState(nativeLang);
  const langRef = useRef(nativeLang);
  if (translationLang !== nativeLang) {
    setTranslationLang(nativeLang);
    setTranslations({});
    setTranslationErrors(new Set());
    setTranslatingIds(new Set());
    setShowOriginalIds(new Set());
  }

  useEffect(() => {
    langRef.current = nativeLang;
  }, [nativeLang]);

  // Auto-translate friends' text messages into the viewer's language.
  // Batches every pending message into a single translation request.
  const pendingMsgs = messages.filter(msg =>
    msg.message_type === 'text' && msg.content &&
    !(msg.sender_id === user?.id && (!msg.sender_language || msg.sender_language === nativeLang)) &&
    !(msg.sender_language && msg.sender_language === nativeLang) &&
    !translations[msg.id] && !translationErrors.has(msg.id) && !translatingIds.has(msg.id)
  );
  useEffect(() => {
    if (!nativeLang) return;
    const lang = nativeLang;
    if (pendingMsgs.length === 0) return;
    const lettersOnly = (s: string) => s.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    setTranslatingIds(prev => {
      const next = new Set(prev);
      pendingMsgs.forEach(m => next.add(m.id));
      return next;
    });
    translateBatchFull(pendingMsgs.map(m => m.content!), lang).then(results => {
      if (langRef.current !== lang) return;
      const doneIds = new Set(pendingMsgs.map(m => m.id));
      setTranslatingIds(prev => {
        const n = new Set(prev);
        doneIds.forEach(id => n.delete(id));
        return n;
      });
      const newTranslations: typeof translations = {};
      const errors: string[] = [];
      results.forEach((result, i) => {
        const msg = pendingMsgs[i];
        if (result && result !== 'same-language' && lettersOnly(result.translatedText) !== lettersOnly(msg.content ?? '')) {
          newTranslations[msg.id] = {
            translatedText: result.translatedText,
            detectedLangName: result.detectedLangName,
            targetLangName: result.targetLangName,
          };
        } else if (!result) {
          errors.push(msg.id);
        }
        // 'same-language' and 'error' both do nothing visible — don't show
        // "Translation unavailable" for same-language messages; errors are
        // recorded so we don't retry them on every re-render
      });
      if (Object.keys(newTranslations).length > 0) {
        setTranslations(prev => ({ ...prev, ...newTranslations }));
      }
      if (errors.length > 0) {
        setTranslationErrors(prev => new Set([...prev, ...errors]));
      }
    });
  }, [messages, nativeLang]);

  function toggleShowOriginal(msgId: string) {
    setShowOriginalIds(prev => {
      const n = new Set(prev);
      if (n.has(msgId)) n.delete(msgId); else n.add(msgId);
      return n;
    });
  }

  async function copyMessage(content: string, id: string) {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  }

  async function downloadMedia(url: string, id: string) {
    try {
      let href = url;
      let revoke: string | null = null;
      try {
        const res = await fetch(url, { mode: 'cors' });
        if (!res.ok) throw new Error('fetch failed');
        const blob = await res.blob();
        href = URL.createObjectURL(blob);
        revoke = href;
      } catch {
        // Cross-origin fetch blocked — fall back to opening the direct URL.
      }
      const a = document.createElement('a');
      a.href = href;
      const path = new URL(url, window.location.origin).pathname;
      const raw = decodeURIComponent(path.split('/').pop() || 'bubble-media');
      a.download = raw === 'gif.mp4' ? 'gif.gif' : raw || 'bubble-media';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (revoke) setTimeout(() => URL.revokeObjectURL(revoke!), 10000);
      setCopiedId(`dl-${id}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  }

  async function toggleReaction(msgId: string, emoji: string, _currentReactions?: Record<string, string[]>) {
    if (!user) return;
    const prevReactions = messages.find(m => m.id === msgId)?.reactions ?? {};
    const hadReaction = (prevReactions[emoji] ?? []).includes(user.id);
    // Optimistic: update local state immediately
    setMessages(prev => prev.map(m => {
      if (m.id !== msgId) return m;
      const updated = { ...(m.reactions ?? {}) };
      const users = updated[emoji] ?? [];
      if (users.includes(user.id)) {
        updated[emoji] = users.filter(u => u !== user.id);
        if (updated[emoji].length === 0) delete updated[emoji];
      } else {
        updated[emoji] = [...users, user.id];
      }
      return { ...m, reactions: updated };
    }));
    // Use RPC so ANY conversation member can react to ANY message
    const { error } = await supabase.rpc('toggle_message_reaction', { p_message_id: msgId, p_emoji: emoji });
    if (error) {
      // Revert optimistic update on failure
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, reactions: prevReactions } : m));
    } else if (!hadReaction) {
      pushUndo('Reaction added', async () => {
        await supabase.rpc('toggle_message_reaction', { p_message_id: msgId, p_emoji: emoji });
      });
    }
    setShowEmojiFor(null);
  }

  useEffect(() => {
    return () => {
      dictationActiveRef.current = false;
      try { recognitionRef.current?.stop(); } catch { /* ignore */ }
    };
  }, []);

  function toggleDictation() {
    if (listening) {
      dictationActiveRef.current = false;
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { bubbleToast('Speech recognition not supported in this browser. Try Chrome or Safari.', 'error'); return; }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = (profile?.native_language ?? getBrowserTranslationLang()) === 'en'
      ? 'en-US'
      : (profile?.native_language ?? 'en-US');
    let accumulated = '';
    // track the base text (before dictation) so each onresult pass is idempotent
    let baseText: string | null = null;
    rec.onresult = (e: any) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const transcript = e.results[i][0].transcript;
        if (e.results[i].isFinal) {
          accumulated += transcript;
        } else {
          interim += transcript;
        }
      }
      setText(prev => {
        if (baseText === null) baseText = prev;
        const base = baseText.replace(/\s+$/, '');
        const finalPart = accumulated.trim() ? (base ? ' ' : '') + accumulated.trim() : '';
        const interimPart = interim ? (finalPart || base ? ' ' : '') + interim : '';
        return base + finalPart + interimPart;
      });
    };
    rec.onerror = (e: any) => {
      if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
        dictationActiveRef.current = false;
        setListening(false);
        bubbleToast('Microphone access was blocked. Allow it in your browser settings and try again.', 'error');
        return;
      }
      // 'no-speech' and 'audio-capture' are transient — the onend restart handles them
    };
    rec.onend = () => {
      // Chrome and Safari stop the recognizer after a pause; restart while the
      // user still expects dictation to be live.
      if (dictationActiveRef.current) {
        try { rec.start(); } catch { setListening(false); }
        return;
      }
      setListening(false);
    };
    dictationActiveRef.current = true;
    try { rec.start(); } catch { dictationActiveRef.current = false; return; }
    recognitionRef.current = rec;
    setListening(true);
  }

  function toggleAudio(id: string, url: string) {
    if (playingId === id) {
      audioRefs.current[id]?.pause();
      setPlayingId(null);
    } else {
      if (playingId && audioRefs.current[playingId]) {
        audioRefs.current[playingId].pause();
      }
      if (!audioRefs.current[id]) {
        const audio = new Audio(url);
        audio.onended = () => setPlayingId(null);
        audioRefs.current[id] = audio;
      }
      audioRefs.current[id].play();
      setPlayingId(id);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  // Ctrl+Z anywhere in the chat: first undoes the latest pin/reaction action;
  // when the stack is empty it goes back to the previous chat.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return;
      if (undoStackRef.current.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      const entry = undoStackRef.current.pop();
      if (entry) {
        setUndoToast(null);
        void entry.run();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function trashConversation() {
    if (!user) return;
    setShowMenu(false);
    onTrash?.(conversation.id);
    onBack?.();
    await supabase
      .from('conversation_members')
      .update({ trashed_at: new Date().toISOString() })
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id);
  }

  async function leaveConversation() {
    if (!user) return;
    setShowMenu(false);
    setShowLeaveConfirm(true);
  }

  async function confirmLeave() {
    if (!user) return;
    setShowLeaveConfirm(false);
    onLeave?.(conversation.id);
    onBack?.();
    await supabase
      .from('conversation_members')
      .delete()
      .eq('conversation_id', conversation.id)
      .eq('user_id', user.id);
  }

  function deleteConversation() {
    if (!user) return;
    setShowMenu(false);
    setShowDeleteConfirm(true);
  }

  async function confirmDelete() {
    if (!user) return;
    setShowDeleteConfirm(false);
    onLeave?.(conversation.id);
    onBack?.();
    await supabase.rpc('delete_conversation', { p_conversation_id: conversation.id });
  }

  async function handleNudge() {
    if (!user || !otherProfile || nudged) return;
    setShowMenu(false);
    try {
      await sendNotification(
        otherProfile.user_id,
        'mention',
        'Check Bubble!',
        `${profile?.display_name ?? 'Someone'} is nudging you to open Bubble.`,
        conversation.id
      );
      setNudged(true);
      setTimeout(() => setNudged(false), 3000);
    } catch (err) {
      console.error('Nudge failed:', err);
    }
  }

  async function toggleBlock() {
    if (!user || !otherProfile) return;
    setShowMenu(false);
    if (isBlocked) {
      setIsBlocked(false);
      await supabase
        .from('user_blocks')
        .delete()
        .eq('blocker_id', user.id)
        .eq('blocked_id', otherProfile.user_id);
    } else {
      setIsBlocked(true);
      await supabase.from('user_blocks').insert({
        blocker_id: user.id,
        blocked_id: otherProfile.user_id,
      });
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) return;
    setUploadingAvatar(true);
    try {
      const path = `group-avatars/${user.id}/${Date.now()}.${file.name.split('.').pop() ?? 'jpg'}`;
      const { error } = await supabase.storage.from('media').upload(path, file, { contentType: file.type, upsert: true });
      if (error) throw error;
      const { data } = supabase.storage.from('media').getPublicUrl(path);
      setEditAvatarUrl(data.publicUrl);
    } catch (err: any) {
      bubbleToast(err.message ?? 'Upload failed', 'error');
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  }

  async function saveEditInfo() {
    await supabase.from('conversations').update({
      name: editName.trim() || null,
      avatar_url: editAvatarUrl || null,
    }).eq('id', conversation.id);
    setShowEditInfo(false);
  }

  const replyMsg = replyTo ? messages.find(m => m.id === replyTo.id) ?? replyTo : null;

  // Videos attached from the paperclip button land in the uploads/ storage
  // folder; GIF-picker sends land in gifs/. Only uploads play as videos —
  // picker GIFs stay animated GIFs even when their mime says video/mp4.
  function isUploadedVideoMessage(msg: Message) {
    const url = msg.media_url ?? msg.gif_url ?? '';
    if (url.includes('/upload/') || url.includes('/uploads/')) {
      if (msg.file_mime?.startsWith('video/')) return true;
      return /\.(mp4|webm|mov|m4v|avi|mkv)$/i.test(msg.file_name ?? '');
    }
    return false;
  }

  function getReplyPreview(msg: Message) {
    if (msg.message_type === 'gif') return isUploadedVideoMessage(msg) ? 'Video' : 'GIF';
    if (msg.message_type === 'image') return 'Photo';
    if (msg.message_type === 'voicemail') return 'Voice message';
    if (msg.message_type === 'poll') return 'Poll';
    if (msg.message_type === 'form') return 'Survey';
    if (msg.message_type === 'money') return `Money: ${msg.content}`;
    if (msg.message_type === 'iframe') return `Embed: ${msg.file_name || msg.content}`;
    if (msg.message_type === 'code') return msg.file_name ? `Code: ${msg.file_name}` : `Code: ${msg.code_language || 'snippet'}`;
    if (msg.message_type === 'file') return msg.file_name ?? 'File';
    if (msg.message_type === 'location') return `Location: ${msg.file_name ?? 'Shared'}`;
    if (msg.message_type === 'doc') return `Doc: ${msg.content || msg.file_name || 'Shared doc'}`;
    return msg.content ?? '';
  }

  function getSenderName(msg: Message) {
    const sender = msg.sender as Profile | undefined;
    if (!sender) return '';
    return smartName(sender, conversation.members ?? []);
  }

  function formatTime(ts: string) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function formatLastSeenHeader(ts?: string) {
    if (!ts) return 'recently';
    const d = new Date(ts);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `today at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const seenDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const dayDiff = Math.round((today.getTime() - seenDay.getTime()) / 86400000);
    if (dayDiff === 1) return `yesterday at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    if (dayDiff < 7) return `${d.toLocaleDateString([], { weekday: 'long' })} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    return d.toLocaleString([], {
      month: 'long',
      day: 'numeric',
      year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  function formatDate(ts: string) {
    const d = new Date(ts);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86_400_000 && d.getDate() === now.getDate()) return 'Today';
    if (diff < 172_800_000) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  }

  function formatFileSize(bytes: number | null) {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // Render text with auto-linked URLs (https://, http://, www., and bare domains)
  function renderTextContent(content: string, mine: boolean = false) {
    if (!content) return null;
    const tld = 'com|org|net|io|dev|app|co|me|ai|gg|tv|xyz|info|edu|gov|biz|online|site|store|tech|blog|news|page|link|us|uk|ca|au|de|fr|nl|se|no|es|it|pt|pl|cz|fi|ch|dk|is|to|so|fm|cc|sh|re|md|jp|kr|in|br|mx|ru|ua|cn';
    // Scheme/www links grab everything up to whitespace; bare domains require a known TLD.
    const urlRegex = new RegExp(`(?:https?:\\/\\/|www\\.)[^\\s<>"]+|\\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*\\.(?:${tld})\\b(?:\\/[^\\s<>"]*)?(?:[?#][^\\s<>"]*)?`, 'gi');
    const parts: { text: string; url: string | null }[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    const matches: RegExpExecArray[] = [];
    while ((match = urlRegex.exec(content)) !== null) matches.push(match);
    for (const m of matches) {
      if (m.index > lastIndex) {
        parts.push({ text: content.slice(lastIndex, m.index), url: null });
      }
      // Trim punctuation that's part of the sentence, not the link
      const trimmed = m[0].replace(/[.,;:!?'")\]}]+$/, '');
      const leading = m[0].slice(0, m[0].length - trimmed.length);
      const href = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      parts.push({ text: trimmed, url: href });
      if (leading) parts.push({ text: leading, url: null });
      lastIndex = m.index + m[0].length;
    }
    if (lastIndex < content.length) {
      parts.push({ text: content.slice(lastIndex), url: null });
    }
    if (parts.length === 0) {
      return <span>{content}</span>;
    }
    return parts.map((part, i) => {
      if (part.url) {
        return (
          <a
            key={i}
            href={part.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-medium hover:opacity-80 transition-all break-all"
            style={{ color: mine ? '#e0f2fe' : '#0ea5e9' }}
            onClick={e => e.stopPropagation()}
          >
            {part.text}
          </a>
        );
      }
      return <span key={i}>{part.text}</span>;
    });
  }

  // Group messages by date and consecutive sender
  type MessageGroup = { date: string; items: { msg: Message; showAvatar: boolean; isFirst: boolean }[] };
  const grouped: MessageGroup[] = [];
  for (const msg of messages) {
    const date = formatDate(msg.created_at);
    let group = grouped[grouped.length - 1];
    if (!group || group.date !== date) {
      group = { date, items: [] };
      grouped.push(group);
    }
    const prev = group.items[group.items.length - 1];
    const sameSender = prev && prev.msg.sender_id === msg.sender_id;
    const closeInTime = prev && (new Date(msg.created_at).getTime() - new Date(prev.msg.created_at).getTime()) < 120_000;
    const isFirst = !sameSender || !closeInTime;
    group.items.push({ msg, showAvatar: isFirst, isFirst });
  }

  const canEditInfo = conversation.is_group || conversation.is_self_chat;

  return (
    <div
      className="flex flex-col h-full w-full overflow-hidden bg-slate-50 dark:bg-slate-950 relative transition-colors duration-300"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest('button, a, input, textarea, select, [role="dialog"], [contenteditable]')) return;
        inputRef.current?.focus();
      }}
    >
      {/* Header */}
      <div className="relative z-[60] flex-shrink-0 flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 dark:border-white/[0.05] bg-white dark:bg-slate-950">
        {onBack && (
          <button onClick={onBack} className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-all flex-shrink-0">
            <ArrowLeft size={20} />
          </button>
        )}
        <div
          className="flex-shrink-0 cursor-pointer"
          onClick={() => {
            if (conversation.is_self_chat) { if (canEditInfo) setShowEditInfo(true); }
            else if (conversation.is_group) setShowGroupInfo(true);
            else if (otherProfile) setShowProfile(otherProfile as Profile);
          }}
>
          {conversation.is_group ? (
            conversation.avatar_url ? (
              <img src={conversation.avatar_url} alt={convName} className="w-10 h-10 rounded-full object-cover shadow-md" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center shadow-md">
                <Users size={17} className="text-white" />
              </div>
            )
          ) : (
            <Avatar profile={displayProfile} size="md" showStatus={!conversation.is_self_chat} />
          )}
        </div>
        <div
          className="flex-1 min-w-0 cursor-pointer"
          onClick={() => {
            if (conversation.is_self_chat) { if (canEditInfo) setShowEditInfo(true); }
            else if (conversation.is_group) setShowGroupInfo(true);
            else if (otherProfile) setShowProfile(otherProfile as Profile);
          }}
>
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-slate-900 dark:text-white font-semibold text-[15px] truncate leading-tight">{convName}</p>
            <button onClick={event => { event.stopPropagation(); startLensReply(); }} className="w-7 h-7 rounded-lg flex items-center justify-center text-sky-500 hover:bg-sky-500/10 transition-colors flex-shrink-0" title="Select text to reply">
              <Reply size={14} />
            </button>
          </div>
          {conversation.is_group ? (
            <p className="text-slate-500 text-[12px]">{conversation.members?.length ?? 0} members</p>
          ) : !conversation.is_self_chat && (
            <p className="text-[12px] capitalize" style={{ color: effectiveStatus(otherProfile) === 'online' ? '#34d399' : '#64748b' }}>
              {effectiveStatus(otherProfile) === 'online'
                ? (otherProfile?.status_message ? `online · ${otherProfile.status_message}` : 'online')
                : `last seen ${formatLastSeenHeader(otherProfile?.last_seen)}`}
            </p>
          )}
        </div>

        {!conversation.is_self_chat && (
          <div className="flex items-center gap-1">
            <HeaderBtn title="Voice call" onClick={() => handleStartCall('audio')}><Phone size={16} /></HeaderBtn>
            <HeaderBtn title="Video call" onClick={() => handleStartCall('video')}><Video size={16} /></HeaderBtn>
          </div>
        )}

        {/* More menu */}
        <div className="relative z-[200]">
          <HeaderBtn title="More options" onClick={() => setShowMenu(s => !s)}>
            <MoreVertical size={18} />
          </HeaderBtn>
          {showMenu && (
            <>
              <div className="fixed inset-0 z-[90]" onPointerDown={() => setShowMenu(false)} />
              <div className="absolute right-0 top-11 z-[210] pointer-events-auto bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl py-1.5 w-56 overflow-hidden max-h-[70vh] overflow-y-auto">
                {!conversation.is_self_chat && conversation.is_group && (
                  <MenuItem icon={<Users size={14} />} onClick={() => { setShowMenu(false); setShowGroupInfo(true); }}>
                    Chat info & invite
                  </MenuItem>
                )}
                {!conversation.is_self_chat && !conversation.is_group && otherProfile && (
                  <MenuItem icon={<User size={14} />} onClick={() => { setShowMenu(false); setShowProfile(otherProfile as Profile); }}>
                    View profile
                  </MenuItem>
                )}
                {canEditInfo && (
                  <MenuItem icon={<Edit2 size={14} />} onClick={() => { setShowMenu(false); setShowEditInfo(true); }}>
                    {t('editChatInfo')}
                  </MenuItem>
                )}
                <MenuItem icon={showSavedOnly ? <BookmarkCheck size={14} className="text-sky-400" /> : <Bookmark size={14} />} onClick={() => { setShowMenu(false); setShowSavedOnly(s => !s); }}>
                  {showSavedOnly ? 'Show all messages' : 'Saved messages only'}
                </MenuItem>
                <MenuItem icon={<FolderOpen size={14} />} onClick={() => { setShowMenu(false); setShowFilesViewer(true); }}>
                  All files in chat
                </MenuItem>
                <MenuItem icon={<Bell size={14} />} onClick={() => { setShowMenu(false); setShowNotifSettings(true); }}>
                  Notification settings
                </MenuItem>
                <MenuItem icon={<MessageCircle size={14} />} onClick={() => { setShowMenu(false); setShowChatViewSettings(true); }}>
                  Chat opening position
                </MenuItem>
                <MenuItem icon={<Palette size={14} />} onClick={() => { setShowMenu(false); setShowWallpaperPicker(true); }}>
                  Wallpaper
                </MenuItem>
                <div className="my-1 h-px bg-slate-200 dark:bg-white/10" />
                <MenuItem icon={<Trash size={14} />} onClick={() => { setShowMenu(false); trashConversation(); }}>
                    {t('trashAction')}
                  </MenuItem>
                <MenuItem icon={<Trash2 size={14} />} onClick={deleteConversation} danger>
                  Delete chat for everyone
                </MenuItem>
                {!conversation.is_self_chat && (
                  <MenuItem icon={<LogOut size={14} />} onClick={() => { setShowMenu(false); leaveConversation(); }} danger>
                    {t('leaveChat')}
                  </MenuItem>
                )}
                {otherProfile && (
                  <MenuItem icon={<Bell size={14} />} onClick={() => { setShowMenu(false); handleNudge(); }}>
                    {nudged ? t('nudged') : t('nudge')}
                  </MenuItem>
                )}
                {otherProfile && (
                  <MenuItem icon={isBlocked ? <Check size={14} /> : <Ban size={14} />} onClick={() => { setShowMenu(false); toggleBlock(); }} danger={!isBlocked}>
                    {isBlocked ? t('unblockUser') : t('blockUser')}
                  </MenuItem>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <>
      <div className="relative flex-1 min-h-0 flex flex-col">
      {/* Messages */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        onPointerDown={lensActive ? onLensPointerDown : undefined}
        onPointerMove={lensActive ? onLensPointerMove : undefined}
        onPointerUp={lensActive ? onLensPointerUp : undefined}
        onPointerCancel={lensActive ? onLensPointerUp : undefined}
        onTouchStart={lensActive ? stopLensTouch : undefined}
        onTouchMove={lensActive ? stopLensTouch : undefined}
        onTouchEnd={lensActive ? stopLensTouch : undefined}
        className={`flex-1 overflow-y-auto overflow-x-hidden px-4 py-4 space-y-0.5 scrollbar-thin ${lensActive ? 'cursor-crosshair' : ''}`}
        style={{
          ...(wallpaper !== 'none' ? { background: getWallpaperCss(wallpaper) } : {}),
          ...(lensActive ? { touchAction: 'none' } : {}),
        }}
      >
        {importState?.status === 'pending' && importState.is_importer && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
            <Check size={14} className="flex-shrink-0 text-emerald-500" />
            <p className="text-[12px] text-emerald-700 dark:text-emerald-300">
              {importState.other_name
                ? `Chat imported. ${importState.other_name} can continue this conversation when they join Bubble with the same phone number.`
                : 'Chat imported. The other person can continue this conversation when they join Bubble with the same phone number.'}
            </p>
          </div>
        )}
        {pinnedTray.length > 0 && (
          <div className="mb-3 rounded-2xl border border-sky-500/20 bg-sky-500/[0.06] overflow-hidden">
            <div className="flex items-center gap-2 px-3 py-2 border-b border-sky-500/15">
              <Pin size={13} className="text-sky-500 flex-shrink-0" />
              <span className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 uppercase tracking-wider">Pinned</span>
              <span className="text-[11px] text-slate-400">{pinnedTray.length}</span>
            </div>
            <div className="max-h-44 overflow-y-auto scrollbar-thin divide-y divide-sky-500/10">
              {pinnedTray.map(({ pin, msg }) => (
                <div key={pin.id} className="flex items-center gap-2 px-3 py-2 hover:bg-sky-500/[0.06] transition-colors group/pin">
                  <button
                    onClick={() => { const el = document.querySelector(`[data-message-id="${msg.id}"]`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}
                    className="flex-1 min-w-0 text-left"
                  >
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                      {msg.sender_id === user?.id ? 'You' : getSenderName(msg)} · {getReplyPreview(msg)}
                    </p>
                    <p className="text-[12px] text-slate-900 dark:text-white truncate">{msg.content || msg.file_name || (msg.message_type === 'image' ? 'Photo' : 'Message')}</p>
                  </button>
                  <span className="text-[10px] text-slate-400 flex-shrink-0">{pin.scope === 'everyone' ? 'For all' : 'For you'}</span>
                  <button
                    onClick={() => unpinMessage(pin)}
                    title="Unpin"
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors flex-shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
        {grouped.map(group => (
          <div key={group.date}>
            <div className="flex items-center gap-3 my-4">
              <div className="flex-1 h-px bg-slate-200 dark:bg-white/[0.05]" />
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium px-2">{group.date}</span>
              <div className="flex-1 h-px bg-slate-200 dark:bg-white/[0.05]" />
            </div>
            {group.items.map(({ msg, isFirst, showAvatar }) => {
              if (showSavedOnly && !savedMsgIds.has(msg.id)) return null;
              const importMeta = importMetaMap.get(msg.id);
              const isMe = importMeta ? importMeta.from_me : msg.sender_id === user?.id;
              const originalSender = importMeta && !importMeta.from_me ? importMeta.original_sender : null;
              const reactions = msg.reactions ?? {};
              const replyTarget = msg.reply_to ? messages.find(m => m.id === msg.reply_to) : null;
              const isHovered = hoveredId === msg.id || touchMsgId === msg.id;

              return (
                <div
                  key={msg.id}
                  data-message-id={msg.id}
                  className={`flex items-end gap-2 group select-none ${isMe ? 'flex-row-reverse' : 'flex-row'} ${isFirst ? 'mt-3' : 'mt-0.5'}`}
                  style={{ WebkitTapHighlightColor: 'transparent' }}
                  onMouseEnter={() => setHoveredId(msg.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onTouchStart={() => { touchStartedAtRef.current = Date.now(); }}
                  onTouchEnd={() => { if (Date.now() - touchStartedAtRef.current < 350) setTouchMsgId(msg.id); }}
                >
                  {/* Avatar */}
                  <div className="w-8 flex-shrink-0 self-end">
                    {!isMe && showAvatar && (
                      <button onClick={() => msg.sender && setShowProfile(msg.sender as Profile)} className="hover:opacity-80 transition-opacity">
                        <Avatar profile={msg.sender as Profile} size="sm" />
                      </button>
                    )}
                  </div>

                  {/* Bubble */}
                  {(() => { const isMedia = msg.message_type === 'gif' || msg.message_type === 'image' || msg.message_type === 'file' || msg.message_type === 'iframe' || msg.message_type === 'code' || msg.message_type === 'location' || msg.message_type === 'doc' || msg.message_type === 'poll' || msg.message_type === 'form'; return (
                  <div className={`flex flex-col ${isMedia ? 'w-full' : 'w-fit max-w-[92%] sm:max-w-[min(92%,720px)]'} ${isMe ? 'items-end' : 'items-start'}`}>
                    {!isMe && conversation.is_group && isFirst && (
                      <button onClick={() => msg.sender && setShowProfile(msg.sender as Profile)} className="text-[11px] text-slate-500 font-medium mb-1 ml-1 hover:text-sky-500 transition-colors">{getSenderName(msg)}</button>
                    )}
                    {originalSender && isFirst && (
                      <span className="text-[11px] text-slate-500 font-medium mb-1 ml-1">{originalSender} <span className="opacity-60">(from WhatsApp)</span></span>
                    )}

                    {replyTarget && (
                      <div className="flex items-start gap-2 px-3 py-1.5 rounded-t-xl mb-[-6px] max-w-full bg-slate-100 dark:bg-slate-800/80">
                        <div className="w-0.5 self-stretch bg-sky-500 rounded-full flex-shrink-0" />
                        <p className="text-[11px] text-slate-400 whitespace-pre-wrap line-clamp-3">{msg.reply_excerpt || getReplyPreview(replyTarget)}</p>
                      </div>
                    )}

                    <div className={`relative rounded-2xl overflow-hidden ${msg.message_type === 'text' ? 'w-fit max-w-full min-w-[80px]' : ''} ${
                      msg.message_type === 'gif' || msg.message_type === 'image' || msg.message_type === 'voicemail' || msg.message_type === 'poll' || msg.message_type === 'form' || msg.message_type === 'iframe' || msg.message_type === 'money' || msg.message_type === 'code' || msg.message_type === 'location' || msg.message_type === 'doc' ? '' :
                      isMe ? 'bg-sky-500 text-white shadow-[0_1px_2px_rgba(2,132,199,0.25)]' : 'bg-slate-100 dark:bg-slate-800 dark:text-slate-100 text-slate-900 shadow-[0_1px_2px_rgba(15,23,42,0.06)]'
                    } ${replyTarget ? 'rounded-tl-md rounded-tr-md' : ''}`}>

                      {msg.message_type === 'text' && (
                        editingId === msg.id ? (
                          <div className="flex items-end gap-2 px-3 py-2 min-w-[220px] max-w-[min(70vw,560px)]">
                            <textarea
                              autoFocus
                              rows={Math.min(8, Math.max(2, editText.split('\n').length))}
                              value={editText}
                              onChange={e => setEditText(e.target.value)}
                              onKeyDown={e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) saveEdit(); if (e.key === 'Escape') setEditingId(null); }}
                              className="flex-1 min-h-[42px] max-h-48 resize-y bg-transparent text-current text-[14px] leading-relaxed focus:outline-none"
                            />
                            <button onClick={saveEdit} className="opacity-70 hover:opacity-100"><Check size={14} /></button>
                            <button onClick={() => setEditingId(null)} className="opacity-70 hover:opacity-100"><X size={14} /></button>
                          </div>
                        ) : (
                          <div className="px-3.5 py-2" data-no-translate data-msg-text={showOriginalIds.has(msg.id) ? (msg.content ?? '') : (translations[msg.id]?.translatedText ?? msg.content ?? '')} data-msg-id={msg.id}>
                                  <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">
                              {(msg.text_effect || msg.text_effect_spans?.length) && (showOriginalIds.has(msg.id) || !translations[msg.id]?.translatedText) ? <TextEffectText text={msg.content ?? ''} effect={msg.text_effect ?? null} spans={msg.text_effect_spans} /> : renderTextContent(showOriginalIds.has(msg.id) ? (msg.content ?? '') : (translations[msg.id]?.translatedText ?? msg.content ?? ''), isMe)}
                              {msg.edited_at && <span className="text-[10px] opacity-60 ml-1.5">(edited)</span>}
                            </p>
                            {translations[msg.id] && !showOriginalIds.has(msg.id) && (
                              <button
                                onClick={() => toggleShowOriginal(msg.id)}
                                className="flex items-center gap-1 mt-1 text-[10px] opacity-60 hover:opacity-90 transition-opacity"
                              >
                                <Languages size={10} />
                                Auto-translated from {translations[msg.id].detectedLangName ?? 'another language'}
                              </button>
                            )}
                            {translations[msg.id] && showOriginalIds.has(msg.id) && (
                              <button
                                onClick={() => toggleShowOriginal(msg.id)}
                                className="flex items-center gap-1 mt-1 text-[10px] opacity-60 hover:opacity-90 transition-opacity"
                              >
                                <Languages size={10} />
                                Show translation
                              </button>
                            )}
                            {translatingIds.has(msg.id) && !translations[msg.id] && (
                              <p className="text-[10px] opacity-50 mt-1">Translating...</p>
                            )}
                          </div>
                        )
                      )}

                      {msg.message_type === 'gif' && (msg.media_url || msg.gif_url) && (
                        isUploadedVideoMessage(msg) ? (
                          <div className="w-full">
                            <video
                              src={msg.media_url || msg.gif_url || ''}
                              controls
                              playsInline
                              preload="metadata"
                              className="w-full max-h-[460px] rounded-2xl bg-black"
                            />
                          </div>
                        ) : (
                          <GifMedia src={msg.media_url || msg.gif_url || ''} alt="GIF" mime={msg.file_mime} className="w-full max-h-[460px] object-contain rounded-2xl" />
                        )
                      )}

                      {msg.message_type === 'image' && msg.media_url && (
                        <img src={msg.media_url} alt="Image" className="w-full max-h-[520px] object-contain rounded-2xl" />
                      )}

                      {msg.message_type === 'file' && msg.media_url && (['application/pdf', 'text/html'].includes(msg.file_mime ?? '') || /\.(pdf|html?)$/i.test(msg.file_name ?? '')) && (
                        <iframe
                          src={msg.media_url}
                          title={msg.file_name ?? 'Attached file'}
                          sandbox="allow-scripts"
                          className="w-full h-[420px] border-0 bg-white"
                        />
                      )}

                      {msg.message_type === 'file' && msg.media_url && (
                        <a
                          href={msg.media_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex items-center gap-3 px-4 py-3 w-full min-w-[180px] ${isMe ? '' : ''}`}
                          onClick={e => e.stopPropagation()}
                        >
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            isMe ? 'bg-white/20' : 'bg-sky-500/20'
                          }`}>
                            <FileText size={18} className="text-current" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-medium text-current truncate">{msg.file_name ?? 'File'}</p>
                            <p className="text-[11px] opacity-60">{formatFileSize(msg.file_size)}</p>
                          </div>
                          <Download size={14} className="opacity-60 flex-shrink-0" />
                        </a>
                      )}

                      {msg.message_type === 'voicemail' && msg.media_url && (
                        <div className={`flex items-center gap-3 px-4 py-3 min-w-[180px] ${isMe ? 'bg-sky-500' : 'bg-slate-100 dark:bg-slate-800'}`}>
                          <button
                            onClick={() => toggleAudio(msg.id, msg.media_url!)}
                            className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                              isMe ? 'bg-white/20 hover:bg-white/30' : 'bg-sky-500/20 hover:bg-sky-500/30'
                            } transition-all`}
                          >
                            {playingId === msg.id ? <Pause size={15} className="text-current" /> : <Play size={15} className="text-current ml-0.5" />}
                          </button>
                          <div className="flex-1 flex items-center gap-0.5">
                            {Array.from({ length: 20 }).map((_, i) => (
                              <div key={i} className="w-0.5 rounded-full bg-slate-100 dark:bg-white/50" style={{ height: `${8 + Math.sin(i * 0.8) * 6}px` }} />
                            ))}
                          </div>
                          <Mic size={13} className="opacity-60 flex-shrink-0" />
                        </div>
                      )}

                      {msg.message_type === 'poll' && msg.content && user && (
                        <div className="w-full">
                          <PollMessage pollId={msg.content} userId={user.id} />
                        </div>
                      )}

                      {msg.message_type === 'form' && msg.content && user && (
                        <div className="w-full">
                          <FormMessage formId={msg.content} userId={user.id} />
                        </div>
                      )}

                      {msg.message_type === 'iframe' && msg.content && (
                        <EmbedFrame url={msg.content} file_name={msg.file_name} />
                      )}

                      {msg.message_type === 'location' && msg.content && (() => {
                        const [lat, lng] = msg.content.split(',').map(Number);
                        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
                        return (
                          <div className="w-full max-w-[min(360px,calc(100vw-3rem))]">
                            <LocationMap latitude={lat} longitude={lng} label={msg.file_name ?? 'Meeting point'} height={160} />
                          </div>
                        );
                      })()}

                      {msg.message_type === 'code' && msg.content && (() => {
                        const codeLang = msg.code_language || 'code';
                        const canPreviewCode = codeLang === 'html' || codeLang === 'iframe';
                        const codeMode = codeViewModes[msg.id] ?? (canPreviewCode ? 'preview' : 'raw');
                        const note = msg.file_name || null;
                        const activeTabCls = 'bg-white dark:bg-slate-700 text-sky-600 dark:text-sky-400 shadow-sm';
                        const inactiveTabCls = 'text-slate-500 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/5';
                        const headerCls = note ? 'flex items-center gap-1 px-2 py-1.5 bg-slate-100 dark:bg-white/[0.04] border-b border-slate-200 dark:border-white/[0.06]' : 'flex items-center gap-1 px-2 py-1.5 bg-slate-100 dark:bg-white/[0.04] rounded-t-2xl border-b border-slate-200 dark:border-white/[0.06]';
                        return (
                          <div className="w-full max-w-[min(640px,calc(100vw-3rem))]">
                            {note && (
                              <div className="flex items-start gap-2 px-3 py-2 bg-sky-500/10 dark:bg-sky-500/[0.08] rounded-t-2xl border border-b-0 border-sky-500/20 dark:border-sky-500/15">
                                <MessageCircle size={13} className="text-sky-500 flex-shrink-0 mt-0.5" />
                                <p className="text-[13px] text-slate-700 dark:text-sky-100 font-medium leading-snug break-words">{note}</p>
                              </div>
                            )}
                            <div className={headerCls}>
                              <div className="flex items-center gap-1.5 px-2 flex-shrink-0">
                                <div className="w-5 h-5 rounded-md bg-sky-500/15 flex items-center justify-center">
                                  <Code2 size={10} className="text-sky-500" />
                                </div>
                                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{codeLang}</span>
                              </div>
                              <div className="flex items-center gap-0.5 ml-1">
                                {canPreviewCode && (
                                  <button
                                    onClick={() => setCodeViewModes(prev => ({ ...prev, [msg.id]: 'preview' }))}
                                    className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium transition-all ${codeMode === 'preview' ? activeTabCls : inactiveTabCls}`}
                                  >
                                    <Eye size={11} /> Preview
                                  </button>
                                )}
                                <button
                                  onClick={() => setCodeViewModes(prev => ({ ...prev, [msg.id]: 'raw' }))}
                                  className={`flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-medium transition-all ${codeMode === 'raw' ? activeTabCls : inactiveTabCls}`}
                                >
                                  <Code2 size={11} /> Code
                                </button>
                              </div>
                              <button
                                onClick={() => setFullscreenCode({ code: msg.content!, language: codeLang, note })}
                                className="ml-auto w-7 h-7 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/5 transition-all"
                                title="Open fullscreen"
                              >
                                <Maximize2 size={12} />
                              </button>
                            </div>
                            <div className="bg-slate-950 dark:bg-black/40 rounded-b-2xl overflow-hidden border border-t-0 border-slate-200 dark:border-white/[0.06]" style={{ maxHeight: '320px' }}>
                              {canPreviewCode && codeMode === 'preview' ? (
                                <iframe
                                  srcDoc={msg.content}
                                  title="Code preview"
                                  sandbox="allow-scripts"
                                  className="w-full bg-white"
                                  style={{ height: '280px', border: 'none' }}
                                />
                              ) : (
                                <div className="overflow-auto scrollbar-thin" style={{ maxHeight: '320px' }}>
                                  <pre className="p-3 text-[12px] leading-relaxed font-mono text-sky-200 whitespace-pre-wrap break-words">
                                    <code>{msg.content}</code>
                                  </pre>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {msg.message_type === 'doc' && msg.doc_id && (
                        <button
                          onClick={async () => {
                            const { data } = await supabase
                              .from('chat_docs')
                              .select('*, editors:chat_doc_editors(user_id)')
                              .eq('id', msg.doc_id!)
                              .maybeSingle();
                            if (data) setActiveDoc(data as unknown as ChatDoc);
                            else bubbleToast('This doc could not be opened.', 'error');
                          }}
                          className="flex items-center gap-3 px-4 py-3.5 w-full text-left bg-gradient-to-br from-sky-500/10 to-indigo-500/10 hover:from-sky-500/20 hover:to-indigo-500/20 border border-sky-500/20 transition-all"
                        >
                          <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center flex-shrink-0">
                            <NotebookPen size={18} className="text-indigo-500" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[13px] font-semibold text-slate-900 dark:text-white truncate">{msg.content || msg.file_name || 'Shared doc'}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">Shared doc — tap to open & collaborate</p>
                          </div>
                          <Pencil size={14} className="text-sky-500 flex-shrink-0" />
                        </button>
                      )}

                      {msg.message_type === 'money' && (
                        <div className="min-w-[200px] rounded-2xl overflow-hidden border border-emerald-500/20">
                          <div className="bg-emerald-500/10 px-4 py-2.5 flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-emerald-500/20 flex items-center justify-center flex-shrink-0">
                              <DollarSign size={14} className="text-emerald-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-emerald-600 dark:text-emerald-400 font-semibold text-[12px]">
                                {isMe ? 'You sent' : 'You received'}
                              </p>
                              <p className="text-slate-900 dark:text-white font-bold text-[15px]">
                                {msg.content}
                              </p>
                            </div>
                          </div>
                          <div className="bg-white dark:bg-slate-800 px-4 py-2 flex items-center justify-between">
                            <span className="text-[10px] text-slate-500 dark:text-slate-400">via PayPal</span>
                            <span className="text-[10px] text-emerald-500 font-medium flex items-center gap-1">
                              <Check size={10} /> Completed
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Message metadata */}
                    <div className={`flex flex-wrap items-center gap-1 mt-1 max-w-full ${isMe ? 'justify-end' : 'justify-start'}`}>
                      {Object.entries(reactions).map(([emoji, users]) => (
                        <button
                          key={emoji}
                          onClick={() => toggleReaction(msg.id, emoji, reactions)}
                          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[12px] transition-all ${
                            users.includes(user?.id ?? '')
                              ? 'bg-sky-500/20 border border-sky-500/40'
                              : 'bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:bg-slate-200 dark:hover:bg-white/10'
                          }`}
                        >
                          <span>{emoji}</span>
                          {users.length > 1 && <span className="text-slate-500 dark:text-slate-400">{users.length}</span>}
                        </button>
                      ))}
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] text-slate-600">
                          {formatTime(msg.created_at)}
                        </span>
                        {isMe && !msg.id.startsWith('temp-') && (
                          msg.read_by && msg.read_by.length > 0 ? (
                            <span className="flex items-center" title={`Read by ${msg.read_by.length} ${msg.read_by.length === 1 ? 'person' : 'people'}`}>
                              <Eye size={12} className="text-sky-400" />
                            </span>
                          ) : (
                            <span className="flex items-center" title="Sent">
                              <Check size={12} className="text-slate-400" />
                            </span>
                          )
                        )}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className={`flex items-center gap-0.5 w-fit overflow-hidden transition-[max-height,opacity] duration-150 ${isMe ? 'self-end flex-row-reverse' : 'self-start flex-row'} ${isHovered ? 'max-h-8 opacity-100' : 'max-h-0 opacity-0 pointer-events-none'}`}>
                      <MsgAction onClick={() => { setReplyTo(msg); setReplyExcerpt(getReplyPreview(msg)); }} title="Reply">
                        <Reply size={13} />
                      </MsgAction>
                      {msg.message_type === 'text' && (
                        <MsgAction onClick={() => copyMessage(msg.content ?? '', msg.id)} title="Copy">
                          {copiedId === msg.id ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
                        </MsgAction>
                      )}
                      {msg.message_type === 'code' && (
                        <MsgAction onClick={() => copyMessage(msg.content ?? '', msg.id)} title="Copy code">
                          {copiedId === msg.id ? <Check size={13} className="text-green-400" /> : <Copy size={13} />}
                        </MsgAction>
                      )}
                      <MsgAction onClick={() => setPinPrompt(msg)} title="Pin message">
                        <Pin size={13} />
                      </MsgAction>
                      <MsgAction onClick={() => setShowEmojiFor(showEmojiFor === msg.id ? null : msg.id)} title="React">
                        <Smile size={13} />
                      </MsgAction>
                      <MsgAction onClick={() => toggleSaveMessage(msg)} title={savedMsgIds.has(msg.id) ? 'Unsave' : 'Save'}>
                        {savedMsgIds.has(msg.id) ? <BookmarkCheck size={13} className="text-sky-400" /> : <Bookmark size={13} />}
                      </MsgAction>
                      {(msg.message_type === 'image' || msg.message_type === 'gif') && (msg.media_url || msg.gif_url) && (
                        <MsgAction onClick={() => downloadMedia(msg.media_url || msg.gif_url || '', msg.id)} title="Download">
                          {copiedId === `dl-${msg.id}` ? <Check size={13} className="text-green-400" /> : <Download size={13} />}
                        </MsgAction>
                      )}
                      {isMe && ['text', 'code', 'iframe'].includes(msg.message_type) && (
                        <MsgAction onClick={() => { setEditingId(msg.id); setEditText(msg.content ?? ''); }} title="Edit message">
                          <Edit2 size={13} />
                        </MsgAction>
                      )}
                      {isMe && (
                        <MsgAction onClick={() => deleteMessage(msg.id)} title="Delete">
                          <Trash2 size={13} />
                        </MsgAction>
                      )}
                    </div>
                    <style>{`@keyframes receiptDot { 0%, 60%, 100% { opacity: 0.3; } 30% { opacity: 1; } }`}</style>
                  </div>
                  ); })()}

                </div>
              );
            })}
          </div>
        ))}

        {loadingOlder && (
          <div className="flex items-center justify-center py-3">
            <span className="text-[12px] text-slate-400 flex items-center gap-2"><BubbleLoader size={14} /> Loading previous messages…</span>
          </div>
        )}

        {messages.length === 0 && !loadingMessages && messageLoadError && (
          <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
            <p className="text-slate-900 dark:text-white font-semibold">Messages couldn't load</p>
            <p className="text-slate-500 text-sm">Check your connection and try again.</p>
            <button onClick={() => { setLoadingMessages(true); loadMessages(); }} className="px-4 py-2 rounded-full bg-sky-500 text-white text-sm font-medium hover:bg-sky-600 transition-colors">Try again</button>
          </div>
        )}

        {messages.length === 0 && !loadingMessages && !messageLoadError && (
          <div className="flex flex-col items-center justify-center h-full gap-3 py-16">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center">
              {conversation.is_group
                ? <Users size={22} className="text-slate-500 dark:text-slate-500" />
                : <Avatar profile={displayProfile} size="lg" />
              }
            </div>
            <p className="text-slate-900 dark:text-white font-semibold">
              {conversation.is_self_chat ? 'Your private notes' : conversation.is_group ? convName : `Chat with ${convName}`}
            </p>
            <p className="text-slate-500 text-sm">
              {conversation.is_self_chat ? 'Only you can see this.' : 'Send your first message!'}
            </p>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Reply selection overlay */}
      {lensActive && lensRect && (
        <div
          onTouchStart={stopLensTouch}
          onTouchMove={stopLensTouch}
          onTouchEnd={stopLensTouch}
          className="absolute pointer-events-none border-2 border-sky-400 bg-sky-400/10 rounded-2xl z-20 shadow-[0_0_0_4px_rgba(14,165,233,0.12),0_12px_32px_rgba(2,132,199,0.18)] backdrop-blur-[1px]"
          style={{
            left: lensRect.left,
            top: lensRect.top,
            width: lensRect.right - lensRect.left,
            height: lensRect.bottom - lensRect.top,
          }}
        >
          <div
            onPointerDown={e => beginLensDrag(e, 'move', lensRect)}
            className="absolute inset-0 pointer-events-auto touch-none cursor-move"
          />
          {LENS_HANDLES.map(h => (
            <div
              key={h.edge}
              onPointerDown={e => beginLensDrag(e, h.edge, lensRect)}
              className={`absolute w-7 h-7 flex items-center justify-center pointer-events-auto touch-none ${h.pos}`}
              style={{ cursor: h.cursor }}
            >
              <span className="w-4 h-4 rounded-full bg-white border-[3px] border-sky-500 shadow-[0_2px_10px_rgba(14,165,233,0.45)]" />
            </div>
          ))}
        </div>
      )}
      </div>

      {lensActive && (
        <div
          onTouchStart={stopLensTouch}
          onTouchMove={stopLensTouch}
          onTouchEnd={stopLensTouch}
          className="flex-shrink-0 px-3 py-2.5 bg-sky-500/10 border-t border-sky-500/20 flex flex-wrap items-center justify-between gap-2"
        >
          {lensRect ? (
            <div className="flex items-center gap-2">
              <div className="flex p-0.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10">
                {(['all', 'mine'] as const).map(scope => (
                  <button
                    key={scope}
                    onClick={() => setLensScope(scope)}
                    className={`px-3 py-1.5 rounded-lg text-[12px] font-medium transition-all ${
                      lensScope === scope ? 'bg-sky-500 text-white shadow' : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {scope === 'all' ? 'Everyone' : 'Only mine'}
                  </button>
                ))}
              </div>
              <span className="text-[12px] text-slate-600 dark:text-slate-300">{lensSelected.length} selected</span>
            </div>
          ) : (
            <span className="text-[12px] text-sky-600 dark:text-sky-400 font-medium flex items-center gap-1.5">
              <ScanText size={14} />
              Drag over messages to select them
            </span>
          )}
          <div className="flex items-center gap-2">
            <button
              onClick={closeLens}
              className="px-3 py-1.5 rounded-xl text-[12px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/10 transition-colors"
            >
              Cancel
            </button>
            {lensRect && (
              <button
                onClick={confirmLensReply}
                disabled={lensSelected.length === 0}
                className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[12px] font-semibold transition-all"
              >
                Reply
              </button>
            )}
          </div>
        </div>
      )}

      {/* Emoji reaction picker — fixed bottom sheet so it never gets clipped */}
      {showEmojiFor && (
        <>
          <div className="fixed inset-0 z-[80]" onClick={() => setShowEmojiFor(null)} />
          <div className="fixed bottom-0 left-0 right-0 z-[90] bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-white/10 rounded-t-3xl shadow-2xl p-4 pb-[max(1rem,env(safe-area-inset-bottom))] animate-in" style={{ animation: 'slideUp 0.2s ease-out' }}>
            <div className="w-10 h-1 bg-slate-300 dark:bg-white/20 rounded-full mx-auto mb-3" />
            <p className="text-center text-[13px] text-slate-500 dark:text-slate-400 mb-3">React with an emoji</p>
            <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5 max-w-md mx-auto">
              {EMOJI_LIST.map(e => (
                <button
                  key={e}
                  onClick={() => {
                    const targetMsg = messages.find(m => m.id === showEmojiFor);
                    if (targetMsg) toggleReaction(targetMsg.id, e, targetMsg.reactions ?? {});
                  }}
                  className="w-10 h-10 flex items-center justify-center hover:scale-125 hover:bg-slate-100 dark:hover:bg-white/10 rounded-xl transition-all text-[26px] leading-none"
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Scroll to bottom button + Smart Summary button */}
      {showScrollBtn && (
        <div className="absolute bottom-24 right-6 flex flex-col gap-2 z-10 items-end">
          <button
            onClick={() => { setShowSummary(true); }}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 flex items-center justify-center text-white shadow-lg transition-all active:scale-90"
            title="Smart summary"
            style={{ animation: 'summarySlideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1) both' }}
          >
            <BookOpen size={16} />
          </button>
          <button
            onClick={() => { scrollToBottom('smooth', true); inputRef.current?.focus(); }}
            className="w-8 h-8 rounded-full bg-slate-200/90 dark:bg-slate-700/90 hover:bg-slate-300 dark:hover:bg-slate-600 flex items-center justify-center text-slate-500 dark:text-slate-400 shadow-md transition-all active:scale-90"
            style={{ animation: 'arrowFadeIn 0.3s ease-out 0.25s both' }}
          >
            <ChevronDown size={16} />
          </button>
          <style>{`@keyframes summarySlideUp { 0% { opacity: 0; transform: translateY(44px) scale(0.8); } 100% { opacity: 1; transform: translateY(0) scale(1); } } @keyframes arrowFadeIn { 0% { opacity: 0; transform: translateY(8px); } 100% { opacity: 1; transform: translateY(0); } }`}</style>
        </div>
      )}

      {/* Typing indicator — above the text bar, only when someone is typing */}
      {typingUsers.length > 0 && (
        <div className="flex-shrink-0 px-4 pt-2 flex items-center gap-2">
          <span className="flex gap-0.5">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" style={{ animation: 'typingDot 1.2s ease-in-out infinite' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" style={{ animation: 'typingDot 1.2s ease-in-out infinite 0.15s' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400" style={{ animation: 'typingDot 1.2s ease-in-out infinite 0.3s' }} />
          </span>
          <span className="text-[12px] text-slate-500 dark:text-slate-400">
            {typingUsers.length === 1
              ? `${smartName(typingUsers[0], conversation.members ?? [])} is typing…`
              : typingUsers.length === 2
              ? `${smartName(typingUsers[0], conversation.members ?? [])} and ${smartName(typingUsers[1], conversation.members ?? [])} are typing…`
              : `${typingUsers.length} people are typing…`}
          </span>
          <style>{`@keyframes typingDot { 0%, 60%, 100% { opacity: 0.3; transform: translateY(0); } 30% { opacity: 1; transform: translateY(-2px); } }`}</style>
        </div>
      )}

      {/* Input area — mousedown here must not dismiss the Bubble keyboard, so
          send / GIF / mic / attach stay usable while it's open */}
      <div
        className="flex-shrink-0 border-t border-slate-200 dark:border-white/[0.05] bg-white/90 dark:bg-slate-950/90 backdrop-blur-sm px-2 sm:px-3 pt-2 sm:pt-2.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
        onMouseDown={e => e.stopPropagation()}
      >
        {replyMsg && (
          <div className="flex items-start gap-2 mb-2 px-3 py-2 bg-slate-100 dark:bg-white/5 rounded-xl border border-slate-200 dark:border-white/[0.05]">
            <Reply size={13} className="text-sky-400 flex-shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-sky-500">Replying to {replyMsg.sender_id === user?.id ? 'your message' : getSenderName(replyMsg)}</p>
              <p className="text-[12px] text-slate-400 whitespace-pre-wrap line-clamp-3">{replyExcerpt || replyMsg.reply_excerpt || getReplyPreview(replyMsg)}</p>
            </div>
            <button onClick={() => { setReplyTo(null); setReplyExcerpt(''); }} className="text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors">
              <X size={13} />
            </button>
          </div>
        )}

        <div className="flex items-end gap-1.5">
          {/* Attach button opens menu */}
          <button
            onClick={() => setShowAttachMenu(true)}
            disabled={uploadingFile}
            className="w-9 h-9 rounded-full flex-shrink-0 flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-300 transition-all"
            title="Attach"
          >
            {uploadingFile ? (
              <BubbleLoader size={22} />
            ) : (
              <Paperclip size={18} />
            )}
          </button>
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileUpload} />

          {/* Text area */}
          <div className="flex-1 relative flex flex-col bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.07] hover:border-white/[0.12] focus-within:border-sky-500/50 rounded-2xl px-3 py-2 transition-all">
            {pastedCode && !showCodePreview && (
              <div className="flex items-center gap-2 mb-1.5 px-2 py-1.5 bg-sky-500/10 rounded-lg border border-sky-500/20">
                {pastedLang === 'iframe' ? <Link2 size={13} className="text-sky-500 flex-shrink-0" /> : <Code2 size={13} className="text-sky-500 flex-shrink-0" />}
                <span className="text-[11px] text-sky-600 dark:text-sky-400 font-medium truncate flex-1">
                  {pastedLang === 'iframe' ? 'Embed code' : `${pastedLang} snippet`} ready to send
                </span>
                {(pastedLang === 'html' || pastedLang === 'iframe') && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold flex-shrink-0">
                    VISUAL + CODE
                  </span>
                )}
                <button onClick={() => { setShowCodePreview(true); }} className="text-[11px] text-sky-500 hover:text-sky-400 font-medium transition-colors flex-shrink-0">Preview</button>
                <button onClick={() => { setPastedCode(''); setPastedLang(''); }} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors flex-shrink-0">
                  <X size={12} />
                </button>
              </div>
            )}
            <textarea
              ref={inputRef}
              value={text}
              onChange={e => handleComposerChange(e.target.value)}
              onFocus={() => { if (messageKeyboard === 'bubble') setBubbleKeyboardOpen(true); }}
              onSelect={e => {
                const { selectionStart, selectionEnd } = e.currentTarget;
                setSelection(selectionStart !== selectionEnd ? { start: selectionStart, end: selectionEnd } : null);
              }}
              inputMode={messageKeyboard === 'bubble' ? 'none' : undefined}
              onKeyDown={(e) => {
                handleKeyDown(e);
              }}
              onPaste={handlePaste}
              onBlur={() => { if (!text.trim()) clearTyping(); }}
              placeholder={isBlocked ? t('blockedPlaceholder') : t('messagePlaceholder')}
              disabled={isBlocked}
              rows={1}
              className="w-full min-h-[22px] bg-transparent text-[14px] leading-6 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-600 focus:outline-none resize-none scrollbar-thin disabled:opacity-50"
              onInput={e => resizeComposer(e.currentTarget)}
            />
            {messageKeyboard === 'bubble' && (
              <KeyboardPassword
                label="Message"
                value={text}
                onChange={handleComposerChange}
                onSubmit={sendMessage}
                active={bubbleKeyboardOpen}
                composer
                textEffect={textEffect}
                selection={selection}
                onTextEffectChange={applyComposerEffect}
                onDismiss={() => setBubbleKeyboardOpen(false)}
                cursorAtEnd
                showField={false}
              />
            )}
          </div>

          {/* Right buttons */}
          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={() => setShowGifPicker(s => !s)}
              disabled={!!profile?.is_suspended}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                showGifPicker ? 'bg-sky-500/20 text-sky-400' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-300'
              }`}
              title="GIFs"
            >
              <Smile size={18} />
            </button>
            <button
              onClick={toggleDictation}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                listening ? 'bg-sky-500/20 text-sky-400 animate-pulse' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-300'
              }`}
              title={listening ? 'Stop dictation' : 'Dictate text'}
            >
              <Mic size={18} />
            </button>
            <button
              onClick={() => sendMessage()}
              disabled={!text.trim() || sending || isBlocked}
              className="w-9 h-9 rounded-full bg-sky-500 hover:bg-sky-400 disabled:bg-slate-200 dark:disabled:bg-slate-700 dark:disabled:text-slate-500 flex items-center justify-center text-white transition-all shadow-lg shadow-sky-500/20"
            >
              <Send size={16} />
            </button>
          </div>
        </div>

        {showGifPicker && (
          <div className="mt-2">
            <GifPicker
              onSelect={sendGif}
              onClose={() => setShowGifPicker(false)}
              conversationId={conversation.id}
              onOpenStudio={() => { setShowGifPicker(false); onOpenGifStudio(); }}
            />
          </div>
        )}
      </div>
      </>

      {/* Edit chat info modal */}
      {showEditInfo && canEditInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-200 dark:border-white/5">
              <h2 className="text-slate-900 dark:text-white font-bold text-lg">Edit Chat Info</h2>
              <button onClick={() => setShowEditInfo(false)} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:bg-white/10 flex items-center justify-center text-slate-400 hover:text-slate-900 dark:hover:text-white transition-all">
                <X size={16} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              {conversation.is_group && (
                <div className="flex flex-col items-center gap-3">
                  <div
                    className="relative w-20 h-20 rounded-full bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center cursor-pointer overflow-hidden group"
                    onClick={() => avatarInputRef.current?.click()}
                  >
                    {editAvatarUrl ? (
                      <img src={editAvatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <Users size={28} className="text-white" />
                    )}
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      {uploadingAvatar ? <BubbleLoader size={22} /> : <Camera size={18} className="text-white" />}
                    </div>
                    <input ref={avatarInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
                  </div>
                  <p className="text-slate-500 text-xs">Tap to change photo</p>
                </div>
              )}
              <div className="bg-slate-100 dark:bg-white/5 rounded-xl px-4 py-3">
                <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Chat name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  placeholder="Enter chat name..."
                  className="block w-full mt-1 bg-transparent text-slate-900 dark:text-white placeholder-slate-500 dark:placeholder-slate-500 text-[15px] focus:outline-none"
                  autoFocus
                />
              </div>
              <button
                onClick={saveEditInfo}
                className="w-full py-3 bg-sky-500 hover:bg-sky-400 text-white font-semibold rounded-xl transition-all"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Chat info modal — members, invite QR/link, ownership */}
      {showGroupInfo && !conversation.is_self_chat && (
        <GroupInfoModal
          conversation={conversation}
          onClose={() => setShowGroupInfo(false)}
          onMembersChanged={() => onMembersChanged?.()}
        />
      )}

      {/* Leave chat confirmation modal */}
      {showLeaveConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="px-6 pt-6 pb-2 text-center">
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <LogOut size={24} className="text-red-400" />
              </div>
              <h2 className="text-slate-900 dark:text-white font-bold text-lg mb-2">Leave chat?</h2>
              <p className="text-slate-400 text-[14px] leading-relaxed">
                You will be removed from this conversation and it will disappear from your chats. Someone can add you back later.
              </p>
            </div>
            <div className="flex gap-3 p-6 pt-4">
              <button
                onClick={() => setShowLeaveConfirm(false)}
                className="flex-1 py-3 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.10] text-slate-900 dark:text-white font-semibold text-[14px] rounded-xl transition-all border border-slate-200 dark:border-white/[0.06]"
              >
                Cancel
              </button>
              <button
                onClick={confirmLeave}
                className="flex-1 py-3 bg-red-500 hover:bg-red-400 text-white font-semibold text-[14px] rounded-xl transition-all shadow-lg shadow-red-500/20"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete chat confirmation modal — removes the conversation for everyone */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="px-6 pt-6 pb-2 text-center">
              <div className="w-14 h-14 rounded-2xl bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={24} className="text-red-400" />
              </div>
              <h2 className="text-slate-900 dark:text-white font-bold text-lg mb-2">Delete chat for everyone?</h2>
              <p className="text-slate-400 text-[14px] leading-relaxed">
                This permanently deletes the conversation, every message in it, and all shared photos and files for you and everyone else. This cannot be undone.
              </p>
            </div>
            <div className="flex gap-3 p-6 pt-4">
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-3 bg-slate-100 dark:bg-white/[0.06] hover:bg-slate-200 dark:hover:bg-white/[0.10] text-slate-900 dark:text-white font-semibold text-[14px] rounded-xl transition-all border border-slate-200 dark:border-white/[0.06]"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                className="flex-1 py-3 bg-red-500 hover:bg-red-400 text-white font-semibold text-[14px] rounded-xl transition-all shadow-lg shadow-red-500/20"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          profile={showProfile}
          conversationId={conversation.id}
          onClose={() => setShowProfile(null)}
        />
      )}

      {showAttachMenu && (
        <AttachMenu
          hasPayPal={!!myPayPalEmail && !!recipientPayPalEmail && !conversation.is_group && !conversation.is_self_chat}
          onClose={() => setShowAttachMenu(false)}
          onSelect={(opt) => {
            setShowAttachMenu(false);
            if (opt === 'file') fileInputRef.current?.click();
            else if (opt === 'voice') setShowVoiceRecorder(true);
            else if (opt === 'iframe') setShowIframeModal(true);
            else if (opt === 'poll') setShowPollCreator(true);
            else if (opt === 'form') setShowFormCreator(true);
            else if (opt === 'selfie') setShowSelfieModal(true);
            else if (opt === 'money') setShowSendMoney(true);
            else if (opt === 'gif') setShowGifPicker(true);
            else if (opt === 'location') setShowLocationPicker(true);
            else if (opt === 'doc') setShowDocCreator(true);
          }}
        />
      )}

      {autofillSuggestion && (
        <div className="absolute bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+4.5rem))] left-1/2 -translate-x-1/2 z-[70] w-full max-w-sm px-4">
          <div className="bg-slate-800 dark:bg-slate-700 text-white rounded-2xl shadow-2xl p-3.5 flex items-start gap-3 animate-in" style={{ animation: 'slideUp 0.25s ease-out' }}>
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 flex items-center justify-center flex-shrink-0">
              <Phone size={14} className="text-sky-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-white">
                Save this to your contact info for {autofillSuggestion.senderName}?
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {CONTACT_DETAIL_FIELDS
                  .filter(f => autofillSuggestion.info[f.key])
                  .map(f => `${f.label}: ${autofillSuggestion.info[f.key]}`)
                  .join(' · ')}
              </p>
              <div className="flex gap-2 mt-2">
                <button
                  onClick={async () => {
                    if (!user) return;
                    const patch = Object.fromEntries(
                      Object.entries(autofillSuggestion.info).filter(([, v]) => v),
                    ) as Partial<ContactDetails>;
                    await saveContactDetails(user.id, autofillSuggestion.senderId, patch);
                    setAutofillSuggestion(null);
                  }}
                  className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-white text-[12px] font-semibold rounded-lg transition-colors"
                >
                  Save
                </button>
                <button
                  onClick={() => setAutofillSuggestion(null)}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-slate-300 text-[12px] font-medium rounded-lg transition-colors"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showLocationPicker && (
        <LocationPicker
          onClose={() => setShowLocationPicker(false)}
          onPick={(lat, lng, label) => {
            setShowLocationPicker(false);
            sendMessage('location', { content: `${lat},${lng}`, file_name: label });
          }}
        />
      )}

      {showVoiceRecorder && (
        <div className="fixed inset-0 z-[11000] flex items-end justify-center p-4 pb-[max(6rem,calc(env(safe-area-inset-bottom)+5.5rem))] bg-black/40 backdrop-blur-[2px]" onClick={() => setShowVoiceRecorder(false)}>
          <div className="w-full max-w-md" onClick={e => e.stopPropagation()}>
            <VoiceRecorder
              onSend={handleVoiceSend}
              onCancel={() => setShowVoiceRecorder(false)}
            />
          </div>
        </div>
      )}

      {showPollCreator && (
        <PollCreator
          onSubmit={handleSendPoll}
          onClose={() => setShowPollCreator(false)}
        />
      )}

      {showFormCreator && (
        <FormCreator
          onSubmit={handleSendForm}
          onClose={() => setShowFormCreator(false)}
        />
      )}

      {/* Shared doc creation: title + pick who can edit */}
      {showDocCreator && (
        <DocCreator
          members={conversation.members ?? []}
          currentUserId={user?.id ?? ''}
          onCreate={async (title, editorIds) => {
            setShowDocCreator(false);
            await handleCreateDoc(title, editorIds);
          }}
          onClose={() => setShowDocCreator(false)}
        />
      )}

      {showIframeModal && (
        <IframeModal
          onSubmit={handleSendIframe}
          onClose={() => setShowIframeModal(false)}
        />
      )}

      {/* Pin dialog: pick who sees the pin */}
      {pinPrompt && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setPinPrompt(null)}>
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/5">
              <h2 className="text-slate-900 dark:text-white font-bold text-[16px]">Pin message</h2>
              <button onClick={() => setPinPrompt(null)} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors">
                <X size={15} />
              </button>
            </div>
            <div className="px-5 py-4">
              <p className="text-[13px] text-slate-500 dark:text-slate-400 mb-3 line-clamp-2">
                {getReplyPreview(pinPrompt) || (pinPrompt.content || pinPrompt.file_name || 'Message')}
              </p>
              <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">Who can see this pin?</p>
              {(['self', 'everyone'] as const).map(scope => (
                <button
                  key={scope}
                  onClick={() => { setPinOrderPrompt({ msg: pinPrompt, scope }); setPinPrompt(null); }}
                  className="w-full text-left p-3 mb-2 rounded-2xl border border-slate-200 dark:border-white/10 hover:border-sky-400/60 hover:bg-sky-500/5 transition-all"
                >
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                    {scope === 'self' ? 'Only for me' : 'For everyone'}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {scope === 'self' ? 'Pinned in your list only — others never see it.' : 'Shows in the pinned tray for all chat members.'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pin order prompt: choose position 1, 2, 3… */}
      {pinOrderPrompt && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setPinOrderPrompt(null)}>
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/5">
              <h2 className="text-slate-900 dark:text-white font-bold text-[16px]">Pin position</h2>
              <button onClick={() => setPinOrderPrompt(null)} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors">
                <X size={15} />
              </button>
            </div>
            <div className="p-5">
              <p className="text-[12px] text-slate-500 dark:text-slate-400 mb-3">Pick where this pin should appear in your pinned list.</p>
              <div className="flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map(n => (
                  <button
                    key={n}
                    onClick={() => { void pinMessage(pinOrderPrompt.msg, pinOrderPrompt.scope, n); }}
                    className="w-11 h-11 rounded-xl border border-slate-200 dark:border-white/10 text-[14px] font-semibold text-slate-700 dark:text-slate-200 hover:border-sky-500 hover:bg-sky-500/10 hover:text-sky-600 dark:hover:text-sky-400 transition-all"
                  >
                    {n}
                  </button>
                ))}
                <button
                  onClick={() => { void pinMessage(pinOrderPrompt.msg, pinOrderPrompt.scope); }}
                  className="px-4 h-11 rounded-xl bg-sky-500 text-white text-[13px] font-semibold hover:bg-sky-400 transition-all"
                >
                  Add to end
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared doc collaboration modal */}
      {activeDoc && (
        <DocCollab
          doc={activeDoc}
          members={conversation.members ?? []}
          onClose={() => setActiveDoc(null)}
        />
      )}

      {showCodePreview && pastedCode && (
        <CodePreviewModal
          code={pastedCode}
          language={pastedLang}
          onSubmit={handleSendCode}
          onClose={() => { setShowCodePreview(false); setPastedCode(''); setPastedLang(''); }}
        />
      )}

      {showSelfieModal && (
        <SelfieModal
          onCapture={handleSelfieCapture}
          onClose={() => setShowSelfieModal(false)}
        />
      )}


      {showSendMoney && otherProfile && user && (
        <SendMoneyModal
          recipientId={otherProfile.user_id}
          recipientName={otherProfile.display_name}
          senderPayPalEmail={myPayPalEmail ?? ''}
          onSent={handleMoneyDone}
          onClose={() => setShowSendMoney(false)}
        />
      )}

      {(undoDelete || undoEdit) && (
        <div
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] bg-slate-800 dark:bg-slate-700 text-white rounded-full shadow-2xl flex items-center gap-3 pl-4 pr-2 py-2 animate-in"
          style={{ animation: 'slideUp 0.2s ease-out' }}
        >
          <span className="text-[13px] font-medium">{undoEdit ? 'Message edited' : 'Message deleted'}</span>
          <button
            onClick={undoEdit ? undoEditMessage : undoDeleteMessage}
            className="text-sky-400 hover:text-sky-300 text-[13px] font-bold transition-colors px-3 py-1 rounded-full hover:bg-white/10"
          >
            Undo
          </button>
          <button
            onClick={() => {
              if (undoEdit) { clearTimeout(undoEdit.timer); setUndoEdit(null); }
              if (undoDelete) { clearTimeout(undoDelete.timer); setUndoDelete(null); }
            }}
            className="w-6 h-6 rounded-full flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10 transition-all"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {showSummary && (
        <ConversationSummaryModal
          conversationId={conversation.id}
          conversationName={convName}
          lastReadAt={lastReadAt}
          onClose={() => setShowSummary(false)}
        />
      )}

      {fullscreenCode && (
        <FullscreenCodeViewer
          code={fullscreenCode.code}
          language={fullscreenCode.language}
          note={fullscreenCode.note}
          onClose={() => setFullscreenCode(null)}
        />
      )}

      {showFilesViewer && (
        <FilesViewer conversationId={conversation.id} onClose={() => setShowFilesViewer(false)} />
      )}

      {showChatViewSettings && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => setShowChatViewSettings(false)}>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-3xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={event => event.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-white/5">
              <h2 className="text-slate-900 dark:text-white font-bold text-lg">Chat opening position</h2>
              <button onClick={() => setShowChatViewSettings(false)} className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400"><X size={16} /></button>
            </div>
            <div className="p-5 space-y-2">
              <p className="text-[12px] text-slate-500 dark:text-slate-400 mb-3">Choose where this chat starts when you open it.</p>
              {([['last_read', 'Start at last read', 'Show the first unread message at the top.'], ['bottom', 'Always show newest', 'Open at the bottom of the chat.']] as const).map(([value, title, description]) => (
                <button key={value} onClick={() => { saveOpenPosition(value); setShowChatViewSettings(false); }} className={`w-full text-left p-3 rounded-2xl border transition-all ${openPosition === value ? 'border-sky-500 bg-sky-500/10' : 'border-slate-200 dark:border-white/10 hover:border-sky-400/50'}`}>
                  <p className="text-[13px] font-semibold text-slate-900 dark:text-white">{title}</p>
                  <p className="text-[11px] text-slate-500 mt-1">{description}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showNotifSettings && (
        <NotificationSettings conversationId={conversation.id} onClose={() => setShowNotifSettings(false)} />
      )}

      {showWallpaperPicker && (
        <WallpaperPicker
          conversationId={conversation.id}
          isGroup={conversation.is_group}
          isCreator={conversation.created_by === user?.id}
          onWallpaperChange={id => {
            setWallpaper(id);
            try { localStorage.setItem(`bubble-wallpaper-${conversation.id}`, id); } catch { /* ignore */ }
          }}
          onClose={() => setShowWallpaperPicker(false)}
        />
      )}
    </div>
  );
}

function FullscreenCodeViewer({ code, language, note, onClose }: { code: string; language: string; note: string | null; onClose: () => void }) {
  const [view, setView] = useState<'preview' | 'raw'>(language === 'html' || language === 'iframe' ? 'preview' : 'raw');
  const canPreview = language === 'html' || language === 'iframe';

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-slate-950">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-slate-900 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 flex items-center justify-center">
            <Code2 size={16} className="text-sky-500" />
          </div>
          <div>
            <h2 className="text-white font-bold text-[15px]">Code Viewer</h2>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] text-slate-400 uppercase tracking-wider font-semibold">{language}</span>
              {canPreview && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 font-medium">
                  Visual + Code
                </span>
              )}
            </div>
          </div>
        </div>
        <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors">
          <X size={18} />
        </button>
      </div>

      {/* Note at top */}
      {note && (
        <div className="flex items-start gap-2 px-5 py-3 bg-sky-500/10 border-b border-sky-500/15 flex-shrink-0">
          <MessageCircle size={15} className="text-sky-400 flex-shrink-0 mt-0.5" />
          <p className="text-[14px] text-sky-100 font-medium leading-snug break-words">{note}</p>
        </div>
      )}

      {/* Tab toggle */}
      {canPreview && (
        <div className="flex gap-1 p-1 mx-5 mt-4 bg-white/5 rounded-xl flex-shrink-0 max-w-xs">
          <button
            onClick={() => setView('preview')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-[13px] font-medium transition-all ${
              view === 'preview' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400'
            }`}
          >
            <Eye size={14} /> Visual Preview
          </button>
          <button
            onClick={() => setView('raw')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-[13px] font-medium transition-all ${
              view === 'raw' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400'
            }`}
          >
            <Code2 size={14} /> Source Code
          </button>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 p-5 overflow-hidden">
        <div className="bg-black/40 rounded-2xl border border-white/10 overflow-hidden h-full">
          {canPreview && view === 'preview' ? (
            <iframe
              srcDoc={code}
              title="Code preview"
              sandbox="allow-scripts"
              className="w-full bg-white"
              style={{ height: '100%', border: 'none' }}
            />
          ) : (
            <div className="overflow-auto scrollbar-thin h-full">
              <pre className="p-5 text-[13px] leading-relaxed font-mono text-sky-200 whitespace-pre-wrap break-words">
                <code>{code}</code>
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function HeaderBtn({ children, title, onClick }: { children: React.ReactNode; title?: string; onClick?: () => void }) {
  return (
    <button
      title={title}
      onClick={onClick}
      className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-300 transition-all"
    >
      {children}
    </button>
  );
}

function MsgAction({ children, onClick, title }: { children: React.ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="w-7 h-7 rounded-lg flex items-center justify-center transition-all text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-200"
    >
      {children}
    </button>
  );
}

function MenuItem({ icon, children, onClick, danger }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-4 py-2.5 text-[14px] font-medium transition-all ${
        danger ? 'text-red-400 hover:bg-red-500/10' : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
      }`}
    >
      <span className={danger ? 'text-red-400' : 'text-slate-500 dark:text-slate-400'}>{icon}</span>
      {children}
    </button>
  );
}

function getEmbedInfo(raw: string): { src: string; thumb: string | null; isVideo: boolean; height: number } {
  let u = raw;
  const srcMatch = u.match(/src=["']([^"']+)["']/i);
  if (srcMatch) u = srcMatch[1];

  // YouTube
  const ytMatch = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([^&?#/]+)/);
  if (ytMatch) {
    return {
      src: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1`,
      thumb: `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`,
      isVideo: true,
      height: 400,
    };
  }

  // Spotify
  if (u.includes('spotify.com')) {
    if (u.includes('/embed/')) return { src: u, thumb: null, isVideo: false, height: 380 };
    let s = u.split('?')[0];
    s = s.replace('open.spotify.com/', 'open.spotify.com/embed/');
    return { src: s, thumb: null, isVideo: false, height: 380 };
  }

  // SoundCloud
  if (u.includes('soundcloud.com') && !u.includes('w.soundcloud.com')) {
    return {
      src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(u)}&color=%23ff5500&auto_play=false`,
      thumb: null,
      isVideo: false,
      height: 400,
    };
  }

  // TikTok
  if (u.includes('tiktok.com') && !u.includes('embed')) {
    const tm = u.match(/tiktok\.com\/@([^/]+)\/video\/(\d+)/);
    if (tm) return { src: `https://www.tiktok.com/embed/v2/${tm[2]}`, thumb: null, isVideo: true, height: 400 };
  }

  // Vimeo
  const vimeoMatch = u.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return { src: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1`, thumb: null, isVideo: true, height: 400 };

  return { src: u, thumb: null, isVideo: false, height: 240 };
}

function EmbedFrame({ url, file_name }: { url: string; file_name: string | null }) {
  const [activated, setActivated] = useState(false);
  const info = getEmbedInfo(url);
  const displayUrl = url.includes('src=') ? (url.match(/src=["']([^"']+)["']/i)?.[1] ?? url) : url;
  // Drag the bottom edge to resize. Stored locally per embed so it sticks.
  const sizeKey = `bubble-embed-size-${displayUrl}`;
  const [height, setHeight] = useState<number | null>(() => {
    try { const v = localStorage.getItem(sizeKey); return v ? Number(v) : null; } catch { return null; }
  });
  const [resizing, setResizing] = useState(false);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  function beginResize(e: React.PointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { startY: e.clientY, startH: height ?? info.height };
    setResizing(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }
  function moveResize(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const next = Math.min(2000, Math.max(160, dragRef.current.startH + (e.clientY - dragRef.current.startY)));
    setHeight(next);
  }
  function endResize() {
    dragRef.current = null;
    setResizing(false);
    setHeight(h => {
      if (h != null) { try { localStorage.setItem(sizeKey, String(h)); } catch { /* ignore */ } }
      return h;
    });
  }

  const currentHeight = height ?? info.height;

  if (activated || !info.isVideo) {
    return (
      <div className="p-1.5 space-y-1.5 w-full">
        <div className="flex items-center gap-2 px-1.5">
          <ExternalLink size={13} className="text-purple-400 flex-shrink-0" />
          <p className="opacity-70 text-[11px] truncate">{file_name || url}</p>
        </div>
        <div className="relative w-full" style={{ height: currentHeight }}>
          <iframe
            src={info.src}
            allow="clipboard-write; encrypted-media; fullscreen; picture-in-picture; web-share; autoplay"
            allowFullScreen
            className="w-full h-full rounded-xl border-0"
            title={file_name || 'Embed'}
            loading="lazy"
            tabIndex={-1}
          />
          {/* Drag handle at the bottom edge to resize the embed */}
          <div
            onPointerDown={beginResize}
            onPointerMove={moveResize}
            onPointerUp={endResize}
            onPointerCancel={endResize}
            title="Drag to resize"
            className="absolute bottom-0 left-0 right-0 h-2.5 cursor-ns-resize z-10 flex items-end justify-center touch-none"
          >
            <span className={`w-16 h-1.5 rounded-full mb-0.5 transition-colors ${resizing ? 'bg-purple-400' : 'bg-white/50 dark:bg-white/25 hover:bg-purple-400'}`} />
          </div>
        </div>
        <a
          href={displayUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-purple-400 hover:text-purple-300 text-[11px] transition-colors px-1.5"
        >
          <ExternalLink size={11} /> Open in browser
        </a>
      </div>
    );
  }

  // Click-to-play thumbnail for video embeds
  return (
    <div className="p-1.5 space-y-1.5 w-full">
      <div className="flex items-center gap-2 px-1.5">
        <ExternalLink size={13} className="text-purple-400 flex-shrink-0" />
        <p className="opacity-70 text-[11px] truncate">{file_name || url}</p>
      </div>
      <button
        onClick={() => setActivated(true)}
        className="relative w-full rounded-xl overflow-hidden group"
        style={{ height: info.height }}
      >
        {info.thumb ? (
          <img
            src={info.thumb}
            alt={file_name ?? 'Video thumbnail'}
            className="absolute inset-0 w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 bg-slate-800 dark:bg-slate-700" />
        )}
        <div className="absolute inset-0 bg-black/30 group-hover:bg-black/20 transition-all flex items-center justify-center">
          <div className="w-16 h-16 rounded-full bg-red-600/90 group-hover:bg-red-500 group-hover:scale-110 transition-all flex items-center justify-center shadow-2xl">
            <Play size={28} className="text-white ml-1" fill="white" />
          </div>
        </div>
      </button>
      <a
        href={displayUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1.5 text-purple-400 hover:text-purple-300 text-[11px] transition-colors px-1.5"
      >
        <ExternalLink size={11} /> Open in browser
      </a>
    </div>
  );
}
