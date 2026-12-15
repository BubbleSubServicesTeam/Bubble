#!/usr/bin/env node
/**
 * Bubble terminal client.
 *
 * Run:   node terminal/bubble.js
 * Setup: npm run terminal   (or: node terminal/bubble.js)
 *
 * Env (all optional — defaults point at the public Bubble backend):
 *   VITE_SUPABASE_URL / BUBBLE_SUPABASE_URL
 *   VITE_SUPABASE_ANON_KEY / BUBBLE_SUPABASE_ANON_KEY
 *   BUBBLE_APP_ORIGIN (default https://bubble.bolt.host)
 */
import { createClient } from '@supabase/supabase-js';
import { createInterface } from 'node:readline/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { randomBytes } from 'node:crypto';

// ---------- config ----------

// Load ./.env from the project root so "npm run terminal" works with zero setup.
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
    }
  }
}

const env = (key, fallbackKey) => process.env[key] ?? process.env[fallbackKey];
const SUPABASE_URL = env('BUBBLE_SUPABASE_URL', 'VITE_SUPABASE_URL');
const SUPABASE_KEY = env('BUBBLE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_ANON_KEY');
const APP_ORIGIN = process.env.BUBBLE_APP_ORIGIN ?? 'https://bubble.bolt.host';
const AUTH_FN = `${SUPABASE_URL}/functions/v1/terminal-auth`;

const CONFIG_DIR = join(homedir(), '.bubble');
const SESSION_FILE = join(CONFIG_DIR, 'session.json');

// ---------- style ----------

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = useColor ? {
  dim: s => `\x1b[2m${s}\x1b[0m`,
  bold: s => `\x1b[1m${s}\x1b[0m`,
  cyan: s => `\x1b[36m${s}\x1b[0m`,
  sky: s => `\x1b[38;5;39m${s}\x1b[0m`,
  green: s => `\x1b[32m${s}\x1b[0m`,
  red: s => `\x1b[31m${s}\x1b[0m`,
  yellow: s => `\x1b[33m${s}\x1b[0m`,
  gray: s => `\x1b[90m${s}\x1b[0m`,
  inverse: s => `\x1b[7m${s}\x1b[0m`,
} : {
  dim: s => s, bold: s => s, cyan: s => s, sky: s => s, green: s => s,
  red: s => s, yellow: s => s, gray: s => s, inverse: s => s,
};

const BANNER = c.sky(`
  ┌─────────────────────────────────────────┐
  │   ●  ●  ●                               │
  │        ███╗   ███╗  B u b b l e         │
  │        █████  █████  terminal client    │
  │        ╚████╱████╱                      │
  └─────────────────────────────────────────┘`);

function die(msg) {
  console.error(`${c.red('✗')} ${msg}`);
  process.exit(1);
}

function fmtTime(ts) {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return time;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}

// ---------- session storage ----------

function loadSession() {
  try {
    return JSON.parse(readFileSync(SESSION_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function saveSession(session) {
  mkdirSync(CONFIG_DIR, { recursive: true });
  writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), { mode: 0o600 });
  try { chmodSync(SESSION_FILE, 0o600); } catch { /* windows ignores this */ }
}

function clearSession() {
  try { if (existsSync(SESSION_FILE)) unlinkSync(SESSION_FILE); } catch { /* ignore */ }
}

function makeClient(session) {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  if (session) {
    client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  }
  return client;
}

async function refreshIfNeeded(session) {
  // Refresh when the access token is within a minute of expiring.
  if (session.expires_at && session.expires_at - Math.floor(Date.now() / 1000) > 60) return session;
  if (!session.refresh_token) return session;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  });
  if (!res.ok) return null;
  const body = await res.json();
  if (!body.access_token) return null;
  const next = {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: body.expires_at,
    user: session.user,
    profile: session.profile,
  };
  saveSession(next);
  return next;
}

// ---------- auth ----------

