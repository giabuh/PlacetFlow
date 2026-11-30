-- SPDX-License-Identifier: Apache-2.0
-- Decision black box (spec 3): a sealed record of what the reviewer saw when deciding, chained into the document ledger
-- (003) as a 'quyet-dinh' line, plus the organization as of a date. Old lines hash and verify exactly as before:
-- api.document_event_hash is untouched (concat_ws skips the NULL document id). Safe to run many times.

-- The ledger takes a third kind, and only that kind has no document. DDL only: the append-only triggers fire on DML.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'api.document_events'::regclass AND conname = 'document_events_kind_check'
                 AND pg_get_constraintdef(oid) LIKE '%quyet-dinh%') THEN
    ALTER TABLE api.document_events DROP CONSTRAINT IF EXISTS document_events_kind_check;
    ALTER TABLE api.document_events ADD CONSTRAINT document_events_kind_check CHECK (kind IN ('cap', 'thu-hoi', 'quyet-dinh'));
  END IF;
  ALTER TABLE api.document_events ALTER COLUMN document_id DROP NOT NULL;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'api.document_events'::regclass AND conname = 'document_events_document_check') THEN
    ALTER TABLE api.document_events ADD CONSTRAINT document_events_document_check CHECK ((kind = 'quyet-dinh') = (document_id IS NULL));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS api.hop_den (
  seq bigint PRIMARY KEY REFERENCES api.document_events (seq),
  process_instance_id text NOT NULL,
  task_id text NOT NULL,
  quy_trinh text NOT NULL,
  quyet_dinh text NOT NULL CHECK (quyet_dinh IN ('duyet', 'tu-choi', 'bo-sung')),
  nguoi text NOT NULL,
  at timestamptz NOT NULL,
  noi_dung jsonb NOT NULL,
  bam text NOT NULL
);
COMMENT ON TABLE api.hop_den IS 'Hộp đen quyết định: những gì người duyệt thấy lúc quyết định, băm vào sổ cái; chỉ thêm, không sửa, không xóa';
CREATE INDEX IF NOT EXISTS hop_den_pid ON api.hop_den (process_instance_id);
CREATE UNIQUE INDEX IF NOT EXISTS hop_den_task_id ON api.hop_den (task_id);

DROP TRIGGER IF EXISTS append_only ON api.hop_den;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.hop_den FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.hop_den;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.hop_den FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();

ALTER TABLE api.hop_den ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.hop_den;
CREATE POLICY service_read ON api.hop_den FOR SELECT TO app_service USING (true);
REVOKE ALL ON api.hop_den FROM PUBLIC, app_user;
GRANT SELECT ON api.hop_den TO app_service;

