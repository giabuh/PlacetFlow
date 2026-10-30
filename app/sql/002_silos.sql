-- SPDX-License-Identifier: Apache-2.0
-- Department silos. Each office keeps its own schema in its own naming; none is exposed by PostgREST
-- (PGRST_DB_SCHEMAS=api). The orchestration layer reads them only through api views. Safe to run many times.

CREATE SCHEMA IF NOT EXISTS dao_tao;   -- Phòng Đào tạo
CREATE SCHEMA IF NOT EXISTS ctsv;      -- Phòng Công tác sinh viên
CREATE SCHEMA IF NOT EXISTS nhan_su;   -- Phòng Tổ chức - Nhân sự
CREATE SCHEMA IF NOT EXISTS tai_chinh; -- Phòng Kế hoạch - Tài chính

CREATE TABLE IF NOT EXISTS dao_tao.sinh_vien (
  mssv text PRIMARY KEY,
  ho_ten text NOT NULL,
  ngay_sinh date,
  lop text,
  khoa text,
  email text,
  tinh_trang text NOT NULL DEFAULT 'dang-hoc' CHECK (tinh_trang IN ('dang-hoc','bao-luu','thoi-hoc','tot-nghiep'))
);
CREATE TABLE IF NOT EXISTS dao_tao.bo_mon (ma_bm text PRIMARY KEY, ten text NOT NULL, nhom_truong text);
CREATE TABLE IF NOT EXISTS dao_tao.hoc_phan (
  ma_hp text PRIMARY KEY, ten_hp text NOT NULL, so_tin_chi int NOT NULL, bo_mon text NOT NULL REFERENCES dao_tao.bo_mon
);
CREATE TABLE IF NOT EXISTS dao_tao.chuan_dau_ra (
  ma_hp text NOT NULL REFERENCES dao_tao.hoc_phan, ma_clo text NOT NULL, noi_dung text NOT NULL, PRIMARY KEY (ma_hp, ma_clo)
);
CREATE TABLE IF NOT EXISTS ctsv.ho_so (mssv text PRIMARY KEY, bi_ky_luat boolean NOT NULL DEFAULT false, diem_ren_luyen int);
CREATE TABLE IF NOT EXISTS nhan_su.don_vi (ma_dv text PRIMARY KEY, ten text NOT NULL, nhom_truong text);
CREATE TABLE IF NOT EXISTS nhan_su.can_bo (
  ma_cb text PRIMARY KEY, ho_ten text NOT NULL, don_vi text NOT NULL REFERENCES nhan_su.don_vi, bo_mon text, chuc_vu text NOT NULL
);
CREATE TABLE IF NOT EXISTS tai_chinh.dinh_muc (
  don_vi text NOT NULL, nam int NOT NULL, han_muc bigint NOT NULL, nguong_truong_phong bigint NOT NULL, PRIMARY KEY (don_vi, nam)
);

-- Databases created before the silos had api.students as a table: move its rows, then replace it with a view.
-- CASCADE also drops api.document_list, which 003_ledger.sql recreates in the same run.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'api' AND tablename = 'students') THEN
    INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
      SELECT student_id, full_name, birth_date, class_name, faculty, email, status FROM api.students ON CONFLICT DO NOTHING;
    INSERT INTO ctsv.ho_so (mssv, bi_ky_luat) SELECT student_id, disciplined FROM api.students ON CONFLICT DO NOTHING;
    ALTER TABLE IF EXISTS api.documents DROP CONSTRAINT IF EXISTS documents_student_id_fkey;
    DROP TABLE api.students CASCADE;
  END IF;
END $$;

-- The joined student record: Đào tạo owns enrolment, CTSV owns discipline. Students see their own row, CTSV sees
-- all; service and owner roles (workers, SECURITY DEFINER ledger functions) are not filtered.
CREATE OR REPLACE VIEW api.students WITH (security_barrier = true) AS
SELECT s.mssv AS student_id, s.ho_ten AS full_name, s.ngay_sinh AS birth_date, coalesce(s.lop, '') AS class_name, coalesce(s.khoa, '') AS faculty,
       s.email, s.tinh_trang AS status, coalesce(h.bi_ky_luat, false) AS disciplined
