import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function text(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: { ...corsHeaders, "Content-Type": "text/plain; charset=utf-8" },
  });
}

// The shell client parses "|" separated fields, so strip pipes and newlines.
function clean(value: unknown, max = 200): string {
  return String(value ?? "").replace(/[|\n\r]/g, " ").slice(0, max);
}

function nameOf(p: { display_name?: string | null; first_name?: string | null; last_name?: string | null } | undefined): string {
  if (!p) return "Member";
  return (p.display_name || [p.first_name, p.last_name].filter(Boolean).join(" ") || "Member").slice(0, 40);
}

function previewOf(m: Record<string, unknown> | null): string {
  if (!m) return "";
  switch (m.message_type) {
    case "text": return clean(m.content, 80);
    case "image": return "[Photo]";
    case "gif": return "[GIF]";
    case "voice": return "[Voice message]";
    case "video": return "[Video]";
    case "poll": return "[Poll]";
    case "form": return "[Survey]";
    case "file": return `[File] ${clean(m.file_name, 40)}`.trim();
    case "money": return "[Money request]";
    case "doc": return `[Doc] ${clean(m.content, 60)}`;
    case "location": return "[Location]";
    case "code": return "[Code]";
    default: return m.content ? clean(m.content, 80) : `[${m.message_type}]`;
  }
}

