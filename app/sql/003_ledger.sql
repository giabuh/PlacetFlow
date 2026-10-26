-- SPDX-License-Identifier: Apache-2.0
-- Append-only, hash-chained ledger of issued student confirmations. Safe to run many times.
-- Writes go only through the SECURITY DEFINER functions below (EXECUTE for app_service only).

CREATE TABLE IF NOT EXISTS api.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  process_instance_id text NOT NULL UNIQUE,
  student_id text NOT NULL REFERENCES api.students,
  doc_type text NOT NULL CHECK (doc_type IN ('vay-von','nvqs','xe-buyt','bo-sung')),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  pdf_sha256 text NOT NULL,
  approved_by text NOT NULL,
  is_exception boolean NOT NULL DEFAULT false,
  exception_note text
);
COMMENT ON TABLE api.documents IS 'Giấy xác nhận đã cấp; chỉ thêm, không sửa, không xóa';

CREATE TABLE IF NOT EXISTS api.document_events (
  seq bigserial PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES api.documents,
  kind text NOT NULL CHECK (kind IN ('cap','thu-hoi')),
  reason text,
  actor text NOT NULL,
  at timestamptz NOT NULL,
  prev_hash text NOT NULL,
  hash text NOT NULL
);
COMMENT ON TABLE api.document_events IS 'Sự kiện cấp/thu hồi, nối chuỗi băm SHA-256';

CREATE OR REPLACE FUNCTION api.forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'append-only: % on api.% is not allowed', TG_OP, TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS append_only ON api.documents;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.documents FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.documents;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.documents FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only ON api.document_events;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.document_events FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.document_events;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.document_events FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();

-- RLS: only app_service reads the tables directly; users read through api.document_list.
ALTER TABLE api.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.documents;
CREATE POLICY service_read ON api.documents FOR SELECT TO app_service USING (true);
ALTER TABLE api.document_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.document_events;
CREATE POLICY service_read ON api.document_events FOR SELECT TO app_service USING (true);

