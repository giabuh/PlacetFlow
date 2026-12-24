-- SPDX-License-Identifier: Apache-2.0
-- An organization's name, words and national-header switch, set on the settings screen (spec §4.6). At most one row, and none
-- until someone saves: nothing must be configured before first use. Only the BFF reads and writes it, for ban-giam-doc,
-- so the default grant to app_user goes. Safe to run many times.
CREATE TABLE IF NOT EXISTS api.cau_hinh (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  ten_to_chuc text,           -- NULL: use ORG_NAME
  thuat_ngu jsonb NOT NULL DEFAULT '{}',
  in_quoc_hieu boolean NOT NULL DEFAULT true,
  cap_nhat_luc timestamptz,
  cap_nhat_boi text
);

ALTER TABLE api.cau_hinh ADD COLUMN IF NOT EXISTS dien_thoai text; -- for the public pages; NULL: none

COMMENT ON TABLE api.cau_hinh IS 'Tên tổ chức, từ ngữ riêng và công tắc quốc hiệu; tối đa một dòng';

REVOKE ALL ON api.cau_hinh FROM app_user, anon, app_service;

GRANT SELECT, INSERT, UPDATE ON api.cau_hinh TO app_service;

NOTIFY pgrst, 'reload schema';
