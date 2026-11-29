-- SPDX-License-Identifier: Apache-2.0
-- Append-only, hash-chained ledger of every document a process issues. Safe to run many times.
-- Writes go only through the SECURITY DEFINER functions below (EXECUTE for app_service only).

CREATE TABLE IF NOT EXISTS api.documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  process_instance_id text NOT NULL,
  holder_id text NOT NULL,
  doc_type text NOT NULL CONSTRAINT documents_doc_type_nonempty CHECK (doc_type <> ''),
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  pdf_sha256 text NOT NULL,
  approved_by text NOT NULL,
  is_exception boolean NOT NULL DEFAULT false,
  exception_note text,
  process_key text,
  template text,
  issuer_group text,
  metadata jsonb,
  source_sha256 text
);
COMMENT ON TABLE api.documents IS 'Văn bản đã phát hành; chỉ thêm, không sửa, không xóa';

-- Ledgers created for student letters only: DDL only (the append-only triggers fire on DML, never on ALTER),
-- so no row changes and the stored hashes stay valid.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'api' AND table_name = 'documents' AND column_name = 'student_id') THEN
    ALTER TABLE api.documents RENAME COLUMN student_id TO holder_id;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documents_doc_type_nonempty') THEN
    ALTER TABLE api.documents DROP CONSTRAINT IF EXISTS documents_doc_type_check;
    ALTER TABLE api.documents ADD CONSTRAINT documents_doc_type_nonempty CHECK (doc_type <> '');
  END IF;
END $$;
ALTER TABLE api.documents DROP CONSTRAINT IF EXISTS documents_student_id_fkey;
ALTER TABLE api.documents ADD COLUMN IF NOT EXISTS process_key text, ADD COLUMN IF NOT EXISTS template text,
  ADD COLUMN IF NOT EXISTS issuer_group text, ADD COLUMN IF NOT EXISTS metadata jsonb, ADD COLUMN IF NOT EXISTS source_sha256 text;
-- A re-issue (reissue_document) is a new row naming the revoked one it replaces: one first document per process, and
-- each document replaced at most once.
ALTER TABLE api.documents ADD COLUMN IF NOT EXISTS replaces uuid REFERENCES api.documents;
ALTER TABLE api.documents DROP CONSTRAINT IF EXISTS documents_process_instance_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS documents_first_per_process ON api.documents (process_instance_id) WHERE replaces IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS documents_replaced_once ON api.documents (replaces) WHERE replaces IS NOT NULL;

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
  RAISE EXCEPTION 'append-only: % on % is not allowed', TG_OP, TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS append_only ON api.documents;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.documents FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.documents;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.documents FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only ON api.document_events;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON api.document_events FOR EACH ROW EXECUTE FUNCTION api.forbid_change();
DROP TRIGGER IF EXISTS append_only_truncate ON api.document_events;
CREATE TRIGGER append_only_truncate BEFORE TRUNCATE ON api.document_events FOR EACH STATEMENT EXECUTE FUNCTION api.forbid_change();

ALTER TABLE api.documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.documents;
CREATE POLICY service_read ON api.documents FOR SELECT TO app_service USING (true);
ALTER TABLE api.document_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON api.document_events;
CREATE POLICY service_read ON api.document_events FOR SELECT TO app_service USING (true);