-- Seals one decision: the body's hash goes into the ledger line's reason, the line's hash covers the reason, so the body
-- cannot change without breaking the chain. The hash is of the stored jsonb text, so it equals noi_dung::text after insert.
-- Idempotent by task_id under the ledger lock: retrying a committed seal (e.g. caller missed the response) returns the
-- original record without duplicating the row or ledger line; a conflicting payload for the same task_id raises 23505.
CREATE OR REPLACE FUNCTION api.ghi_hop_den(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  k text;
  body jsonb := p -> 'noi_dung';
  b text;
  existing record;
  line api.document_events;
BEGIN
  FOREACH k IN ARRAY ARRAY['process_instance_id', 'task_id', 'quy_trinh', 'quyet_dinh', 'nguoi'] LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'string' OR (p ->> k) = '' OR length(p ->> k) > 200 THEN
      RAISE EXCEPTION 'Thiếu hoặc sai %', k USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF p ->> 'quyet_dinh' NOT IN ('duyet', 'tu-choi', 'bo-sung') THEN
    RAISE EXCEPTION 'Quyết định không hợp lệ' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(body) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nội dung phải là một đối tượng' USING ERRCODE = '22023';
  END IF;
  IF position('|' IN (p ->> 'process_instance_id') || (p ->> 'task_id') || (p ->> 'quy_trinh')) > 0 THEN
    RAISE EXCEPTION 'Mã không được chứa dấu |' USING ERRCODE = '22023';  -- the separator of the sealed reason
  END IF;
  b := body::text;
  IF octet_length(convert_to(b, 'UTF8')) > 65536 THEN
    RAISE EXCEPTION 'Nội dung quá lớn' USING ERRCODE = '22023';
  END IF;
  b := encode(sha256(convert_to(b, 'UTF8')), 'hex');
  -- Lock before checking task_id so concurrent retries of one decision see each other and chain order stays strict.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT h.seq, e.hash, h.bam, h.at, h.process_instance_id, h.quy_trinh, h.quyet_dinh, h.nguoi
    INTO existing
  FROM api.hop_den h
  JOIN api.document_events e ON e.seq = h.seq
  WHERE h.task_id = p ->> 'task_id'
  LIMIT 1;
  IF FOUND THEN
    IF existing.process_instance_id <> p ->> 'process_instance_id'
       OR existing.quy_trinh <> p ->> 'quy_trinh'
       OR existing.quyet_dinh <> p ->> 'quyet_dinh'
       OR existing.nguoi <> p ->> 'nguoi'
       OR existing.bam <> b THEN
      RAISE EXCEPTION 'Tác vụ % đã có niêm phong hộp đen với nội dung khác', p ->> 'task_id' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object('seq', existing.seq, 'hash', existing.hash, 'bam', existing.bam, 'at', existing.at);
  END IF;
  PERFORM api.append_document_event(NULL, 'quyet-dinh',
    'quyet-dinh|' || (p ->> 'process_instance_id') || '|' || (p ->> 'task_id') || '|' || (p ->> 'quy_trinh') || '|' || (p ->> 'quyet_dinh') || '|' || b,
    p ->> 'nguoi', clock_timestamp());
  -- The append holds the ledger lock until commit, so the newest line is ours.
  SELECT * INTO line FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
  INSERT INTO api.hop_den (seq, process_instance_id, task_id, quy_trinh, quyet_dinh, nguoi, at, noi_dung, bam)
  VALUES (line.seq, p ->> 'process_instance_id', p ->> 'task_id', p ->> 'quy_trinh', p ->> 'quyet_dinh', p ->> 'nguoi',
          line.at, body, b);
  RETURN jsonb_build_object('seq', line.seq, 'hash', line.hash, 'bam', b, 'at', line.at);
END $$;

-- The three checks of a record: the stored body still hashes to bam; the ledger line names that bam, process, task and
-- decision and its own hash recomputes; the chain has no break at or before the line. dau_so is an anchor to write down.
CREATE OR REPLACE FUNCTION api.kiem_hop_den(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  h api.hop_den;
  e api.document_events;
  v jsonb;
  so boolean;
  chuoi boolean;
BEGIN
  IF jsonb_typeof(p -> 'seq') IS DISTINCT FROM 'number' OR (p ->> 'seq') !~ '^[0-9]{1,18}$' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO h FROM api.hop_den x WHERE x.seq = (p ->> 'seq')::bigint;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO e FROM api.document_events x WHERE x.seq = h.seq;
  so := e.kind = 'quyet-dinh' AND e.document_id IS NULL AND e.actor = h.nguoi AND e.at = h.at
    AND e.reason = 'quyet-dinh|' || h.process_instance_id || '|' || h.task_id || '|' || h.quy_trinh || '|' || h.quyet_dinh || '|' || h.bam
    AND e.hash = api.document_event_hash(e.prev_hash, e.document_id, e.kind, e.reason, e.actor, e.at);
  v := api.verify_ledger();
  chuoi := (v ->> 'ok')::boolean OR (v ->> 'first_broken_seq')::bigint > h.seq;
  RETURN jsonb_build_object('seq', h.seq, 'at', h.at,
    'bam_khop', h.bam = encode(sha256(convert_to(h.noi_dung::text, 'UTF8')), 'hex'),
    'so_khop', coalesce(so, false), 'chuoi_khop', chuoi,
    'dau_so', jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)));
