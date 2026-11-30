-- SPDX-License-Identifier: Apache-2.0
-- The chat outbox: the service writes and reads it, a duplicate key is refused, end users cannot see it.
BEGIN;

SET LOCAL ROLE app_service;
INSERT INTO api.chat_outbox (key, target, case_id, message) VALUES ('task:t1:ch:ctsv', 'ch:ctsv', 'p1', 'Việc mới');
DO $$ BEGIN
  ASSERT (SELECT status FROM api.chat_outbox WHERE key = 'task:t1:ch:ctsv') = 'pending', 'a new message waits to be sent';
  BEGIN INSERT INTO api.chat_outbox (key, target, message) VALUES ('task:t1:ch:ctsv', 'ch:ctsv', 'lần hai'); ASSERT false, 'sent once';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN INSERT INTO api.chat_outbox (key, target, message) VALUES ('x', 'email:a', 'm'); ASSERT false, 'target is a channel or a person';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
UPDATE api.chat_outbox SET status = 'sent' WHERE key = 'task:t1:ch:ctsv';
INSERT INTO api.chat_threads (case_id, channel, post_id) VALUES ('p1', 'ctsv', 'post1');

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.chat_outbox; ASSERT false, 'the outbox is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.chat_threads; ASSERT false, 'threads are service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
