-- SPDX-License-Identifier: Apache-2.0
-- Only a draft that was never put into use can be deleted, by its owner, as it was last read (051_studio_drop_draft.sql).
BEGIN;
INSERT INTO api.studio_app (id, owner, source, revision, active, pending) VALUES
  ('00000000-0000-4000-8000-000000000511', 'zz', '{}', 2, NULL, NULL),
  ('00000000-0000-4000-8000-000000000512', 'zz', '{}', 1, 1, NULL),
  ('00000000-0000-4000-8000-000000000513', 'zz', '{}', 1, NULL, '{"token":"x"}'),
  ('00000000-0000-4000-8000-000000000514', 'zz', '{}', 1, NULL, NULL);
INSERT INTO api.studio_release (app_id, revision, source, definition, deployment, artifact, compiler)
  VALUES ('00000000-0000-4000-8000-000000000514', 1, '{}', 'zz:1:drop', 'd', 'x', '1');

SET LOCAL ROLE app_service;
DO $$
DECLARE draft uuid := '00000000-0000-4000-8000-000000000511';
BEGIN
  ASSERT NOT api.studio_drop_draft(draft, 'khac', 2), 'only the owner deletes';
  ASSERT NOT api.studio_drop_draft(draft, 'zz', 1), 'a draft that changed since it was read stays';
  ASSERT NOT api.studio_drop_draft('00000000-0000-4000-8000-000000000512', 'zz', 1), 'one in use stays';
  ASSERT NOT api.studio_drop_draft('00000000-0000-4000-8000-000000000513', 'zz', 1), 'one on its way into use stays';
  ASSERT NOT api.studio_drop_draft('00000000-0000-4000-8000-000000000514', 'zz', 1), 'one that has a release stays';
  ASSERT api.studio_drop_draft(draft, 'zz', 2), 'a draft never used goes';
  ASSERT NOT api.studio_drop_draft(draft, 'zz', 2), 'and is gone';
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.studio_app WHERE id::text LIKE '00000000-0000-4000-8000-00000000051_') = 3, 'nothing else went with it';
END $$;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN
    PERFORM api.studio_drop_draft('00000000-0000-4000-8000-000000000512', 'zz', 1);
    ASSERT false, 'a signed-in person must not call it';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
ROLLBACK;
