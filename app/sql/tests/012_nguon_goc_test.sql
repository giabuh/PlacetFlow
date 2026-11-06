-- SPDX-License-Identifier: Apache-2.0
BEGIN;
-- As the owner: a unit with a budget, three slips (one revoked, one last year) and four old-ledger rows.
CREATE TEMP TABLE yr AS SELECT extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS y;
GRANT SELECT ON yr TO app_service;
INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong) SELECT 'ng-test', y, 10000, 1000 FROM yr ON CONFLICT DO NOTHING;
-- Fixed dates inside the Vietnam year; 'd' is 1 January 00:30 in Vietnam, still last year in UTC.
INSERT INTO api.documents (process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by, template, metadata)
SELECT 'ng-' || v.k, 'nv', 'duyet-to-trinh', v.at, v.at + interval '1 year', 'ef', 'tp', 'phieu-phe-duyet',
       jsonb_build_object('don_vi', 'ng-test', 'so_tien', v.amt)
FROM yr, LATERAL (VALUES ('a', make_timestamptz(y, 6, 15, 10, 0, 0, 'Asia/Ho_Chi_Minh'), 100),
  ('b', make_timestamptz(y, 6, 16, 10, 0, 0, 'Asia/Ho_Chi_Minh'), 5000),
  ('c', make_timestamptz(y - 1, 6, 15, 10, 0, 0, 'Asia/Ho_Chi_Minh'), 7000),
  ('d', make_timestamptz(y, 1, 1, 0, 30, 0, 'Asia/Ho_Chi_Minh'), 50)) v(k, at, amt);
INSERT INTO api.document_events (document_id, kind, actor, at, prev_hash, hash)
SELECT id, 'thu-hoi', 'tp', now(), 'x', 'y' FROM api.documents WHERE process_instance_id = 'ng-b';
INSERT INTO tai_chinh.so_chi_cu (ma, ngay, don_vi, nguoi_gui, loai_chi, so_tien, ket_qua)
SELECT v.ma, v.ngay, 'ng-test', 'x', v.loai, v.amt, v.kq FROM yr, LATERAL (VALUES
  ('ng-1', make_date(y, 3, 1), 'vpp', 200, 'duyet'),
  ('ng-2', make_date(y, 3, 2), 'in', 300, 'duyet'),
  ('ng-3', make_date(y, 3, 3), 'in', 400, 'tu-choi'),
  ('ng-4', make_date(y - 1, 3, 1), 'in', 500, 'duyet')) v(ma, ngay, loai, amt, kq);

INSERT INTO tai_chinh.so_chi_cu (ma, ngay, don_vi, nguoi_gui, loai_chi, so_tien, ket_qua)
SELECT 'big-' || g, make_date(y, 2, 1), 'ng-big', 'x', 'in', 1, 'duyet' FROM yr, generate_series(1, 205) g;

SET LOCAL ROLE app_service;
DO $$ DECLARE r jsonb; BEGIN
  r := api.dinh_muc_nguon('{"don_vi":"ng-big"}');
  ASSERT jsonb_array_length(r -> 'so_chi_cu') = 200 AND (r ->> 'so_chi_cu_so')::int = 205 AND (r ->> 'total')::bigint = 205, 'capped rows, real count';
  r := api.dinh_muc_nguon('{"don_vi":"ng-test"}');
  ASSERT (r ->> 'total')::bigint = 650, r::text;
  ASSERT (r ->> 'total')::bigint = (SELECT da_duyet FROM api.dinh_muc_con_lai WHERE don_vi = 'ng-test'), 'agrees with the view';
  ASSERT jsonb_array_length(r -> 'phieu') = 2 AND (r -> 'phieu' -> 0 ->> 'so_tien')::int = 100 AND (r -> 'phieu' -> 1 ->> 'so_tien')::int = 50, 'newest first';
  ASSERT (r ->> 'year')::int = (SELECT y FROM yr), 'the Vietnam year';
  ASSERT NOT (r -> 'phieu' -> 0) ? 'id', 'no document id';
  ASSERT jsonb_array_length(r -> 'so_chi_cu') = 2 AND r -> 'so_chi_cu' -> 0 ->> 'ma' = 'ng-2', 'newest first';
  ASSERT (r ->> 'phieu_so')::int = 2 AND (r ->> 'so_chi_cu_so')::int = 2, 'the real row counts';
  r := api.dinh_muc_nguon('{"don_vi":"khong-co"}');
  ASSERT (r ->> 'total')::bigint = 0 AND r -> 'phieu' = '[]' AND r -> 'so_chi_cu' = '[]', r::text;
END $$;

RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.dinh_muc_nguon('{"don_vi":"ng-test"}'); ASSERT false, 'a user cannot call it';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
