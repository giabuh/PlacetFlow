-- SPDX-License-Identifier: Apache-2.0
-- Releases of applications made from any workflow (source.kind = 'app') beside the enrollment ones, which have no kind.

-- When a release was published, and the name of who did it as it was then. Null for a release from before these columns: the default
-- comes after the column, so it fills new rows only.
ALTER TABLE api.studio_release ADD COLUMN IF NOT EXISTS published_at timestamptz, ADD COLUMN IF NOT EXISTS published_by text;
ALTER TABLE api.studio_release ALTER COLUMN published_at SET DEFAULT now();

-- An application names as many groups as its workflow uses, at least one. An enrollment release keeps its exact number.
CREATE OR REPLACE FUNCTION api.studio_switch(p_app uuid, p_owner text, p_revision integer,
  p_base integer, p_token uuid, p_target integer, p_definition text, p_deployment text, p_groups text[])
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE a api.studio_app; candidate jsonb;
BEGIN
  SELECT * INTO a FROM api.studio_app WHERE id = p_app AND owner = p_owner FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  candidate := CASE WHEN p_token IS NULL THEN
    (SELECT source FROM api.studio_release WHERE app_id = a.id AND revision = p_target)
    ELSE a.pending->'source' END;
  IF a.revision IS DISTINCT FROM p_revision OR a.active IS DISTINCT FROM p_base
     OR p_target IS NULL OR p_target IS NOT DISTINCT FROM a.active
     OR (CASE WHEN candidate->>'kind' = 'app' THEN cardinality(p_groups) >= 1
       ELSE cardinality(p_groups) = CASE WHEN candidate ? 'reviewers' THEN 6 WHEN candidate ? 'payment' THEN 4 ELSE 3 END
     END) IS NOT TRUE OR EXISTS (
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
    INSERT INTO api.studio_release(app_id, revision, source, definition, deployment, artifact, compiler, scope, published_by)
      VALUES (a.id, a.revision, a.pending->'source', p_definition, p_deployment,
        a.pending->>'artifact', 'canvas/1', a.pending->>'scope', a.pending->>'by');
    UPDATE api.studio_app SET active = p_target, pending = NULL WHERE id = a.id;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION api.studio_switch(uuid,text,integer,integer,uuid,integer,text,text,text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_switch(uuid,text,integer,integer,uuid,integer,text,text,text[]) TO app_service;

-- Reception lists enrollment only. Other applications start from the ordinary catalog.
CREATE OR REPLACE FUNCTION api.studio_available(p_roles text[])
RETURNS TABLE(id uuid, revision integer, name text) LANGUAGE sql STABLE AS $$
  SELECT a.id, a.active, r.source #>> '{graph,process,name}'
    FROM api.studio_app a JOIN api.studio_release r ON r.app_id = a.id AND r.revision = a.active
   WHERE (r.source #> '{graph,process,starters}') ?| p_roles AND NOT r.source ? 'kind'
   ORDER BY 3, 1
$$;
REVOKE ALL ON FUNCTION api.studio_available(text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_available(text[]) TO app_service;

-- The definition new cases start on. The engine's latest version of a key may be an unfinished or a rolled-back release.
CREATE OR REPLACE FUNCTION api.studio_active(p_keys text[])
RETURNS TABLE(app uuid, revision integer, key text, definition text) LANGUAGE sql STABLE AS $$
  SELECT a.id, a.active, split_part(r.definition, ':', 1), r.definition
    FROM api.studio_app a JOIN api.studio_release r ON r.app_id = a.id AND r.revision = a.active
   WHERE r.source->>'kind' = 'app' AND split_part(r.definition, ':', 1) = ANY(p_keys)
   ORDER BY 3
$$;
REVOKE ALL ON FUNCTION api.studio_active(text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_active(text[]) TO app_service;

-- The release in use of an application of any kind, for deciding who oversees its cases. deployment also names the processes it calls,
-- deployments those of every release it ever had.
-- Its columns have changed before, and a function cannot be replaced with others.
DROP FUNCTION IF EXISTS api.studio_in_use(text[]);
CREATE FUNCTION api.studio_in_use(p_keys text[])
RETURNS TABLE(app uuid, revision integer, key text, definition text, deployment text, deployments text[]) LANGUAGE sql STABLE AS $$
  SELECT a.id, a.active, split_part(r.definition, ':', 1), r.definition, r.deployment,
      (SELECT array_agg(x.deployment ORDER BY x.revision) FROM api.studio_release x WHERE x.app_id = a.id)
    FROM api.studio_app a JOIN api.studio_release r ON r.app_id = a.id AND r.revision = a.active
   WHERE split_part(r.definition, ':', 1) = ANY(p_keys)
   ORDER BY 3
$$;
REVOKE ALL ON FUNCTION api.studio_in_use(text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_in_use(text[]) TO app_service;

NOTIFY pgrst, 'reload schema';
