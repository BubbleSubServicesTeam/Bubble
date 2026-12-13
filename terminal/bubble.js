#!/usr/bin/env node
/**
 * bubble — Bubble chat from the terminal (macOS Terminal.app or any shell).
 *
 * Setup:
 *   chmod +x terminal/bubble.js
 *   export BUBBLE_URL=https://<project>.supabase.co/functions/v1/bubble-api
 *   export BUBBLE_KEY=bub_...          # from Bubble Settings → Client IDs
 *
 * Commands:
 *   bubble whoami
 *   bubble conversations
 *   bubble read <conversation-id> [limit]
 *   bubble send <conversation-id> <text...>
 *   bubble watch <conversation-id>    # stream new messages
 *   bubble agent                      # machine-readable JSON for Grokbot
 *
 * "bubble agent" prints JSON describing every command plus the base URL and
 * required env vars, so an agent (like Grokbot) can drive Bubble for you.
 */

const BASE = process.env.BUBBLE_URL;
const KEY = process.env.BUBBLE_KEY;

function die(msg) {
  console.error(`bubble: ${msg}`);
  process.exit(1);
}

if (!BASE || !KEY) {
  console.log(`bubble — Bubble chat in your terminal

Setup (once):
  export BUBBLE_URL=https://<your-project>.supabase.co/functions/v1/bubble-api
  export BUBBLE_KEY=bub_...        # Bubble app > Settings > Client IDs > Create key

Commands:
  whoami                            Check the key works
  conversations                     List your chats
  read <conversation-id> [limit]    Read recent messages
  send <conversation-id> <text...>  Send a message
  watch <conversation-id>           Stream new messages until Ctrl+C
  agent                             Print machine-readable guide (for Grokbot)

Tip: run "bubble agent" and paste the output into your agent's instructions.`);
  process.exit(0);
}

async function api(path, params = {}) {
  const url = new URL(BASE.replace(/\/$/, '') + path);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` } });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) die(body.error || `HTTP ${res.status}`);
  return body;
}

async function whoami() {
  const { conversations } = await api('/conversations');
  console.log(`Key OK — ${conversations.length} conversation(s) visible.`);
}

function printConversation(c) {
  const name = c.name || (c.is_self_chat ? 'Your private notes' : c.is_group ? 'Group chat' : 'Direct chat');
  console.log(`${c.id}  ${name}`);
}

async function conversations() {
  const { conversations } = await api('/conversations');
  if (conversations.length === 0) return console.log('No conversations.');
  conversations.forEach(printConversation);
}

async function read(convId, limit = 20) {
  const { messages } = await api('/messages', { conversation_id: convId, limit });
  if (messages.length === 0) return console.log('(no messages)');
  for (const m of messages) {
    const who = m.sender_id ? m.sender_id.slice(0, 8) : '?';
    const when = new Date(m.created_at).toLocaleString();
    console.log(`[${when}] ${who} (${m.message_type}): ${m.content ?? ''}`);
  }
}

async function send(convId, text) {
  // Kept so the usage error names the command; live sending stays in the app
  die('Sending is disabled for API keys — chat messages are sealed to each device. Send from the Bubble app.');
}

async function watch(convId) {
  console.log('Watching for new messages… (Ctrl+C to stop)');
  let newest = null;
  for (;;) {
    try {
      const { messages } = await api('/messages', { conversation_id: convId, limit: 20 });
      const fresh = newest == null ? [] : messages.filter(m => m.created_at > newest);
      if (newest == null && messages.length > 0) {
        newest = messages[0].created_at;
        console.log(`(last ${messages.length} messages loaded)`);
      }
      for (const m of fresh.reverse()) {
        const when = new Date(m.created_at).toLocaleTimeString();
        console.log(`[${when}] ${m.sender_id.slice(0, 8)} (${m.message_type}): ${m.content ?? ''}`);
        newest = m.created_at;
      }
    } catch (e) {
      console.error(`watch error: ${e.message}`);
    }
    await new Promise(r => setTimeout(r, 4000));
  }
}

function agentGuide() {
  const guide = {
    app: 'Bubble',
    base_url: BASE,
    auth: { header: 'Authorization: Bearer <BUBBLE_KEY>', env: ['BUBBLE_URL', 'BUBBLE_KEY'] },
    note: 'Messages are device-sealed; agents can read chats but sending stays in the app.',
    commands: [
      { cmd: 'bubble whoami', desc: 'Verify the API key' },
      { cmd: 'bubble conversations', desc: 'List chat IDs and names' },
      { cmd: 'bubble read <conversation-id> [limit]', desc: 'Read recent messages' },
      { cmd: 'bubble watch <conversation-id>', desc: 'Stream new messages' },
      { cmd: 'bubble agent', desc: 'This guide' },
    ],
    endpoints: {
      conversations: 'GET /conversations',
      messages: 'GET /messages?conversation_id=<id>&limit=1..50',
    },
  };
  console.log(JSON.stringify(guide, null, 2));
}

const [cmd, ...args] = process.argv.slice(2);
switch (cmd) {
  case 'whoami': await whoami(); break;
  case 'conversations': await conversations(); break;
  case 'read': args[0] ? await read(args[0], Number(args[1] ?? 20)) : die('usage: bubble read <conversation-id> [limit]'); break;
  case 'send': args.length >= 2 ? await send(args[0], args.slice(1).join(' ')) : die('usage: bubble send <conversation-id> <text>'); break;
  case 'watch': args[0] ? await watch(args[0]) : die('usage: bubble watch <conversation-id>'); break;
  case 'agent': agentGuide(); break;
  default: console.log('Unknown command. Run "bubble" with no arguments for help.');
}
