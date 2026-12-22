-- SPDX-License-Identifier: Apache-2.0
ALTER TABLE api.studio_app ADD COLUMN IF NOT EXISTS pending jsonb;
ALTER TABLE api.studio_release ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'all'
  CHECK (scope IN ('all','page','mobile'));

-- A draft can include edits outside the selected release. Disable the old whole-draft switch.
REVOKE EXECUTE ON FUNCTION api.studio_activate(uuid,text,integer,text,text,text) FROM app_service;

-- A token finishes a prepared publication. Without a token we may only select a
-- previously frozen release. Every writer checks the same draft and active base.
CREATE OR REPLACE FUNCTION api.studio_switch(p_app uuid, p_owner text, p_revision integer,
  p_base integer, p_token uuid, p_target integer, p_definition text, p_deployment text, p_groups text[])
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE a api.studio_app;
BEGIN
  SELECT * INTO a FROM api.studio_app WHERE id = p_app AND owner = p_owner FOR UPDATE;
  IF NOT FOUND OR a.revision IS DISTINCT FROM p_revision OR a.active IS DISTINCT FROM p_base
     OR p_target IS NULL OR p_target IS NOT DISTINCT FROM a.active
     OR cardinality(p_groups) IS DISTINCT FROM 3 OR EXISTS (
       SELECT FROM unnest(p_groups) g WHERE NOT EXISTS (SELECT FROM api.vai_tro WHERE ma = g)
     ) THEN RETURN false; END IF;
  IF p_token IS NULL THEN
    IF a.pending IS NOT NULL OR NOT EXISTS (
      SELECT FROM api.studio_release WHERE app_id = a.id AND revision = p_target
        AND definition = p_definition AND deployment = p_deployment
    ) THEN RETURN false; END IF;
    -- Bump even without editing source, so a round trip cannot revive stale reviews.
    UPDATE api.studio_app SET active = p_target, revision = revision + 1 WHERE id = a.id;
  ELSE
    IF p_target <> a.revision OR a.pending->>'token' IS DISTINCT FROM p_token::text
       OR (a.pending->>'base')::integer IS DISTINCT FROM a.active THEN RETURN false; END IF;
    INSERT INTO api.studio_release(app_id, revision, source, definition, deployment, artifact, compiler, scope)
      VALUES (a.id, a.revision, a.pending->'source', p_definition, p_deployment,
        a.pending->>'artifact', 'canvas/1', a.pending->>'scope');
    UPDATE api.studio_app SET active = p_target, pending = NULL WHERE id = a.id;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION api.studio_switch(uuid,text,integer,integer,uuid,integer,text,text,text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_switch(uuid,text,integer,integer,uuid,integer,text,text,text[]) TO app_service;
