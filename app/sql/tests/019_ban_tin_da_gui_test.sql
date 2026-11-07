-- SPDX-License-Identifier: Apache-2.0
-- Bulletin items sent to chat: the service records and refreshes them, end users cannot see them.
BEGIN;

SET LOCAL ROLE app_service;
INSERT INTO api.ban_tin_da_gui (item, target, sent_at) VALUES ('overdue:duyet:tp', 'ch:ban-giam-doc', '2026-11-01T00:30:00Z');
INSERT INTO api.ban_tin_da_gui (item, target, sent_at) VALUES ('overdue:duyet:tp', 'ch:ban-giam-doc', '2026-11-08T00:30:00Z')
  ON CONFLICT (item, target) DO UPDATE SET sent_at = excluded.sent_at;
DO $$ BEGIN
  ASSERT (SELECT sent_at FROM api.ban_tin_da_gui WHERE item = 'overdue:duyet:tp') = '2026-11-08T00:30:00Z', 'sending again moves the date';
  BEGIN INSERT INTO api.ban_tin_da_gui (item, target) VALUES ('x', 'email:a'); ASSERT false, 'target is a channel or a person';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.ban_tin_da_gui; ASSERT false, 'service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