function cleanExpired(admin: ReturnType<typeof createClient>) {
  void admin.from("terminal_auth_codes").delete().lt("expires_at", new Date().toISOString());
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? serviceRoleKey;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const url = new URL(req.url);

    // ---- Web approval: GET /terminal-auth?device_code=...&approve=1|0 ----
    // If the code does not exist yet (new flow: the terminal invents it locally),
    // register it first so the Approve click always lands.
    const ensureRow = async (code: string) => {
      const { data: existing } = await admin
        .from("terminal_auth_codes")
        .select("device_code")
        .eq("device_code", code)
        .maybeSingle();
      if (!existing) {
        // A duplicate-insert race is fine — the row existing is all that matters.
        await admin.from("terminal_auth_codes").upsert({
          device_code: code,
          status: "pending",
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        }, { onConflict: "device_code", ignoreDuplicates: true });
      }
    };

    const deviceCode = url.searchParams.get("device_code");
    if (req.method === "GET" && deviceCode) {
      if (url.searchParams.get("approve") !== null) await ensureRow(deviceCode);
      const { data: row, error: rowError } = await admin
        .from("terminal_auth_codes")
        .select("*")
        .eq("device_code", deviceCode)
        .maybeSingle();
      if (rowError || !row) return json({ error: "Unknown device code" }, 404);
      if (new Date(row.expires_at).getTime() < Date.now()) {
        await admin.from("terminal_auth_codes").update({ status: "denied" }).eq("device_code", deviceCode);
        return json({ status: "expired" });
      }

      const approve = url.searchParams.get("approve");
      if (approve !== null) {
        const authHeader = req.headers.get("Authorization") ?? "";
        const token = authHeader.replace(/^Bearer\s+/i, "");
        if (!token) return json({ error: "Not signed in" }, 401);
        const { data: userData, error: userError } = await admin.auth.getUser(token);
        if (userError || !userData?.user) return json({ error: "Not signed in" }, 401);

        if (approve === "1") {
          if (row.status !== "pending") return json({ error: "Code already used or expired" }, 409);
          const { error: updError } = await admin
            .from("terminal_auth_codes")
            .update({ status: "approved", user_id: userData.user.id })
            .eq("device_code", deviceCode)
            .eq("status", "pending");
          if (updError) return json({ error: "Could not approve" }, 500);
          return json({ status: "approved", email: userData.user.email });
        }
        if (approve === "0") {
          await admin.from("terminal_auth_codes").update({ status: "denied" }).eq("device_code", deviceCode).eq("status", "pending");
          return json({ status: "denied" });
        }
        return json({ error: "Bad approve value" }, 400);
      }

      if (row.status === "pending") return json({ status: "pending" });
      if (row.status === "denied") return json({ status: "denied" });
      if (row.status === "claimed") return json({ status: "expired" });

      // approved: hand back a one-time magic-link token_hash, mark claimed.
      // If the session cannot be issued, deny the code so the terminal stops
      // waiting and reports the failure instead of polling forever.
      const { data: userRecord, error: userError } = await admin.auth.admin.getUserById(row.user_id);
      const email = userRecord?.user?.email;
      if (userError || !email) {
        await admin.from("terminal_auth_codes").update({ status: "denied" }).eq("device_code", deviceCode);
        return json({ status: "expired" });
      }

      const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      if (linkError || !linkData?.properties?.action_link) {
        await admin.from("terminal_auth_codes").update({ status: "denied" }).eq("device_code", deviceCode);
        return json({ status: "expired" });
      }

      const linkUrl = new URL(linkData.properties.action_link);
      const tokenHash = linkUrl.searchParams.get("token_hash") || linkUrl.searchParams.get("token");
      const linkType = linkData.properties.type || "magiclink";

      await admin.from("terminal_auth_codes").update({ status: "claimed" }).eq("device_code", deviceCode);
      return json({ status: "approved", email, token_hash: tokenHash, type: linkType });
    }

    if (req.method !== "POST") return json({ error: "Use POST" }, 405);

    const body = await req.json().catch(() => ({} as Record<string, unknown>));
    const action = String(body.action ?? "");

    // ---- Terminal: start a device login ----
    if (action === "start") {
      cleanExpired(admin);
      const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      const code = Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
      const code2 = `${code.slice(0, 4)}-${code.slice(4)}`;

      const { error } = await admin.from("terminal_auth_codes").insert({
        device_code: code2,
        status: "pending",
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (error) return text("ERROR: Could not start login. Try again.");

      const appOrigin = "https://bubble.bolt.host";
      return json({
        device_code: code2,
        login_url: `${appOrigin}/terminal-login/${encodeURIComponent(code2)}`,
      });
    }

    // ---- Everything else needs the terminal's session token ----
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return text("ERROR: Not signed in. Run: login");
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData?.user) return text("ERROR: Session expired. Run: login");
    const user = userData.user;

    // Run DB queries as the signed-in user so RLS applies.
    const db = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}`, apikey: anonKey } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (action === "whoami") {
      const { data: profile } = await db
        .from("profiles")
        .select("display_name, first_name, last_name, status, native_language")
        .eq("user_id", user.id)
        .maybeSingle();
      return text(
        [
          `Signed in as: ${user.email ?? "unknown"}`,
          `Name: ${nameOf(profile as Record<string, string>)}`,
          `Status: ${(profile as Record<string, string> | null)?.status || ""}`,
          `Language: ${(profile as Record<string, string> | null)?.native_language || ""}`,
        ].join("\n")
      );
    }

    if (action === "chats") {
      const { data: rpcData, error } = await db.rpc("get_user_conversations", { p_user_id: user.id });
      if (error) return text(`ERROR: ${error.message}`);
      const convs = (rpcData as { conversations?: Record<string, unknown>[] })?.conversations ?? [];
      const lines: string[] = [];
      for (const c of convs) {
        const members = (c.members as Record<string, unknown>[]) ?? [];
        const others = members.filter(m => m.user_id !== user.id);
        let title: string;
        if (c.is_self_chat) title = "You (Saved Messages)";
        else if (c.is_group) title = clean(c.name, 40) || others.map(m => nameOf(m as never)).slice(0, 3).join(", ");
        else title = nameOf(others[0] as never);
        const last = (c.last_message as Record<string, unknown> | null) ?? null;
        const unread = Number(c.unread_count ?? 0);
        lines.push(`${c.id}|${clean(title, 40)}|${clean(last?.created_at, 40)}|${previewOf(last)}|${unread}`);
      }
      return text(lines.join("\n"));
    }

    if (action === "messages") {
      const convId = String(body.conversation_id ?? "");
      if (!convId) return text("ERROR: No chat selected. Run: open <number>");
      let query = db
        .from("messages")
        .select("id, sender_id, message_type, content, file_name, created_at")
        .eq("conversation_id", convId)
        .is("deleted_at", null);
      const after = String(body.after ?? "");
      if (after) {
        query = query.gt("created_at", after).order("created_at", { ascending: true }).limit(100);
      } else {
        query = query.order("created_at", { ascending: false }).limit(30);
      }
      const { data: msgs, error } = await query;
      if (error) return text(`ERROR: ${error.message}`);
      const rows = (msgs as Record<string, unknown>[]) ?? [];
      if (rows.length === 0) return text("");

      const senderIds = Array.from(new Set(rows.map(r => String(r.sender_id))));
      const { data: senders } = await db
        .from("profiles")
        .select("user_id, display_name, first_name, last_name")
        .in("user_id", senderIds);
      const nameById = new Map<string, string>();
      for (const p of (senders as Record<string, unknown>[]) ?? []) {
        nameById.set(String(p.user_id), nameOf(p as never));
      }

      const out = rows.map(m => {
        const sender = m.sender_id === user.id ? "Me" : nameById.get(String(m.sender_id)) ?? "Member";
        return `${clean(m.created_at, 40)}|${clean(sender, 30)}|${previewOf(m)}`;
      });
      return text(out.join("\n"));
    }

    if (action === "send") {
      const convId = String(body.conversation_id ?? "");
      const content = String(body.text ?? "").trim();
      if (!convId) return text("ERROR: No chat selected. Run: open <number>");
      if (!content) return text("ERROR: Empty message");
      const { error } = await db.from("messages").insert({
        conversation_id: convId,
        sender_id: user.id,
        message_type: "text",
        content,
        reactions: {},
      });
      if (error) return text(`ERROR: Could not send. ${error.message}`);
      return text("OK");
    }

    if (action === "search") {
      const query = String(body.query ?? "").trim().replace(/[,()%]/g, " ").slice(0, 60);
      if (!query) return text("ERROR: Enter a name to search");
      const like = `%${query}%`;
      const { data: rows, error } = await db
        .from("profiles")
        .select("user_id, display_name, first_name, last_name, email, is_suspended")
        .or(`display_name.ilike.${like},first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like}`)
        .limit(10);
      if (error) return text(`ERROR: ${error.message}`);
      const lines = ((rows as Record<string, unknown>[]) ?? [])
        .filter(p => !p.is_suspended && p.user_id !== user.id)
        .map(p => `${p.user_id}|${clean(nameOf(p as never), 40)}|${clean(p.email, 60)}`);
      return text(lines.join("\n"));
    }

    if (action === "dm") {
      const other = String(body.user_id ?? "");
      if (!other) return text("ERROR: Missing person");
      const { data, error } = await db.rpc("create_conversation", {
        p_other_user_ids: [other],
        p_is_group: false,
        p_name: null,
        p_avatar_url: null,
      });
      if (error) return text(`ERROR: Could not start chat. ${error.message}`);
      const raw = data as unknown;
      const convId = Array.isArray(raw) ? ((raw[0] as Record<string, unknown> | string | undefined)) : raw;
      const id = typeof convId === "object" && convId !== null ? String((convId as Record<string, unknown>).id) : String(convId ?? "");
      return id ? text(id) : text("ERROR: Could not start chat");
    }

    if (action === "name") {
      const value = String(body.display_name ?? "").trim().slice(0, 50);
      if (!value) return text("ERROR: Enter a name");
      const { error } = await db.from("profiles").update({ display_name: value }).eq("user_id", user.id);
      if (error) return text(`ERROR: ${error.message}`);
      return text("OK");
    }

    return text("ERROR: Unknown action", 400);
  } catch {
    return text("ERROR: Internal server error", 500);
  }
};