-- 30 days from issue, capped at the semester's last second (Vietnam time).
CREATE OR REPLACE FUNCTION api.document_expiry(issued timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE AS $$
  SELECT least(issued + interval '30 days',
    ((api.semester_bounds((issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)).ends + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh')
$$;

CREATE OR REPLACE FUNCTION api.document_event_hash(prev_hash text, document_id uuid, kind text, reason text, actor text, at timestamptz)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|', prev_hash, document_id, kind, coalesce(reason, ''), actor,
    to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    -- 'cap' also seals the document row, so rewriting api.documents breaks the chain (NULL is skipped for thu-hoi).
    CASE WHEN kind = 'cap' THEN (
      SELECT encode(sha256(convert_to(concat_ws('|', d.process_instance_id, d.student_id, d.doc_type, d.pdf_sha256,
        to_char(d.issued_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        to_char(d.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        d.is_exception, d.approved_by, coalesce(d.exception_note, '')), 'UTF8')), 'hex')
      FROM api.documents d WHERE d.id = document_event_hash.document_id) END), 'UTF8')), 'hex')
$$;

-- vay-von/nvqs: is there an issued, unrevoked document of this type for the student this semester?
CREATE OR REPLACE FUNCTION api.quota_used(student text, type text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT type IN ('vay-von', 'nvqs') AND EXISTS (
    SELECT 1 FROM api.documents d, api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
    WHERE d.student_id = student AND d.doc_type = type
      AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND d.issued_at < (sem.ends + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi'))
$$;

-- Appends one chained event. Internal: only called from the definer functions below.
CREATE OR REPLACE FUNCTION api.append_document_event(doc uuid, ev_kind text, ev_reason text, ev_actor text, ev_at timestamptz)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  prev text;
BEGIN
  -- Serialises writers so seq order equals chain order.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT e.hash INTO prev FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
  prev := coalesce(prev, repeat('0', 64));
  INSERT INTO api.document_events (document_id, kind, reason, actor, at, prev_hash, hash)
  VALUES (doc, ev_kind, ev_reason, ev_actor, ev_at, prev,
          api.document_event_hash(prev, doc, ev_kind, ev_reason, ev_actor, ev_at));
END $$;

CREATE OR REPLACE FUNCTION api.issue_document(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  existing uuid;
  new_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  ts timestamptz;
BEGIN
  -- Lock before the idempotency check so concurrent retries of one process see each other.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT d.id INTO existing FROM api.documents d WHERE d.process_instance_id = p ->> 'process_instance_id';
  IF FOUND THEN
    RETURN existing;
  END IF;
  IF NOT coalesce((p ->> 'is_exception')::boolean, false) AND api.quota_used(p ->> 'student_id', p ->> 'doc_type') THEN
    RAISE EXCEPTION 'quota: sinh viên % đã có giấy % còn hiệu lực trong học kỳ', p ->> 'student_id', p ->> 'doc_type';
  END IF;
  ts := clock_timestamp();
  INSERT INTO api.documents (id, process_instance_id, student_id, doc_type, issued_at, expires_at,
                             pdf_sha256, approved_by, is_exception, exception_note)
  VALUES (new_id, p ->> 'process_instance_id', p ->> 'student_id', p ->> 'doc_type', ts, api.document_expiry(ts),
          p ->> 'pdf_sha256', p ->> 'approved_by', coalesce((p ->> 'is_exception')::boolean, false), p ->> 'exception_note');
  PERFORM api.append_document_event(new_id, 'cap', NULL, p ->> 'approved_by', ts);
  RETURN new_id;
END $$;

CREATE OR REPLACE FUNCTION api.revoke_document(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  doc uuid := (p ->> 'id')::uuid;
BEGIN
  IF coalesce(p ->> 'reason', '') = '' OR coalesce(p ->> 'actor', '') = '' THEN
    RAISE EXCEPTION 'Thiếu lý do hoặc người thu hồi';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  IF NOT EXISTS (SELECT 1 FROM api.documents d WHERE d.id = doc) THEN
    RAISE EXCEPTION 'Không tìm thấy giấy %', doc;
  END IF;
  IF EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = doc AND e.kind = 'thu-hoi') THEN
    RAISE EXCEPTION 'Giấy % đã bị thu hồi', doc;
  END IF;
  PERFORM api.append_document_event(doc, 'thu-hoi', p ->> 'reason', p ->> 'actor', clock_timestamp());
END $$;

-- Public verification: never returns full_name or the full student id.
CREATE OR REPLACE FUNCTION api.verify_document(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  d api.documents;
  names text[];
  revoked timestamptz;
  as_of timestamptz := coalesce((p ->> 'at')::timestamptz, now());
BEGIN
  IF coalesce(p ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai');
  END IF;
  SELECT * INTO d FROM api.documents x WHERE x.id = (p ->> 'id')::uuid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai');
  END IF;
  SELECT e.at INTO revoked FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi';
  SELECT regexp_split_to_array(trim(s.full_name), '\s+') INTO names FROM api.students s WHERE s.student_id = d.student_id;
  RETURN jsonb_build_object(
    'status', CASE WHEN revoked IS NOT NULL THEN 'da-thu-hoi' WHEN as_of > d.expires_at THEN 'het-han' ELSE 'hop-le' END,
    'doc_type', d.doc_type,
    'issued_at', d.issued_at,
    'expires_at', d.expires_at,
    'name_short', concat_ws(' ', names[1], (SELECT string_agg(left(w, 1) || '.', ' ' ORDER BY i)
                                            FROM unnest(names[2:]) WITH ORDINALITY u(w, i))),
    'student_tail', right(d.student_id, 4),
    'revoked_at', revoked,
    'pdf_sha256', d.pdf_sha256);
END $$;

CREATE OR REPLACE FUNCTION api.verify_ledger() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e api.document_events;
  prev text := repeat('0', 64);
  n bigint := 0;
BEGIN
  FOR e IN SELECT * FROM api.document_events ORDER BY seq LOOP
    n := n + 1;
    IF e.prev_hash <> prev OR e.hash <> api.document_event_hash(e.prev_hash, e.document_id, e.kind, e.reason, e.actor, e.at) THEN
      RETURN jsonb_build_object('ok', false, 'events', n, 'first_broken_seq', e.seq);
    END IF;
    prev := e.hash;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'events', n, 'first_broken_seq', NULL);
END $$;

-- Task 2 rules plus quota: vay-von/nvqs at most one unrevoked document per semester.
CREATE OR REPLACE FUNCTION api.check_eligibility(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE
  s api.students;
  reasons text[] := '{}';
BEGIN
  SELECT * INTO s FROM api.students WHERE student_id = p ->> 'initiator';
  IF NOT FOUND THEN
    reasons := array_append(reasons, 'Không tìm thấy sinh viên');
  ELSE
    IF s.status <> 'dang-hoc' THEN
      reasons := array_append(reasons, 'Sinh viên không ở trạng thái đang học');
    END IF;
    IF s.disciplined THEN
      reasons := array_append(reasons, 'Sinh viên đang bị kỷ luật');
    END IF;
  END IF;
  IF api.quota_used(p ->> 'initiator', p ->> 'docType') THEN
    reasons := array_append(reasons, 'Đã dùng hết lượt cấp loại giấy này trong học kỳ');
  END IF;
  RETURN jsonb_build_object('ok', cardinality(reasons) = 0, 'reasons', to_jsonb(reasons));
END $$;

-- Owner-rights view filtered like api.students' policies (student: own rows, ctsv: all), so app_user
-- needs no grant on the tables; that keeps event hashes, actors and exception notes away from users.
DROP VIEW IF EXISTS api.document_list;
CREATE VIEW api.document_list WITH (security_barrier = true) AS
SELECT d.id, d.student_id, s.full_name, d.doc_type, d.issued_at, d.expires_at,
       CASE WHEN r.at IS NOT NULL THEN 'da-thu-hoi' WHEN now() > d.expires_at THEN 'het-han' ELSE 'hop-le' END AS status,
       (r.at IS NULL AND now() <= d.expires_at AND (s.status <> 'dang-hoc' OR s.disciplined)) AS student_changed
FROM api.documents d
JOIN api.students s USING (student_id)
LEFT JOIN api.document_events r ON r.document_id = d.id AND r.kind = 'thu-hoi'
WHERE d.student_id = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username'
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? 'ctsv';
COMMENT ON VIEW api.document_list IS 'Giấy xác nhận sinh viên đã cấp; sinh viên chỉ thấy giấy của mình, CTSV thấy tất cả';

-- Default privileges give app_user CRUD on new api tables: app_user only reads the view.
REVOKE ALL ON api.documents, api.document_events, api.document_list FROM app_user;
REVOKE ALL ON SEQUENCE api.document_events_seq_seq FROM app_user;
GRANT SELECT ON api.document_list TO app_user;
GRANT SELECT ON api.documents, api.document_events TO app_service;

REVOKE EXECUTE ON FUNCTION api.forbid_change(), api.document_expiry(timestamptz), api.quota_used(text, text),
  api.document_event_hash(text, uuid, text, text, text, timestamptz),
  api.append_document_event(uuid, text, text, text, timestamptz),
  api.issue_document(jsonb), api.revoke_document(jsonb), api.verify_document(jsonb), api.verify_ledger(),
  api.check_eligibility(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.document_expiry(timestamptz), api.quota_used(text, text), api.issue_document(jsonb), api.revoke_document(jsonb),
  api.verify_document(jsonb), api.verify_ledger(), api.check_eligibility(jsonb) TO app_service;

-- Demo: 2280600003 already holds a vay-von letter this semester (quota used). Only if none live yet;
-- the per-semester process id makes issue_document return the existing one on reruns.
DO $$
BEGIN
  IF NOT api.quota_used('2280600003', 'vay-von') THEN
    PERFORM api.issue_document(jsonb_build_object(
      'process_instance_id', 'seed-vay-von-2280600003-' ||
        (SELECT starts FROM api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)),
      'student_id', '2280600003', 'doc_type', 'vay-von',
      'pdf_sha256', encode(sha256(convert_to('seed', 'UTF8')), 'hex'),
      'approved_by', 'canbo.ctsv', 'is_exception', false));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
