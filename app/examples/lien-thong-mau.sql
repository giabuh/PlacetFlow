-- SPDX-License-Identifier: Apache-2.0
-- Sample department sources for the transport company of cong-ty-moi/ (CÔNG TY VẬN TẢI NAM ĐƯỜNG), so the integration map
-- and the risk bulletin have something to join. Every value is invented. Re-run safe: adds schemas, tables, views and
-- catalog rows; never changes an existing row. Kept beside the pack, not in it (a pack holds no SQL). After loading the pack:
--   docker exec -i placetflow-postgres-1 psql -U postgres < app/examples/lien-thong-mau.sql
--   Phòng Điều hành  vt_dh_nha_cung_cap  vendors it hires (the master for tax code and bank account)   registered
--   Phòng Kế toán    vt_kt_doi_tac        who it pays: Thành Đạt's bank account differs (a data conflict) registered
--   Phòng Kế toán    vt_kt_loai_chi       spending categories                                           registered
--   Phòng HC-NS      vt_ns_lien_he        staff contacts (personal): one phone equals a vendor's        registered
--   Đội xe           vt_dx_thiet_bi       equipment with the vendor typed by hand; TB-01's term ends     registered
--                                         01/12/2026; each hand-typed name waits for Đội xe's head to confirm
BEGIN;
CREATE SCHEMA IF NOT EXISTS vt_dieu_hanh;
CREATE SCHEMA IF NOT EXISTS vt_ke_toan;
CREATE SCHEMA IF NOT EXISTS vt_nhan_su;
CREATE SCHEMA IF NOT EXISTS vt_doi_xe;

