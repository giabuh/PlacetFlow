-- SPDX-License-Identifier: Apache-2.0
-- Drafts of a new process designed part by part from the chat (Cửa MCP, server/canvas/nhap.js): one row per draft, holding the
-- spec so far and each part's notes. Closed to people; the BFF reads and writes it with the service token and checks the owner
-- itself. Safe to run many times.
CREATE TABLE IF NOT EXISTS api.ban_nhap_quy_trinh (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner text NOT NULL,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  cap_nhat timestamptz NOT NULL DEFAULT now(),
  ten text NOT NULL DEFAULT '',
  noi_dung jsonb NOT NULL
);
COMMENT ON TABLE api.ban_nhap_quy_trinh IS 'Bản nháp quy trình mới do trợ lý ngoài soạn từng phần';
CREATE INDEX IF NOT EXISTS ban_nhap_quy_trinh_owner ON api.ban_nhap_quy_trinh (owner, cap_nhat DESC);
REVOKE ALL ON api.ban_nhap_quy_trinh FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE, DELETE ON api.ban_nhap_quy_trinh TO app_service;
