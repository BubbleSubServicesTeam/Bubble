/*
# Add PKCE challenge columns to OAuth authorization codes

1. Plain-English summary
   External apps (like Lovable, Grok, or other OAuth clients) can sign in to
   Bubble using either a client secret OR the PKCE flow (a proof-key exchange
   that needs no secret). To support PKCE, Bubble must remember the "code
   challenge" the app sent when the sign-in started, and check the matching
   "verifier" when the app exchanges the code for a token. This migration adds
   two optional columns to store that information.

2. Modified tables
   - `oauth_authorization_codes`
     - `code_challenge` (text, nullable) — the PKCE code challenge sent by the app at sign-in start.
     - `code_challenge_method` (text, nullable) — the challenge method, only "S256" is accepted.
   Both columns are nullable, so existing codes and existing secret-based apps keep working unchanged.

3. Security changes
   - No RLS changes: the table already has row level security enabled with
     owner-scoped policies, and the edge functions use the service role.
   - Grants are re-asserted (no change in scope) so the columns are usable by
     the roles that already access the table.

4. Important notes
   - This change is additive and backwards compatible. No existing rows are
     modified or deleted.
*/

ALTER TABLE public.oauth_authorization_codes
  ADD COLUMN IF NOT EXISTS code_challenge text,
  ADD COLUMN IF NOT EXISTS code_challenge_method text;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.oauth_authorization_codes TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.oauth_authorization_codes TO service_role;
