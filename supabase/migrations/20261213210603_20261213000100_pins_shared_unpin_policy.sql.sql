/*
# Allow members to unpin "pinned for everyone" messages

1. Modified Policies
- `message_pins` DELETE policy: previously only the pinner could unpin. Now any
  conversation member may also delete a pin whose scope is 'everyone'
  (unpinning a shared pin), while 'self' pins remain private to their owner.

2. Notes
- No schema or grant changes.
*/

DROP POLICY IF EXISTS "Members can unpin own" ON message_pins;
CREATE POLICY "Members can unpin own or shared"
ON message_pins FOR DELETE
TO authenticated
USING (
  auth.uid() = pinned_by
  OR (scope = 'everyone' AND public.is_conversation_member(conversation_id))
);
