-- SPDX-License-Identifier: Apache-2.0
-- Webhook events: the service queues each event once and reads the status line; end users see neither.
BEGIN;

SET LOCAL ROLE app_service;
INSERT INTO api.webhook_outbox (key, event, body) VALUES ('ho-so.ket-thuc:p1', 'ho-so.ket-thuc', '{}');
INSERT INTO api.webhook_outbox (key, event, body) VALUES ('ho-so.ket-thuc:p1', 'ho-so.ket-thuc', '{"x":1}') ON CONFLICT DO NOTHING;
INSERT INTO api.webhook_outbox (key, event, body, status) VALUES ('ho-so.can-duyet:t1', 'ho-so.can-duyet', '{}', 'failed');
UPDATE api.webhook_outbox SET status = 'sent', sent_at = '2026-11-08T03:00:00Z' WHERE key = 'ho-so.ket-thuc:p1';
INSERT INTO api.webhook_outbox (key, event, body) VALUES ('ho-so.can-bo-sung:t2', 'ho-so.can-bo-sung', '{}');
DO $$ BEGIN
  ASSERT (SELECT body FROM api.webhook_outbox WHERE key = 'ho-so.ket-thuc:p1') = '{}', 'an event is queued once';
  ASSERT (SELECT (cho, loi, gui_cuoi) = (1::bigint, 1::bigint, '2026-11-08T03:00:00Z'::timestamptz) FROM api.webhook_trang_thai), 'status counts';
  BEGIN INSERT INTO api.webhook_outbox (key, event, body) VALUES ('x', 'Không hợp lệ', '{}'); ASSERT false, 'event is <group>.<name>';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.webhook_outbox; ASSERT false, 'outbox is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.webhook_trang_thai; ASSERT false, 'status is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
