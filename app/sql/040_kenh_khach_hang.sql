-- SPDX-License-Identifier: Apache-2.0
ALTER TABLE api.truyen_thong_cau_hinh ADD COLUMN IF NOT EXISTS bat_kenh_khach boolean NOT NULL DEFAULT true;
ALTER TABLE api.truyen_thong_cau_hinh ADD COLUMN IF NOT EXISTS nhom_tiep_khach text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS khach_tu_kenh_sender_moi ON api.khach_tu_kenh (sender_id, tao_luc DESC);
NOTIFY pgrst, 'reload schema';
