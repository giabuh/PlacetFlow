-- SPDX-License-Identifier: Apache-2.0
-- Label registry for the Keycloak realm roles: the interface shows `ten` / `phong_ban` instead of the raw role code.
-- Seeds only the roles platform/keycloak/realm-sach.json has; the demo school's roles are in demo/002_vai_tro_truong.sql.
-- Safe to run many times.

CREATE TABLE IF NOT EXISTS api.vai_tro (
  ma text PRIMARY KEY,
  ten text NOT NULL,
  phong_ban text NOT NULL DEFAULT ''
);
COMMENT ON TABLE api.vai_tro IS 'Nhãn vai trò Keycloak để hiện trên giao diện';

-- ten_mau / phong_ban_mau: the text this file (or the demo file) last wrote. A label that differs from it was changed
-- through scripts/import-csv.sh and is kept; one that equals it follows the next release.
ALTER TABLE api.vai_tro ADD COLUMN IF NOT EXISTS ten_mau text, ADD COLUMN IF NOT EXISTS phong_ban_mau text;
-- Rows from before these columns existed: those still equal to what the earlier releases seeded were never edited.
UPDATE api.vai_tro v SET ten_mau = v.ten, phong_ban_mau = v.phong_ban
FROM (VALUES
  ('admin', 'Quản trị toàn quyền hệ thống', ''),
  ('sinh-vien', 'Sinh viên', ''), ('ctsv', 'Cán bộ Công tác sinh viên', 'Phòng Công tác sinh viên'), ('giang-vien', 'Giảng viên', ''),
  ('phong-dao-tao', 'Chuyên viên Phòng Đào tạo', 'Phòng Đào tạo'), ('nhan-vien', 'Nhân viên', ''),
  ('ban-giam-doc', 'Ban Giám đốc', 'Ban Giám đốc'), ('quan-tri-quy-trinh', 'Quản trị quy trình (tải BPMN/DMN)', ''),
  ('quan-tri-he-thong', 'Quản trị hệ thống', ''),
  ('tbm-cntt', 'Trưởng bộ môn Công nghệ phần mềm', 'Bộ môn Công nghệ phần mềm'),
  ('tbm-qtkd', 'Trưởng bộ môn Quản trị kinh doanh', 'Bộ môn Quản trị kinh doanh'),
  ('tp-hcth', 'Trưởng phòng Hành chính - Tổng hợp', 'Phòng Hành chính - Tổng hợp'),
  ('tp-qtvt', 'Trưởng phòng Quản trị - Vật tư', 'Phòng Quản trị - Vật tư')) o(ma, ten, phong_ban)
WHERE v.ma = o.ma AND v.ten = o.ten AND v.phong_ban = o.phong_ban AND v.ten_mau IS NULL AND v.phong_ban_mau IS NULL;

INSERT INTO api.vai_tro (ma, ten, phong_ban, ten_mau, phong_ban_mau)
SELECT s.ma, s.ten, s.phong_ban, s.ten, s.phong_ban FROM (VALUES
  ('admin', 'Quản trị toàn quyền hệ thống', ''),
  ('nhan-vien', 'Nhân viên', ''),
  ('ban-giam-doc', 'Ban Giám đốc', 'Ban Giám đốc'),
  ('quan-tri-quy-trinh', 'Quản trị quy trình (tải BPMN/DMN)', ''),
  ('quan-tri-he-thong', 'Quản trị hệ thống', '')) s(ma, ten, phong_ban)
ON CONFLICT (ma) DO UPDATE SET
  ten = CASE WHEN api.vai_tro.ten = api.vai_tro.ten_mau THEN excluded.ten ELSE api.vai_tro.ten END,
  phong_ban = CASE WHEN api.vai_tro.phong_ban = api.vai_tro.phong_ban_mau THEN excluded.phong_ban ELSE api.vai_tro.phong_ban END,
  ten_mau = excluded.ten_mau, phong_ban_mau = excluded.phong_ban_mau;

REVOKE ALL ON api.vai_tro FROM app_user, app_service;
-- An organization labels its own roles through scripts/import-csv.sh vai_tro <file>; app_user never writes here.
GRANT SELECT, INSERT, UPDATE ON api.vai_tro TO app_service;

NOTIFY pgrst, 'reload schema';
