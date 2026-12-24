-- SPDX-License-Identifier: Apache-2.0
-- A database migrated with DEMO_ORG=doanh-nghiep: the silos answer through their gates, the school's sample data is absent.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu WHERE view = 'students'), 'no school sources in the enterprise mode';
  ASSERT (SELECT dien_thoai IS NOT NULL AND NOT in_quoc_hieu FROM api.cau_hinh), 'a telephone number for guests, and still no national header on the papers of a company';
  ASSERT (SELECT count(*) FROM api.mh_ncc WHERE mst = '9900100001') = 1, 'Mua hàng knows the vendor by tax code';
  ASSERT (SELECT count(*) FROM api.ekg_nguon) = 4, 'the graph links four department views';
  ASSERT (SELECT ca_nhan FROM api.ekg_nguon WHERE view = 'ns_lien_he'), 'personal contacts are restricted records';
  ASSERT (SELECT mst FROM api.kt_doi_tuong WHERE ma_dt = 'DT-001') = '', 'Kế toán knows it only by bank account';
  ASSERT (SELECT count(*) FROM api.kho_tai_san WHERE ncc_ghi_tay ILIKE '%van khe%') = 1, 'Kho typed its name by hand';
  ASSERT (SELECT sum(so_tien) FROM api.tc_so_chi_cu WHERE don_vi = 'mkt' AND ket_qua = 'duyet' AND ngay >= '2026-01-01') = 510000000;
  ASSERT (SELECT count(*) FROM api.tc_so_chi_cu) BETWEEN 500 AND 800, 'about twelve months of history';
  ASSERT (SELECT don_vi FROM api.can_bo WHERE ma_cb = 'tp.kho') = 'mh', 'planted: tp.kho is under Mua hàng in HR';
  ASSERT (SELECT goc FROM api.ekg_nguon WHERE view = 'mh_ncc') = '{Vendor.taxCode,Vendor.bankAccount}', 'Mua hàng is the master of tax codes and bank accounts';
  ASSERT (SELECT bool_and(trang_thai = 'hoat-dong') FROM api.ekg_nguon), 'the seeded sources are active';
  ASSERT NOT EXISTS (SELECT 1 FROM api.ekg_nguon WHERE view = 'kho_tai_san'), 'registering Kho vận is the demo';
  ASSERT (SELECT stk FROM api.kt_doi_tuong WHERE ma_dt = 'DT-004') = '190355550040', 'planted: Kế toán has another bank account for Ánh Dương';
  ASSERT (SELECT count(*) FROM api.nguon_du_lieu WHERE view IN ('mh_ncc', 'kt_doi_tuong', 'kt_loai_chi', 'ns_lien_he', 'kho_tai_san')) = 5,
    'the department views are in the catalog a registration picks from';
  ASSERT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'ns_lien_he') AND NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'kho_tai_san');
  ASSERT (SELECT chuc_vu FROM api.can_bo WHERE ma_cb = 'ketoan') = 'Kế toán trưởng';
  ASSERT (SELECT nhan || ' (' || phong_ban || ')' FROM api.nguon_du_lieu WHERE view = 'kho_tai_san') = 'Tài sản (Kho vận)',
    'the source confirmation title the e2e scripts wait for';
END $$;
DO $$ BEGIN
  ASSERT (SELECT phien_ban FROM api.quy_che WHERE ma = 'quy-che-chi-tieu') = 1, 'the sample regulation is version 1 after two runs';
  ASSERT (SELECT count(*) FROM api.quy_che_dieu WHERE ma = 'quy-che-chi-tieu') = 6, 'six Điều';
  ASSERT (SELECT count(*) FROM api.quy_che_lien_ket WHERE ma = 'quy-che-chi-tieu' AND trang_thai = 'dong-y') = 8, 'eight confirmed links';
  ASSERT NOT EXISTS (SELECT 1 FROM api.quy_che_lien_ket WHERE ref IN ('Điều 1', 'Điều 5')), 'phạm vi and hồ sơ chứng từ are unenforced';
