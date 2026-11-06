-- SPDX-License-Identifier: Apache-2.0
BEGIN;
-- As the owner: a unit with a budget, three slips (one revoked, one last year) and four old-ledger rows.
INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong)
  VALUES ('ng-test', extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 10000, 1000) ON CONFLICT DO NOTHING;
INSERT INTO api.documents (process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by, template, metadata)
SELECT 'ng-' || v.k, 'nv', 'duyet-to-trinh', v.at, v.at + interval '1 year', 'ef', 'tp', 'phieu-phe-duyet',
       jsonb_build_object('don_vi', 'ng-test', 'so_tien', v.amt)
FROM (VALUES ('a', now() - interval '2 minutes', 100), ('b', now() - interval '1 minute', 5000), ('c', now() - interval '1 year', 7000)) v(k, at, amt);
INSERT INTO api.document_events (document_id, kind, actor, at, prev_hash, hash)
SELECT id, 'thu-hoi', 'tp', now(), 'x', 'y' FROM api.documents WHERE process_instance_id = 'ng-b';
INSERT INTO tai_chinh.so_chi_cu (ma, ngay, don_vi, nguoi_gui, loai_chi, so_tien, ket_qua) VALUES
  ('ng-1', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 1, 'ng-test', 'x', 'vpp', 200, 'duyet'),
  ('ng-2', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'ng-test', 'x', 'in', 300, 'duyet'),
  ('ng-3', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'ng-test', 'x', 'in', 400, 'tu-choi'),
  ('ng-4', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 400, 'ng-test', 'x', 'in', 500, 'duyet');

SET LOCAL ROLE app_service;
DO $$ DECLARE r jsonb; BEGIN
  r := api.dinh_muc_nguon('{"don_vi":"ng-test"}');
  ASSERT (r ->> 'total')::bigint = 600, r::text;
  ASSERT (r ->> 'total')::bigint = (SELECT da_duyet FROM api.dinh_muc_con_lai WHERE don_vi = 'ng-test'), 'agrees with the view';
  ASSERT jsonb_array_length(r -> 'phieu') = 1 AND (r -> 'phieu' -> 0 ->> 'so_tien')::int = 100;
  ASSERT NOT (r -> 'phieu' -> 0) ? 'id', 'no document id';
  ASSERT jsonb_array_length(r -> 'so_chi_cu') = 2 AND r -> 'so_chi_cu' -> 0 ->> 'ma' = 'ng-2', 'newest first';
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
