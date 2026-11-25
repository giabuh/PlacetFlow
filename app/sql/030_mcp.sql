-- SPDX-License-Identifier: Apache-2.0
-- Cửa MCP (Tier 3): a tool call made through /mcp is written to the assistant's log (024_tro_ly.sql) under the channel 'mcp',
-- so the log channel check accepts it. The assistant's weekly figures leave those rows out (app/server/tro-ly/nhat-ky.js).
-- Safe to run many times.
ALTER TABLE api.tro_ly_nhat_ky DROP CONSTRAINT IF EXISTS tro_ly_nhat_ky_kenh_check;
ALTER TABLE api.tro_ly_nhat_ky ADD CONSTRAINT tro_ly_nhat_ky_kenh_check CHECK (kenh IN ('web', 'rieng', 'kenh', 'lenh', 'mcp'));
NOTIFY pgrst, 'reload schema';