async function deviceLogin() {
  console.log(c.bold('\n  Sign in to Bubble'));
  console.log(c.gray('  Authorize this terminal from your Bubble account — like signing in to Claude Code.\n'));

  // Start a login request through the edge function.
  const res = await fetch(AUTH_FN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'start' }),
  });
  const body = await res.json();
  if (!res.ok || body.error) die(`Could not start sign-in: ${body.error ?? res.status}`);

  const deviceCode = body.device_code;
  console.log(`  ${c.gray('1. Open this link in any browser:')}`);
  console.log(`     ${c.cyan(body.login_url)}\n`);
  console.log(`  ${c.gray('2. Or go to')} ${c.cyan(APP_ORIGIN + '/terminal-login')} ${c.gray('and enter this code:')}\n`);
  console.log(`     ${c.inverse(`  ${deviceCode}  `)}\n`);
  console.log(`  ${c.gray('3. Approve the request in your Bubble web app.')}`);
  console.log(c.gray('  Waiting for approval'));

  const spinner = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
  let frame = 0;
  const deadline = Date.now() + 10 * 60 * 1000;

  for (;;) {
    if (Date.now() > deadline) die('\nLogin code expired. Run "login" again.');
    await delay(2500);
    const poll = await fetch(`${AUTH_FN}?device_code=${encodeURIComponent(deviceCode)}`);
    const pollBody = await poll.json();
    if (pollBody.status === 'pending') {
      process.stdout.write(`\r  ${c.gray('Waiting for approval')} ${c.sky(spinner[frame++ % spinner.length])}   `);
      continue;
    }
    process.stdout.write('\r' + ' '.repeat(60) + '\r');
    if (pollBody.status === 'denied') die('Sign-in was denied in the web app.');
    if (pollBody.status === 'expired') die('Login code expired. Run "login" again.');
    if (pollBody.status !== 'approved' || !pollBody.token_hash) die(`Unexpected response: ${JSON.stringify(pollBody)}`);

    // Exchange the one-time token for a real session.
    const client = makeClient(null);
    const { data, error } = await client.auth.verifyOtp({
      type: pollBody.type ?? 'magiclink',
      token_hash: pollBody.token_hash,
    });
    if (error || !data?.session) die(`Could not create a session: ${error?.message ?? 'unknown error'}`);

    const session = {
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
      expires_at: data.session.expires_at,
      user: { id: data.user.id, email: data.user.email },
    };
    saveSession(session);
    console.log(`  ${c.green('✓')} Signed in as ${c.bold(data.user.email)}\n`);
    return session;
  }
}

// ---------- data helpers ----------

const SENDER_COLS = 'id, user_id, display_name, first_name, last_name, avatar_url, is_suspended';

async function getProfile(client, userId) {
  const { data } = await client.from('profiles').select('*').eq('user_id', userId).maybeSingle();
  return data;
}

function convName(conv, myId) {
  if (conv.is_self_chat) return 'Your notes';
  if (conv.name) return conv.name;
  const other = (conv.members ?? []).find(m => m.user_id !== myId);
  return other ? (other.display_name || other.first_name || 'Direct chat') : 'Direct chat';
}