END $$;

-- The organization as of a date: units, heads, budget totals, and what changed since. SECURITY DEFINER so the sums cover
-- every request and the history is visible; every row is checked against the caller's claims, which it still sees.
-- Dates are Vietnam days; "end of day" is the start of the next one.
CREATE OR REPLACE FUNCTION api.ekg_tai_ngay(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s text := p ->> 'ngay';
  d date;
  nam int;
  e timestamptz;
  units jsonb;
  changes jsonb;
BEGIN
  IF s IS NULL OR s !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Ngày không hợp lệ' USING ERRCODE = '22023';
  END IF;
  BEGIN
    d := s::date;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Ngày không hợp lệ' USING ERRCODE = '22023';
  END;
  IF d > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR d < date '2000-01-01' THEN
    RAISE EXCEPTION 'Ngày không hợp lệ' USING ERRCODE = '22023';
  END IF;
  nam := extract(year FROM d)::int;
  e := (d + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';

  SELECT coalesce(jsonb_agg(jsonb_build_object('unit', x.code, 'label', x.label, 'head', x.head, 'head_label', x.head_label,
      'han_muc', x.han_muc, 'da_duyet', x.da_duyet, 'dang_cho', x.dang_cho, 'so_de_nghi', x.so_de_nghi, 'tu_ngay', x.tu_ngay)
    ORDER BY x.label, x.code), '[]') INTO units
  FROM (
    SELECT substr(u.key, 6) AS code, v.label, v.props ->> 'head' AS head,
           (SELECT r.label FROM ekg.node r WHERE r.key = 'Role:' || (v.props ->> 'head') AND r.valid_to IS NULL) AS head_label,
           CASE WHEN v.valid_from >= e THEN (v.valid_from AT TIME ZONE 'Asia/Ho_Chi_Minh')::date END AS tu_ngay,
           CASE WHEN m.ok THEN (SELECT b.props -> 'limit' FROM ekg.node b WHERE b.key = 'Budget:' || substr(u.key, 6) || ':' || nam
              AND b.valid_from < e AND (b.valid_to IS NULL OR b.valid_to >= e) ORDER BY b.valid_from DESC LIMIT 1) END AS han_muc,
           CASE WHEN m.ok THEN m.da_duyet END AS da_duyet, CASE WHEN m.ok THEN m.dang_cho END AS dang_cho,
           CASE WHEN m.ok THEN m.so END AS so_de_nghi
    FROM ekg.node u
    CROSS JOIN LATERAL (
      SELECT w.* FROM ekg.node w WHERE w.key = u.key
      ORDER BY (w.valid_from < e AND (w.valid_to IS NULL OR w.valid_to >= e)) DESC, w.valid_from LIMIT 1) v
    CROSS JOIN LATERAL (
      SELECT EXISTS (SELECT 1 FROM ekg.node b WHERE b.key = 'Budget:' || substr(u.key, 6) || ':' || nam AND b.valid_to IS NULL
                     AND ekg.readable(b.scope, b.kind, b.props) AND ekg.key_readable(b.key)) AS ok,
             coalesce(sum((r.props ->> 'amount')::numeric) FILTER (WHERE r.props ->> 'status' = 'approved'
               AND r.dd <= d), 0) AS da_duyet,
             coalesce(sum((r.props ->> 'amount')::numeric) FILTER (WHERE r.props ->> 'status' IN ('pending', 'approved', 'rejected')
               AND r.sd <= d
               AND (r.dd IS NULL OR r.dd > d)), 0) AS dang_cho,
             count(r.key) FILTER (WHERE r.sd <= d) AS so
      FROM (SELECT q.key, q.props,  -- a date that is not a date is NULL, never an error for everyone
                   CASE WHEN left(q.props ->> 'submittedAt', 10) ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
                        THEN left(q.props ->> 'submittedAt', 10)::date END AS sd,
                   CASE WHEN left(q.props ->> 'decidedAt', 10) ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
                        THEN left(q.props ->> 'decidedAt', 10)::date END AS dd
            FROM ekg.node q WHERE q.kind = 'Request' AND q.valid_to IS NULL AND q.props ->> 'unit' = substr(u.key, 6)
              AND (q.props ->> 'year')::int = nam) r) m
    WHERE u.kind = 'Unit' AND u.valid_to IS NULL AND ekg.readable(u.scope, u.kind, u.props) AND ekg.key_readable(u.key)
  ) x;

  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'key', c.key, 'label', c.label, 'at', c.valid_from,
      'truoc', c.truoc, 'sau', c.sau) ORDER BY c.valid_from DESC, c.key), '[]') INTO changes
  FROM (
    SELECT n.kind, n.key, n.label, n.valid_from, a.f AS sau, o.f AS truoc
    FROM ekg.node n
    CROSS JOIN LATERAL (SELECT q.* FROM ekg.node q WHERE q.key = n.key AND q.valid_from < n.valid_from
                        ORDER BY q.valid_from DESC, q.id DESC LIMIT 1) pv
    CROSS JOIN LATERAL (SELECT CASE n.kind
        WHEN 'Unit' THEN jsonb_build_object('label', n.label, 'head', n.props -> 'head')
        WHEN 'Budget' THEN jsonb_build_object('limit', n.props -> 'limit', 'headThreshold', n.props -> 'headThreshold')
        ELSE jsonb_build_object('label', n.label, 'version', n.props -> 'version') END AS f) a
    CROSS JOIN LATERAL (SELECT CASE n.kind
        WHEN 'Unit' THEN jsonb_build_object('label', pv.label, 'head', pv.props -> 'head')
        WHEN 'Budget' THEN jsonb_build_object('limit', pv.props -> 'limit', 'headThreshold', pv.props -> 'headThreshold')
        ELSE jsonb_build_object('label', pv.label, 'version', pv.props -> 'version') END AS f) o
    WHERE n.kind IN ('Unit', 'Budget', 'Process') AND n.valid_from >= e AND a.f <> o.f
      AND ekg.key_readable(n.key)
    ORDER BY n.valid_from DESC, n.key LIMIT 50
  ) c;

  RETURN jsonb_build_object('ngay', s, 'nam', nam, 'don_vi', units, 'thay_doi', changes);
