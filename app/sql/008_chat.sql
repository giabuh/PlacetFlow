-- SPDX-License-Identifier: Apache-2.0
-- Team chat notifications (app/server/integrations/chat-notify.js). One row is one message to one channel or one person, written
-- before it is sent: a message survives Mattermost being down or off and goes out at most once (the key is unique).
-- chat_threads keeps the first post of a request in a channel, so later messages about it reply in that thread.
-- Only the BFF (app_service) reads and writes them. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.chat_outbox (
  key text PRIMARY KEY,
  target text NOT NULL CHECK (target ~ '^(ch|dm):.+'),
  case_id text,
  message text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  attempts int NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.chat_outbox IS 'Tin nhắn chờ gửi sang Chat (Mattermost)';
CREATE INDEX IF NOT EXISTS chat_outbox_pending ON api.chat_outbox (next_try) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS api.chat_threads (
  case_id text NOT NULL,
  channel text NOT NULL,
  post_id text NOT NULL,
  PRIMARY KEY (case_id, channel)
);

REVOKE ALL ON api.chat_outbox, api.chat_threads FROM anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.chat_outbox, api.chat_threads TO app_service;

NOTIFY pgrst, 'reload schema';
