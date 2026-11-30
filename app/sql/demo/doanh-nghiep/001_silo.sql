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
-- Keyed by tax code for a request's lookup, which reads only a first column and needs one row per value. Internal mua_hang.ncc
-- comes first (its first vendor code stands for a repeated tax code); active external Vendor sources confirmed for Phòng Mua hàng
-- (don_vi = 'mh', key mapped to Vendor.taxCode, e.g. ngoai_nha_cung_cap) extend it dynamically so a newly registered supplier is
-- found as soon as its change ticket syncs, without tying the view to a table that CSV reloads recreate.
CREATE OR REPLACE FUNCTION mua_hang.ncc_theo_mst() RETURNS TABLE (mst text, ma_ncc text, ten text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  sql text := 'SELECT n.mst, n.ma_ncc, n.ten, 0 AS prio, n.ma_ncc AS ord FROM mua_hang.ncc n WHERE pg_catalog.btrim(n.mst) <> ''''';
  r record;
  rel regclass;
  ten_expr text;
BEGIN
  FOR r IN
    SELECT n.slug, e.khoa,
           (SELECT x.key FROM pg_catalog.jsonb_each_text(e.khai_niem) AS x(key, val)
            WHERE x.val = 'Vendor.name' ORDER BY x.key LIMIT 1) AS cot_ten
    FROM api.ekg_nguon e
    JOIN api.nguon_ngoai n ON e.view = 'ngoai_' || n.slug
    WHERE e.trang_thai = 'hoat-dong'
      AND e.don_vi = 'mh'
      AND e.thuc_the = 'Vendor'
      AND e.khai_niem ->> e.khoa = 'Vendor.taxCode'
    ORDER BY n.slug
  LOOP
    rel := pg_catalog.to_regclass(pg_catalog.format('nguon_ngoai.%I', r.slug));
    IF rel IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = rel AND attname = r.khoa AND attnum > 0 AND NOT attisdropped
    ) THEN
      CONTINUE;
    END IF;
    IF r.cot_ten IS NOT NULL AND EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = rel AND attname = r.cot_ten AND attnum > 0 AND NOT attisdropped
    ) THEN
      ten_expr := pg_catalog.format('x.%I', r.cot_ten);
    ELSE
      ten_expr := '''''::text';
    END IF;
    sql := sql || pg_catalog.format(
      ' UNION ALL SELECT pg_catalog.btrim(x.%I), ''''::text, %s, 1, %L FROM nguon_ngoai.%I x WHERE pg_catalog.btrim(x.%I) <> ''''',
      r.khoa, ten_expr, r.slug, r.slug, r.khoa
    );
  END LOOP;
  RETURN QUERY EXECUTE
    'SELECT DISTINCT ON (u.mst) u.mst, u.ma_ncc, u.ten FROM (' || sql || ') u ORDER BY u.mst, u.prio, u.ord, u.ten';
END $$;

-- When a tax code is absent from api.mh_ncc_mst, an active external Mua hàng vendor source whose last refresh failed (or whose
-- backing table is missing) means the cached snapshot is stale: lookup reports a source error instead of "vendor not registered".
CREATE OR REPLACE FUNCTION api.mh_ncc_mst_loi() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r record;
  rel regclass;
BEGIN
  FOR r IN
    SELECT e.view, coalesce(nullif(n.ten, ''), e.nhan) AS nhan, n.slug, e.khoa, n.loi
    FROM api.ekg_nguon e
    LEFT JOIN api.nguon_ngoai n ON e.view = 'ngoai_' || n.slug
    WHERE e.trang_thai = 'hoat-dong'
      AND e.don_vi = 'mh'
      AND e.thuc_the = 'Vendor'
      AND e.khai_niem ->> e.khoa = 'Vendor.taxCode'
      AND e.view LIKE 'ngoai\_%' ESCAPE '\'
    ORDER BY e.view
  LOOP
    IF r.loi IS NOT NULL THEN
      RETURN pg_catalog.jsonb_build_object('view', r.view, 'nhan', r.nhan, 'loi', r.loi);
    END IF;
    rel := CASE WHEN r.slug IS NULL THEN NULL ELSE pg_catalog.to_regclass(pg_catalog.format('nguon_ngoai.%I', r.slug)) END;
    IF rel IS NULL OR NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = rel AND attname = r.khoa AND attnum > 0 AND NOT attisdropped
    ) THEN
      RETURN pg_catalog.jsonb_build_object('view', r.view, 'nhan', r.nhan, 'loi', 'Chưa có bảng dữ liệu đã nạp');
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

CREATE OR REPLACE VIEW api.mh_ncc_mst AS SELECT mst, ma_ncc, ten FROM mua_hang.ncc_theo_mst();
COMMENT ON VIEW api.mh_ncc_mst IS 'Nhà cung cấp của Phòng Mua hàng theo mã số thuế (chỉ dịch vụ, chỉ đọc)';
CREATE OR REPLACE VIEW api.kt_doi_tuong AS SELECT ma_dt, ten, mst, stk FROM ke_toan.doi_tuong;
COMMENT ON VIEW api.kt_doi_tuong IS 'Đối tượng thanh toán của Phòng Kế toán (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.kt_loai_chi AS SELECT ma, ten FROM ke_toan.loai_chi;
COMMENT ON VIEW api.kt_loai_chi IS 'Danh mục loại chi của Phòng Kế toán (chỉ dịch vụ)';
CREATE OR REPLACE VIEW api.kho_tai_san AS SELECT ma_ts, ten, ncc_ghi_tay, ngay_mua, het_bao_hanh FROM kho.tai_san;
COMMENT ON VIEW api.kho_tai_san IS 'Tài sản của Kho vận (chỉ dịch vụ)';

REVOKE ALL ON SCHEMA mua_hang, ke_toan, kho FROM PUBLIC;
GRANT USAGE ON SCHEMA mua_hang TO app_service;
REVOKE ALL ON mua_hang.ncc FROM PUBLIC, anon, app_user, app_service;
REVOKE ALL ON FUNCTION mua_hang.ncc_theo_mst() FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION mua_hang.ncc_theo_mst() TO app_service;
REVOKE ALL ON FUNCTION api.mh_ncc_mst_loi() FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.mh_ncc_mst_loi() TO app_service;
REVOKE ALL ON api.ns_lien_he, api.mh_ncc, api.kt_doi_tuong, api.kt_loai_chi, api.kho_tai_san FROM app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.ns_lien_he, api.mh_ncc, api.kt_doi_tuong, api.kt_loai_chi, api.kho_tai_san TO app_service;
REVOKE ALL ON api.mh_ncc_mst FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT ON api.mh_ncc_mst TO app_service;

NOTIFY pgrst, 'reload schema';
