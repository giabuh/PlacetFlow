-- SPDX-License-Identifier: Apache-2.0
-- AI làm giúp (bước 2): a waiting task a leader handed to someone else for a while (Flowable keeps the candidate link, this
-- keeps who, to whom and why), and the leaders-only bulletin items a leader marked as checked (they leave the bulletin).
-- Only the service writes and reads them. Safe to run many times.
CREATE TABLE IF NOT EXISTS api.giao_tam (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  task_id text NOT NULL,
  process_instance_id text NOT NULL,
  nguoi_giao text NOT NULL,
  nguoi_nhan text NOT NULL,
  ly_do text NOT NULL CHECK (length(btrim(ly_do)) BETWEEN 3 AND 500),
  UNIQUE (task_id, nguoi_nhan)
);
CREATE TABLE IF NOT EXISTS api.ban_tin_da_xem (
  key text PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  nguoi text NOT NULL,
  ly_do text NOT NULL CHECK (length(btrim(ly_do)) BETWEEN 3 AND 500)
);
REVOKE ALL ON api.giao_tam, api.ban_tin_da_xem FROM PUBLIC, anon, app_user;
GRANT SELECT, INSERT ON api.giao_tam, api.ban_tin_da_xem TO app_service;
-- Hoàn tác: whoever marked an item takes it back the same day (server/ekg/ban-tin-routes.ts).
GRANT DELETE ON api.ban_tin_da_xem TO app_service;
GRANT USAGE ON SEQUENCE api.giao_tam_id_seq TO app_service;

NOTIFY pgrst, 'reload schema';
