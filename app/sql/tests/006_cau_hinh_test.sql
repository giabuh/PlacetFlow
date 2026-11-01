-- SPDX-License-Identifier: Apache-2.0
-- The one settings row: no seed, at most one row, written and read only by the BFF.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM api.cau_hinh), 'no seed row: nothing must be configured before first use';
  INSERT INTO api.cau_hinh (id, ten_to_chuc, thuat_ngu) VALUES (true, 'A', '{"hoSo": "phiếu"}')
    ON CONFLICT (id) DO UPDATE SET ten_to_chuc = excluded.ten_to_chuc;
  INSERT INTO api.cau_hinh (id, ten_to_chuc) VALUES (true, 'B')
    ON CONFLICT (id) DO UPDATE SET ten_to_chuc = excluded.ten_to_chuc;
  ASSERT (SELECT ten_to_chuc FROM api.cau_hinh) = 'B', 'the upsert the BFF sends';
  ASSERT (SELECT in_quoc_hieu FROM api.cau_hinh), 'the national header is on by default';
  BEGIN INSERT INTO api.cau_hinh (id) VALUES (false); ASSERT false, 'a false id must fail';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.cau_hinh (id) VALUES (true); ASSERT false, 'a second row must fail';
  EXCEPTION WHEN unique_violation THEN NULL; END;
END $$;

-- The rights themselves: the reads and writes above and below show only what these roles were tried on.
DO $$ DECLARE who text; what text; BEGIN
  FOREACH who IN ARRAY ARRAY['anon', 'app_user'] LOOP
    FOREACH what IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'] LOOP
      ASSERT NOT has_table_privilege(who, 'api.cau_hinh', what), who || ' must not hold ' || what;
    END LOOP;
  END LOOP;
  ASSERT NOT has_table_privilege('app_service', 'api.cau_hinh', 'DELETE'), 'the row is never deleted';
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.cau_hinh; ASSERT false, 'only the BFF reads the settings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
