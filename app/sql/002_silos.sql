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
-- A negative limit would read as "no budget" (ekg/impact.ts treats a limit of 0 or less so): refused at import instead.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dinh_muc_khong_am') THEN
    ALTER TABLE tai_chinh.dinh_muc ADD CONSTRAINT dinh_muc_khong_am CHECK (han_muc >= 0 AND nguong_truong_phong >= 0);
  END IF;
END $$;

-- The spending ledger a department kept before this system (an export of an older app or a spreadsheet). Imported as is,
-- never edited by the app; approved rows of the current year count against the live budget (api.dinh_muc_con_lai).
CREATE TABLE IF NOT EXISTS tai_chinh.so_chi_cu (
  ma text PRIMARY KEY,
  ngay date NOT NULL,
  don_vi text NOT NULL,
  nguoi_gui text NOT NULL,
  quy_trinh text NOT NULL DEFAULT '',
  loai_chi text NOT NULL DEFAULT '',
  nha_cung_cap text NOT NULL DEFAULT '',  -- a tax code, or a name typed by hand
  so_tien bigint NOT NULL CHECK (so_tien > 0),
  ket_qua text NOT NULL CHECK (ket_qua IN ('duyet', 'tu-choi', 'bo-sung')),
  ly_do text NOT NULL DEFAULT '',
  nguoi_duyet text NOT NULL DEFAULT ''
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

-- Import gates for an organization's own staff and budgets (scripts/import-csv.sh ns_don_vi|ns_can_bo|tc_dinh_muc ...).
CREATE OR REPLACE VIEW api.ns_don_vi AS
SELECT ma_dv, ten, nhom_truong FROM nhan_su.don_vi;
COMMENT ON VIEW api.ns_don_vi IS 'Cổng nhập danh sách đơn vị của Phòng Tổ chức - Nhân sự (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.ns_can_bo AS
SELECT ma_cb, ho_ten, don_vi, bo_mon, chuc_vu FROM nhan_su.can_bo;
COMMENT ON VIEW api.ns_can_bo IS 'Cổng nhập danh sách cán bộ của Phòng Tổ chức - Nhân sự (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.tc_dinh_muc AS
SELECT don_vi, nam, han_muc, nguong_truong_phong FROM tai_chinh.dinh_muc;
COMMENT ON VIEW api.tc_dinh_muc IS 'Cổng nhập định mức ngân sách năm của Phòng Kế hoạch - Tài chính (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.tc_so_chi_cu AS
SELECT ma, ngay, don_vi, nguoi_gui, quy_trinh, loai_chi, nha_cung_cap, so_tien, ket_qua, ly_do, nguoi_duyet FROM tai_chinh.so_chi_cu;
COMMENT ON VIEW api.tc_so_chi_cu IS 'Cổng nhập sổ chi cũ của Phòng Tài chính (chỉ dịch vụ)';

REVOKE ALL ON api.ns_don_vi, api.ns_can_bo, api.tc_dinh_muc, api.tc_so_chi_cu FROM app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.ns_don_vi, api.ns_can_bo, api.tc_dinh_muc, api.tc_so_chi_cu TO app_service;

-- HK1 = 01/08-31/12, HK2 = 01/01-31/07.
CREATE OR REPLACE FUNCTION api.semester_bounds(at date) RETURNS TABLE(starts date, ends date)
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 8, 1)
              ELSE make_date(extract(year FROM at)::int, 1, 1) END,
         CASE WHEN extract(month FROM at) >= 8 THEN make_date(extract(year FROM at)::int, 12, 31)
              ELSE make_date(extract(year FROM at)::int, 7, 31) END
$$;

-- Eligibility now lives in the process's DMN table (app/processes/xac-nhan-sinh-vien.dieu-kien.dmn).
DROP FUNCTION IF EXISTS api.check_eligibility(jsonb);

REVOKE EXECUTE ON FUNCTION api.semester_bounds(date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.semester_bounds(date) TO app_service;

NOTIFY pgrst, 'reload schema';
