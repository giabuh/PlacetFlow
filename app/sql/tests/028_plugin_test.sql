-- SPDX-License-Identifier: Apache-2.0
-- Plugin registry (028_plugin.sql): only the BFF reads it, a run log is append-only, a bad id is refused. Undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  INSERT INTO api.plugin (id, version, manifest, installed_by) VALUES ('mst-check', '1.0.0', '{}', 'admin1');
  INSERT INTO api.plugin_run (plugin_id, version, job_id, outcome) VALUES ('mst-check', '1.0.0', 'j1', 'done');
  ASSERT (SELECT count(*) FROM api.plugin_run WHERE plugin_id = 'mst-check') = 1, 'the BFF reads its run log';
  BEGIN INSERT INTO api.plugin (id, version, manifest, installed_by) VALUES ('Bad_Id', '1', '{}', 'x'); ASSERT false, 'a bad id is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
  -- plugin-<id> must fit Keycloak client.id varchar(36)
  INSERT INTO api.plugin (id, version, manifest, installed_by) VALUES (repeat('a', 29), '1.0.0', '{}', 'admin1');
  BEGIN INSERT INTO api.plugin (id, version, manifest, installed_by) VALUES (repeat('b', 30), '1', '{}', 'x'); ASSERT false, 'a 30-character id is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.plugin_run (plugin_id, version, job_id, outcome) VALUES ('mst-check', '1', 'j', 'weird'); ASSERT false, 'a bad outcome is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE api.plugin_run SET message = 'x'; ASSERT false, 'a run log is not updated';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM api.plugin_run; ASSERT false, 'a run log is not deleted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.plugin; ASSERT false, 'a person cannot read the registry';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
