-- SPDX-License-Identifier: Apache-2.0
-- Per-post AI Bot kill switch & per-customer Human Takeover pause flag.
-- Safe to run repeatedly (idempotent).

ALTER TABLE api.bai_truyen_thong
  ADD COLUMN IF NOT EXISTS bot_hoat_dong boolean NOT NULL DEFAULT true;

ALTER TABLE api.khach_tu_kenh
  ADD COLUMN IF NOT EXISTS bot_tam_dung boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
