-- SPDX-License-Identifier: Apache-2.0
-- The service checks identity and application membership before any lookup.
CREATE TABLE IF NOT EXISTS api.studio_app (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner text NOT NULL,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  source jsonb NOT NULL,
  active integer
);
CREATE INDEX IF NOT EXISTS studio_owner ON api.studio_app(owner);

CREATE TABLE IF NOT EXISTS api.studio_release (
  app_id uuid NOT NULL REFERENCES api.studio_app,
  revision integer NOT NULL,
  source jsonb NOT NULL,
  definition text UNIQUE NOT NULL,
  deployment text NOT NULL,
  artifact text NOT NULL,
  compiler text NOT NULL,
  PRIMARY KEY (app_id, revision)
);

CREATE TABLE IF NOT EXISTS api.studio_student (
  app_id uuid NOT NULL REFERENCES api.studio_app,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text NOT NULL,
  PRIMARY KEY (app_id, id)
);
CREATE INDEX IF NOT EXISTS studio_phone ON api.studio_student(app_id, phone);

CREATE TABLE IF NOT EXISTS api.studio_enrollment (
  app_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  actor text NOT NULL,
  revision integer NOT NULL,
  student uuid NOT NULL,
  fee bigint NOT NULL CHECK (fee >= 0),
  run text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (app_id, id),
  UNIQUE (app_id, actor, request_id),
  FOREIGN KEY (app_id, student) REFERENCES api.studio_student(app_id, id),
  FOREIGN KEY (app_id, revision) REFERENCES api.studio_release(app_id, revision)
);

-- Freeze the same draft that was compiled. A racing save or activation cannot replace it.
CREATE OR REPLACE FUNCTION api.studio_activate(p_app uuid, p_owner text, p_revision integer,
  p_definition text, p_deployment text, p_artifact text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  UPDATE api.studio_app SET active = revision
    WHERE id = p_app AND owner = p_owner AND revision = p_revision AND active IS DISTINCT FROM revision;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO api.studio_release(app_id, revision, source, definition, deployment, artifact, compiler)
    SELECT id, revision, source, p_definition, p_deployment, p_artifact, 'canvas/1' FROM api.studio_app WHERE id = p_app;
  RETURN true;
END $$;

-- Only the caller that creates a reservation may start Flowable. An uncertain start
-- stays pending for reconciliation, never automatically starts a second instance.
CREATE OR REPLACE FUNCTION api.studio_reserve(p_app uuid, p_revision integer, p_actor text,
  p_request uuid, p_student uuid, p_new boolean, p_name text, p_phone text, p_fee bigint)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE old api.studio_enrollment; sid uuid; eid uuid;
BEGIN
  PERFORM 1 FROM api.studio_app WHERE id = p_app AND active = p_revision FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"state":"stale"}'; END IF;
  SELECT * INTO old FROM api.studio_enrollment WHERE app_id = p_app AND actor = p_actor AND request_id = p_request;
  IF FOUND THEN
    IF old.fee <> p_fee OR old.revision <> p_revision OR (p_student IS NOT NULL AND old.student <> p_student)
       OR NOT EXISTS (SELECT 1 FROM api.studio_student WHERE app_id = p_app AND id = old.student AND name = p_name AND phone = p_phone)
    THEN RETURN '{"state":"conflict"}'; END IF;
    RETURN jsonb_build_object('state','repeat','id',old.id,'student',old.student,'run',old.run);
  END IF;
  IF p_student IS NOT NULL THEN
    SELECT id INTO sid FROM api.studio_student WHERE app_id = p_app AND id = p_student AND phone = p_phone AND name = p_name;
    IF NOT FOUND THEN RETURN '{"state":"mismatch"}'; END IF;
  ELSE
    IF NOT p_new AND EXISTS (SELECT 1 FROM api.studio_student WHERE app_id = p_app AND phone = p_phone)
      THEN RETURN '{"state":"choose"}'; END IF;
    INSERT INTO api.studio_student(app_id,name,phone) VALUES (p_app,p_name,p_phone) RETURNING id INTO sid;
  END IF;
  INSERT INTO api.studio_enrollment(app_id,request_id,actor,revision,student,fee)
    VALUES (p_app,p_request,p_actor,p_revision,sid,p_fee) RETURNING id INTO eid;
  RETURN jsonb_build_object('state','created','id',eid,'student',sid);
END $$;

REVOKE ALL ON api.studio_app, api.studio_release, api.studio_student, api.studio_enrollment FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.studio_app TO app_service;
GRANT SELECT, INSERT ON api.studio_release, api.studio_student, api.studio_enrollment TO app_service;
GRANT UPDATE(run) ON api.studio_enrollment TO app_service;
REVOKE ALL ON FUNCTION api.studio_activate(uuid,text,integer,text,text,text), api.studio_reserve(uuid,integer,text,uuid,uuid,boolean,text,text,bigint) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_activate(uuid,text,integer,text,text,text), api.studio_reserve(uuid,integer,text,uuid,uuid,boolean,text,text,bigint) TO app_service;

CREATE OR REPLACE FUNCTION api.studio_available(p_roles text[])
RETURNS TABLE(id uuid, revision integer, name text) LANGUAGE sql STABLE AS $$
  SELECT a.id, a.active, r.source #>> '{graph,process,name}'
    FROM api.studio_app a JOIN api.studio_release r ON r.app_id = a.id AND r.revision = a.active
   WHERE (r.source #> '{graph,process,starters}') ?| p_roles
   ORDER BY 3, 1
$$;
REVOKE ALL ON FUNCTION api.studio_available(text[]) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_available(text[]) TO app_service;
