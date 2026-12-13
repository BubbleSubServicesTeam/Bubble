/*
# Collaborative docs, message pinning with scope and order

1. New Tables
- `chat_docs`
  - `id` (uuid, primary key)
  - `conversation_id` (uuid, not null) — the chat the doc lives in
  - `title` (text, not null, default 'Untitled doc')
  - `body` (text, not null, default '') — shared document text
  - `created_by` (uuid, not null, defaults to the signed-in user)
  - `updated_at` (timestamptz, default now())
- `chat_doc_editors`
  - `id` (uuid, primary key)
  - `doc_id` (uuid, not null) — which doc
  - `user_id` (uuid, not null) — who may edit
  - unique(doc_id, user_id)
- `message_pins`
  - `id` (uuid, primary key)
  - `message_id` (uuid, not null) — the pinned message
  - `conversation_id` (uuid, not null) — parent chat, denormalized for RLS
  - `pinned_by` (uuid, not null, defaults to the signed-in user)
  - `scope` (text, not null, 'everyone' or 'self')
  - `pin_order` (integer, not null, default 1) — 1 = lowest/first
  - `created_at` (timestamptz, default now())
  - unique(message_id, pinned_by)

2. Modified Tables
- `messages`: add `doc_id` (uuid, nullable) so a 'doc' message references its chat_docs row.

3. Security
- Enable RLS on all three new tables.
- chat_docs / chat_doc_editors: conversation members can SELECT; the doc creator can INSERT (and insert editors for their doc); creators and granted editors can UPDATE the doc body/title.
- message_pins: members can SELECT (so "pinned for everyone" shows for all); a member can only INSERT/UPDATE/DELETE their own pin rows, with scope forced to their own row.
- Grants: SELECT/INSERT/UPDATE/DELETE for `authenticated` on chat_docs and chat_doc_editors (writes further constrained by policies), SELECT/INSERT/UPDATE/DELETE on message_pins.
- Messages already grants members writes; adding a nullable column needs no new grant for existing UPDATE-by-owner policies unless column lists are used. No policy changes to messages.

4. Notes
- Editors list is opt-in: a doc starts editable only by its creator; the creator picks people who can edit.
- `pin_order` lets users choose pinned 1, 2, 3… when multiple messages are pinned.
*/

CREATE TABLE IF NOT EXISTS chat_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Untitled doc',
  body text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_doc_editors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_id uuid NOT NULL REFERENCES chat_docs(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (doc_id, user_id)
);

CREATE TABLE IF NOT EXISTS message_pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  pinned_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'self' CHECK (scope IN ('self', 'everyone')),
  pin_order integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (message_id, pinned_by)
);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'messages' AND column_name = 'doc_id' AND table_schema = 'public'
  ) THEN
    ALTER TABLE public.messages ADD COLUMN doc_id uuid REFERENCES public.chat_docs(id) ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_chat_docs_conversation ON public.chat_docs(conversation_id);
CREATE INDEX IF NOT EXISTS idx_message_pins_conversation ON public.message_pins(conversation_id);

ALTER TABLE chat_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_doc_editors ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_pins ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON chat_docs TO authenticated;
GRANT SELECT, INSERT, DELETE ON chat_doc_editors TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON message_pins TO authenticated;
GRANT SELECT, UPDATE ON public.messages TO authenticated;

DROP POLICY IF EXISTS "Members can read chat docs" ON chat_docs;
CREATE POLICY "Members can read chat docs"
ON chat_docs FOR SELECT
TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Members can create chat docs" ON chat_docs;
CREATE POLICY "Members can create chat docs"
ON chat_docs FOR INSERT
TO authenticated
WITH CHECK (public.is_conversation_member(conversation_id) AND auth.uid() = created_by);

DROP POLICY IF EXISTS "Doc editors can update docs" ON chat_docs;
CREATE POLICY "Doc editors can update docs"
ON chat_docs FOR UPDATE
TO authenticated
USING (
  auth.uid() = created_by
  OR EXISTS (SELECT 1 FROM chat_doc_editors e WHERE e.doc_id = chat_docs.id AND e.user_id = auth.uid())
)
WITH CHECK (
  auth.uid() = created_by
  OR EXISTS (SELECT 1 FROM chat_doc_editors e WHERE e.doc_id = chat_docs.id AND e.user_id = auth.uid())
);

DROP POLICY IF EXISTS "Doc creators can delete docs" ON chat_docs;
CREATE POLICY "Doc creators can delete docs"
ON chat_docs FOR DELETE
TO authenticated
USING (auth.uid() = created_by);

DROP POLICY IF EXISTS "Members can read doc editors" ON chat_doc_editors;
CREATE POLICY "Members can read doc editors"
ON chat_doc_editors FOR SELECT
TO authenticated
USING (EXISTS (SELECT 1 FROM chat_docs d WHERE d.id = chat_doc_editors.doc_id AND public.is_conversation_member(d.conversation_id)));

DROP POLICY IF EXISTS "Doc creators manage editors" ON chat_doc_editors;
CREATE POLICY "Doc creators manage editors"
ON chat_doc_editors FOR INSERT
TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM chat_docs d WHERE d.id = chat_doc_editors.doc_id AND d.created_by = auth.uid()));

DROP POLICY IF EXISTS "Doc creators remove editors" ON chat_doc_editors;
CREATE POLICY "Doc creators remove editors"
ON chat_doc_editors FOR DELETE
TO authenticated
USING (EXISTS (SELECT 1 FROM chat_docs d WHERE d.id = chat_doc_editors.doc_id AND d.created_by = auth.uid()));

DROP POLICY IF EXISTS "Members can read message pins" ON message_pins;
CREATE POLICY "Members can read message pins"
ON message_pins FOR SELECT
TO authenticated
USING (public.is_conversation_member(conversation_id));

DROP POLICY IF EXISTS "Members can pin for themselves" ON message_pins;
CREATE POLICY "Members can pin for themselves"
ON message_pins FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = pinned_by
  AND public.is_conversation_member(conversation_id)
  AND (scope = 'self' OR public.is_conversation_member(conversation_id))
);

DROP POLICY IF EXISTS "Members can update own pins" ON message_pins;
CREATE POLICY "Members can update own pins"
ON message_pins FOR UPDATE
TO authenticated
USING (auth.uid() = pinned_by)
WITH CHECK (auth.uid() = pinned_by);

DROP POLICY IF EXISTS "Members can unpin own" ON message_pins;
CREATE POLICY "Members can unpin own"
ON message_pins FOR DELETE
TO authenticated
USING (auth.uid() = pinned_by);
