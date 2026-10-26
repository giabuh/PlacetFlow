-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (api.semester_bounds('2026-10-26')).starts = '2026-08-01';
  ASSERT (api.semester_bounds('2026-10-26')).ends   = '2026-12-31';
  ASSERT (api.semester_bounds('2027-03-01')).starts = '2027-01-01';
  ASSERT (api.check_eligibility('{"initiator":"2280600001","docType":"vay-von"}')->>'ok')::bool;
  ASSERT NOT (api.check_eligibility('{"initiator":"2280600002","docType":"xe-buyt"}')->>'ok')::bool;
  ASSERT api.check_eligibility('{"initiator":"2280600002","docType":"xe-buyt"}')->'reasons' ? 'Sinh viên không ở trạng thái đang học';
  ASSERT NOT (api.check_eligibility('{"initiator":"khong-ton-tai","docType":"xe-buyt"}')->>'ok')::bool;
  ASSERT (SELECT count(*) FROM api.students) >= 30;  -- e2e imports extra rows from students-sample.csv
  ASSERT (SELECT count(*) FROM api.students WHERE disciplined) >= 1;
  ASSERT NOT (api.check_eligibility((SELECT jsonb_build_object('initiator', student_id, 'docType', 'xe-buyt')
                                     FROM api.students WHERE disciplined LIMIT 1))->>'ok')::bool;
END $$;
-- RLS: a student sees only their own row; ctsv sees all.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"2280600001"}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) = 1; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"canbo.ctsv","realm_access":{"roles":["ctsv"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.students) >= 30; END $$;
ROLLBACK;
