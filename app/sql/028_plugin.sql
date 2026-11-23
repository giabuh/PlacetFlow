-- SPDX-License-Identifier: Apache-2.0
-- Installed plugins and every job they ran. Only the BFF (app_service) reads or writes them.
CREATE TABLE IF NOT EXISTS api.plugin (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(id) <= 29),
  version text NOT NULL,
  manifest jsonb NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  installed_by text NOT NULL,
  installed_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON api.plugin FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.plugin TO app_service;

CREATE TABLE IF NOT EXISTS api.plugin_run (
  id bigserial PRIMARY KEY,
  plugin_id text NOT NULL REFERENCES api.plugin(id),
  version text NOT NULL,
  job_id text NOT NULL,
  process_instance_id text,
  element_id text,
  inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
  port text,
  writes jsonb,
  outcome text NOT NULL CHECK (outcome IN ('done', 'failed', 'rejected')),
  message text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plugin_run_plugin_at ON api.plugin_run (plugin_id, at DESC);
REVOKE ALL ON api.plugin_run FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT ON api.plugin_run TO app_service;
GRANT USAGE ON SEQUENCE api.plugin_run_id_seq TO app_service;
