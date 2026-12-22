-- SPDX-License-Identifier: Apache-2.0
-- One read of the active release. Only the three intake captions cross the service boundary.
CREATE OR REPLACE FUNCTION api.studio_forms(p_roles text[])
RETURNS TABLE(id uuid, revision integer, name text, labels jsonb) LANGUAGE sql STABLE AS $$
  SELECT a.id, a.revision, a.name, (
    SELECT jsonb_object_agg(f->>'id', f->>'name')
      FROM jsonb_array_elements(r.source #> '{graph,nodes}') n
      CROSS JOIN LATERAL jsonb_array_elements(n #> '{props,fields}') f
     WHERE n->>'id' = 'start' AND f->>'id' IN ('title','phone','fee')
  )
  FROM api.studio_available(p_roles) a
  JOIN api.studio_release r ON r.app_id = a.id AND r.revision = a.revision
  ORDER BY 3, 1
$$;
REVOKE ALL ON FUNCTION api.studio_forms(text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_forms(text[]) TO app_service;
