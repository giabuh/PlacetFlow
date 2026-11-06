-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ DECLARE left_before bigint; a uuid; BEGIN
  ASSERT (SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb = 'tp.hcth') = 'tp-hcth';
  ASSERT (SELECT nhom_truong_don_vi FROM api.can_bo WHERE ma_cb = 'gv.an') = 'ban-giam-doc', 'no head: fall back';
  ASSERT (SELECT bo_mon FROM api.can_bo WHERE ma_cb = 'pdt.lan') = '', 'no NULL in registered views';
  ASSERT (SELECT so_clo FROM api.hoc_phan WHERE ma_hp = 'INT3306') = 3;
  ASSERT (SELECT so_clo FROM api.hoc_phan WHERE ma_hp = 'INT3507') = 0;
  ASSERT (SELECT nhom_truong_bo_mon FROM api.hoc_phan WHERE ma_hp = 'ACC2001') = 'phong-dao-tao';
  ASSERT (SELECT so_giay_vay_von FROM api.han_muc_giay WHERE student_id = '2280600003') >= 1, 'seeded letter';
  ASSERT (SELECT so_giay_vay_von FROM api.han_muc_giay WHERE student_id = '2280600001') = 0;
  ASSERT (SELECT count(*) FROM api.dinh_muc_con_lai WHERE don_vi IN ('hcth', 'qtvt')) = 2;
  ASSERT (SELECT count(*) FROM api.nguon_du_lieu) = 6;
  -- The demo reads exactly as the eval measured (spec §4.1): these rows enter the prompt or the review card.
  ASSERT (SELECT string_agg(concat_ws('|', view, nhan, phong_ban, md5(cot::text)), E'\n' ORDER BY view) FROM api.nguon_du_lieu WHERE view <> 'ekg_ngan_sach') = concat_ws(E'\n',
    'can_bo|Hồ sơ cán bộ|Phòng Tổ chức - Nhân sự|7a0657b083018545f9d42a4f19bbc319',
    'dinh_muc_con_lai|Định mức ngân sách còn lại|Phòng Kế hoạch - Tài chính|efca82d983b25cb325d78ef369465a8d',
    'han_muc_giay|Giấy xác nhận còn hiệu lực trong học kỳ|Sổ văn bản|9e6eaa187cb5abd9ae1307843e2fd86f',
    'hoc_phan|Danh mục học phần|Phòng Đào tạo|4ee10cbc5dbbb2b80efb137a3d3630dc',
    'students|Hồ sơ sinh viên|Phòng Đào tạo + Phòng CTSV|40cdab43f195a2d7629110bb76831844'), 'the demo registry is byte-identical';
  ASSERT (SELECT cot -> 'so_tin_chi' ->> 'kieu' FROM api.nguon_du_lieu WHERE view = 'hoc_phan') = 'number';
  -- Every registered column has its place: thu_tu runs 1..n in each view, in the order the interface shows them.
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu n
    WHERE (SELECT array_agg((c.value ->> 'thu_tu')::int ORDER BY (c.value ->> 'thu_tu')::int) FROM jsonb_each(n.cot) c)
       IS DISTINCT FROM (SELECT array_agg(i ORDER BY i) FROM generate_series(1, (SELECT count(*) FROM jsonb_each(n.cot))::int) i)), 'thu_tu 1..n';
  ASSERT (SELECT string_agg(c.key, ',' ORDER BY (c.value ->> 'thu_tu')::int) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE n.view = 'students')
    = 'student_id,full_name,class_name,faculty,status,disciplined';
  ASSERT (SELECT string_agg(c.key, ',' ORDER BY (c.value ->> 'thu_tu')::int) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE n.view = 'han_muc_giay')
    = 'student_id,so_giay_vay_von,so_giay_nvqs';
  ASSERT (SELECT string_agg(c.key, ',' ORDER BY (c.value ->> 'thu_tu')::int) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE n.view = 'can_bo')
    = 'ma_cb,ho_ten,don_vi,bo_mon,chuc_vu,nhom_truong_don_vi';
  ASSERT (SELECT string_agg(c.key, ',' ORDER BY (c.value ->> 'thu_tu')::int) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE n.view = 'hoc_phan')
    = 'ma_hp,ten_hp,so_tin_chi,bo_mon,so_clo,nhom_truong_bo_mon,chuan_dau_ra';
  ASSERT (SELECT string_agg(c.key, ',' ORDER BY (c.value ->> 'thu_tu')::int) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE n.view = 'dinh_muc_con_lai')
    = 'don_vi,han_muc,nguong_truong_phong,da_duyet,con_lai,so_to_trinh_7_ngay,to_trinh_7_ngay';
  -- Value labels: the columns that hold codes carry gia_tri, and every code those views hold has a label.
  ASSERT (SELECT cot -> 'status' -> 'gia_tri' ->> 'dang-hoc' FROM api.nguon_du_lieu WHERE view = 'students') = 'Đang học';
  ASSERT (SELECT string_agg(n.view || '.' || c.key, ',' ORDER BY n.view, c.key) FROM api.nguon_du_lieu n, jsonb_each(n.cot) c WHERE c.value ? 'gia_tri')
    = 'can_bo.bo_mon,can_bo.don_vi,can_bo.nhom_truong_don_vi,dinh_muc_con_lai.don_vi,hoc_phan.bo_mon,hoc_phan.nhom_truong_bo_mon,students.status';
  ASSERT NOT EXISTS (SELECT 1 FROM api.nguon_du_lieu n, jsonb_each(n.cot) c, jsonb_each(c.value -> 'gia_tri') g
    WHERE jsonb_typeof(g.value) <> 'string' OR g.value #>> '{}' = ''), 'labels are non-empty text';
  ASSERT NOT EXISTS (SELECT status FROM api.students WHERE NOT ((SELECT cot -> 'status' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'students') ? status)), 'student status label';
  ASSERT NOT EXISTS (SELECT 1 FROM api.can_bo WHERE NOT ((SELECT cot -> 'don_vi' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'can_bo') ? don_vi)
    OR (bo_mon <> '' AND NOT ((SELECT cot -> 'bo_mon' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'can_bo') ? bo_mon))
    OR NOT ((SELECT cot -> 'nhom_truong_don_vi' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'can_bo') ? nhom_truong_don_vi)), 'staff labels';
  ASSERT NOT EXISTS (SELECT 1 FROM api.hoc_phan WHERE NOT ((SELECT cot -> 'bo_mon' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'hoc_phan') ? bo_mon)
    OR NOT ((SELECT cot -> 'nhom_truong_bo_mon' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'hoc_phan') ? nhom_truong_bo_mon)), 'course labels';
  ASSERT NOT EXISTS (SELECT 1 FROM api.dinh_muc_con_lai WHERE NOT ((SELECT cot -> 'don_vi' -> 'gia_tri' FROM api.nguon_du_lieu WHERE view = 'dinh_muc_con_lai') ? don_vi)), 'budget unit labels';
  -- The CHECK on dao_tao.sinh_vien.tinh_trang allows four codes: all four have a label, not only those seeded.
  ASSERT (SELECT count(*) FROM api.nguon_du_lieu n, jsonb_each(n.cot -> 'status' -> 'gia_tri') g WHERE n.view = 'students') = 4;

  -- An approval slip spends the budget; above the remainder only Ban Giám đốc may approve.
  SELECT con_lai INTO left_before FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth';
  a := api.issue_document(jsonb_build_object('process_instance_id', 'tt-1', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
    'pdf_sha256', 'ef', 'approved_by', 'tp.hcth', 'issuer_group', 'tp-hcth', 'process_key', 'duyet-to-trinh',
    'template', 'phieu-phe-duyet', 'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', 1000000)));
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth') = left_before - 1000000;
  BEGIN
    PERFORM api.issue_document(jsonb_build_object('process_instance_id', 'tt-2', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
      'pdf_sha256', 'ef', 'approved_by', 'tp.hcth', 'issuer_group', 'tp-hcth', 'template', 'phieu-phe-duyet',
      'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', left_before)));
    ASSERT false, 'over the remaining budget without Ban Giám đốc';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'dinh-muc:%', SQLERRM; END;
  PERFORM api.issue_document(jsonb_build_object('process_instance_id', 'tt-3', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
    'pdf_sha256', 'ef', 'approved_by', 'bgd.hieutruong', 'issuer_group', 'ban-giam-doc', 'template', 'phieu-phe-duyet',
    'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', left_before)));
  BEGIN
    PERFORM api.issue_document(jsonb_build_object('process_instance_id', 'tt-neg', 'holder_id', 'nv.hcth', 'doc_type', 'duyet-to-trinh',
      'pdf_sha256', 'ef', 'approved_by', 'bgd.hieutruong', 'issuer_group', 'ban-giam-doc', 'template', 'phieu-phe-duyet',
      'metadata', jsonb_build_object('don_vi', 'hcth', 'so_tien', -5000000)));
    ASSERT false, 'negative amount must be rejected';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'dinh-muc:%', SQLERRM; END;
  -- Revoking a slip gives the budget back.
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'test', 'actor', 'tp.hcth'));
  -- tt-1 (1 000 000) + tt-3 (left_before) spent, then tt-1 revoked: exactly left_before is gone.
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth') = 0;
  ASSERT NOT (api.verify_document(jsonb_build_object('id', a)) ? 'metadata'), 'no amounts on the public page';
  ASSERT (api.verify_ledger()->>'ok')::bool;
