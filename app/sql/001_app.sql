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

-- The purchase flow is gone; drop its budget table from databases created earlier.
DROP TABLE IF EXISTS api.budgets;

NOTIFY pgrst, 'reload schema';
