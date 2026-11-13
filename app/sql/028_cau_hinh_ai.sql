-- SPDX-License-Identifier: Apache-2.0
-- The AI model settings, set on the system screen by quan-tri-he-thong: which mode, the Claude model and effort, and the
-- Anthropic key, stored encrypted (AES-256-GCM, server/ai/config.js). At most one row, and none until someone saves:
-- .env keeps working. Only the BFF reads and writes it, so the default grant to app_user goes. Safe to run many times.
CREATE TABLE IF NOT EXISTS api.cau_hinh_ai (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  che_do text NOT NULL DEFAULT 'local' CHECK (che_do IN ('local', 'fallback', 'external')),
  claude_model text,
  claude_effort text CHECK (claude_effort IN ('low', 'medium', 'high')),
  khoa_ma_hoa text,           -- v1:<iv>:<tag>:<ciphertext>; NULL: no key saved here
  khoa_duoi text,             -- the last 4 characters, the only part ever shown
  cap_nhat_luc timestamptz,
  cap_nhat_boi text
);

COMMENT ON TABLE api.cau_hinh_ai IS 'Chế độ AI, model Claude và khóa Anthropic đã mã hóa; tối đa một dòng';

REVOKE ALL ON api.cau_hinh_ai FROM PUBLIC, app_user, anon, app_service;

GRANT SELECT, INSERT, UPDATE ON api.cau_hinh_ai TO app_service;

NOTIFY pgrst, 'reload schema';
