-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (api.semester_bounds('2026-10-26')).starts = '2026-08-01';
  ASSERT (api.semester_bounds('2026-10-26')).ends   = '2026-12-31';
  ASSERT (api.semester_bounds('2027-03-01')).starts = '2027-01-01';
  ASSERT (api.check_eligibility('{"initiator":"2280600001","docType":"vay-von"}')->>'ok')::bool;
  ASSERT api.check_eligibility('{"initiator":"2280600002","docType":"xe-buyt"}')->'reasons' ? 'Sinh viên không ở trạng thái đang học';
  ASSERT NOT (api.check_eligibility('{"initiator":"khong-ton-tai","docType":"xe-buyt"}')->>'ok')::bool;
  ASSERT (SELECT count(*) FROM api.students) >= 30;  -- e2e imports extra rows from students-sample.csv
  ASSERT (SELECT status FROM api.students WHERE student_id = '2280600002') = 'bao-luu';
  ASSERT (SELECT disciplined FROM api.students WHERE student_id = '2280600027');
  -- A student imported by Phòng Đào tạo without a CTSV record is not disciplined.
  ASSERT NOT (SELECT disciplined FROM api.students WHERE student_id = '2280600001');
END $$;
-- The department tables themselves are not reachable with API roles.
DO $$ BEGIN
  BEGIN PERFORM 1 FROM dao_tao.sinh_vien; ASSERT false, 'app_service must not read dao_tao directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM tai_chinh.dinh_muc; ASSERT false, 'app_service must not read tai_chinh directly';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- The import view writes into the Đào tạo silo.
DO $$ BEGIN
  INSERT INTO api.dt_sinh_vien (student_id, full_name, status) VALUES ('test-import-1', 'Nhập Thử', 'dang-hoc');
  ASSERT (SELECT full_name FROM api.students WHERE student_id = 'test-import-1') = 'Nhập Thử';
END $$;
-- A student sees only their own row; ctsv sees all.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"2280600001"}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) = 1; END $$;
DO $$ BEGIN
  BEGIN INSERT INTO api.dt_sinh_vien (student_id, full_name) VALUES ('x', 'x'); ASSERT false, 'app_user must not import';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"canbo.ctsv","realm_access":{"roles":["ctsv"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) >= 30; END $$;
ROLLBACK;
