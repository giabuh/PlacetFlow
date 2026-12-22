-- SPDX-License-Identifier: Apache-2.0
-- A share belongs to one live page. The existing release switch deletes that page.
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'public'
  CHECK (mode IN ('public','link','password','otp','customer'));
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS expires timestamptz;
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS recipient text;
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS verifier text;
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS used_at timestamptz;
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS failures integer NOT NULL DEFAULT 0;
ALTER TABLE api.studio_guest_page ADD COLUMN IF NOT EXISTS locked_until timestamptz;
ALTER TABLE api.studio_interest ADD COLUMN IF NOT EXISTS customer text;
ALTER TABLE api.studio_interest ADD COLUMN IF NOT EXISTS public_heading text;
CREATE INDEX IF NOT EXISTS studio_interest_customer ON api.studio_interest(customer,received DESC) WHERE customer IS NOT NULL;
CREATE TABLE IF NOT EXISTS api.studio_guest_session (
  page uuid NOT NULL REFERENCES api.studio_guest_page(id) ON DELETE CASCADE,
  digest text NOT NULL,
  expires timestamptz NOT NULL,
  PRIMARY KEY (page, digest)
);
REVOKE ALL ON api.studio_guest_session FROM PUBLIC, anon, app_user;
GRANT SELECT, INSERT, DELETE ON api.studio_guest_session TO app_service;
GRANT UPDATE ON api.studio_guest_page TO app_service;

