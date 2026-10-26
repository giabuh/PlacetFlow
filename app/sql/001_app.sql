-- SPDX-License-Identifier: Apache-2.0
-- Tier 2 data, exposed by PostgREST through the gateway. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.requests (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner text NOT NULL DEFAULT (current_setting('request.jwt.claims', true)::json ->> 'preferred_username'),
  process_instance_id text NOT NULL UNIQUE,
  process_key text NOT NULL,
  title text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.requests IS 'Đề nghị đã gửi; mỗi người chỉ thấy đề nghị của chính mình';

-- Row-level security: the user name comes from the verified Keycloak token.
ALTER TABLE api.requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_rows ON api.requests;
CREATE POLICY own_rows ON api.requests
  USING (owner = current_setting('request.jwt.claims', true)::json ->> 'preferred_username')
  WITH CHECK (owner = current_setting('request.jwt.claims', true)::json ->> 'preferred_username');

CREATE TABLE IF NOT EXISTS api.budgets (
  project text PRIMARY KEY,
  amount bigint NOT NULL,
  spent bigint NOT NULL DEFAULT 0
);
COMMENT ON TABLE api.budgets IS '[agent] Ngân sách theo dự án (VND). Còn lại = amount - spent';
COMMENT ON COLUMN api.budgets.project IS 'Mã dự án';
COMMENT ON COLUMN api.budgets.amount IS 'Tổng ngân sách được duyệt (VND)';
COMMENT ON COLUMN api.budgets.spent IS 'Số tiền đã chi (VND)';

ALTER TABLE api.budgets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS read_all ON api.budgets;
CREATE POLICY read_all ON api.budgets FOR SELECT USING (true);

INSERT INTO api.budgets (project, amount, spent) VALUES
  ('X', 200000000, 170000000),
  ('Y', 500000000, 100000000)
ON CONFLICT (project) DO NOTHING;

NOTIFY pgrst, 'reload schema';
