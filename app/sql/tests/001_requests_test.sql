-- SPDX-License-Identifier: Apache-2.0
-- Only the BFF writes api.requests: criterion 3 of the spending process reads these rows, so a submitter must not be
-- able to delete, backdate or forge their own.
BEGIN;
INSERT INTO api.requests (owner, process_instance_id, process_key, title) VALUES
  ('nv.hcth', 'rq-cua-minh', 'duyet-to-trinh', 'Của mình'),
  ('nv.qtvt', 'rq-nguoi-khac', 'duyet-to-trinh', 'Của người khác');

SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"nv.hcth"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.requests WHERE process_instance_id = 'rq-cua-minh') = 1, 'own row is readable';
  ASSERT NOT EXISTS (SELECT 1 FROM api.requests WHERE owner <> 'nv.hcth'), 'no one else''s row is readable';
  BEGIN INSERT INTO api.requests (process_instance_id, process_key, title) VALUES ('rq-gia', 'duyet-to-trinh', 'Giả'); ASSERT false, 'insert is refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE api.requests SET created_at = now() - interval '30 days' WHERE process_instance_id = 'rq-cua-minh'; ASSERT false, 'update is refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM api.requests WHERE process_instance_id = 'rq-cua-minh'; ASSERT false, 'delete is refused';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- The service token names the owner itself, and PostgREST reads the new row back: the same columns the route returned.
RESET ROLE;
SET LOCAL ROLE app_service;
SELECT set_config('request.jwt.claims', '{"preferred_username":"service-account-placetflow-bff"}', true);
DO $$ DECLARE r record; BEGIN
  INSERT INTO api.requests (owner, process_instance_id, process_key, title) VALUES ('nv.hcth', 'rq-bff', 'duyet-to-trinh', 'Từ BFF') RETURNING * INTO r;
  ASSERT r.id IS NOT NULL AND r.owner = 'nv.hcth' AND r.process_instance_id = 'rq-bff' AND r.process_key = 'duyet-to-trinh' AND r.title = 'Từ BFF' AND r.created_at IS NOT NULL, 'whole row returned';
  BEGIN UPDATE api.requests SET title = 'Sửa' WHERE process_instance_id = 'rq-bff'; ASSERT false, 'the service only appends';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM api.requests WHERE process_instance_id = 'rq-bff'; ASSERT false, 'the service only appends';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Its owner reads the row the service wrote.
RESET ROLE;
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"nv.hcth"}', true);
DO $$ BEGIN
  ASSERT (SELECT title FROM api.requests WHERE process_instance_id = 'rq-bff') = 'Từ BFF', 'owner sees the row written for them';
END $$;
ROLLBACK;
