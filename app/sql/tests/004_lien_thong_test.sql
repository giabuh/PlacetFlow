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
  ASSERT (SELECT count(*) FROM api.nguon_du_lieu) = 5;
  ASSERT (SELECT cot -> 'so_tin_chi' ->> 'kieu' FROM api.nguon_du_lieu WHERE view = 'hoc_phan') = 'number';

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
-- End users cannot read the department views.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.dinh_muc_con_lai; ASSERT false, 'budget view is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.nguon_du_lieu; ASSERT false, 'source registry is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
