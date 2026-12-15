/*
# Allow shared-doc chat messages

1. Problem
The `messages.message_type` column has a CHECK constraint that lists the valid
message kinds but was missing the `doc` value. Shared-doc messages therefore
failed to insert, so docs were created but the chat message never appeared.

2. Change
Recreate the constraint to include `doc` in the allowed list.

3. Security
No RLS or grant changes. Existing policies already cover messages.
*/

ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_message_type_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_message_type_check
  CHECK (
    message_type = ANY (
      ARRAY[
        'text','image','gif','voicemail','call_started','call_ended','file',
        'poll','form','money','iframe','code','location','doc'
      ]::text[]
    )
  );
