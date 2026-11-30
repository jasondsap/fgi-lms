-- Editable pop-up and welcome-email wording (Jennifer, 11-27-26: "all admins
-- need access to see, update, change all pop-ups and registration
-- information"). Applied 11-29-26.
-- Run with:  node scripts/apply-sql.js scripts/sql/2026-11-29-site-copy.sql
--
-- One row per (message, surface) that an admin has changed. No row means the
-- built-in wording in lib/site-copy.ts is used, so the site behaves exactly as
-- before until someone edits something — and "Restore original wording" is a
-- row delete. lib/site-copy-db.ts also falls back to the built-in wording if
-- this table is missing.
--
--   key      registration | welcome | welcome_email
--   surface  fgi | colorado | scarr   (users.registered_surface values)
CREATE TABLE IF NOT EXISTS site_copy (
  key        text        NOT NULL,
  surface    text        NOT NULL,
  content    jsonb       NOT NULL,
  updated_by uuid        REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (key, surface)
);

-- Who changed a person's registration details, and what (same request).
-- Portal Admins can now edit the people on their own portal, so every edit
-- leaves a row: the fields as they were and as they are now.
CREATE TABLE IF NOT EXISTS user_detail_edits (
  id         bigserial   PRIMARY KEY,
  user_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  edited_by  uuid        REFERENCES users(id) ON DELETE SET NULL,
  edited_at  timestamptz NOT NULL DEFAULT now(),
  before     jsonb       NOT NULL,
  after      jsonb       NOT NULL
);
CREATE INDEX IF NOT EXISTS user_detail_edits_user_idx ON user_detail_edits (user_id, edited_at DESC);
