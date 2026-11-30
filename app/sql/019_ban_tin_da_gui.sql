-- SPDX-License-Identifier: Apache-2.0
-- The risk bulletin in the team chat (app/server/integrations/chat-notify.ts): which item went to which channel and when,
-- so the morning post carries only items that channel has not been told about lately. Only the BFF (app_service) reads
-- and writes it. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.ban_tin_da_gui (
  item text NOT NULL,
  target text NOT NULL CHECK (target ~ '^(ch|dm):.+'),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item, target)
);
COMMENT ON TABLE api.ban_tin_da_gui IS 'Mục bản tin rủi ro đã gửi sang Chat, theo kênh';

REVOKE ALL ON api.ban_tin_da_gui FROM anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.ban_tin_da_gui TO app_service;

NOTIFY pgrst, 'reload schema';
