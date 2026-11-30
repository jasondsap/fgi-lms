-- Monthly report by email (Jennifer, 10-13-26: "We also need the ability to
-- email reports within the LRC system"). One row = "send me this standing
-- report after each month ends". The report goes to the subscriber's own
-- account email only, and only while they are still an FGI admin (checked at
-- send time). last_sent_month ('YYYY-MM') makes the daily job idempotent.
CREATE TABLE IF NOT EXISTS monthly_report_subscriptions (
  user_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preset          text        NOT NULL,
  last_sent_month text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, preset)
);
