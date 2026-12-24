/*
# Admin feedback browser: secure RPC with sender email + join date

1. Why
- The `profiles` table deliberately has no email column (emails live in
  `auth.users`, which regular clients cannot read). The admin feedback view
  needs "who sent it, their email as a mailto link, and when they joined".
- This migration adds one SECURITY DEFINER function that returns feedback rows
  joined with the sender's display name, account email, and profile join date.

2. New Functions
- `admin_list_feedback()` — returns every feedback row (id, kind, message,
  screenshot_url, status, created_at) plus sender_user_id, sender_name,
  sender_email, sender_joined_at. Ordered oldest → newest.
- `admin_update_feedback_status(p_id uuid, p_status text)` — lets an admin move
  a piece of feedback between 'new', 'in_review', and 'done'. Validates the
  status value so nothing else can be written.

3. Security
- Both functions are SECURITY DEFINER but check admin-ness on every call:
  `EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_admin)`.
  Non-admins get zero rows / an error — they can never read other people's
  feedback or emails through these.
- EXECUTE is revoked from PUBLIC and anon, granted only to authenticated.
- Tables are fully schema-qualified because `search_path` is pinned to ''.

4. Notes
- Idempotent: CREATE OR REPLACE only, no policies touched.
*/

CREATE OR REPLACE FUNCTION admin_list_feedback()
RETURNS TABLE (
  id uuid,
  kind text,
  message text,
  screenshot_url text,
  status text,
  created_at timestamptz,
  sender_user_id uuid,
  sender_name text,
  sender_email text,
  sender_joined_at timestamptz
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    f.id,
    f.kind,
    f.message,
    f.screenshot_url,
    f.status,
    f.created_at,
    f.user_id AS sender_user_id,
    COALESCE(
      NULLIF(trim(COALESCE(p.first_name, '') || ' ' || COALESCE(p.last_name, '')), ''),
      p.display_name,
      'Unknown'
    ) AS sender_name,
    u.email AS sender_email,
    p.created_at AS sender_joined_at
  FROM public.feedback f
  LEFT JOIN public.profiles p ON p.user_id = f.user_id
  LEFT JOIN auth.users u ON u.id = f.user_id
  WHERE EXISTS (
    SELECT 1 FROM public.profiles me
    WHERE me.user_id = auth.uid() AND me.is_admin = true
  )
  ORDER BY f.created_at ASC;
$$;

REVOKE EXECUTE ON FUNCTION admin_list_feedback() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_list_feedback() TO authenticated;

CREATE OR REPLACE FUNCTION admin_update_feedback_status(p_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE public.profiles.user_id = auth.uid() AND public.profiles.is_admin = true
  ) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;
  IF p_status NOT IN ('new', 'in_review', 'done') THEN
    RAISE EXCEPTION 'invalid status';
  END IF;
  UPDATE public.feedback SET status = p_status WHERE public.feedback.id = p_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION admin_update_feedback_status(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION admin_update_feedback_status(uuid, text) TO authenticated;
