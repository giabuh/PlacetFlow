-- SPDX-License-Identifier: Apache-2.0
-- Deletes the draft of an application that was never put into use, for its owner only. One that has a release, or whose first
-- publication is still under way, stays: its cases and its releases need it.
CREATE OR REPLACE FUNCTION api.studio_drop_draft(p_app uuid, p_owner text, p_revision integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM api.studio_app a WHERE a.id = p_app AND a.owner = p_owner AND a.revision = p_revision AND a.active IS NULL AND a.pending IS NULL
    AND NOT EXISTS (SELECT FROM api.studio_release r WHERE r.app_id = a.id);
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION api.studio_drop_draft(uuid,text,integer) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_drop_draft(uuid,text,integer) TO app_service;
NOTIFY pgrst, 'reload schema';