END $$;

-- A Budget synced before this spec starts at its first sync (ekg_sync dates only never-seen keys by the node's own date), so a day
-- earlier this year would show no limit. Move only the earliest version of each Budget key back to 1 January; never forward.
CREATE OR REPLACE FUNCTION ekg.lui_ngan_sach() RETURNS int
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE moved int;
BEGIN
  UPDATE ekg.node n SET valid_from = make_timestamptz((n.props ->> 'year')::int, 1, 1, 0, 0, 0, 'Asia/Ho_Chi_Minh')
  WHERE n.kind = 'Budget' AND n.props ->> 'year' ~ '^\d{4}$'
    AND n.valid_from > make_timestamptz((n.props ->> 'year')::int, 1, 1, 0, 0, 0, 'Asia/Ho_Chi_Minh')
    AND NOT EXISTS (SELECT 1 FROM ekg.node o WHERE o.key = n.key AND (o.valid_from < n.valid_from OR (o.valid_from = n.valid_from AND o.id < n.id)));
  GET DIAGNOSTICS moved = ROW_COUNT;
  RETURN moved;
END $$;
REVOKE ALL ON FUNCTION ekg.lui_ngan_sach() FROM PUBLIC;
SELECT ekg.lui_ngan_sach();

REVOKE EXECUTE ON FUNCTION api.ghi_hop_den(jsonb), api.kiem_hop_den(jsonb), api.ekg_tai_ngay(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.ghi_hop_den(jsonb), api.kiem_hop_den(jsonb) TO app_service;
GRANT EXECUTE ON FUNCTION api.ekg_tai_ngay(jsonb) TO app_user;

NOTIFY pgrst, 'reload schema';
