-- SPDX-License-Identifier: Apache-2.0
-- Student records and eligibility rules for student confirmation letters. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.students (
  student_id text PRIMARY KEY,
  full_name text NOT NULL,
  birth_date date,
  class_name text,
  faculty text,
  email text,
  status text NOT NULL DEFAULT 'dang-hoc' CHECK (status IN ('dang-hoc','bao-luu','thoi-hoc','tot-nghiep')),
  disciplined boolean NOT NULL DEFAULT false
);
COMMENT ON TABLE api.students IS 'Hồ sơ sinh viên; sinh viên chỉ thấy dòng của mình, CTSV thấy tất cả';

ALTER TABLE api.students ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS own_row ON api.students;
CREATE POLICY own_row ON api.students FOR SELECT TO app_user
  USING (student_id = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username');
DROP POLICY IF EXISTS ctsv_all ON api.students;
CREATE POLICY ctsv_all ON api.students FOR SELECT TO app_user
  USING ((current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? 'ctsv');
DROP POLICY IF EXISTS service_all ON api.students;
CREATE POLICY service_all ON api.students FOR ALL TO app_service USING (true) WITH CHECK (true);

-- Users only read; the service role loads data (CSV import).
REVOKE INSERT, UPDATE, DELETE ON api.students FROM app_user;
GRANT SELECT, INSERT, UPDATE ON api.students TO app_service;

-- HK1 = 01/08-31/12, HK2 = 01/01-31/07.
CREATE OR REPLACE FUNCTION api.semester_bounds(at date) RETURNS TABLE(starts date, ends date)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 8, 1)
              ELSE make_date(extract(year FROM at)::int, 1, 1) END,
         CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 12, 31)
              ELSE make_date(extract(year FROM at)::int, 7, 31) END
$$;

-- Rule functions take the process variables and return {ok, reasons}.
-- Quota is added by a later migration (CREATE OR REPLACE).
CREATE OR REPLACE FUNCTION api.check_eligibility(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE
  s api.students;
  reasons text[] := '{}';
BEGIN
  SELECT * INTO s FROM api.students WHERE student_id = p ->> 'initiator';
  IF NOT FOUND THEN
    reasons := array_append(reasons, 'Không tìm thấy sinh viên');
  ELSE
    IF s.status <> 'dang-hoc' THEN
      reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học');
    END IF;
    IF s.disciplined THEN
      reasons := array_append(reasons, 'Sinh viên đang bị kỷ luật');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

REVOKE EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) TO app_service;

INSERT INTO api.students (student_id, full_name, birth_date, class_name, faculty, email, status, disciplined)
SELECT '22806000' || lpad(n::text, 2, '0'),
       CASE n WHEN 1 THEN 'Nguyễn Văn An' WHEN 2 THEN 'Trần Thị Bình' WHEN 3 THEN 'Lê Minh Châu'
              ELSE 'Sinh viên mẫu ' || n END,
       date '2004-01-01' + n * 17,
       '22DTH' || (1 + n % 3),
       CASE WHEN n % 2 = 0 THEN 'Công nghệ thông tin' ELSE 'Quản trị kinh doanh' END,
       'sv' || (2280600000 + n) || '@example.edu.vn',
       CASE WHEN n = 2 THEN 'bao-luu' WHEN n IN (28, 29) THEN 'thoi-hoc' WHEN n = 30 THEN 'tot-nghiep' ELSE 'dang-hoc' END,
       n = 27
FROM generate_series(1, 30) n
ON CONFLICT (student_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
