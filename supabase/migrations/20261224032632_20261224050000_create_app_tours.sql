/*
# Interactive demo / tour builder ("Build" section in Settings)

1. New Tables
- `app_tours` — guided demos an admin builds to teach new users the app.
  - `id` (uuid, primary key, default gen_random_uuid())
  - `created_by` (uuid, NOT NULL, defaults to the authenticated user, references auth.users on delete cascade) — the admin who owns this tour
  - `title` (text, NOT NULL) — e.g. "Getting started with Bubble"
  - `description` (text, nullable) — short subtitle shown in the builder list
  - `steps` (jsonb, NOT NULL, default '[]') — ordered array of step objects:
      { "target": string (data-tour attribute value, or "" for a centered card),
        "text": string (what the tooltip says),
        "title": string (optional short heading) }
  - `show_to_new_accounts` (boolean, NOT NULL, default false) — when true, the
    tour automatically starts (once per device) for people who open Bubble for
    the first time after it was turned on.
  - `is_active` (boolean, NOT NULL, default true) — inactive tours never play.
  - `created_at` (timestamptz, default now())
  - `updated_at` (timestamptz, default now())

2. Security
- Enable RLS on `app_tours`.
- Everyone signed in can read active tours (the player needs them to run).
- Only admins can create, update, or delete tours — the admin check is
  `EXISTS (SELECT 1 FROM profiles WHERE profiles.user_id = auth.uid() AND profiles.is_admin = true)`
  so a non-admin cannot create or edit tours through the API.
- Column-restricted UPDATE grant: authenticated can only change
  (title, description, steps, show_to_new_accounts, is_active, updated_at) —
  never `id` or `created_by`.
- INSERT grant limited to (created_by, title, description, steps,
  show_to_new_accounts, is_active) — `created_by` defaults to auth.uid() so the
  client can omit it and still satisfy the ownership WITH CHECK.
- Index on `is_active` + `created_at` for the player's tour lookup.

3. Notes
- Migration is idempotent: CREATE TABLE IF NOT EXISTS, DROP POLICY IF EXISTS
  before every CREATE POLICY.
- No top-level transaction control (Bolt wraps migrations in a transaction).
*/

CREATE TABLE IF NOT EXISTS app_tours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  show_to_new_accounts boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE app_tours ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON app_tours TO authenticated;

GRANT INSERT (created_by, title, description, steps, show_to_new_accounts, is_active) ON app_tours TO authenticated;

GRANT UPDATE (title, description, steps, show_to_new_accounts, is_active, updated_at) ON app_tours TO authenticated;

GRANT DELETE ON app_tours TO authenticated;

DROP POLICY IF EXISTS "app_tours_select_active_or_admin" ON app_tours;
CREATE POLICY "app_tours_select_active_or_admin"
ON app_tours FOR SELECT
TO authenticated
USING (
  is_active = true
  OR created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.is_admin = true
  )
);

DROP POLICY IF EXISTS "app_tours_insert_admin" ON app_tours;
CREATE POLICY "app_tours_insert_admin"
ON app_tours FOR INSERT
TO authenticated
WITH CHECK (
  created_by = auth.uid()
  AND EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.is_admin = true
  )
);

DROP POLICY IF EXISTS "app_tours_update_admin" ON app_tours;
CREATE POLICY "app_tours_update_admin"
ON app_tours FOR UPDATE
TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.is_admin = true
  )
)
WITH CHECK (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.is_admin = true
  )
);

DROP POLICY IF EXISTS "app_tours_delete_admin" ON app_tours;
CREATE POLICY "app_tours_delete_admin"
ON app_tours FOR DELETE
TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.user_id = auth.uid()
      AND profiles.is_admin = true
  )
);

CREATE INDEX IF NOT EXISTS app_tours_active_created_idx
ON app_tours (is_active, created_at);
