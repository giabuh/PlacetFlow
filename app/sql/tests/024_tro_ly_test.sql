-- SPDX-License-Identifier: Apache-2.0
-- The assistant's log (024_tro_ly.sql): the service writes through api.tro_ly_ghi, which works out the asker's units; leaders
-- read every row with its answer, a unit head the questions of their units without the answer, anyone else nothing.
-- Everything is undone by the ROLLBACK.
BEGIN;
INSERT INTO nhan_su.don_vi (ma_dv, ten, nhom_truong) VALUES ('t-a', 'Đơn vị A', 't-truong-a'), ('t-b', 'Đơn vị B', 't-truong-b');
INSERT INTO nhan_su.can_bo (ma_cb, ho_ten, don_vi, chuc_vu) VALUES ('t-nv-a', 'Nhân viên A', 't-a', 'Nhân viên'),
  ('t-tp-b', 'Trưởng B', 't-b', 'Trưởng phòng');

SET LOCAL ROLE app_service;
DO $$ BEGIN
  PERFORM api.tro_ly_ghi('{"username": "t-nv-a", "ho_ten": "Nhân viên A", "roles": ["nhan-vien"], "kenh": "web",
    "cau_hoi": "Ngân sách còn bao nhiêu?", "tra_loi": "Còn 5 đ", "cach": "ai", "ket_qua": "tra-loi", "so_can_cu": 1, "ms": 900}');
  -- Head of B by role, staff of B by record, and also head of A: both units.
  PERFORM api.tro_ly_ghi('{"username": "t-tp-b", "roles": ["t-truong-b", "t-truong-a"], "kenh": "lenh", "lenh": "tro-giup",
    "cau_hoi": "/tro-giup", "cach": "luat", "ket_qua": "tra-loi"}');
  -- Someone with no staff record and no head role: no unit.
  PERFORM api.tro_ly_ghi('{"username": "t-khach", "roles": [], "kenh": "rieng", "cau_hoi": "xin chào", "cach": "ai", "ket_qua": "khong-du"}');
  ASSERT (SELECT don_vi FROM api.tro_ly_nhat_ky WHERE username = 't-nv-a') = '{t-a}', 'own unit from the staff record';
  ASSERT (SELECT don_vi FROM api.tro_ly_nhat_ky WHERE username = 't-tp-b') = '{t-a,t-b}', 'record unit and headed units, sorted';
  ASSERT (SELECT don_vi FROM api.tro_ly_nhat_ky WHERE username = 't-khach') = '{}', 'no unit';
  BEGIN PERFORM api.tro_ly_ghi('{"username": "t-x", "roles": [], "kenh": "email", "cau_hoi": "x", "cach": "ai", "ket_qua": "tra-loi"}');
    ASSERT false, 'kenh'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM api.tro_ly_ghi('{"username": "t-x", "roles": [], "kenh": "web", "cau_hoi": "x", "cach": "ai", "ket_qua": "da-xong"}');
    ASSERT false, 'ket_qua'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM 1 FROM api.tro_ly_nhat_ky_xem; ASSERT false, 'the service does not read the view';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
DELETE FROM api.tro_ly_nhat_ky WHERE username = 't-khach';

SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-nv-a", "realm_access": {"roles": ["nhan-vien"]}}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%') = 0, 'staff read nothing, not even their own';
  ASSERT NOT api.tro_ly_xem_duoc(), 'staff cannot read the log';
  BEGIN PERFORM 1 FROM api.tro_ly_nhat_ky; ASSERT false, 'the table is closed to people';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.tro_ly_ghi('{"username": "t-nv-a", "roles": [], "kenh": "web", "cau_hoi": "x", "cach": "ai", "ket_qua": "tra-loi"}');
    ASSERT false, 'people cannot write the log'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tp-a", "realm_access": {"roles": ["t-truong-a"]}}', true);
DO $$ BEGIN
  ASSERT api.tro_ly_xem_duoc(), 'a unit head reads the log';
  ASSERT (SELECT array_agg(username ORDER BY username) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%') = '{t-nv-a,t-tp-b}',
    'both rows touch unit A';
  ASSERT (SELECT bool_and(tra_loi IS NULL) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%'), 'a head never sees answers';
END $$;

SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tp-x", "realm_access": {"roles": ["t-truong-b"]}}', true);
DO $$ BEGIN
  ASSERT (SELECT array_agg(username) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%') = '{t-tp-b}', 'unit B only';
END $$;

SELECT set_config('request.jwt.claims', '{"preferred_username": "t-gd", "realm_access": {"roles": ["ban-giam-doc"]}}', true);
DO $$ BEGIN
  ASSERT api.tro_ly_xem_duoc(), 'leaders read the log';
  ASSERT (SELECT count(*) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%') = 2, 'leaders read every row';
  ASSERT (SELECT tra_loi FROM api.tro_ly_nhat_ky_xem WHERE username = 't-nv-a') = 'Còn 5 đ', 'with the answer';
END $$;

SELECT set_config('request.jwt.claims', '{"preferred_username": "t-qt", "realm_access": {"roles": ["quan-tri-he-thong"]}}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.tro_ly_nhat_ky_xem WHERE username LIKE 't-%' AND tra_loi IS NOT NULL) = 2, 'administrators too';
END $$;

ROLLBACK;
