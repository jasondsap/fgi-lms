-- Ticket images (Jennifer, Monday board "ticket images": upload / paste images
-- on both sides of the ticket process) + category clean-up ("ticket
-- categories": Suggestion / feature request folds into Share feedback/suggestion).
--
-- An attachment is uploaded BEFORE the ticket or comment it belongs to exists,
-- so it starts unlinked (ticket_id NULL) and is claimed by its uploader when
-- the ticket / comment is saved. comment_id NULL + ticket_id set = it belongs
-- to the ticket's own description.

CREATE TABLE IF NOT EXISTS support_ticket_attachments (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id     uuid REFERENCES support_tickets(id) ON DELETE CASCADE,
  comment_id    uuid REFERENCES support_ticket_comments(id) ON DELETE CASCADE,
  uploaded_by   uuid NOT NULL REFERENCES users(id),
  s3_key        text NOT NULL,
  content_type  text NOT NULL,
  size_bytes    integer NOT NULL,
  filename      text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_ticket_attachments_ticket_idx
  ON support_ticket_attachments (ticket_id);
CREATE INDEX IF NOT EXISTS support_ticket_attachments_pending_idx
  ON support_ticket_attachments (uploaded_by) WHERE ticket_id IS NULL;

-- 'feature' is no longer offered; existing tickets move to feedback. The
-- CHECK constraint keeps 'feature' so nothing old can fail.
UPDATE support_tickets SET category = 'feedback' WHERE category = 'feature';
-- Applied to Neon 11-29-26. The four rows moved (to undo: set them back to 'feature'):
--   d6b68021-0f18-447f-ab62-679f0a4a9d39, b866fe3a-e6ec-4edb-840d-cebed1420097,
--   5191d9a8-6377-4fd0-a456-7ee2b0bbbafc, c144db32-ce91-4ca1-910a-9096768c2d66