END $$;
-- Outcomes as one text, and a unit's recent spending requests: pending ones count; other units, other processes and
-- older ones do not. pdt and ctsv get a budget here (rolled back): no real spending request comes from those units.
RESET ROLE;
INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong)
SELECT d, extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 1000, 100 FROM (VALUES ('pdt'), ('ctsv')) v(d)
ON CONFLICT (don_vi, nam) DO NOTHING;
INSERT INTO api.requests (owner, process_instance_id, process_key, title, created_at) VALUES
  ('pdt.lan', 'rq-cu', 'duyet-to-trinh', 'Quá 7 ngày', now() - interval '8 days'),
  ('pdt.lan', 'rq-khac', 'xac-nhan-sinh-vien', 'Quy trình khác', now()),
  ('nv.qtvt', 'rq-qtvt', 'duyet-to-trinh', 'Đơn vị khác', now());
INSERT INTO api.requests (owner, process_instance_id, process_key, title, created_at)
SELECT 'pdt.lan', 'rq-' || i, 'duyet-to-trinh', 'Mua mục ' || i, now() - make_interval(mins => i) FROM generate_series(1, 12) i;
INSERT INTO api.requests (owner, process_instance_id, process_key, title) VALUES ('nv.hcth', 'rq-dai', 'duyet-to-trinh', repeat('x', 1500));
INSERT INTO api.requests (owner, process_instance_id, process_key, title) VALUES ('nv.qtvt', 'rq-xuong-dong', 'duyet-to-trinh', E'Mua máy\nin\r\n- Ngưỡng:\t 999');
SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (SELECT chuan_dau_ra FROM api.hoc_phan WHERE ma_hp = 'INT3306') LIKE 'CLO1: %; CLO2: %; CLO3: %', 'outcomes joined in order';
  ASSERT (SELECT chuan_dau_ra FROM api.hoc_phan WHERE ma_hp = 'INT3507') = '', 'no outcomes reads as empty text, not NULL';
  ASSERT (SELECT so_to_trinh_7_ngay FROM api.dinh_muc_con_lai WHERE don_vi = 'pdt') = 12, 'readable as app_service under RLS; pending count, others excluded';
  ASSERT (SELECT to_trinh_7_ngay FROM api.dinh_muc_con_lai WHERE don_vi = 'pdt') LIKE 'Mua mục 1; Mua mục 2; %', 'newest first';
  ASSERT (SELECT array_length(string_to_array(to_trinh_7_ngay, '; '), 1) FROM api.dinh_muc_con_lai WHERE don_vi = 'pdt') = 10, 'at most 10 titles';
  ASSERT (SELECT to_trinh_7_ngay NOT LIKE '%Quá 7 ngày%' AND to_trinh_7_ngay NOT LIKE '%Quy trình khác%' AND to_trinh_7_ngay NOT LIKE '%Đơn vị khác%'
          FROM api.dinh_muc_con_lai WHERE don_vi = 'pdt'), 'other requests stay out';
  ASSERT (SELECT so_to_trinh_7_ngay FROM api.dinh_muc_con_lai WHERE don_vi = 'ctsv') = 0, 'no requests is 0, not NULL';
  ASSERT (SELECT to_trinh_7_ngay FROM api.dinh_muc_con_lai WHERE don_vi = 'ctsv') = '', 'no requests is empty text, not NULL';
  ASSERT (SELECT char_length(to_trinh_7_ngay) FROM api.dinh_muc_con_lai WHERE don_vi = 'hcth') <= 1000, 'list length is bounded';
  ASSERT (SELECT to_trinh_7_ngay LIKE '%Mua máy in - Ngưỡng: 999%' AND to_trinh_7_ngay !~ '[\n\r\t]' FROM api.dinh_muc_con_lai WHERE don_vi = 'qtvt'), 'a title cannot forge a new line';
