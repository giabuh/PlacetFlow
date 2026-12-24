-- SPDX-License-Identifier: Apache-2.0
-- On a database migrated without the demo data (app/sql/demo/): nothing is seeded and the ledger works from empty.
BEGIN;
DO $$ BEGIN
  -- Exactly what a company sees on a clean deployment (spec §4.1).
  ASSERT (SELECT array_agg(ma ORDER BY ma) FROM api.vai_tro) = ARRAY['ban-giam-doc', 'nhan-vien', 'quan-tri-he-thong', 'quan-tri-quy-trinh'], '4 roles';
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu) = ARRAY['can_bo', 'dinh_muc_con_lai', 'ekg_ngan_sach'], '3 sources';
  ASSERT (SELECT nhan || '|' || phong_ban FROM api.nguon_du_lieu WHERE view = 'can_bo') = 'Hồ sơ nhân viên|Nhân sự';
  ASSERT (SELECT nhan || '|' || phong_ban FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai') = 'Định mức ngân sách còn lại|Tài chính';
  ASSERT (SELECT string_agg(n.view || '.' || c.key, ',') FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE c.value ? 'gia_tri') = 'can_bo.nhom_truong_don_vi', 'only the fallback code has a label';
  ASSERT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'can_bo'), 'can_bo is personal on a clean deployment';
  ASSERT NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'), 'dinh_muc_con_lai is not personal';
  ASSERT NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'ekg_ngan_sach'), 'ekg_ngan_sach is not personal';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'can_bo') = ARRAY['nhom_truong_don_vi'], 'can_bo approver column on a clean deployment';
  ASSERT (SELECT cot -> 'nhom_truong_don_vi' -> 'gia_tri' ->> 'ban-giam-doc' FROM api.nguon_du_lieu WHERE view = 'can_bo') = 'Ban Giám đốc';
  ASSERT NOT (SELECT cot ? 'so_to_trinh_7_ngay' OR cot ? 'to_trinh_7_ngay' FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai'), 'the 7-day columns count one school process only';
  ASSERT (SELECT cot ? 'bo_mon' FROM api.nguon_du_lieu WHERE view = 'can_bo'), 'bo_mon stays: duyet-de-cuong.dieu-kien.dmn reads cb_bo_mon';
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu WHERE (nhan || phong_ban || cot::text) ~* 'sinh viên|cán bộ|tờ trình|bộ môn|khoa|trưởng phòng'), 'no school word in the registry';
  ASSERT to_regclass('api.hoc_phan') IS NULL AND to_regclass('api.han_muc_giay') IS NULL, 'the demo views stay out';
  ASSERT NOT EXISTS (SELECT 1 FROM api.cau_hinh), 'no settings row: nothing must be configured before first use';
  ASSERT NOT EXISTS (SELECT 1 FROM dao_tao.sinh_vien), 'sinh_vien empty';
  ASSERT NOT EXISTS (SELECT 1 FROM nhan_su.don_vi), 'don_vi empty';
  ASSERT NOT EXISTS (SELECT 1 FROM nhan_su.can_bo), 'can_bo empty';
  ASSERT NOT EXISTS (SELECT 1 FROM tai_chinh.dinh_muc), 'dinh_muc empty';
  ASSERT NOT EXISTS (SELECT 1 FROM api.documents), 'documents empty';
  ASSERT NOT EXISTS (SELECT 1 FROM api.document_events), 'document_events empty';
  ASSERT has_table_privilege('app_user', 'api.requests', 'SELECT') AND NOT has_table_privilege('app_user', 'api.requests', 'INSERT, UPDATE, DELETE'), 'only the BFF writes requests';
  ASSERT has_table_privilege('app_service', 'api.requests', 'INSERT') AND has_table_privilege('app_service', 'api.requests', 'SELECT'), 'the BFF writes requests';
END $$;
SET LOCAL ROLE app_service;
DO $$ DECLARE a uuid; v jsonb; BEGIN
  v := api.verify_ledger();
  ASSERT (v->>'ok')::bool AND (v->>'events')::int = 0, 'empty ledger verifies: ' || v::text;

  v := api.verify_document(jsonb_build_object('id', gen_random_uuid()));
  ASSERT v->>'status' = 'khong-ton-tai', 'unknown id: ' || v::text;
  ASSERT (v->'dau_so'->>'seq')::int = 0, 'anchor at seq 0: ' || v::text;

  -- The holder is in no table: the first paper still issues and verifies against the empty anchor.
  a := api.issue_document('{"process_instance_id":"s1","holder_id":"nobody","doc_type":"khac","pdf_sha256":"ab","approved_by":"quan.tri","is_exception":false}');
  v := api.verify_document(jsonb_build_object('id', a, 'moc', jsonb_build_object('seq', 0, 'hash', repeat('0', 32))));
  ASSERT v->>'status' = 'hop-le', 'first paper valid: ' || v::text;
  ASSERT v ->> 'holder_name' IS NULL AND v ->> 'name_short' IS NULL AND v ->> 'student_tail' IS NULL, 'unknown holder has no name fields: ' || v::text;

  -- An organization loads its own staff through the import views, and a paper for them names the holder.
  INSERT INTO api.ns_don_vi (ma_dv, ten, nhom_truong) VALUES ('kt', 'Phòng Kế toán', 'tp-kt');
  INSERT INTO api.ns_can_bo (ma_cb, ho_ten, don_vi, bo_mon, chuc_vu) VALUES ('nv.kt', 'Trần Thị Hoa', 'kt', NULL, 'Kế toán viên');
  INSERT INTO api.tc_dinh_muc (don_vi, nam, han_muc, nguong_truong_phong) VALUES ('kt', extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 1000000, 500000);
  ASSERT (SELECT count(*) FROM api.can_bo WHERE ma_cb = 'nv.kt' AND nhom_truong_don_vi = 'tp-kt') = 1, 'imported staff is visible to lookups';
  ASSERT (SELECT count(*) FROM api.dinh_muc_con_lai WHERE don_vi = 'kt') = 1, 'imported budget is visible to lookups';
  -- A CSV import writes an empty head as '', not NULL: the unit still falls back to Ban Giám đốc.
  INSERT INTO api.ns_don_vi (ma_dv, ten, nhom_truong) VALUES ('kd', 'Phòng Kinh doanh', '');
  INSERT INTO api.ns_can_bo (ma_cb, ho_ten, don_vi, bo_mon, chuc_vu) VALUES ('nv.kd', 'Lê Văn Nam', 'kd', '', 'Chuyên viên');
  ASSERT (SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb = 'nv.kd') = 'ban-giam-doc', 'a unit with an empty head falls back';
  a := api.issue_document('{"process_instance_id":"s2","holder_id":"nv.kt","doc_type":"khac","template":"phieu-xac-nhan-chung","pdf_sha256":"cd","approved_by":"quan.tri","is_exception":false}');
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'holder_name' = 'Trần Thị Hoa', 'staff holder is named: ' || v::text;
  ASSERT v->>'name_short' IS NULL AND v->>'student_tail' IS NULL, 'no student fields for staff: ' || v::text;
  ASSERT (api.verify_ledger()->>'ok')::bool, 'ledger still verifies';

  -- An organization's own role label goes through the service-only grant and survives the migrations running again.
  INSERT INTO api.vai_tro (ma, ten, phong_ban) VALUES ('tp-kt', 'Trưởng phòng Kế toán', 'Phòng Kế toán');
  ASSERT (SELECT ten FROM api.vai_tro WHERE ma = 'tp-kt') = 'Trưởng phòng Kế toán', 'custom role label';
END $$;
ROLLBACK;
