-- SPDX-License-Identifier: Apache-2.0
-- The role label registry on a demo database: 12 Keycloak roles with the text the interface shows, 4 of them from base and
-- 8 from demo/002. Whether labels survive a rerun is tested in scripts/test-sql-local.sh, which can run the migrations.
BEGIN;

SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.vai_tro) = 13, 'one row per realm role';
  ASSERT NOT EXISTS (SELECT 1 FROM api.vai_tro WHERE ten_mau IS DISTINCT FROM ten OR phong_ban_mau IS DISTINCT FROM phong_ban), 'markers hold the seeded text';
  ASSERT (SELECT array_agg(ma ORDER BY ma) FROM api.vai_tro) = ARRAY[
    'admin', 'ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-dao-tao', 'quan-tri-he-thong', 'quan-tri-quy-trinh', 'sinh-vien',
    'tbm-cntt', 'tbm-qtkd', 'tp-hcth', 'tp-qtvt'], 'the thirteen realm roles';
  ASSERT (SELECT ten FROM api.vai_tro WHERE ma = 'tp-hcth') = 'Trưởng phòng Hành chính - Tổng hợp';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tp-hcth') = 'Phòng Hành chính - Tổng hợp';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'ctsv') = 'Phòng Công tác sinh viên';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'phong-dao-tao') = 'Phòng Đào tạo';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'ban-giam-doc') = 'Ban Giám đốc';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tbm-cntt') = 'Bộ môn Công nghệ phần mềm';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tbm-qtkd') = 'Bộ môn Quản trị kinh doanh';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tp-qtvt') = 'Phòng Quản trị - Vật tư';
  ASSERT (SELECT count(*) FROM api.vai_tro WHERE phong_ban = '') = 6, 'roles with no department stay empty, never NULL';
  ASSERT (SELECT count(*) FROM api.vai_tro WHERE ma IN ('admin', 'sinh-vien', 'nhan-vien', 'quan-tri-quy-trinh', 'giang-vien')
          AND phong_ban = '') = 5, 'the five roles without a department have an empty phong_ban';
END $$;

-- End users cannot read the registry; the service reads it through PostgREST.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.vai_tro; ASSERT false, 'role labels are service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
