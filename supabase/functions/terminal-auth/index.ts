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

function cleanExpired(admin: ReturnType<typeof createClient>) {
  void admin.from("terminal_auth_codes").delete().lt("expires_at", new Date().toISOString());
}

export default async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const url = new URL(req.url);

    // POST /terminal-auth  { action: "start" } -> { device_code, login_url }
    if (req.method === "POST") {
      const body = await req.json().catch(() => ({}));
      if (body.action !== "start") return json({ error: "Unknown action" }, 400);

      cleanExpired(admin);
      const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      const code = Array.from(bytes, b => alphabet[b % alphabet.length]).join("");
      const deviceCode = `${code.slice(0, 4)}-${code.slice(4)}`;

      const { error } = await admin.from("terminal_auth_codes").insert({
        device_code: deviceCode,
        status: "pending",
        expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      });
      if (error) return json({ error: "Could not start login" }, 500);

      const appOrigin = Deno.env.get("BUBBLE_APP_ORIGIN") ?? "https://bubble.bolt.host";
      return json({
        device_code: deviceCode,
        login_url: `${appOrigin}/terminal-login/${encodeURIComponent(deviceCode)}`,
      });
    }

    // GET /terminal-auth?device_code=XXXX-XXXX&wait=1
    //   -> status for the terminal (long-poll when wait=1)
    // GET /terminal-auth?device_code=XXXX-XXXX&approve=1   (Authorization: user JWT)
    //   -> approve from the web app
    const deviceCode = url.searchParams.get("device_code");
    if (!deviceCode) return json({ error: "Missing device_code" }, 400);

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

    // --- Web approval path ---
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

    // --- Terminal polling path ---
    if (row.status === "pending") return json({ status: "pending" });
    if (row.status === "denied") return json({ status: "denied" });
    if (row.status === "claimed") return json({ status: "expired" });

    // approved: hand back a one-time magic-link token_hash, mark claimed
    const { data: userRecord, error: userError } = await admin.auth.admin.getUserById(row.user_id);
    const email = userRecord?.user?.email;
    if (userError || !email) return json({ error: "Account not found" }, 404);

    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (linkError || !linkData?.properties?.action_link) return json({ error: "Could not create session" }, 500);

    const linkUrl = new URL(linkData.properties.action_link);
    const tokenHash = linkUrl.searchParams.get("token_hash") || linkUrl.searchParams.get("token");
    const linkType = linkData.properties.type || "magiclink";

    await admin.from("terminal_auth_codes").update({ status: "claimed" }).eq("device_code", deviceCode);
    return json({ status: "approved", email, token_hash: tokenHash, type: linkType });
  } catch {
    return json({ error: "Internal server error" }, 500);
  }
};
