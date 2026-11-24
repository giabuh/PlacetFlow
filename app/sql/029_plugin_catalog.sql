-- SPDX-License-Identifier: Apache-2.0
-- Plugin catalog: the last good copy of each catalog index, and where an installed plugin came from. BFF only.
CREATE TABLE IF NOT EXISTS api.plugin_catalog (
  url text PRIMARY KEY,
  name text,
  index jsonb NOT NULL,
  key_id text,
  generated_at timestamptz,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  etag text,
  error text
);
REVOKE ALL ON api.plugin_catalog FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.plugin_catalog TO app_service;

ALTER TABLE api.plugin ADD COLUMN IF NOT EXISTS removed_at timestamptz;
ALTER TABLE api.plugin ADD COLUMN IF NOT EXISTS source jsonb;
ALTER TABLE api.plugin ADD COLUMN IF NOT EXISTS disabled_reason text;
