-- SPDX-License-Identifier: Apache-2.0
-- A reminder names its tasks, once per person, step and day, and stays service-only (053_reminder.sql).
BEGIN;
SET LOCAL ROLE app_service;
INSERT INTO api.chat_outbox (key, target, message, status, viec, nguoi_nhac)
  VALUES ('nhac:overdue:a:b:zz:2026-12-24', 'dm:zz', 'm', 'skipped', ARRAY['t1', 't2'], 'Ban Giám đốc') ON CONFLICT DO NOTHING;
INSERT INTO api.chat_outbox (key, target, message, status, viec, nguoi_nhac)
  VALUES ('nhac:overdue:a:b:zz:2026-12-24', 'dm:zz', 'm', 'skipped', ARRAY['t3'], 'Lan') ON CONFLICT DO NOTHING;
INSERT INTO api.chat_outbox (key, target, message) VALUES ('zz:other', 'dm:zz', 'm');
DO $$ BEGIN
  ASSERT (SELECT array_agg(viec::text || nguoi_nhac) FROM api.chat_outbox WHERE target = 'dm:zz' AND viec IS NOT NULL) = ARRAY['{t1,t2}Ban Giám đốc'],
    'one reminder a day, and other messages are none';
  ASSERT NOT EXISTS (SELECT FROM api.chat_outbox WHERE key LIKE 'nhac:%:zz:%' AND status = 'pending'), 'nothing waits for a chat that is off';
END $$;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM viec FROM api.chat_outbox; ASSERT false, 'reminders are read through the server only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
