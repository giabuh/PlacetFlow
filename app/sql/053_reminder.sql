-- SPDX-License-Identifier: Apache-2.0
-- A reminder arrives without chat (D63): the row of api.chat_outbox that says once per person, step and day that somebody was reminded
-- now also names the tasks and who reminds, so the task itself can show it. Without chat the row is written as 'skipped'.
ALTER TABLE api.chat_outbox ADD COLUMN IF NOT EXISTS viec text[], ADD COLUMN IF NOT EXISTS nguoi_nhac text;
COMMENT ON COLUMN api.chat_outbox.viec IS 'Lời nhắc: các việc được nhắc';
COMMENT ON COLUMN api.chat_outbox.nguoi_nhac IS 'Lời nhắc: ai nhắc, như người nhận đọc được';
CREATE INDEX IF NOT EXISTS chat_outbox_nhac ON api.chat_outbox (target, created_at DESC) WHERE viec IS NOT NULL;

NOTIFY pgrst, 'reload schema';