CREATE TABLE IF NOT EXISTS vt_dieu_hanh.nha_cung_cap (ma_ncc text PRIMARY KEY, mst text NOT NULL, ten text NOT NULL, sdt text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS vt_ke_toan.doi_tac (ma_dt text PRIMARY KEY, ten text NOT NULL, mst text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS vt_ke_toan.loai_chi (ma text PRIMARY KEY, ten text NOT NULL);
CREATE TABLE IF NOT EXISTS vt_nhan_su.lien_he (ma_cb text PRIMARY KEY, sdt text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '', stk text NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS vt_doi_xe.thiet_bi (ma_tb text PRIMARY KEY, ten text NOT NULL, ncc_ghi_tay text NOT NULL DEFAULT '', ngay_mua text NOT NULL DEFAULT '', het_bao_hanh text NOT NULL DEFAULT '');

INSERT INTO vt_dieu_hanh.nha_cung_cap VALUES
  ('NCC-01', '0319000101', 'Xăng dầu Ngọc Lan (mẫu)', '0909100101', 'banhang@ngoclan.example', '1900100101'),
  ('NCC-02', '0319000102', 'Lốp xe Hoàng Gia (mẫu)', '0909100102', 'kinhdoanh@hoanggia.example', '1900100102'),
  ('NCC-03', '0319000103', 'Garage Thành Đạt (mẫu)', '0909100103', 'xuong@thanhdat.example', '1900100103'),
  ('NCC-04', '0319000104', 'Bảo hiểm An Tâm (mẫu)', '0909100104', 'boithuong@antam.example', '1900100104'),
  ('NCC-05', '0319000105', 'Định vị GPS Sao Bắc (mẫu)', '0909100105', 'hotro@saobac.example', '1900100105')
ON CONFLICT DO NOTHING;
-- Kế toán records Thành Đạt with another bank account: the map shows a data conflict for Kế toán to fix.
INSERT INTO vt_ke_toan.doi_tac VALUES
  ('DT-01', 'Công ty Xăng dầu Ngọc Lan (mẫu)', '0319000101', '1900100101'),
  ('DT-02', 'Lốp xe Hoàng Gia (mẫu)', '0319000102', '1900100102'),
  ('DT-03', 'Garage Thành Đạt (mẫu)', '0319000103', '1900999903'),
  ('DT-04', 'Bảo hiểm An Tâm (mẫu)', '0319000104', '1900100104'),
  ('DT-06', 'Trạm cân Bình An (mẫu)', '0319000106', '1900100106')
ON CONFLICT DO NOTHING;
INSERT INTO vt_ke_toan.loai_chi VALUES
  ('NL', 'Nhiên liệu'), ('CD', 'Phí cầu đường'), ('SC', 'Sửa chữa xe'), ('PT', 'Phụ tùng'), ('BH', 'Bảo hiểm'), ('CT', 'Công tác phí')
ON CONFLICT DO NOTHING;
-- kt.xuong's phone is Thành Đạt's: a sign worth checking, never a merge.
INSERT INTO vt_nhan_su.lien_he VALUES
  ('dt.doixe', '0909200201', 'dt.doixe@example.com', '0711000201'),
  ('kt.truong', '0909200202', 'kt.truong@example.com', '0711000202'),
  ('kt.xuong', '0909100103', 'kt.xuong@example.com', '0711000203'),
  ('lx.son', '0909200204', 'lx.son@example.com', '0711000204')
ON CONFLICT DO NOTHING;
-- Typed from the delivery notes, no tax code: each name is matched only when Đội xe's head agrees.
INSERT INTO vt_doi_xe.thiet_bi VALUES
  ('TB-01', 'Máy chẩn đoán lỗi động cơ', 'Garage Thanh Dat', '2025-12-01', '2026-12-01'),
  ('TB-02', 'Bộ lốp dự phòng xe 51C-123.45', 'Lop Hoang Gia', '2026-01-15', '2027-01-15'),
  ('TB-03', 'Thiết bị định vị GPS cho 10 xe', 'GPS Sao Bac', '2026-02-01', '2027-02-01'),
  ('TB-04', 'Máy nén khí của xưởng', 'Cty Thanh Dat', '2024-06-01', '2025-06-01')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE VIEW api.vt_dh_nha_cung_cap AS SELECT ma_ncc, mst, ten, sdt, email, stk FROM vt_dieu_hanh.nha_cung_cap;
CREATE OR REPLACE VIEW api.vt_kt_doi_tac AS SELECT ma_dt, ten, mst, stk FROM vt_ke_toan.doi_tac;
CREATE OR REPLACE VIEW api.vt_kt_loai_chi AS SELECT ma, ten FROM vt_ke_toan.loai_chi;
CREATE OR REPLACE VIEW api.vt_ns_lien_he AS SELECT ma_cb, sdt, email, stk FROM vt_nhan_su.lien_he;
CREATE OR REPLACE VIEW api.vt_dx_thiet_bi AS SELECT ma_tb, ten, ncc_ghi_tay, ngay_mua, het_bao_hanh FROM vt_doi_xe.thiet_bi;
REVOKE ALL ON api.vt_dh_nha_cung_cap, api.vt_kt_doi_tac, api.vt_kt_loai_chi, api.vt_ns_lien_he, api.vt_dx_thiet_bi FROM app_user, app_service;
GRANT SELECT ON api.vt_dh_nha_cung_cap, api.vt_kt_doi_tac, api.vt_kt_loai_chi, api.vt_ns_lien_he, api.vt_dx_thiet_bi TO app_service;

INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot, nhan_mau, phong_ban_mau, ca_nhan) VALUES
  ('vt_dh_nha_cung_cap', 'Nhà cung cấp dịch vụ xe (mẫu)', 'Phòng Điều hành', '{"ma_ncc":{"nhan":"Mã nhà cung cấp","kieu":"text","thu_tu":1},"mst":{"nhan":"Mã số thuế","kieu":"text","thu_tu":2},"ten":{"nhan":"Tên nhà cung cấp","kieu":"text","thu_tu":3},"sdt":{"nhan":"Số điện thoại","kieu":"text","thu_tu":4},"email":{"nhan":"Email","kieu":"text","thu_tu":5},"stk":{"nhan":"Số tài khoản","kieu":"text","thu_tu":6}}', 'Nhà cung cấp dịch vụ xe (mẫu)', 'Phòng Điều hành', false),
  ('vt_kt_doi_tac', 'Đối tác thanh toán (mẫu)', 'Phòng Kế toán', '{"ma_dt":{"nhan":"Mã đối tác","kieu":"text","thu_tu":1},"ten":{"nhan":"Tên đối tác","kieu":"text","thu_tu":2},"mst":{"nhan":"Mã số thuế","kieu":"text","thu_tu":3},"stk":{"nhan":"Số tài khoản","kieu":"text","thu_tu":4}}', 'Đối tác thanh toán (mẫu)', 'Phòng Kế toán', false),
  ('vt_kt_loai_chi', 'Loại chi (mẫu)', 'Phòng Kế toán', '{"ma":{"nhan":"Mã loại chi","kieu":"text","thu_tu":1},"ten":{"nhan":"Tên loại chi","kieu":"text","thu_tu":2}}', 'Loại chi (mẫu)', 'Phòng Kế toán', false),
  ('vt_ns_lien_he', 'Liên hệ nhân viên (mẫu)', 'Phòng Hành chính Nhân sự', '{"ma_cb":{"nhan":"Mã nhân viên","kieu":"text","thu_tu":1},"sdt":{"nhan":"Số điện thoại","kieu":"text","thu_tu":2},"email":{"nhan":"Email","kieu":"text","thu_tu":3},"stk":{"nhan":"Số tài khoản","kieu":"text","thu_tu":4}}', 'Liên hệ nhân viên (mẫu)', 'Phòng Hành chính Nhân sự', true),
  ('vt_dx_thiet_bi', 'Phương tiện và thiết bị (mẫu)', 'Đội xe', '{"ma_tb":{"nhan":"Mã thiết bị","kieu":"text","thu_tu":1},"ten":{"nhan":"Tên thiết bị","kieu":"text","thu_tu":2},"ncc_ghi_tay":{"nhan":"Nhà cung cấp (ghi tay)","kieu":"text","thu_tu":3},"ngay_mua":{"nhan":"Ngày mua","kieu":"text","thu_tu":4},"het_bao_hanh":{"nhan":"Hết bảo hành","kieu":"text","thu_tu":5}}', 'Phương tiện và thiết bị (mẫu)', 'Đội xe', false)
ON CONFLICT (view) DO NOTHING;

-- All five sources confirmed, as the enterprise sample does; matching Đội xe's hand-typed names is left for the walk-through.
INSERT INTO api.ekg_nguon (view, khoa, thuc_the, khai_niem, nhan, phong_ban, don_vi, ca_nhan, goc) VALUES
  ('vt_dh_nha_cung_cap', 'ma_ncc', 'Vendor', '{"mst":"Vendor.taxCode","ten":"Vendor.name","sdt":"Vendor.phone","email":"Vendor.email","stk":"Vendor.bankAccount"}', 'Nhà cung cấp dịch vụ xe (mẫu)', 'Phòng Điều hành', 'dieu-hanh', false, '{Vendor.taxCode,Vendor.bankAccount}'),
  ('vt_kt_doi_tac', 'ma_dt', 'Vendor', '{"mst":"Vendor.taxCode","ten":"Vendor.name","stk":"Vendor.bankAccount"}', 'Đối tác thanh toán (mẫu)', 'Phòng Kế toán', 'ke-toan', false, '{}'),
  ('vt_kt_loai_chi', 'ma', 'Category', '{"ma":"Category.code","ten":"Category.name"}', 'Loại chi (mẫu)', 'Phòng Kế toán', 'ke-toan', false, '{}'),
  ('vt_ns_lien_he', 'ma_cb', 'Person', '{"ma_cb":"Person.id","sdt":"Person.phone","email":"Person.email","stk":"Person.bankAccount"}', 'Liên hệ nhân viên (mẫu)', 'Phòng Hành chính Nhân sự', 'hanh-chinh', true, '{}'),
  ('vt_dx_thiet_bi', 'ma_tb', 'Asset', '{"ten":"Asset.name","ncc_ghi_tay":"Asset.vendorName","ngay_mua":"Asset.purchasedAt","het_bao_hanh":"Asset.expiresAt"}', 'Phương tiện và thiết bị (mẫu)', 'Đội xe', 'doi-xe', false, '{}')
ON CONFLICT (view) DO NOTHING;
COMMIT;
NOTIFY pgrst, 'reload schema';
