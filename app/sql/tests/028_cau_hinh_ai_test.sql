-- SPDX-License-Identifier: Apache-2.0
-- The AI settings row: no seed, at most one row, defaults, checks, and rights (it holds an encrypted Anthropic key).
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM api.cau_hinh_ai), 'no seed row: until someone saves, .env decides';
  INSERT INTO api.cau_hinh_ai (id) VALUES (true);
  ASSERT (SELECT che_do FROM api.cau_hinh_ai) = 'local', 'the default mode is the local model';
  INSERT INTO api.cau_hinh_ai (id, che_do, claude_model, claude_effort, khoa_ma_hoa, khoa_duoi)
    VALUES (true, 'external', 'claude-haiku-5-5', 'high', 'v1:a:b:c', '1234')
    ON CONFLICT (id) DO UPDATE SET che_do = excluded.che_do, claude_effort = excluded.claude_effort, khoa_ma_hoa = excluded.khoa_ma_hoa;
  ASSERT (SELECT che_do FROM api.cau_hinh_ai) = 'external', 'the upsert the BFF sends';
  BEGIN INSERT INTO api.cau_hinh_ai (id) VALUES (false); ASSERT false, 'a false id must fail';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.cau_hinh_ai (id) VALUES (true); ASSERT false, 'a second row must fail';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN UPDATE api.cau_hinh_ai SET che_do = 'cloud'; ASSERT false, 'an unknown mode must fail';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN UPDATE api.cau_hinh_ai SET claude_effort = 'max'; ASSERT false, 'an unknown effort must fail';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

-- The rights themselves: the reads and writes above and below show only what these roles were tried on.
DO $$ DECLARE who text; what text; BEGIN
  FOREACH who IN ARRAY ARRAY['anon', 'app_user'] LOOP
    FOREACH what IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      ASSERT NOT has_table_privilege(who, 'api.cau_hinh_ai', what), who || ' must not hold ' || what;
    END LOOP;
  END LOOP;
  ASSERT NOT has_table_privilege('app_service', 'api.cau_hinh_ai', 'DELETE'), 'the row is never deleted';
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.cau_hinh_ai; ASSERT false, 'only the BFF reads the settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
