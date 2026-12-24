-- SPDX-License-Identifier: Apache-2.0
-- The marks of "Để bạn biết" are the service's alone: once per person and case, never changed, swept by age (052_told_read.sql).
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  INSERT INTO api.told_read (username, case_id) VALUES ('zz.a', 'zz-1'), ('zz.b', 'zz-1');
  INSERT INTO api.told_read (username, case_id) VALUES ('zz.a', 'zz-1') ON CONFLICT DO NOTHING;
  ASSERT (SELECT count(*) FROM api.told_read WHERE case_id = 'zz-1') = 2, 'one mark for a person and a case';
  INSERT INTO api.told_read (username, case_id, read_at) VALUES ('zz.a', 'zz-old', now() - interval '31 days');
  DELETE FROM api.told_read WHERE read_at < now() - interval '30 days';
  ASSERT (SELECT array_agg(DISTINCT case_id) FROM api.told_read WHERE username LIKE 'zz.%') = ARRAY['zz-1'], 'only what is old is swept';
  BEGIN UPDATE api.told_read SET username = 'zz.c' WHERE case_id = 'zz-1'; ASSERT false, 'a mark is never given to another person';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.told_read; ASSERT false, 'closed to people'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO api.told_read (username, case_id) VALUES ('zz.d', 'zz-2'); ASSERT false, 'and nobody marks for another';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