-- Validity by template, in Vietnam time: certificates 30 days capped at the semester end; syllabi until 31/07 of the
-- academic year; approval slips and generic records until 31/12 of the year issued.
DROP FUNCTION IF EXISTS api.document_expiry(timestamptz);
CREATE OR REPLACE FUNCTION api.document_expiry(issued timestamptz, template text DEFAULT 'giay-xac-nhan') RETURNS timestamptz
LANGUAGE sql STABLE AS $$
  SELECT CASE coalesce(template, 'giay-xac-nhan')
    WHEN 'giay-xac-nhan' THEN least(issued + interval '30 days',
      ((SELECT sb.ends FROM api.semester_bounds((issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sb) + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh')
    WHEN 'ban-hanh-de-cuong' THEN (make_date(extract(year FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::int
      + CASE WHEN extract(month FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh') >= 8 THEN 1 ELSE 0 END, 7, 31) + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh'
    ELSE (make_date(extract(year FROM issued AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 12, 31) + time '23:59:59') AT TIME ZONE 'Asia/Ho_Chi_Minh'
  END
$$;

-- The 'cap' event seals the whole document row. Columns added after the first release are sealed as one JSON object
-- (keyed, so values cannot shift between columns; only top-level empty columns are dropped, metadata is sealed as
-- stored); it is NULL when all are empty, and concat_ws skips NULL, so rows
-- issued before them hash exactly as they did.
CREATE OR REPLACE FUNCTION api.document_event_hash(prev_hash text, document_id uuid, kind text, reason text, actor text, at timestamptz)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT encode(sha256(convert_to(concat_ws('|', prev_hash, document_id, kind, coalesce(reason, ''), actor,
    to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    CASE WHEN kind = 'cap' THEN (
      SELECT encode(sha256(convert_to(concat_ws('|', d.process_instance_id, d.holder_id, d.doc_type, d.pdf_sha256,
        to_char(d.issued_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        to_char(d.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
        d.is_exception, d.approved_by, coalesce(d.exception_note, ''),
        (SELECT jsonb_object_agg(k, v)::text FROM jsonb_each(jsonb_build_object('process_key', d.process_key,
          'template', d.template, 'issuer_group', d.issuer_group, 'metadata', d.metadata, 'source_sha256', d.source_sha256,
          'replaces', d.replaces)) e(k, v)
         WHERE v <> 'null'::jsonb)), 'UTF8')), 'hex')
      FROM api.documents d WHERE d.id = document_event_hash.document_id) END), 'UTF8')), 'hex')
$$;

-- vay-von/nvqs certificates: is there an issued, unrevoked one of this type for the student this semester?
DROP FUNCTION IF EXISTS api.quota_used(text, text);
CREATE OR REPLACE FUNCTION api.quota_used(holder text, type text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT type IN ('vay-von', 'nvqs') AND EXISTS (
    SELECT 1 FROM api.documents d, api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
    WHERE d.holder_id = holder AND d.doc_type = type AND coalesce(d.template, 'giay-xac-nhan') = 'giay-xac-nhan'
      AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND d.issued_at < (sem.ends + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
      AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi'))
$$;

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

-- The only business rule in the ledger: called under the ledger lock, so two approvals at the same moment cannot both
-- spend the same budget. Above the remaining budget only Ban Giám đốc may approve; the BPMN re-routes otherwise.
CREATE OR REPLACE FUNCTION api.budget_guard(amount bigint, unit text, issuer text) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  left_amount bigint;
BEGIN
  IF amount IS NOT NULL AND amount <= 0 THEN  -- a negative amount would grow the remaining budget
    RAISE EXCEPTION 'dinh-muc: số tiền phải lớn hơn 0';
  END IF;
  IF amount IS NOT NULL AND coalesce(issuer, '') <> 'ban-giam-doc' THEN
    SELECT m.con_lai INTO left_amount FROM api.dinh_muc_con_lai m WHERE m.don_vi = unit;
    IF left_amount IS NULL OR amount > left_amount THEN
      RAISE EXCEPTION 'dinh-muc: đơn vị % còn % đ, tờ trình % đ', unit, coalesce(left_amount, 0), amount;
    END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION api.issue_document(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  existing uuid;
  new_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  holder text := p ->> 'holder_id';
  tmpl text := coalesce(p ->> 'template', 'giay-xac-nhan');
  amount bigint := (p -> 'metadata' ->> 'so_tien')::bigint;
  ts timestamptz;
BEGIN
  -- Lock before the idempotency check so concurrent retries of one process see each other.
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT d.id INTO existing FROM api.documents d WHERE d.process_instance_id = p ->> 'process_instance_id' AND d.replaces IS NULL;
  IF FOUND THEN
    RETURN existing;
  END IF;
  IF tmpl = 'giay-xac-nhan' AND NOT coalesce((p ->> 'is_exception')::boolean, false) AND api.quota_used(holder, p ->> 'doc_type') THEN
    RAISE EXCEPTION 'quota: sinh viên % đã có giấy % còn hiệu lực trong học kỳ', holder, p ->> 'doc_type';
  END IF;
  PERFORM api.budget_guard(amount, p -> 'metadata' ->> 'don_vi', p ->> 'issuer_group');
  ts := clock_timestamp();
  INSERT INTO api.documents (id, process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by,
                             is_exception, exception_note, process_key, template, issuer_group, metadata, source_sha256)
  VALUES (new_id, p ->> 'process_instance_id', holder, p ->> 'doc_type', ts, api.document_expiry(ts, tmpl),
          p ->> 'pdf_sha256', p ->> 'approved_by', coalesce((p ->> 'is_exception')::boolean, false), p ->> 'exception_note',
          p ->> 'process_key', p ->> 'template', p ->> 'issuer_group', p -> 'metadata', p ->> 'source_sha256');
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

-- The kind of a revocation, the only part of its reason the public page shows: the reason is "<kind>: <note>" (the BFF's
-- LOAI_THU_HOI, server/documents/routes.js, must list the same words). A reason written before kinds existed has none.
CREATE OR REPLACE FUNCTION api.revoke_kind(reason text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT k FROM unnest(ARRAY['Cấp nhầm', 'Thông tin trên văn bản sai', 'Hết nhu cầu sử dụng', 'Lý do khác']) k
  WHERE reason = k OR reason LIKE k || ': %' LIMIT 1
$$;

-- Re-issuing a revoked document: a new row with the old one's holder, type, approval and process, a new PDF and the
-- corrected metadata, naming the one it replaces. The approval stands, so the amount may not grow nor the unit change, and
-- the budget is checked again (the revocation gave the amount back). The 'cap' event seals who re-issued it and why.
CREATE OR REPLACE FUNCTION api.reissue_document(p jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  old api.documents;
  orig_meta jsonb;
  new_id uuid := coalesce((p ->> 'id')::uuid, gen_random_uuid());
  amount bigint := (p -> 'metadata' ->> 'so_tien')::bigint;
  ts timestamptz;
BEGIN
  IF coalesce(p ->> 'note', '') = '' OR coalesce(p ->> 'actor', '') = '' THEN
    RAISE EXCEPTION 'Thiếu lý do hoặc người cấp lại';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('document_events'));
  SELECT * INTO old FROM api.documents d WHERE d.id = (p ->> 'replaces')::uuid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Không tìm thấy giấy %', p ->> 'replaces';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = old.id AND e.kind = 'thu-hoi') THEN
    RAISE EXCEPTION 'cap-lai: giấy % chưa bị thu hồi', old.id;
  END IF;
  IF EXISTS (SELECT 1 FROM api.documents d WHERE d.replaces = old.id) THEN
    RAISE EXCEPTION 'cap-lai: giấy % đã được cấp lại', old.id;
  END IF;
  SELECT coalesce((SELECT f.metadata FROM api.documents f
                   WHERE f.process_instance_id = old.process_instance_id AND f.replaces IS NULL), old.metadata)
    INTO orig_meta;
  IF (orig_meta ->> 'so_tien') IS NOT NULL AND (amount IS NULL OR amount > (orig_meta ->> 'so_tien')::bigint
      OR (p -> 'metadata' ->> 'don_vi') IS DISTINCT FROM (orig_meta ->> 'don_vi')) THEN
    RAISE EXCEPTION 'cap-lai: số tiền không được tăng, đơn vị không được đổi';
  END IF;
  IF coalesce(old.template, 'giay-xac-nhan') = 'giay-xac-nhan' AND NOT old.is_exception AND api.quota_used(old.holder_id, old.doc_type) THEN
    RAISE EXCEPTION 'quota: sinh viên % đã có giấy % còn hiệu lực trong học kỳ', old.holder_id, old.doc_type;
  END IF;
  PERFORM api.budget_guard(amount, p -> 'metadata' ->> 'don_vi', old.issuer_group);
  ts := clock_timestamp();
  INSERT INTO api.documents (id, process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by,
                             is_exception, exception_note, process_key, template, issuer_group, metadata, source_sha256, replaces)
  VALUES (new_id, old.process_instance_id, old.holder_id, old.doc_type, ts, api.document_expiry(ts, coalesce(old.template, 'giay-xac-nhan')),
          p ->> 'pdf_sha256', old.approved_by, old.is_exception, old.exception_note, old.process_key, old.template, old.issuer_group,
          p -> 'metadata', p ->> 'source_sha256', old.id);
  PERFORM api.append_document_event(new_id, 'cap', p ->> 'note', p ->> 'actor', ts);
  RETURN new_id;
END $$;

-- Public verification: students appear abbreviated with the last 4 digits only; staff by full name (their name is
-- printed on what they issue anyway). Of the metadata it returns only the sealed org_name (amounts stay inside the document itself).
-- p.moc (printed on the paper) and p.nho (remembered by the verifier's browser) are ledger anchors, see check_anchors.
-- A mismatch answers with nothing but the mismatching keys: a ledger that failed its anchor says nothing about a paper.
CREATE OR REPLACE FUNCTION api.verify_document(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  d api.documents;
  names text[];
  staff text;
  revoked timestamptz;
  revoke_kind text;
  replaced_by uuid;
  as_of timestamptz := coalesce((p ->> 'at')::timestamptz, now());
  mismatched text[];
  head jsonb;
BEGIN
  IF coalesce(p ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai');
  END IF;
  mismatched := api.check_anchors(p);
  IF mismatched <> '{}' THEN
    RETURN jsonb_build_object('status', 'khong-xac-minh', 'khong_khop', to_jsonb(mismatched));
  END IF;
  SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO head FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
  head := coalesce(head, jsonb_build_object('seq', 0, 'hash', repeat('0', 32)));
  SELECT * INTO d FROM api.documents x WHERE x.id = (p ->> 'id')::uuid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'khong-ton-tai', 'dau_so', head);
  END IF;
  -- Of the revocation's reason only its kind: the note may name people or internal matters.
  SELECT e.at, api.revoke_kind(e.reason) INTO revoked, revoke_kind FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi';
  SELECT x.id INTO replaced_by FROM api.documents x WHERE x.replaces = d.id;
  SELECT c.ho_ten INTO staff FROM nhan_su.can_bo c WHERE c.ma_cb = d.holder_id;
  IF staff IS NULL THEN
    SELECT regexp_split_to_array(trim(s.ho_ten), '\s+') INTO names FROM dao_tao.sinh_vien s WHERE s.mssv = d.holder_id;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object(
    'status', CASE WHEN revoked IS NOT NULL THEN 'da-thu-hoi' WHEN as_of > d.expires_at THEN 'het-han' ELSE 'hop-le' END,
    'doc_type', d.doc_type,
    'process_key', coalesce(d.process_key, 'xac-nhan-sinh-vien'),
    'template', coalesce(d.template, 'giay-xac-nhan'),
    'org_name', d.metadata ->> 'org_name',
    'issued_at', d.issued_at,
    'expires_at', d.expires_at,
    'holder_name', staff,
    'name_short', CASE WHEN staff IS NULL AND names IS NOT NULL THEN concat_ws(' ', names[1], (SELECT string_agg(left(w, 1) || '.', ' ' ORDER BY i)
                                            FROM unnest(names[2:]) WITH ORDINALITY u(w, i))) END,
    'student_tail', CASE WHEN staff IS NULL AND names IS NOT NULL THEN right(d.holder_id, 4) END,
    'pdf_sha256', d.pdf_sha256,
    'source_sha256', d.source_sha256,
    'dau_so', head,
    'revoke_kind', revoke_kind,
    'replaced_by', replaced_by,
    'replaces', d.replaces,
    'moc_khop', CASE WHEN p ? 'moc' THEN true END,
    'nho_khop', CASE WHEN p ? 'nho' THEN true END)) || jsonb_build_object('revoked_at', revoked);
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

-- Ledger anchors: a line number and the first 32 hex chars of that line's hash, kept outside the database (on paper, in
-- a browser), so someone who deletes a line and recomputes the rest of the chain still cannot match one taken later.
-- p = {"moc"?: anchor, "nho"?: anchor}; returns the keys that do not match, moc before nho. An anchor matches when it is
-- the empty-ledger anchor (seq 0, 32 zeros), or when its line exists, every link up to that line recomputes, and the
-- hash agrees. A malformed anchor is a mismatch and never an error: this input comes from a public URL.
CREATE OR REPLACE FUNCTION api.check_anchors(p jsonb) RETURNS text[]
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  keys constant text[] := ARRAY['moc', 'nho'];
  seqs bigint[] := ARRAY[NULL, NULL]::bigint[];  -- by position in keys; NULL when absent or malformed
  a jsonb;
  n numeric;
  e api.document_events;
  prev text := repeat('0', 64);
  broken bigint;
  mismatched text[] := '{}';
BEGIN
  FOR i IN 1 .. 2 LOOP
    a := p -> keys[i];
    IF jsonb_typeof(a) = 'object' AND jsonb_typeof(a -> 'seq') = 'number' AND jsonb_typeof(a -> 'hash') = 'string'
       AND a ->> 'hash' ~ '^[0-9a-f]{32}$' THEN
      n := (a ->> 'seq')::numeric;  -- range-checked before the bigint cast, which would raise on 1e30
      IF n >= 0 AND n = trunc(n) AND n <= 9223372036854775807 THEN
        seqs[i] := n::bigint;
      END IF;
    END IF;
  END LOOP;

  -- One walk up to the higher anchor, with the same checks as verify_ledger. greatest ignores a NULL.
  FOR e IN SELECT * FROM api.document_events x WHERE x.seq <= greatest(seqs[1], seqs[2]) ORDER BY x.seq LOOP
    IF e.prev_hash <> prev OR e.hash <> api.document_event_hash(e.prev_hash, e.document_id, e.kind, e.reason, e.actor, e.at) THEN
      broken := e.seq;
      EXIT;
    END IF;
    prev := e.hash;
  END LOOP;

  FOR i IN 1 .. 2 LOOP
    CONTINUE WHEN p -> keys[i] IS NULL;
    IF seqs[i] IS NULL OR NOT (CASE
         WHEN seqs[i] = 0 THEN p -> keys[i] ->> 'hash' = repeat('0', 32)
         ELSE (broken IS NULL OR seqs[i] < broken) AND EXISTS (SELECT 1 FROM api.document_events x
                WHERE x.seq = seqs[i] AND left(x.hash, 32) = p -> keys[i] ->> 'hash')
       END) THEN
      mismatched := mismatched || keys[i];
    END IF;
  END LOOP;
  RETURN mismatched;
END $$;

-- Owner-rights view: holders see their own documents, the issuing group sees what it issued (rows issued before
-- issuer_group existed belong to ctsv). app_user has no grant on the tables, so hashes and actors stay hidden.
DROP VIEW IF EXISTS api.document_list;
CREATE VIEW api.document_list WITH (security_barrier = true) AS
SELECT d.id, d.holder_id, coalesce(c.ho_ten, s.ho_ten) AS full_name, d.doc_type,
       coalesce(d.process_key, 'xac-nhan-sinh-vien') AS process_key, coalesce(d.template, 'giay-xac-nhan') AS template,
       d.issued_at, d.expires_at,
       CASE WHEN r.at IS NOT NULL THEN 'da-thu-hoi' WHEN now() > d.expires_at THEN 'het-han' ELSE 'hop-le' END AS status,
       (r.at IS NULL AND now() <= d.expires_at AND s.mssv IS NOT NULL
        AND (s.tinh_trang <> 'dang-hoc' OR coalesce(h.bi_ky_luat, false))) AS student_changed,
       coalesce(d.issuer_group, 'ctsv') AS issuer_group,
       -- Inside only (the holder and the issuing group): the revocation's full reason and who did it, the re-issue's note.
       r.at AS revoked_at, r.reason AS revoke_reason, r.actor AS revoked_by,
       d.replaces, (SELECT x.id FROM api.documents x WHERE x.replaces = d.id) AS replaced_by,
       CASE WHEN d.replaces IS NOT NULL THEN cap.reason END AS reissue_note
FROM api.documents d
LEFT JOIN dao_tao.sinh_vien s ON s.mssv = d.holder_id
LEFT JOIN ctsv.ho_so h ON h.mssv = d.holder_id
LEFT JOIN nhan_su.can_bo c ON c.ma_cb = d.holder_id
LEFT JOIN api.document_events r ON r.document_id = d.id AND r.kind = 'thu-hoi'
LEFT JOIN api.document_events cap ON cap.document_id = d.id AND cap.kind = 'cap'
WHERE d.holder_id = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username'
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? coalesce(d.issuer_group, 'ctsv')
   OR (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? 'ban-giam-doc';
COMMENT ON VIEW api.document_list IS 'Văn bản đã phát hành; người giữ thấy văn bản của mình, nhóm đã cấp thấy văn bản nhóm mình cấp, Ban Giám đốc xem toàn tổ chức';

REVOKE ALL ON api.documents, api.document_events, api.document_list FROM app_user;
REVOKE ALL ON SEQUENCE api.document_events_seq_seq FROM app_user;
GRANT SELECT ON api.document_list TO app_user;
GRANT SELECT ON api.documents, api.document_events TO app_service;

REVOKE EXECUTE ON FUNCTION api.forbid_change(), api.document_expiry(timestamptz, text), api.quota_used(text, text),
  api.document_event_hash(text, uuid, text, text, text, timestamptz),
  api.append_document_event(uuid, text, text, text, timestamptz),
  api.issue_document(jsonb), api.revoke_document(jsonb), api.verify_document(jsonb), api.verify_ledger(),
  api.check_anchors(jsonb), api.budget_guard(bigint, text, text), api.revoke_kind(text), api.reissue_document(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.document_expiry(timestamptz, text), api.quota_used(text, text), api.issue_document(jsonb),
  api.revoke_document(jsonb), api.verify_document(jsonb), api.verify_ledger(), api.check_anchors(jsonb), api.reissue_document(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