async function listConversations(client, myId) {
  const { data, error } = await client
    .from('conversations')
    .select(`*,
      conversation_members!inner(user_id),
      members:conversation_members(profile:profiles!conversation_members_user_id_fkey(${SENDER_COLS}))`)
    .eq('conversation_members.user_id', myId)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function fetchMessages(client, convId, limit = 30) {
  const { data, error } = await client
    .from('messages')
    .select(`*, sender:profiles!messages_profile_sender_id_fkey(${SENDER_COLS})`)
    .eq('conversation_id', convId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).reverse();
}

function preview(msg) {
  if (!msg) return '';
  const type = msg.message_type;
  if (type === 'text') return msg.content ?? '';
  if (type === 'image') return '📷 Photo';
  if (type === 'gif') return '🎞  GIF';
  if (type === 'voicemail') return '🎙 Voice message';
  if (type === 'poll') return '📊 Poll';
  if (type === 'form') return '📋 Survey';
  if (type === 'file') return `📎 ${msg.file_name ?? 'File'}`;
  if (type === 'money') return `💸 ${msg.content ?? 'Money'}`;
  if (type === 'doc') return `📄 Doc: ${msg.content ?? 'Shared doc'}`;
  if (type === 'location') return '📍 Location';
  if (type === 'code') return '⌨️ Code';
  return msg.content ?? msg.message_type;
}

function senderLabel(msg, myId) {
  if (msg.sender_id === myId) return 'You';
  return msg.sender?.display_name || msg.sender?.first_name || msg.sender_id?.slice(0, 8) || 'Unknown';
}

function printHelp() {
  console.log(`
${c.bold('Commands')}

  ${c.cyan('login')}                      Sign in via your web Bubble account (device approval)
  ${c.cyan('whoami')}                     Show the signed-in account
  ${c.cyan('chats')}                      List your conversations
  ${c.cyan('open')} ${c.gray('<name | #number | id>')}    Open a chat (a number from "chats")
  ${c.cyan('send')} ${c.gray('<message...>')}          Send to the open chat
  ${c.cyan('refresh')}                    Pull new messages in the open chat
  ${c.cyan('watch')}                      Live-poll the open chat until Ctrl+C
  ${c.cyan('search')} ${c.gray('<name | email>')}       Search people, open or create a DM
  ${c.cyan('name')} ${c.gray('<new name>')}             Update your display name
  ${c.cyan('close')}                      Close the open chat
  ${c.cyan('logout')}                     Forget this device's session
  ${c.cyan('help')}                       This help

${c.gray('Tip: with a chat open, just typing text and pressing Enter sends it.')}`);
}

// ---------- command state ----------

const state = {
  session: null,      // session row (with tokens)
  client: null,       // supabase client bound to the session
  myId: null,
  myEmail: null,
  conversations: [],
  openConv: null,     // conversation row
  openMessages: [],   // newest-first fetched, printed oldest-first
  rl: null,           // readline prompt while chatting
};

async function ensureSession() {
  let session = loadSession();
  if (session) {
    state.client = makeClient(session);
    // Validate the session works; refresh if stale.
    const { data: { user }, error } = await state.client.auth.getUser();
    if (!error && user) {
      state.session = await refreshIfNeeded(session) ?? session;
      state.myId = user.id;
      state.myEmail = user.email ?? session.user?.email;
      return;
    }
    const refreshed = await refreshIfNeeded(session);
    if (refreshed) {
      state.session = refreshed;
      state.client = makeClient(refreshed);
      const retry = await state.client.auth.getUser();
      if (!retry.error && retry.data.user) {
        state.myId = retry.data.user.id;
        state.myEmail = retry.data.user.email ?? refreshed.user?.email;
        return;
      }
    }
    console.log(c.yellow('Session expired — sign in again.'));
  }
  state.session = await deviceLogin();
  state.client = makeClient(state.session);
  const { data: { user } } = await state.client.auth.getUser();
  state.myId = user.id;
  state.myEmail = user.email;
}

// ---------- REPL ----------

async function openConversation(conv) {
  state.openConv = conv;
  const name = convName(conv, state.myId);
  console.log(`\n${c.bold(`━ ${name} ━`)} ${c.gray('· type a message and press Enter · "close" to go back')}\n`);
  await refreshMessages(true);
}

async function refreshMessages(quiet = false) {
  if (!state.openConv) return;
  try {
    const msgs = await fetchMessages(state.client, state.openConv.id, 30);
    const known = new Set(state.openMessages.map(m => m.id));
    const fresh = msgs.filter(m => !known.has(m.id));
    state.openMessages = msgs;
    if (!quiet) {
      for (const m of [...fresh].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))) {
        printMessage(m);
      }
      if (fresh.length === 0) console.log(c.gray('  No new messages.'));
    } else {
      for (const m of msgs) printMessage(m);
      if (msgs.length === 0) console.log(c.gray('  (no messages yet — say hi!)'));
    }
  } catch (err) {
    console.log(`${c.red('✗')} ${err.message}`);
  }
}