FROM dao_tao.sinh_vien s
LEFT JOIN ctsv.ho_so h USING (mssv)
WHERE current_user <> 'app_user'
   OR s.mssv = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username'
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? 'ctsv';
COMMENT ON VIEW api.students IS 'Hồ sơ sinh viên ghép từ Phòng Đào tạo và Phòng CTSV; sinh viên chỉ thấy dòng của mình, CTSV thấy tất cả';

-- Phòng Đào tạo's CSV export lands here (scripts/import-csv.sh dt_sinh_vien ...). Simple view: insertable and upsertable.
CREATE OR REPLACE VIEW api.dt_sinh_vien AS
SELECT mssv AS student_id, ho_ten AS full_name, ngay_sinh AS birth_date, lop AS class_name, khoa AS faculty, email, tinh_trang AS status
FROM dao_tao.sinh_vien;
COMMENT ON VIEW api.dt_sinh_vien IS 'Cổng nhập danh sách sinh viên của Phòng Đào tạo (chỉ dịch vụ)';

REVOKE ALL ON api.students, api.dt_sinh_vien FROM app_user, app_service;
GRANT SELECT ON api.students TO app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.dt_sinh_vien TO app_service;

-- HK1 = 01/08-31/12, HK2 = 01/01-31/07.
CREATE OR REPLACE FUNCTION api.semester_bounds(at date) RETURNS TABLE(starts date, ends date)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 8, 1)
              ELSE make_date(extract(year FROM at)::int, 1, 1) END,
         CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 12, 31)
              ELSE make_date(extract(year FROM at)::int, 7, 31) END
$$;

-- Kept until the process uses its DMN table (removed in layer 3). 003_ledger.sql adds the quota check.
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
    IF s.status <> 'dang-hoc' THEN reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học'); END IF;
    IF s.disciplined THEN reasons := array_append(reasons, 'Sinh viên đang bị kỷ luật'); END IF;
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

REVOKE EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.semester_bounds(date), api.check_eligibility(jsonb) TO app_service;

-- Sample data (each silo seeds only rows it does not have yet).
INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
SELECT '22806000' || lpad(n::text, 2, '0'),
       CASE n WHEN 1 THEN 'Nguyễn Văn An' WHEN 2 THEN 'Trần Thị Bình' WHEN 3 THEN 'Lê Minh Châu' ELSE 'Sinh viên mẫu ' || n END,
       date '2004-01-01' + n * 17,
       '22DTH' || (1 + n % 3),
       CASE WHEN n % 2 = 0 THEN 'Công nghệ thông tin' ELSE 'Quản trị kinh doanh' END,
       'sv' || (2280600000 + n) || '@example.edu.vn',
       CASE WHEN n = 2 THEN 'bao-luu' WHEN n IN (28, 29) THEN 'thoi-hoc' WHEN n = 30 THEN 'tot-nghiep' ELSE 'dang-hoc' END
FROM generate_series(1, 30) n
ON CONFLICT (mssv) DO NOTHING;
INSERT INTO ctsv.ho_so (mssv, bi_ky_luat, diem_ren_luyen)
SELECT '22806000' || lpad(n::text, 2, '0'), n = 27, 70 + n % 25 FROM generate_series(2, 30) n
ON CONFLICT (mssv) DO NOTHING;

-- nhom_truong is the Keycloak group of the head; NULL means no head (views fall back to the level above).
INSERT INTO dao_tao.bo_mon VALUES
  ('cntt', 'Bộ môn Công nghệ phần mềm', 'tbm-cntt'),
  ('qtkd', 'Bộ môn Quản trị kinh doanh', 'tbm-qtkd'),
  ('kt', 'Bộ môn Kế toán', NULL)
