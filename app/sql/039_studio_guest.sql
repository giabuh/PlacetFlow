-- SPDX-License-Identifier: Apache-2.0
-- A local publication is independent of exported drafts. Reopening always issues a new URL.
ALTER TABLE api.studio_app ADD COLUMN IF NOT EXISTS guest_preset jsonb;
CREATE TABLE IF NOT EXISTS api.studio_guest_page (
  app_id uuid PRIMARY KEY,
  revision integer NOT NULL,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  heading text NOT NULL,
  courses text[] NOT NULL CHECK (cardinality(courses) BETWEEN 1 AND 10),
  FOREIGN KEY (app_id, revision) REFERENCES api.studio_release
);
CREATE TABLE IF NOT EXISTS api.studio_interest (
  app_id uuid NOT NULL,
  revision integer NOT NULL,
  page uuid NOT NULL,
  request uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text,
  phone text,
  course text NOT NULL,
  received timestamptz NOT NULL DEFAULT now(),
  enrollment uuid,
  PRIMARY KEY (app_id, id),
  UNIQUE (page, request),
  FOREIGN KEY (app_id, revision) REFERENCES api.studio_release,
  FOREIGN KEY (app_id, enrollment) REFERENCES api.studio_enrollment
);
CREATE INDEX IF NOT EXISTS studio_interest_pending ON api.studio_interest(app_id, received, id) WHERE phone IS NOT NULL;

CREATE OR REPLACE FUNCTION api.studio_close_page() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM api.studio_guest_page WHERE app_id = NEW.id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS studio_close_page ON api.studio_app;
CREATE TRIGGER studio_close_page AFTER UPDATE OF active ON api.studio_app FOR EACH ROW
  WHEN (OLD.active IS DISTINCT FROM NEW.active) EXECUTE FUNCTION api.studio_close_page();

CREATE OR REPLACE FUNCTION api.studio_guest_publish(p_app uuid, p_revision integer, p_owner text, p_previous uuid,
  p_heading text, p_courses text[]) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE live api.studio_guest_page;
BEGIN
  PERFORM 1 FROM api.studio_app WHERE id=p_app AND active=p_revision AND owner=p_owner AND pending IS NULL FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO live FROM api.studio_guest_page WHERE app_id=p_app;
  IF live.id IS DISTINCT FROM p_previous THEN RETURN NULL; END IF;
  DELETE FROM api.studio_guest_page WHERE app_id=p_app;
  IF p_heading IS NULL THEN RETURN '{"closed":true}'; END IF;
  UPDATE api.studio_app SET guest_preset=jsonb_build_object('heading',p_heading,'courses',p_courses) WHERE id=p_app;
  INSERT INTO api.studio_guest_page(app_id,revision,heading,courses) VALUES(p_app,p_revision,p_heading,p_courses)
    RETURNING * INTO live;
  RETURN jsonb_build_object('id',live.id,'heading',live.heading,'courses',live.courses);
END $$;

CREATE OR REPLACE FUNCTION api.studio_guest_send(p_page uuid, p_request uuid, p_name text, p_phone text, p_course text)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE form api.studio_guest_page;
BEGIN
  SELECT * INTO form FROM api.studio_guest_page WHERE id=p_page;
  IF NOT FOUND THEN RETURN 'closed'; END IF;
  PERFORM 1 FROM api.studio_app WHERE id=form.app_id AND active=form.revision FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM api.studio_guest_page WHERE id=p_page) THEN RETURN 'closed'; END IF;
  IF NOT (p_course=ANY(form.courses)) THEN RETURN 'invalid'; END IF;
  IF EXISTS (SELECT FROM api.studio_interest WHERE page=p_page AND request=p_request) THEN RETURN 'ok'; END IF;
  IF (SELECT count(*) FROM api.studio_interest WHERE app_id=form.app_id AND phone IS NOT NULL) >= 1000 THEN RETURN 'full'; END IF;
  INSERT INTO api.studio_interest(app_id,revision,page,request,name,phone,course)
    VALUES(form.app_id,form.revision,p_page,p_request,p_name,p_phone,p_course);
  RETURN 'ok';
END $$;

-- Staff resolve an inquiry against the current workflow even if it arrived on an earlier page.
CREATE OR REPLACE FUNCTION api.studio_interest_reserve(p_app uuid, p_revision integer, p_interest uuid, p_actor text,
  p_request uuid, p_student uuid, p_new boolean, p_name text, p_phone text, p_fee bigint)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE item api.studio_interest; result jsonb;
BEGIN
  PERFORM 1 FROM api.studio_app WHERE id=p_app AND active=p_revision FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"state":"stale"}'; END IF;
  SELECT * INTO item FROM api.studio_interest WHERE app_id=p_app AND id=p_interest FOR UPDATE;
  IF NOT FOUND OR (item.enrollment IS NULL AND item.phone IS DISTINCT FROM p_phone) THEN RETURN '{"state":"conflict"}'; END IF;
  IF item.enrollment IS NOT NULL AND NOT EXISTS (SELECT FROM api.studio_enrollment WHERE app_id=p_app
      AND id=item.enrollment AND actor=p_actor AND request_id=p_request) THEN RETURN '{"state":"conflict"}'; END IF;
  result := api.studio_reserve(p_app,p_revision,p_actor,p_request,p_student,p_new,p_name,p_phone,p_fee);
  IF result->>'state'='created' THEN
    UPDATE api.studio_interest SET enrollment=(result->>'id')::uuid, phone=NULL, name=NULL WHERE app_id=p_app AND id=p_interest;
  ELSIF result->>'state'='repeat' AND item.enrollment IS DISTINCT FROM (result->>'id')::uuid THEN
    RETURN '{"state":"conflict"}';
  END IF;
  RETURN result || jsonb_build_object('course',item.course);
END $$;

REVOKE ALL ON api.studio_guest_page, api.studio_interest FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, DELETE ON api.studio_guest_page TO app_service;
GRANT SELECT, INSERT, UPDATE ON api.studio_interest TO app_service;
REVOKE ALL ON FUNCTION api.studio_close_page(), api.studio_guest_publish(uuid,integer,text,uuid,text,text[]),
  api.studio_guest_send(uuid,uuid,text,text,text), api.studio_interest_reserve(uuid,integer,uuid,text,uuid,uuid,boolean,text,text,bigint)
  FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_guest_publish(uuid,integer,text,uuid,text,text[]),
  api.studio_guest_send(uuid,uuid,text,text,text), api.studio_interest_reserve(uuid,integer,uuid,text,uuid,uuid,boolean,text,text,bigint)
  TO app_service;

CREATE OR REPLACE FUNCTION api.studio_interest_dismiss(p_app uuid, p_revision integer, p_interest uuid)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM api.studio_app WHERE id=p_app AND active=p_revision FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE api.studio_interest SET phone=NULL,name=NULL WHERE app_id=p_app AND id=p_interest AND phone IS NOT NULL;
  RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION api.studio_interest_dismiss(uuid,integer,uuid) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.studio_interest_dismiss(uuid,integer,uuid) TO app_service;