function printMessage(m) {
  const mine = m.sender_id === state.myId;
  const who = senderLabel(m, state.myId);
  const when = c.gray(fmtTime(m.created_at));
  const body = preview(m);
  if (mine) {
    console.log(`  ${when} ${c.sky(who.padEnd(14))} ${body}`);
  } else {
    console.log(`  ${when} ${c.bold(who.padEnd(14))} ${body}`);
  }
}

async function sendMessage(text) {
  if (!state.openConv) return;
  const { error } = await state.client.from('messages').insert({
    conversation_id: state.openConv.id,
    sender_id: state.myId,
    message_type: 'text',
    content: text,
  });
  if (error) {
    console.log(`${c.red('✗')} Could not send: ${error.message}`);
    return;
  }
  await refreshMessages(true);
}

async function watchLoop() {
  if (!state.openConv) { console.log(c.gray('Open a chat first: open <name>')); return; }
  console.log(c.gray('Watching for new messages — Ctrl+C to stop.'));
  for (;;) {
    await delay(4000);
    await refreshMessages(true).catch(() => {});
  }
}

async function searchPeople(query) {
  const q = query.trim();
  if (!q) { console.log(c.gray('usage: search <name | email>')); return; }
  const { data, error } = await state.client
    .from('profiles')
    .select(`${SENDER_COLS}, email`)
    .or(`display_name.ilike.%${q}%,first_name.ilike.%${q}%,last_name.ilike.%${q}%,email.ilike.%${q}%`)
    .neq('user_id', state.myId)
    .limit(10);
  if (error) { console.log(`${c.red('✗')} ${error.message}`); return; }
  const people = (data ?? []).filter(p => !p.is_suspended);
  if (people.length === 0) { console.log(c.gray('No one found.')); return; }

  people.forEach((p, i) => {
    console.log(`  ${c.cyan(String(i + 1).padStart(2))}. ${c.bold(p.display_name || p.first_name || p.email)} ${c.gray(p.email ?? '')}`);
  });

  const pick = await state.rl.question(c.gray('  Number to open/create a DM (Enter to skip): '));
  const idx = Number(pick.trim());
  if (!pick.trim() || !Number.isInteger(idx) || idx < 1 || idx > people.length) return;
  const target = people[idx - 1];

  // Look for an existing 1:1 conversation with this person.
  const convs = await listConversations(state.client, state.myId);
  const existing = convs.find(cv =>
    !cv.is_group && !cv.is_self_chat &&
    (cv.members ?? []).some(m => m.user_id === target.user_id) &&
    !cv.is_self_chat,
  );
  if (existing) { await openConversation(existing); return; }

  const { data: newId, error: createError } = await state.client.rpc('create_conversation', {
    p_other_user_ids: [target.user_id],
    p_is_group: false,
  });
  if (createError) { console.log(`${c.red('✗')} Could not create chat: ${createError.message}`); return; }
  const fresh = await listConversations(state.client, state.myId);
  const created = fresh.find(cv => cv.id === newId) ?? null;
  if (created) await openConversation(created);
  else console.log(c.green('Chat created. Run "chats" to see it.'));
}

async function chatsList() {
  state.conversations = await listConversations(state.client, state.myId);
  if (state.conversations.length === 0) { console.log(c.gray('  No conversations yet. Try "search <name>" to start one.')); return; }
  console.log('');
  for (let i = 0; i < state.conversations.length; i++) {
    const cv = state.conversations[i];
    const name = convName(cv, state.myId);
    const last = preview(cv.last_message);
    console.log(`  ${c.cyan(String(i + 1).padStart(2))}. ${c.bold(name.padEnd(24))} ${c.gray(last.slice(0, 42))}`);
  }
  console.log('');
}