ON CONFLICT (ma_bm) DO NOTHING;
INSERT INTO dao_tao.hoc_phan VALUES
  ('INT3306', 'Phát triển ứng dụng web', 3, 'cntt'),
  ('INT2208', 'Công nghệ phần mềm', 3, 'cntt'),
  ('INT3110', 'Phân tích và thiết kế hướng đối tượng', 3, 'cntt'),
  ('INT3401', 'Trí tuệ nhân tạo', 3, 'cntt'),
  ('INT2211', 'Cơ sở dữ liệu', 4, 'cntt'),
  ('INT3507', 'Chuyên đề phần mềm nguồn mở', 2, 'cntt'),
  ('BSA2002', 'Nguyên lý marketing', 3, 'qtkd'),
  ('BSA2103', 'Quản trị học', 3, 'qtkd'),
  ('BSA3001', 'Quản trị chiến lược', 3, 'qtkd'),
  ('ACC2001', 'Nguyên lý kế toán', 3, 'kt')
ON CONFLICT (ma_hp) DO NOTHING;
-- Three learning outcomes per course, except INT3507 (no outcomes yet, a rule case).
INSERT INTO dao_tao.chuan_dau_ra (ma_hp, ma_clo, noi_dung)
SELECT h.ma_hp, 'CLO' || c, CASE c WHEN 1 THEN 'Trình bày được kiến thức nền tảng của ' WHEN 2 THEN 'Vận dụng được ' ELSE 'Đánh giá được giải pháp trong ' END || h.ten_hp
FROM dao_tao.hoc_phan h, generate_series(1, 3) c
WHERE h.ma_hp <> 'INT3507'
ON CONFLICT DO NOTHING;

INSERT INTO nhan_su.don_vi VALUES
  ('hcth', 'Phòng Hành chính - Tổng hợp', 'tp-hcth'),
  ('qtvt', 'Phòng Quản trị - Vật tư', 'tp-qtvt'),
  ('khoa-cntt', 'Khoa Công nghệ thông tin', NULL),
  ('pdt', 'Phòng Đào tạo', NULL),
  ('ctsv', 'Phòng Công tác sinh viên', NULL),
  ('bgd', 'Ban Giám đốc', NULL)
ON CONFLICT (ma_dv) DO NOTHING;
INSERT INTO nhan_su.can_bo VALUES
  ('gv.an', 'Nguyễn Văn An', 'khoa-cntt', 'cntt', 'Giảng viên'),
  ('gv.binh', 'Lê Thị Bình', 'khoa-cntt', 'qtkd', 'Giảng viên'),
  ('tbm.cntt', 'Trần Quốc Cường', 'khoa-cntt', 'cntt', 'Trưởng bộ môn'),
  ('pdt.lan', 'Phạm Thị Lan', 'pdt', NULL, 'Chuyên viên'),
  ('nv.hcth', 'Đỗ Minh Hải', 'hcth', NULL, 'Chuyên viên'),
  ('nv.qtvt', 'Vũ Thu Trang', 'qtvt', NULL, 'Chuyên viên'),
  ('tp.hcth', 'Hoàng Văn Dũng', 'hcth', NULL, 'Trưởng phòng'),
  ('tp.qtvt', 'Ngô Thị Mai', 'qtvt', NULL, 'Trưởng phòng'),
  ('bgd.hieutruong', 'Bùi Đức Thắng', 'bgd', NULL, 'Hiệu trưởng'),
  ('qt.quytrinh', 'Đặng Thanh Tùng', 'khoa-cntt', NULL, 'Quản trị hệ thống'),
  ('canbo.ctsv', 'Phạm Hoa', 'ctsv', NULL, 'Chuyên viên')
ON CONFLICT (ma_cb) DO NOTHING;

INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong)
SELECT d, extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, m, t
FROM (VALUES ('hcth', 50000000::bigint, 20000000::bigint), ('qtvt', 30000000, 10000000)) v(d, m, t)
ON CONFLICT (don_vi, nam) DO NOTHING;

NOTIFY pgrst, 'reload schema';
