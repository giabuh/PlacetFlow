-- SPDX-License-Identifier: Apache-2.0
-- Plugin catalog (029_plugin_catalog.sql): BFF only; a removed plugin keeps its runs. Undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  INSERT INTO api.plugin_catalog (url, name, index) VALUES ('https://c.example/index.json', 'C', '{}');
  UPDATE api.plugin_catalog SET etag = 'e1' WHERE url = 'https://c.example/index.json';
  ASSERT (SELECT etag FROM api.plugin_catalog) = 'e1', 'the BFF writes and reads a catalog copy';
  INSERT INTO api.plugin (id, version, manifest, installed_by, source) VALUES ('mst-check', '1.0.0', '{}', 'admin1', '{"kind":"catalog"}');
  INSERT INTO api.plugin_run (plugin_id, version, job_id, outcome) VALUES ('mst-check', '1.0.0', 'j1', 'done');
  UPDATE api.plugin SET removed_at = now(), enabled = false, disabled_reason = 'Bị thu hồi: x' WHERE id = 'mst-check';
  ASSERT (SELECT count(*) FROM api.plugin_run WHERE plugin_id = 'mst-check') = 1, 'a removed plugin keeps its runs';
  ASSERT (SELECT removed_at IS NOT NULL AND source->>'kind' = 'catalog' FROM api.plugin WHERE id = 'mst-check'), 'new columns work';
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.plugin_catalog; ASSERT false, 'a person cannot read the catalog table';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
