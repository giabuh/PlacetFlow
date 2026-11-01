-- SPDX-License-Identifier: Apache-2.0
-- The role label registry: 11 Keycloak roles with the text the interface shows. Wrapped in BEGIN/ROLLBACK like the others.
BEGIN;

-- Running the migration a second time must not fail or change the count. The file is only reachable when psql starts
-- in the repository root, so this step runs for local runs only. scripts/test-sql.sh pipes the test into the container,
-- where it is not mounted; there CI proves the re-run instead: the platform job runs app-migrate twice before this test.
\set has_migration `[ -f app/sql/005_vai_tro.sql ] && echo 1 || echo 0`
\if :has_migration
  UPDATE api.vai_tro SET ten = 'stale', phong_ban = 'stale' WHERE ma = 'tp-hcth';
  \i app/sql/005_vai_tro.sql
\else
  \echo 'skipped: app/sql/005_vai_tro.sql not reachable from here, so the second run is not exercised'
\endif

SET LOCAL ROLE app_service;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.vai_tro) = 11, 'one row per realm role';
  ASSERT (SELECT array_agg(ma ORDER BY ma) FROM api.vai_tro) = ARRAY[
    'ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-dao-tao', 'quan-tri-quy-trinh', 'sinh-vien',
    'tbm-cntt', 'tbm-qtkd', 'tp-hcth', 'tp-qtvt'], 'the eleven realm roles';
  ASSERT (SELECT ten FROM api.vai_tro WHERE ma = 'tp-hcth') = 'Trưởng phòng Hành chính - Tổng hợp';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tp-hcth') = 'Phòng Hành chính - Tổng hợp';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'ctsv') = 'Phòng Công tác sinh viên';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'phong-dao-tao') = 'Phòng Đào tạo';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'ban-giam-doc') = 'Ban Giám đốc';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tbm-cntt') = 'Bộ môn Công nghệ phần mềm';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tbm-qtkd') = 'Bộ môn Quản trị kinh doanh';
  ASSERT (SELECT phong_ban FROM api.vai_tro WHERE ma = 'tp-qtvt') = 'Phòng Quản trị - Vật tư';
  ASSERT (SELECT count(*) FROM api.vai_tro WHERE phong_ban = '') = 4, 'roles with no department stay empty, never NULL';
  ASSERT (SELECT count(*) FROM api.vai_tro WHERE ma IN ('sinh-vien', 'nhan-vien', 'quan-tri-quy-trinh', 'giang-vien')
          AND phong_ban = '') = 4, 'the four roles without a department have an empty phong_ban';
END $$;

-- End users cannot read the registry; the service reads it through PostgREST.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.vai_tro; ASSERT false, 'role labels are service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
