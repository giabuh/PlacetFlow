-- SPDX-License-Identifier: Apache-2.0
-- Migration 038: Multi-photo real album attachments & Video AI Director metadata (Auto-Zoom cues).
ALTER TABLE api.bai_truyen_thong
  ADD COLUMN IF NOT EXISTS media_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS video_meta  jsonb DEFAULT NULL;

NOTIFY pgrst, 'reload schema';
