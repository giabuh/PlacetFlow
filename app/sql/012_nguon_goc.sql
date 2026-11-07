-- SPDX-License-Identifier: Apache-2.0
-- The rows behind a unit's used budget this year: the unrevoked approval slips and the approved rows of the old ledger.
-- It MUST keep the predicates of api.dinh_muc_con_lai (004_lien_thong.sql) so that total = that view's da_duyet.
-- No document id is returned: it opens the public verification page. Service only. Safe to run many times.
CREATE OR REPLACE FUNCTION api.dinh_muc_nguon(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH y AS (SELECT extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS nam, p ->> 'don_vi' AS dv),
  phieu AS (
    SELECT d.issued_at, (d.metadata ->> 'so_tien')::bigint AS so_tien FROM api.documents d, y
    WHERE d.template = 'phieu-phe-duyet' AND d.metadata ->> 'don_vi' = y.dv
      AND extract(year FROM d.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = y.nam
      AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')),
  cu AS (
    SELECT s.ma, s.ngay, s.loai_chi, s.so_tien FROM tai_chinh.so_chi_cu s, y
    WHERE s.don_vi = y.dv AND s.ket_qua = 'duyet' AND extract(year FROM s.ngay) = y.nam)
  SELECT jsonb_build_object(
    'year', (SELECT nam FROM y),
    -- shortcut: 200 rows per list; page them if a unit has more in a year
    'phieu', coalesce((SELECT jsonb_agg(jsonb_build_object('issued_at', x.issued_at, 'so_tien', x.so_tien) ORDER BY x.issued_at DESC)
                       FROM (SELECT * FROM phieu ORDER BY issued_at DESC LIMIT 200) x), '[]'),
    'so_chi_cu', coalesce((SELECT jsonb_agg(jsonb_build_object('ma', x.ma, 'ngay', x.ngay, 'loai_chi', x.loai_chi, 'so_tien', x.so_tien)
                                            ORDER BY x.ngay DESC, x.ma DESC)
                           FROM (SELECT * FROM cu ORDER BY ngay DESC, ma DESC LIMIT 200) x), '[]'),
    'phieu_so', (SELECT count(*) FROM phieu), 'so_chi_cu_so', (SELECT count(*) FROM cu),
    'total', (SELECT coalesce(sum(so_tien), 0) FROM phieu) + (SELECT coalesce(sum(so_tien), 0) FROM cu));
$$;
REVOKE ALL ON FUNCTION api.dinh_muc_nguon(jsonb) FROM PUBLIC, app_user;
GRANT EXECUTE ON FUNCTION api.dinh_muc_nguon(jsonb) TO app_service;
COMMENT ON FUNCTION api.dinh_muc_nguon(jsonb) IS 'Các phiếu phê duyệt còn hiệu lực và dòng đã duyệt của sổ chi cũ làm nên số đã dùng của một đơn vị trong năm; chỉ dịch vụ gọi, không trả mã văn bản';
NOTIFY pgrst, 'reload schema';