END $$;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.ns_lien_he; ASSERT false, 'personal contacts are service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.mh_ncc_mst; ASSERT false, 'vendor tax-code view is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.mh_ncc_mst_loi(); ASSERT false, 'vendor source health rpc is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM mua_hang.ncc_theo_mst(); ASSERT false, 'internal union helper is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SET LOCAL ROLE app_service;
DO $$
DECLARE
  saved jsonb;
BEGIN
  -- 1. Internal-only mode works as before.
  ASSERT (SELECT ma_ncc FROM api.mh_ncc_mst WHERE mst = '9900100001') = 'NCC-01', 'internal vendor resolves by tax code';
  ASSERT api.mh_ncc_mst_loi() IS NULL, 'no external source error when none is registered';

  -- 2. Loaded CSV table before registration or while cho-xac-nhan must NOT be exposed.
  PERFORM api.nguon_ngoai_nap('{"slug":"nha_cung_cap","ten":"Nhà cung cấp (phần mềm Mua hàng)","phong_ban":"Phòng Mua hàng","ca_nhan":false,
    "cot":["ma_so_thue","ten_nha_cung_cap","so_tai_khoan"],"nhan_cot":["Mã số thuế","Tên nhà cung cấp","Số tài khoản"],
    "dong":[["9900100001","Tên ngoài trùng mã","001"],["0310999777","Công ty Mới","002"]]}'::jsonb);
  INSERT INTO api.nguon_ngoai (slug, ten, phong_ban, url, doc_luc, so_dong, tao_boi)
  VALUES ('nha_cung_cap', 'Nhà cung cấp (phần mềm Mua hàng)', 'Phòng Mua hàng', 'https://mh.example/ncc.csv', now(), 2, 'quan.tri');
  ASSERT NOT EXISTS (SELECT 1 FROM api.mh_ncc_mst WHERE mst = '0310999777'), 'unregistered CSV table is ignored';

  saved := api.ekg_nguon_luu('{"view":"ngoai_nha_cung_cap","khoa":"ma_so_thue","thuc_the":"Vendor","nhan":"Nhà cung cấp (phần mềm Mua hàng)",
    "phong_ban":"Phòng Mua hàng","don_vi":"mh","ca_nhan":false,"goc":[],
    "khai_niem":{"ma_so_thue":"Vendor.taxCode","ten_nha_cung_cap":"Vendor.name","so_tai_khoan":"Vendor.bankAccount"}}'::jsonb);
  ASSERT NOT EXISTS (SELECT 1 FROM api.mh_ncc_mst WHERE mst = '0310999777'), 'pending (cho-xac-nhan) registration is ignored';

  -- 3. Wrong unit or wrong key meaning, even if active, must NOT be exposed.
  PERFORM api.nguon_ngoai_nap('{"slug":"doi_tac_ktoan","ten":"Đối tác Kế toán","phong_ban":"Phòng Kế toán","ca_nhan":false,
    "cot":["ma_so_thue","ten"],"nhan_cot":["Mã số thuế","Tên"],"dong":[["0310888666","Đối tác Kế toán"]]}'::jsonb);
  INSERT INTO api.nguon_ngoai (slug, ten, phong_ban, url, doc_luc, so_dong, tao_boi)
  VALUES ('doi_tac_ktoan', 'Đối tác Kế toán', 'Phòng Kế toán', 'https://kt.example/dt.csv', now(), 1, 'quan.tri');
  DECLARE kt jsonb; BEGIN
    kt := api.ekg_nguon_luu('{"view":"ngoai_doi_tac_ktoan","khoa":"ma_so_thue","thuc_the":"Vendor","nhan":"Đối tác Kế toán",
      "phong_ban":"Phòng Kế toán","don_vi":"ktoan","ca_nhan":false,"goc":[],"khai_niem":{"ma_so_thue":"Vendor.taxCode","ten":"Vendor.name"}}'::jsonb);
    PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', kt -> 'id', 'pid', 'test-kt'));
    PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', kt -> 'id', 'pid', 'test-kt', 'decision', 'duyet', 'by', 'ketoan', 'note', 'ok'));
  END;
  ASSERT NOT EXISTS (SELECT 1 FROM api.mh_ncc_mst WHERE mst = '0310888666'), 'active Vendor source of another unit is ignored';

  PERFORM api.nguon_ngoai_nap('{"slug":"ncc_ma_noi_bo","ten":"NCC theo mã","phong_ban":"Phòng Mua hàng","ca_nhan":false,
    "cot":["ma_ncc","ma_so_thue"],"nhan_cot":["Mã NCC","Mã số thuế"],"dong":[["M1","0310777555"]]}'::jsonb);
  INSERT INTO api.nguon_ngoai (slug, ten, phong_ban, url, doc_luc, so_dong, tao_boi)
  VALUES ('ncc_ma_noi_bo', 'NCC theo mã', 'Phòng Mua hàng', 'https://mh.example/ma.csv', now(), 1, 'quan.tri');
  DECLARE mh2 jsonb; BEGIN
    mh2 := api.ekg_nguon_luu('{"view":"ngoai_ncc_ma_noi_bo","khoa":"ma_ncc","thuc_the":"Vendor","nhan":"NCC theo mã",
      "phong_ban":"Phòng Mua hàng","don_vi":"mh","ca_nhan":false,"goc":[],"khai_niem":{"ma_so_thue":"Vendor.taxCode"}}'::jsonb);
    PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', mh2 -> 'id', 'pid', 'test-mh2'));
    PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', mh2 -> 'id', 'pid', 'test-mh2', 'decision', 'duyet', 'by', 'tp.mh', 'note', 'ok'));
  END;
  ASSERT NOT EXISTS (SELECT 1 FROM api.mh_ncc_mst WHERE mst = 'M1' OR mst = '0310777555'), 'source whose key is not Vendor.taxCode is ignored';

  -- 4. Confirmed Mua hàng source keyed by Vendor.taxCode exposes new tax codes and keeps internal priority on duplicates.
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', saved -> 'id', 'pid', 'test-mh'));
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', saved -> 'id', 'pid', 'test-mh', 'decision', 'duyet', 'by', 'tp.mh', 'note', 'ok'));
  ASSERT (SELECT ten FROM api.mh_ncc_mst WHERE mst = '0310999777') = 'Công ty Mới', 'confirmed external vendor is found';
  ASSERT (SELECT count(*) FROM api.mh_ncc_mst WHERE mst = '9900100001') = 1, 'duplicate tax code returns one row';
  ASSERT (SELECT ma_ncc FROM api.mh_ncc_mst WHERE mst = '9900100001') = 'NCC-01', 'internal record wins over external duplicate';
  ASSERT api.mh_ncc_mst_loi() IS NULL, 'healthy active external source reports no error';

  -- 5. Failed refresh on active source is reported by mh_ncc_mst_loi while existing rows remain readable.
  UPDATE api.nguon_ngoai SET loi = 'Quá 10 giây chưa đọc xong link', loi_luc = now() WHERE slug = 'nha_cung_cap';
  ASSERT (api.mh_ncc_mst_loi() ->> 'view') = 'ngoai_nha_cung_cap', 'failed refresh names the failing external view';
  ASSERT (api.mh_ncc_mst_loi() ->> 'loi') = 'Quá 10 giây chưa đọc xong link', 'failed refresh surfaces the exact error';
  ASSERT (SELECT ma_ncc FROM api.mh_ncc_mst WHERE mst = '9900100001') = 'NCC-01', 'internal vendor still resolves during external refresh error';
END $$;
ROLLBACK;
