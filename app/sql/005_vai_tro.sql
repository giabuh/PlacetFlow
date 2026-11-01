-- SPDX-License-Identifier: Apache-2.0
-- Label registry for the Keycloak realm roles: the interface shows `ten` / `phong_ban` instead of the raw role code.
-- `ten` copies the role description in platform/keycloak/realm-dxos.json. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.vai_tro (
  ma text PRIMARY KEY,
  ten text NOT NULL,
  phong_ban text NOT NULL DEFAULT ''
);
COMMENT ON TABLE api.vai_tro IS 'Nhãn vai trò Keycloak để hiện trên giao diện';

INSERT INTO api.vai_tro (ma, ten, phong_ban) VALUES
  ('sinh-vien', 'Sinh viên', ''),
  ('ctsv', 'Cán bộ Công tác sinh viên', 'Phòng Công tác sinh viên'),
  ('giang-vien', 'Giảng viên', ''),
  ('phong-dao-tao', 'Chuyên viên Phòng Đào tạo', 'Phòng Đào tạo'),
  ('nhan-vien', 'Nhân viên', ''),
  ('ban-giam-doc', 'Ban Giám đốc', 'Ban Giám đốc'),
  ('quan-tri-quy-trinh', 'Quản trị quy trình (tải BPMN/DMN)', ''),
  ('tbm-cntt', 'Trưởng bộ môn Công nghệ phần mềm', 'Bộ môn Công nghệ phần mềm'),
  ('tbm-qtkd', 'Trưởng bộ môn Quản trị kinh doanh', 'Bộ môn Quản trị kinh doanh'),
  ('tp-hcth', 'Trưởng phòng Hành chính - Tổng hợp', 'Phòng Hành chính - Tổng hợp'),
  ('tp-qtvt', 'Trưởng phòng Quản trị - Vật tư', 'Phòng Quản trị - Vật tư')
ON CONFLICT (ma) DO UPDATE SET ten = EXCLUDED.ten, phong_ban = EXCLUDED.phong_ban;

REVOKE ALL ON api.vai_tro FROM app_user, app_service;
-- An organization labels its own roles through scripts/import-csv.sh vai_tro <file>; app_user never writes here.
GRANT SELECT, INSERT, UPDATE ON api.vai_tro TO app_service;

NOTIFY pgrst, 'reload schema';
