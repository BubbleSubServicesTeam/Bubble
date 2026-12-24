/*
# Create feedback table and storage bucket

1. New Tables
- `feedback`
  - `id` (uuid, primary key, default gen_random_uuid())
  - `user_id` (uuid, not null, defaults to the authenticated user — who sent it)
  - `kind` (text, not null, check: suggestion, bug, question, praise, other)
  - `message` (text, not null — the required written feedback)
  - `screenshot_url` (text, nullable — URL of an uploaded screenshot)
  - `status` (text, not null, default 'new', check: new, in_review, done)
  - `created_at` (timestamptz, default now())
2. Security
- RLS enabled on `feedback`.
- Column-scoped grants for authenticated: INSERT (own rows), SELECT, UPDATE of status only.
- Policies: insert own (message required, non-empty); select own-or-admin; update status admin-only.
3. Storage
- New public bucket `feedback-screenshots`.
- Uploads scoped to the sender's own user-id folder; public read of that bucket.
*/

CREATE TABLE IF NOT EXISTS feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('suggestion','bug','question','praise','other')),
  message text NOT NULL,
  screenshot_url text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','in_review','done')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS feedback_created_at_idx ON feedback (created_at);
CREATE INDEX IF NOT EXISTS feedback_kind_idx ON feedback (kind);

ALTER TABLE feedback ENABLE ROW LEVEL SECURITY;

GRANT INSERT (user_id, kind, message, screenshot_url) ON feedback TO authenticated;
GRANT SELECT (id, user_id, kind, message, screenshot_url, status, created_at) ON feedback TO authenticated;
GRANT UPDATE (status) ON feedback TO authenticated;

DROP POLICY IF EXISTS "feedback_insert_own" ON feedback;
CREATE POLICY "feedback_insert_own"
ON feedback FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND length(trim(message)) BETWEEN 1 AND 5000
);

DROP POLICY IF EXISTS "feedback_select_admin_or_own" ON feedback;
CREATE POLICY "feedback_select_admin_or_own"
ON feedback FOR SELECT
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid() AND profiles.is_admin = true
  )
);

DROP POLICY IF EXISTS "feedback_update_status_admin" ON feedback;
CREATE POLICY "feedback_update_status_admin"
ON feedback FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid() AND profiles.is_admin = true
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid() AND profiles.is_admin = true
  )
);

-- Storage bucket for screenshots (public read; unguessable per-user paths)
INSERT INTO storage.buckets (id, name, public)
VALUES ('feedback-screenshots', 'feedback-screenshots', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "feedback_screenshots_insert_own_folder" ON storage.objects;
CREATE POLICY "feedback_screenshots_insert_own_folder"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'feedback-screenshots'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "feedback_screenshots_public_read" ON storage.objects;
CREATE POLICY "feedback_screenshots_public_read"
ON storage.objects FOR SELECT
TO anon, authenticated
USING (bucket_id = 'feedback-screenshots');
