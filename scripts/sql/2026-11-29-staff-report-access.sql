-- Staff report access (Jennifer, Monday "Role/staff permissions"): an FGI admin
-- gives a staff member a read-only usage report limited to the resource types
-- they own (e.g. webinars, podcasts, newsletters). `evaluations` additionally
-- shows evaluation ratings and written comments for those types — never the
-- respondent's name, email, or the "may we contact you" answer.
-- No row = no report. Types are stored as text and validated in code.
CREATE TABLE IF NOT EXISTS staff_report_access (
  user_id     uuid        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  types       text[]      NOT NULL DEFAULT '{}',
  evaluations boolean     NOT NULL DEFAULT FALSE,
  granted_by  uuid        REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
