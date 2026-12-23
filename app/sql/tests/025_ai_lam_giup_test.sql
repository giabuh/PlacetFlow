-- SPDX-License-Identifier: Apache-2.0
-- Hand-overs of waiting tasks and bulletin items marked as checked (025_ai_lam_giup.sql): only the service reads and writes
-- them, a reason is at least 3 characters, and the same task to the same person (or the same bulletin key) is stored once.
-- Everything is undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  INSERT INTO api.giao_tam (task_id, process_instance_id, nguoi_giao, nguoi_nhan, ly_do) VALUES ('t-1', 'p-1', 't-gd', 't-nv', 'đi công tác');
  INSERT INTO api.ban_tin_da_xem (key, nguoi, ly_do) VALUES ('t-key', 't-gd', 'đã kiểm tra');
  ASSERT (SELECT count(*) FROM api.giao_tam WHERE task_id = 't-1') = 1, 'service reads a hand-over';
  ASSERT (SELECT count(*) FROM api.ban_tin_da_xem WHERE key = 't-key') = 1, 'service reads a checked item';
  BEGIN INSERT INTO api.giao_tam (task_id, process_instance_id, nguoi_giao, nguoi_nhan, ly_do) VALUES ('t-2', 'p-1', 'a', 'b', 'ab');
    ASSERT false, 'short reason'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.ban_tin_da_xem (key, nguoi, ly_do) VALUES ('t-key2', 'a', '  x ');
    ASSERT false, 'short reason'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.giao_tam (task_id, process_instance_id, nguoi_giao, nguoi_nhan, ly_do) VALUES ('t-1', 'p-1', 't-gd', 't-nv', 'lần hai');
    ASSERT false, 'same task, same person'; EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO api.ban_tin_da_xem (key, nguoi, ly_do) VALUES ('t-key', 't-gd', 'lần hai');
    ASSERT false, 'same key'; EXCEPTION WHEN unique_violation THEN NULL; END;
  DELETE FROM api.ban_tin_da_xem WHERE key = 't-key';
  ASSERT (SELECT count(*) FROM api.ban_tin_da_xem WHERE key = 't-key') = 0, 'a checked mark can be taken back';
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.giao_tam; ASSERT false, 'closed to people'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ban_tin_da_xem; ASSERT false, 'closed to people'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO api.giao_tam (task_id, process_instance_id, nguoi_giao, nguoi_nhan, ly_do) VALUES ('t-3', 'p', 'a', 'b', 'abc');
    ASSERT false, 'people cannot write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO api.ban_tin_da_xem (key, nguoi, ly_do) VALUES ('t-key3', 'a', 'abc');
    ASSERT false, 'people cannot write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
