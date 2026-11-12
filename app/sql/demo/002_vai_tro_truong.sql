-- SPDX-License-Identifier: Apache-2.0
-- Role labels of the demo school (the roles of platform/keycloak/realm-placetflow.json that realm-sach.json does not have),
-- applied only when DEMO_DATA is not false. Same rule as 005_vai_tro.sql: a label someone changed is kept. Safe to run many times.

INSERT INTO api.vai_tro (ma, ten, phong_ban, ten_mau, phong_ban_mau)
SELECT s.ma, s.ten, s.phong_ban, s.ten, s.phong_ban FROM (VALUES
  ('admin', 'Quản trị toàn quyền hệ thống', ''),
  ('sinh-vien', 'Sinh viên', ''),
  ('ctsv', 'Cán bộ Công tác sinh viên', 'Phòng Công tác sinh viên'),
  ('giang-vien', 'Giảng viên', ''),
  ('phong-dao-tao', 'Chuyên viên Phòng Đào tạo', 'Phòng Đào tạo'),
  ('tbm-cntt', 'Trưởng bộ môn Công nghệ phần mềm', 'Bộ môn Công nghệ phần mềm'),
  ('tbm-qtkd', 'Trưởng bộ môn Quản trị kinh doanh', 'Bộ môn Quản trị kinh doanh'),
  ('tp-hcth', 'Trưởng phòng Hành chính - Tổng hợp', 'Phòng Hành chính - Tổng hợp'),
  ('tp-qtvt', 'Trưởng phòng Quản trị - Vật tư', 'Phòng Quản trị - Vật tư')) s(ma, ten, phong_ban)
ON CONFLICT (ma) DO UPDATE SET
  ten = CASE WHEN api.vai_tro.ten = api.vai_tro.ten_mau THEN excluded.ten ELSE api.vai_tro.ten END,
  phong_ban = CASE WHEN api.vai_tro.phong_ban = api.vai_tro.phong_ban_mau THEN excluded.phong_ban ELSE api.vai_tro.phong_ban END,
  ten_mau = excluded.ten_mau, phong_ban_mau = excluded.phong_ban_mau;

NOTIFY pgrst, 'reload schema';