CREATE OR REPLACE FUNCTION api.studio_share(p_app uuid, p_revision integer, p_owner text, p_previous uuid,
  p_heading text, p_courses text[], p_mode text, p_minutes integer, p_recipient text, p_verifier text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE result jsonb; deadline timestamptz;
BEGIN
  IF p_heading IS NOT NULL AND (
    p_mode NOT IN ('public','link','password','otp','customer') OR p_mode IS NULL OR
    (p_mode <> 'public' AND p_minutes IS NULL) OR p_minutes NOT BETWEEN 1 AND 43200 OR
    (p_mode='otp' AND p_minutes > 10) OR
    (p_mode='customer') <> (p_recipient IS NOT NULL) OR
    (p_mode IN ('link','password','otp')) <> (p_verifier IS NOT NULL)
  ) THEN RETURN NULL; END IF;
  result := api.studio_guest_publish(p_app,p_revision,p_owner,p_previous,p_heading,p_courses);
  IF result IS NULL OR p_heading IS NULL THEN RETURN result; END IF;
  deadline := clock_timestamp() + p_minutes * interval '1 minute';
  UPDATE api.studio_guest_page SET mode=p_mode, expires=deadline, recipient=p_recipient, verifier=p_verifier
    WHERE id=(result->>'id')::uuid;
  RETURN result || jsonb_build_object('mode',p_mode,'expires',deadline,'recipient',p_recipient,'used',NULL);
END $$;

-- Only the service compares secrets. Serialize guesses, one-time use and grant creation.
CREATE OR REPLACE FUNCTION api.studio_unlock(p_page uuid, p_valid boolean, p_digest text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE f api.studio_guest_page; t timestamptz;
BEGIN
  SELECT * INTO f FROM api.studio_guest_page WHERE id=p_page FOR UPDATE;
  t := clock_timestamp();
  IF NOT FOUND OR f.mode NOT IN ('password','otp','link') OR f.expires IS NULL OR f.expires<=t
     OR f.used_at IS NOT NULL THEN RETURN NULL; END IF;
  IF f.locked_until > t THEN RETURN '{"status":"wait"}'; END IF;
  IF p_valid IS NOT TRUE THEN
    UPDATE api.studio_guest_page SET
      locked_until=CASE WHEN failures>=4 THEN t + interval '5 minutes' END,
      failures=CASE WHEN failures>=4 THEN 0 ELSE failures+1 END WHERE id=p_page;
    RETURN '{"status":"invalid"}';
  END IF;
  UPDATE api.studio_guest_page SET used_at=CASE WHEN mode='otp' THEN t END,failures=0,locked_until=NULL WHERE id=p_page;
  DELETE FROM api.studio_guest_session WHERE page=p_page AND expires<=t;
  INSERT INTO api.studio_guest_session VALUES(p_page,p_digest,least(f.expires,t + interval '15 minutes'));
  RETURN jsonb_build_object('heading',f.heading,'courses',f.courses);
END $$;

-- Browser-supplied data cannot select the customer identity.
CREATE OR REPLACE FUNCTION api.studio_access(p_page uuid, p_customer text, p_digest text)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE f api.studio_guest_page;
BEGIN
  SELECT * INTO f FROM api.studio_guest_page WHERE id=p_page;
  IF NOT FOUND OR f.expires <= clock_timestamp() THEN RETURN NULL; END IF;
  IF f.mode='public' OR (f.mode='customer' AND f.recipient=p_customer) OR
     (f.mode IN ('link','password','otp') AND EXISTS (SELECT FROM api.studio_guest_session
       WHERE page=p_page AND digest=p_digest AND expires>clock_timestamp())) THEN
    RETURN jsonb_build_object('heading',f.heading,'courses',f.courses);
  END IF;
  IF f.used_at IS NOT NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('mode',f.mode);
END $$;

CREATE OR REPLACE FUNCTION api.studio_submit(p_page uuid, p_request uuid, p_name text, p_phone text, p_course text,
  p_customer text,p_digest text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE f api.studio_guest_page; access_result jsonb;
BEGIN
  SELECT * INTO f FROM api.studio_guest_page WHERE id=p_page;
  IF NOT FOUND THEN RETURN 'closed'; END IF;
  PERFORM 1 FROM api.studio_app WHERE id=f.app_id AND active=f.revision FOR UPDATE;
  IF NOT FOUND THEN RETURN 'closed'; END IF;
  access_result := api.studio_access(p_page,p_customer,p_digest);
  IF access_result IS NULL THEN RETURN 'closed'; END IF;
  IF access_result ? 'mode' THEN RETURN 'denied'; END IF;
  IF NOT (p_course=ANY(f.courses)) THEN RETURN 'invalid'; END IF;
  IF EXISTS (SELECT FROM api.studio_interest WHERE page=p_page AND request=p_request) THEN RETURN 'ok'; END IF;
  IF f.mode='otp' AND EXISTS (SELECT FROM api.studio_interest WHERE page=p_page) THEN RETURN 'closed'; END IF;
  IF (SELECT count(*) FROM api.studio_interest WHERE app_id=f.app_id AND phone IS NOT NULL) >= 1000 THEN RETURN 'full'; END IF;
  INSERT INTO api.studio_interest(app_id,revision,page,request,name,phone,course,public_heading,customer)
    VALUES(f.app_id,f.revision,p_page,p_request,p_name,p_phone,p_course,f.heading,CASE WHEN f.mode='customer' THEN p_customer END);
  RETURN 'ok';
END $$;

-- Disable the previous entry point even after replaying all migrations.
REVOKE EXECUTE ON FUNCTION api.studio_guest_send(uuid,uuid,text,text,text) FROM app_service;
REVOKE ALL ON FUNCTION api.studio_share(uuid,integer,text,uuid,text,text[],text,integer,text,text),
 api.studio_unlock(uuid,boolean,text),api.studio_access(uuid,text,text),
 api.studio_submit(uuid,uuid,text,text,text,text,text) FROM PUBLIC,anon,app_user;
GRANT EXECUTE ON FUNCTION api.studio_share(uuid,integer,text,uuid,text,text[],text,integer,text,text),
 api.studio_unlock(uuid,boolean,text),api.studio_access(uuid,text,text),
 api.studio_submit(uuid,uuid,text,text,text,text,text) TO app_service;
