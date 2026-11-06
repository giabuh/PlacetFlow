-- SPDX-License-Identifier: Apache-2.0
-- The sample enterprise's department silos (DEMO_ORG=doanh-nghiep). Each department keeps its own schema, naming and keys and
-- nobody merged them: the same vendor is NCC-01 with a tax code in Mua hàng, DT-001 with only a bank account in Kế toán, and a
-- name typed by hand in Kho. The app reads them only through the api views below. Rows: 002_du_lieu.sql (generated).
CREATE SCHEMA IF NOT EXISTS mua_hang; -- Phòng Mua hàng
CREATE SCHEMA IF NOT EXISTS ke_toan;  -- Phòng Kế toán
CREATE SCHEMA IF NOT EXISTS kho;      -- Kho vận

CREATE TABLE IF NOT EXISTS nhan_su.lien_he (
  ma_cb text PRIMARY KEY REFERENCES nhan_su.can_bo, sdt text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS mua_hang.ncc (
  ma_ncc text PRIMARY KEY, mst text NOT NULL, ten text NOT NULL, sdt text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS ke_toan.doi_tuong (ma_dt text PRIMARY KEY, ten text NOT NULL, mst text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS ke_toan.loai_chi (ma text PRIMARY KEY, ten text NOT NULL);
CREATE TABLE IF NOT EXISTS kho.tai_san (
  ma_ts text PRIMARY KEY, ten text NOT NULL, ncc_ghi_tay text NOT NULL DEFAULT '', ngay_mua date NOT NULL, het_bao_hanh date NOT NULL
);

-- Read and import gates (scripts/import-csv.sh <view> file.csv), service only. ns_lien_he holds personal data.
CREATE OR REPLACE VIEW api.ns_lien_he AS SELECT ma_cb, sdt, email, stk FROM nhan_su.lien_he;
COMMENT ON VIEW api.ns_lien_he IS 'Liên hệ cá nhân của nhân viên, Phòng Nhân sự (dữ liệu cá nhân, chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.mh_ncc AS SELECT ma_ncc, mst, ten, sdt, email, stk FROM mua_hang.ncc;
COMMENT ON VIEW api.mh_ncc IS 'Nhà cung cấp của Phòng Mua hàng (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.kt_doi_tuong AS SELECT ma_dt, ten, mst, stk FROM ke_toan.doi_tuong;
COMMENT ON VIEW api.kt_doi_tuong IS 'Đối tượng thanh toán của Phòng Kế toán (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.kt_loai_chi AS SELECT ma, ten FROM ke_toan.loai_chi;
COMMENT ON VIEW api.kt_loai_chi IS 'Danh mục loại chi của Phòng Kế toán (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.kho_tai_san AS SELECT ma_ts, ten, ncc_ghi_tay, ngay_mua, het_bao_hanh FROM kho.tai_san;
COMMENT ON VIEW api.kho_tai_san IS 'Tài sản của Kho vận (chỉ dịch vụ)';

REVOKE ALL ON api.ns_lien_he, api.mh_ncc, api.kt_doi_tuong, api.kt_loai_chi, api.kho_tai_san FROM app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.ns_lien_he, api.mh_ncc, api.kt_doi_tuong, api.kt_loai_chi, api.kho_tai_san TO app_service;

NOTIFY pgrst, 'reload schema';
