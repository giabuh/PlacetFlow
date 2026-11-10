-- SPDX-License-Identifier: Apache-2.0
-- Data change tickets (027_phieu_du_lieu.sql): one ticket per fingerprint, moved only along its lifecycle and only through
-- api.phieu_chuyen (each move logged with who), a receive address only with its secret, and a reported fix of a conflict left
-- alone while its ticket is still open. Everything is undone by the ROLLBACK.
BEGIN;
-- The Node-RED demo (DEMO=1) sets this source's address at startup; the test starts from none.
DELETE FROM api.nguon_ghi WHERE view = 'ngoai_nha_cung_cap';
DO $$ DECLARE dx bigint; BEGIN
  INSERT INTO ekg.de_xuat (loai, khoa_van_tay, doi_tuong, noi_dung, don_vi, trang_thai)
  VALUES ('xung-dot', 'xung-dot:test:027', 'Vendor:test027', '{"title": "Dữ liệu lệch thử"}', 'mh', 'cho-kiem-tra') RETURNING id INTO dx;
  PERFORM set_config('test.dx', dx::text, true);
END $$;

SET LOCAL ROLE app_service;
DO $$
DECLARE
  draft jsonb := '{"khoa_van_tay": "ho-so:pi-027:write1", "view": "ngoai_nha_cung_cap", "nguon_nhan": "Nhà cung cấp",
    "phong_ban": "Phòng Mua hàng", "don_vi": "mh", "thao_tac": "them", "khoa_cot": "ma_so_thue", "khoa_gia_tri": "0310000003",
    "truong": [{"cot": "ten_nha_cung_cap", "nhan": "Tên nhà cung cấp", "cu": null, "moi": "An Phát", "khaiNiem": null}],
    "ly_do": {"loai": "ho-so", "tieuDe": "An Phát"}, "ho_so": "pi-027"}';
  a jsonb;
  b jsonb;
  t_id bigint;
BEGIN
  a := api.phieu_tao(draft);
  ASSERT (a ->> 'moi')::boolean AND a ->> 'trang_thai' = 'cho-xac-nhan' AND a ->> 'tao_boi' = 'he-thong', 'created waiting for its owner';
  t_id := (a ->> 'id')::bigint;
  b := api.phieu_tao(draft || '{"khoa_gia_tri": "khac"}');
  ASSERT NOT (b ->> 'moi')::boolean AND (b ->> 'id')::bigint = t_id AND b ->> 'khoa_gia_tri' = '0310000003', 'the same fingerprint returns the first ticket';
  ASSERT api.phieu_chuyen(jsonb_build_object('id', t_id, 'den', 'da-khop')) IS NULL, 'a waiting ticket cannot be matched';
  ASSERT api.phieu_chuyen(jsonb_build_object('id', t_id, 'den', 'dang-ap-dung', 'boi', 'tp.mh', 'muc', 'ghi', 'gui_than', '{"id":"PT-1"}')) ->> 'trang_thai' = 'dang-ap-dung';
  ASSERT (SELECT muc = 'ghi' AND gui_than = '{"id":"PT-1"}' AND gui_sau IS NOT NULL FROM api.phieu_du_lieu WHERE id = t_id), 'mức 3 is queued at once';
  ASSERT api.phieu_chuyen(jsonb_build_object('id', t_id, 'den', 'da-gui')) ->> 'trang_thai' = 'da-gui';
  ASSERT api.phieu_chuyen(jsonb_build_object('id', t_id, 'den', 'da-khop', 'khop_ban', 'đọc lúc x')) ->> 'khop_ban' = 'đọc lúc x';
  ASSERT (SELECT khop_luc IS NOT NULL FROM api.phieu_du_lieu WHERE id = t_id);
  ASSERT api.phieu_chuyen(jsonb_build_object('id', t_id, 'den', 'tu-choi')) IS NULL, 'a matched ticket stays matched';
  ASSERT (SELECT array_agg(trang_thai || '/' || boi ORDER BY luc) FROM api.phieu_du_lieu_nhat_ky WHERE phieu_id = t_id)
    = ARRAY['cho-xac-nhan/he-thong', 'dang-ap-dung/tp.mh', 'da-gui/he-thong', 'da-khop/he-thong'], 'every move logged with who';
  BEGIN UPDATE api.phieu_du_lieu SET trang_thai = 'tu-choi' WHERE id = t_id; ASSERT false, 'the state moves only through phieu_chuyen';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE api.phieu_du_lieu SET gui_lan = 1, gui_loi = 'HTTP 500' WHERE id = t_id;
  BEGIN INSERT INTO api.phieu_du_lieu (khoa_van_tay, view, thao_tac, khoa_cot, khoa_gia_tri, tao_boi) VALUES ('x', 'v', 'them', 'c', 'k', 'x');
    ASSERT false, 'tickets are created only through phieu_tao';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO api.nguon_ghi (view, dia_chi) VALUES ('ngoai_nha_cung_cap', 'https://a.example/nhan'); ASSERT false, 'an address needs its secret';
  EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO api.nguon_ghi (view, dia_chi, khoa_bi_mat) VALUES ('ngoai_nha_cung_cap', 'https://a.example/nhan', 'khoa-bi-mat-16-ky-tu');
END $$;

-- A reported fix with an open ticket is not reopened; once the ticket is matched (or refused) the usual rules apply again.
DO $$
DECLARE
  dx bigint := current_setting('test.dx')::bigint;
  t jsonb;
  items jsonb := '[{"loai": "xung-dot", "khoa_van_tay": "xung-dot:test:027", "doi_tuong": "Vendor:test027", "don_vi": "mh", "noi_dung": {"title": "Dữ liệu lệch thử"}}]';
BEGIN
  t := api.phieu_tao(jsonb_build_object('khoa_van_tay', 'xung-dot:' || dx || ':kt_dt:DT-1:pi-x', 'view', 'kt_dt', 'thao_tac', 'sua', 'khoa_cot', 'ma',
    'khoa_gia_tri', 'DT-1', 'de_xuat_id', dx));
  PERFORM api.phieu_chuyen(jsonb_build_object('id', t -> 'id', 'den', 'dang-ap-dung', 'muc', 'tu-doc'));
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', items));
  ASSERT (SELECT trang_thai FROM ekg.de_xuat WHERE id = dx) = 'cho-kiem-tra', 'still waiting for its ticket';
  PERFORM api.phieu_chuyen(jsonb_build_object('id', t -> 'id', 'den', 'tu-choi', 'ghi_chu', 'Phòng tôi đúng'));
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', items));
  ASSERT (SELECT trang_thai FROM ekg.de_xuat WHERE id = dx) = 'mo', 'reopened once the ticket is closed';
END $$;
ROLLBACK;
