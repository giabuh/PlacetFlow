-- SPDX-License-Identifier: Apache-2.0
-- Applications made from any workflow share the release store with the enrollment ones.
BEGIN;
INSERT INTO api.vai_tro (ma, ten) VALUES ('zz-a', 'A'), ('zz-b', 'B'), ('zz-c', 'C'), ('zz-d', 'D'), ('zz-e', 'E');
INSERT INTO api.studio_app (id, owner, source, pending) VALUES
  ('00000000-0000-4000-8000-000000000471', 'zz', '{"kind":"app"}', '{"token":"00000000-0000-4000-8000-0000000000a1","by":"Người Một","base":null,"scope":"all","artifact":"x",
    "source":{"kind":"app","graph":{"process":{"name":"Kho","starters":["zz-a"]}}}}'),
  ('00000000-0000-4000-8000-000000000472', 'zz', '{}', '{"token":"00000000-0000-4000-8000-0000000000a2","base":null,"scope":"all","artifact":"y",
    "source":{"graph":{"process":{"name":"Cũ","starters":["zz-a"]}}}}');

SET LOCAL ROLE app_service;
DO $$
DECLARE
  app uuid := '00000000-0000-4000-8000-000000000471'; old uuid := '00000000-0000-4000-8000-000000000472';
  t1 uuid := '00000000-0000-4000-8000-0000000000a1'; t2 uuid := '00000000-0000-4000-8000-0000000000a2';
  key text := 'pfapp-0000000000004000'; keys text[] := ARRAY['pfapp-0000000000004000', 'pfapp-0000000000004001'];
BEGIN
  ASSERT NOT api.studio_switch(app, 'zz', 1, NULL, t1, 1, key || ':1:a', 'd1', '{}'), 'a release names at least one group';
  ASSERT NOT api.studio_switch(app, 'zz', 1, NULL, t1, 1, key || ':1:a', 'd1', NULL), 'missing groups are refused';
  ASSERT NOT api.studio_switch(app, 'zz', 1, NULL, t1, 1, key || ':1:a', 'd1', ARRAY['zz-a', NULL]), 'an empty group is refused';
  ASSERT NOT api.studio_switch(app, 'zz', 1, NULL, t1, 1, key || ':1:a', 'd1', ARRAY['zz-a', 'zz-gone']), 'a removed group is refused';
  ASSERT NOT api.studio_switch(app, 'khac', 1, NULL, t1, 1, key || ':1:a', 'd1', ARRAY['zz-a']), 'only the owner switches';
  ASSERT NOT api.studio_switch(app, 'zz', 2, NULL, t1, 1, key || ':1:a', 'd1', ARRAY['zz-a']), 'a stale draft is refused';
  ASSERT NOT api.studio_switch(app, 'zz', 1, NULL, t2, 1, key || ':1:a', 'd1', ARRAY['zz-a']), 'another attempt is refused';
  ASSERT NOT EXISTS (SELECT FROM api.studio_active(keys)), 'an unfinished release is not active';
  ASSERT NOT EXISTS (SELECT FROM api.studio_in_use(keys)), 'nor in use';
  ASSERT api.studio_switch(app, 'zz', 1, NULL, t1, 1, key || ':1:a', 'd1', ARRAY['zz-a', 'zz-b', 'zz-c', 'zz-d', 'zz-e']), 'five groups are fine';
  ASSERT NOT api.studio_switch(old, 'zz', 1, NULL, t2, 1, 'pfapp-0000000000004001:1:b', 'd2', ARRAY['zz-a']), 'enrollment keeps its number of groups';
  ASSERT NOT api.studio_switch(old, 'zz', 1, NULL, t2, 1, 'pfapp-0000000000004001:1:b', 'd2', ARRAY['zz-a', 'zz-b', 'zz-c', 'zz-d']), 'and no more than that';
  ASSERT api.studio_switch(old, 'zz', 1, NULL, t2, 1, 'pfapp-0000000000004001:1:b', 'd2', ARRAY['zz-a', 'zz-b', 'zz-c']), 'three groups still activate it';
  ASSERT (SELECT array_agg(s.key || ' ' || s.definition || ' ' || s.deployment) FROM api.studio_in_use(keys) s) =
    ARRAY[key || ' ' || key || ':1:a d1', 'pfapp-0000000000004001 pfapp-0000000000004001:1:b d2'], 'a release in use is named whatever its kind';
  ASSERT (SELECT array_agg(s.key) FROM api.studio_active(keys) s) = ARRAY[key], 'the ordinary catalog still leaves enrollment out';

  ASSERT (SELECT array_agg(r.published_by ORDER BY r.definition) FROM api.studio_release r WHERE r.app_id IN (app, old)) = ARRAY['Người Một', NULL],
    'a release names who published it, when the publication says so';
  ASSERT (SELECT bool_and(r.published_at = now()) FROM api.studio_release r WHERE r.app_id IN (app, old)), 'and when';

  UPDATE api.studio_app SET revision = 2, pending = jsonb_build_object('token', t2, 'base', 1, 'scope', 'page', 'artifact', 'z',
    'source', '{"kind":"app","graph":{"process":{"name":"Kho"}}}'::jsonb) WHERE id = app;
  ASSERT api.studio_switch(app, 'zz', 2, 1, t2, 2, key || ':2:c', 'd3', ARRAY['zz-a']), 'one group is fine';
  ASSERT (SELECT array_agg(s.definition) FROM api.studio_active(keys) s) = ARRAY[key || ':2:c'], 'only the active version of an application is listed';
  ASSERT api.studio_switch(app, 'zz', 2, 2, NULL, 1, key || ':1:a', 'd1', ARRAY['zz-a']), 'rollback selects a stored release';
  ASSERT (SELECT s.definition FROM api.studio_active(keys) s) = key || ':1:a', 'new cases follow the rollback';
  ASSERT (SELECT s.definition FROM api.studio_in_use(ARRAY[key]) s) = key || ':1:a', 'and so does who oversees them';
  ASSERT (SELECT s.deployments FROM api.studio_in_use(ARRAY[key]) s) = ARRAY['d1', 'd3'], 'with the deployments of every release';
  ASSERT (SELECT count(*) FROM api.studio_release WHERE app_id = app) = 2, 'no release is rewritten';
  ASSERT (SELECT array_agg(f.id) FROM api.studio_forms(ARRAY['zz-a']) f) = ARRAY[old], 'reception lists enrollment only';
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN
    PERFORM api.studio_active(ARRAY['pfapp-0000000000004000']);
    ASSERT false, 'a signed-in person must not list releases';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM api.studio_in_use(ARRAY['pfapp-0000000000004000']);
    ASSERT false, 'nor who oversees them';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
ROLLBACK;
