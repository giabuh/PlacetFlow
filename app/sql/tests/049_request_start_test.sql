-- SPDX-License-Identifier: Apache-2.0
-- One reservation per person and submission (049_request_start.sql). Two sessions at once: proof/request-start.sh.
BEGIN;
SET LOCAL ROLE app_service;
DO $$
DECLARE
  r uuid := '00000000-0000-4000-8000-000000000491'; r2 uuid := '00000000-0000-4000-8000-000000000492'; a jsonb; b jsonb; id uuid;
BEGIN
  a := api.request_reserve('zz-lan', r, 'zz-flow');
  id := (a ->> 'id')::uuid;
  ASSERT a ->> 'state' = 'reserved', 'the first press starts the case';
  b := api.request_reserve('zz-lan', r, 'zz-flow');
  ASSERT b ->> 'state' = 'repeat' AND (b ->> 'id')::uuid = id AND b ->> 'run' IS NULL, 'the second finds it, not confirmed yet';
  ASSERT api.request_reserve('zz-mai', r, 'zz-flow') ->> 'state' = 'reserved', 'the same id of another person is another submission';
  ASSERT api.request_reserve('zz-lan', r, 'zz-other') ->> 'state' = 'conflict', 'one submission is for one process';
  ASSERT NOT api.request_retry(id), 'a start just made may still arrive';

  ASSERT api.request_attach(id, 'zz-p1', 'Một') ->> 'owner' = 'zz-lan', 'the case is written with the list line of its sender';
  ASSERT api.request_attach(id, 'zz-p1', 'Hai') ->> 'title' = 'Một', 'twice is once';
  ASSERT (SELECT count(*) FROM api.requests WHERE process_instance_id = 'zz-p1') = 1, 'with one line';
  ASSERT api.request_attach(id, 'zz-p2', 'Ba') IS NULL, 'a submission holds one case';
  ASSERT api.request_reserve('zz-lan', r, 'zz-flow') ->> 'run' = 'zz-p1', 'a later press is told which';
  ASSERT NOT api.request_release(id) AND NOT api.request_retry(id), 'a started submission is neither freed nor started again';

  id := (api.request_reserve('zz-lan', r2, 'zz-flow') ->> 'id')::uuid;
  ASSERT api.request_release(id), 'a refused start frees the submission';
  ASSERT api.request_reserve('zz-lan', r2, 'zz-flow') ->> 'state' = 'reserved', 'which may be sent again';
END $$;
RESET ROLE;
UPDATE api.request_start SET attempted_at = now() - interval '11 minutes' WHERE request = '00000000-0000-4000-8000-000000000492';
SET LOCAL ROLE app_service;
DO $$
DECLARE id uuid := (SELECT s.id FROM api.request_start s WHERE s.request = '00000000-0000-4000-8000-000000000492');
BEGIN
  ASSERT api.request_retry(id), 'an attempt nobody knows after ten minutes is taken over';
  ASSERT NOT api.request_retry(id), 'by one caller';
END $$;
RESET ROLE;
UPDATE api.request_start SET created_at = now() - interval '31 days' WHERE person = 'zz-lan';
SET LOCAL ROLE app_service;
DO $$ BEGIN
  PERFORM api.request_reserve('zz-new', '00000000-0000-4000-8000-000000000493', 'zz-flow');
  ASSERT NOT EXISTS (SELECT FROM api.request_start WHERE person = 'zz-lan'), 'old reservations go when a new one is made';
  ASSERT EXISTS (SELECT FROM api.request_start WHERE person = 'zz-mai'), 'recent ones stay';
  ASSERT EXISTS (SELECT FROM api.requests WHERE process_instance_id = 'zz-p1'), 'and no case line goes with them';
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.request_reserve('zz-lan', gen_random_uuid(), 'zz-flow'); ASSERT false, 'a signed-in person reserves nothing';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.request_start; ASSERT false, 'nor reads reservations';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
