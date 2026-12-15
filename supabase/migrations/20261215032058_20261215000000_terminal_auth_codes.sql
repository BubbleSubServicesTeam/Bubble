/*
# Terminal device-login codes

1. New Tables
- `terminal_auth_codes`
  - `device_code` (text, primary key) — long random code the terminal shows/polls
  - `status` (text) — 'pending' → 'approved' → 'claimed', or 'denied'
  - `user_id` (uuid, nullable) — the Bubble account that approved the code
  - `created_at`, `expires_at` (timestamptz) — codes die after 10 minutes

2. Security
- RLS enabled with NO policies for anon/authenticated: the web app and the
  terminal never touch this table directly. Only the `terminal-auth` edge
  function (service role) reads and writes it, so device codes cannot be
  farmed from the browser.

3. Notes
- The function hands the terminal a one-time magic-link token_hash after
  approval; the terminal exchanges it for a normal Supabase session. The
  same chats/messages appear because it is the same account.
*/

CREATE TABLE IF NOT EXISTS terminal_auth_codes (
  device_code text PRIMARY KEY,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','denied','claimed')),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes'
);

CREATE INDEX IF NOT EXISTS idx_terminal_auth_expiry ON public.terminal_auth_codes(expires_at);

ALTER TABLE terminal_auth_codes ENABLE ROW LEVEL SECURITY;

GRANT ALL ON terminal_auth_codes TO service_role;
REVOKE ALL ON terminal_auth_codes FROM anon, authenticated, PUBLIC;
