-- SPDX-License-Identifier: Apache-2.0
-- Outgoing webhook (app/server/integrations/webhook.js). One row is one event, written before it is sent: it survives the
-- receiver being down and goes out at most once (the key, "<event>:<id>", is unique). body is the exact JSON that is
-- signed, so a retry sends the same bytes. webhook_trang_thai is the line on the system status page.
-- Only the BFF (app_service) reads and writes them. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.webhook_outbox (
  key text PRIMARY KEY,
  event text NOT NULL CHECK (event ~ '^[a-z-]+\.[a-z-]+$'),
  body text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  next_try timestamptz NOT NULL DEFAULT now(),
  last_error text,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.webhook_outbox IS 'Sự kiện chờ gửi sang hệ thống khác qua webhook';
CREATE INDEX IF NOT EXISTS webhook_outbox_pending ON api.webhook_outbox (next_try) WHERE status = 'pending';

CREATE OR REPLACE VIEW api.webhook_trang_thai AS
  SELECT count(*) FILTER (WHERE status = 'pending') AS cho,
         count(*) FILTER (WHERE status = 'failed') AS loi,
         max(sent_at) AS gui_cuoi
  FROM api.webhook_outbox;

REVOKE ALL ON api.webhook_outbox, api.webhook_trang_thai FROM anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.webhook_outbox TO app_service;
GRANT SELECT ON api.webhook_trang_thai TO app_service;

NOTIFY pgrst, 'reload schema';