async function findConversation(query) {
  const q = query.trim();
  if (!q) return null;
  if (!state.conversations.length) await chatsList();
  if (/^\d+$/.test(q)) {
    const idx = Number(q);
    return state.conversations[idx - 1] ?? null;
  }
  const lower = q.toLowerCase();
  return state.conversations.find(cv =>
    convName(cv, state.myId).toLowerCase().includes(lower) || cv.id.toLowerCase() === lower,
  ) ?? null;
}

async function handleLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  const [cmd, ...rest] = trimmed.split(/\s+/);
  const arg = rest.join(' ');

  if (!state.openConv) {
    switch (cmd.toLowerCase()) {
      case 'login': state.session = await deviceLogin(); state.client = makeClient(state.session); break;
      case 'whoami': {
        const p = await getProfile(state.client, state.myId);
        console.log(`  ${c.bold(p?.display_name ?? state.myEmail)} ${c.gray(state.myEmail)}`);
        if (p) console.log(c.gray(`  status: ${p.status} · language: ${p.native_language ?? '—'}`));
        break;
      }
      case 'chats': await chatsList(); break;
      case 'open': {
        if (!arg) { console.log(c.gray('usage: open <name | #number | id>')); break; }
        const conv = await findConversation(arg);
        if (!conv) { console.log(c.yellow(`No chat matches "${arg}". Run "chats" to list.`)); break; }
        await openConversation(conv);
        break;
      }
      case 'search': await searchPeople(arg); break;
      case 'refresh': console.log(c.gray('Open a chat first: open <name>')); break;
      case 'name': {
        if (!arg) { console.log(c.gray('usage: name <new display name>')); break; }
        const { error } = await state.client.from('profiles').update({ display_name: arg }).eq('user_id', state.myId);
        console.log(error ? `${c.red('✗')} ${error.message}` : `${c.green('✓')} Display name updated to "${arg}".`);
        break;
      }
      case 'logout': clearSession(); console.log(c.green('Signed out.')); process.exit(0);
      case 'help': case '--help': case '-h': printHelp(); break;
      default:
        console.log(c.gray(`Unknown command "${cmd}". Type "help" for the list, or "open <name>" to start chatting.`));
    }
    return;
  }

  // A chat is open.
  switch (cmd.toLowerCase()) {
    case 'close': state.openConv = null; state.openMessages = []; console.log(c.gray('Chat closed.')); break;
    case 'refresh': await refreshMessages(); break;
    case 'watch': await watchLoop(); break;
    case 'send': if (arg) await sendMessage(arg); break;
    case 'logout': clearSession(); console.log(c.green('Signed out.')); process.exit(0);
    case 'help': printHelp(); break;
    case 'chats': await chatsList(); break;
    default: await sendMessage(trimmed);
  }
}

// ---------- entry ----------

async function main() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    die('Missing Supabase config. Set BUBBLE_SUPABASE_URL and BUBBLE_SUPABASE_ANON_KEY (or VITE_ equivalents).');
  }
  console.log(BANNER);
  await ensureSession();
  state.rl = createInterface({ input: process.stdin, output: process.stdout, prompt: c.sky('bubble> ') });

  // After sign-in, show the chat list once so the user sees the app is live.
  try { await chatsList(); } catch { /* fine to show an empty state */ }

  state.rl.prompt();
  state.rl.on('line', async line => {
    try {
      await handleLine(line);
    } catch (err) {
      console.log(`${c.red('✗')} ${err.message ?? err}`);
    }
    state.rl.prompt(true);
  });
  state.rl.on('close', () => { console.log(c.gray('\nBye!')); process.exit(0); });
}

main();