END $$;

-- Registry flags on the demo (spec §7.3).
DO $$ BEGIN
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu WHERE ca_nhan) = ARRAY['can_bo', 'han_muc_giay', 'students'], 'personal sources on the demo';
  ASSERT (SELECT array_agg(view ORDER BY view) FROM api.nguon_du_lieu WHERE NOT ca_nhan) = ARRAY['dinh_muc_con_lai', 'ekg_ngan_sach', 'hoc_phan'], 'non-personal sources on the demo';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'can_bo') = ARRAY['nhom_truong_don_vi'], 'can_bo approver column';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'hoc_phan') = ARRAY['nhom_truong_bo_mon'], 'hoc_phan approver column';
  ASSERT (SELECT cot_nhom_duyet FROM api.nguon_du_lieu WHERE view = 'students') = '{}', 'no approver column on students';
END $$;

-- End users cannot read the department views.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.dinh_muc_con_lai; ASSERT false, 'budget view is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.nguon_du_lieu; ASSERT false, 'source registry is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- The old spending ledger counts its approved rows of this year against the live budget; rejected rows and other years do not.
SET LOCAL ROLE app_service;
DO $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
BEGIN
  INSERT INTO api.tc_dinh_muc (don_vi, nam, han_muc, nguong_truong_phong) VALUES ('test-cu', extract(year FROM today)::int, 100000000, 10000000);
  INSERT INTO api.tc_so_chi_cu (ma, ngay, don_vi, nguoi_gui, so_tien, ket_qua) VALUES
    ('test-cu-1', today, 'test-cu', 'x', 30000000, 'duyet'),
    ('test-cu-2', today, 'test-cu', 'x', 5000000, 'tu-choi'),
    ('test-cu-3', make_date(extract(year FROM today)::int - 1, 6, 1), 'test-cu', 'x', 7000000, 'duyet');
  ASSERT (SELECT da_duyet FROM api.dinh_muc_con_lai WHERE don_vi = 'test-cu') = 30000000, 'only approved rows of this year count';
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'test-cu') = 70000000, 'the old ledger lowers what is left';
  -- A re-import of the same row updates it (what import-csv.sh's merge-duplicates does).
  INSERT INTO api.tc_so_chi_cu (ma, ngay, don_vi, nguoi_gui, so_tien, ket_qua) VALUES ('test-cu-1', today, 'test-cu', 'x', 20000000, 'duyet')
    ON CONFLICT (ma) DO UPDATE SET so_tien = excluded.so_tien;
  ASSERT (SELECT con_lai FROM api.dinh_muc_con_lai WHERE don_vi = 'test-cu') = 80000000, 're-import updates, never duplicates';
  BEGIN INSERT INTO api.tc_so_chi_cu (ma, ngay, don_vi, nguoi_gui, so_tien, ket_qua) VALUES ('test-cu-4', today, 'test-cu', 'x', 0, 'duyet'); ASSERT false, 'an amount must be positive';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.tc_so_chi_cu; ASSERT false, 'the old ledger gate is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
