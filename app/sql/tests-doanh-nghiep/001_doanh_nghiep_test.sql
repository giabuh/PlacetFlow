-- SPDX-License-Identifier: Apache-2.0
-- A database migrated with DEMO_ORG=doanh-nghiep: the silos answer through their gates, the school's sample data is absent.
BEGIN;
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu WHERE view = 'students'), 'no school sources in the enterprise mode';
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
END $$;
ROLLBACK;
