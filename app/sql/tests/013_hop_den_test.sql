-- SPDX-License-Identifier: Apache-2.0
-- Decision black box and the organization as of a date (013_hop_den.sql): old ledger lines still verify, a seal is a ledger
-- line, the three checks and their failure under tampering, grants, input checks, and ekg_tai_ngay on a small graph.
-- Everything is undone by the ROLLBACK.
BEGIN;
DO $$ BEGIN ASSERT (api.verify_ledger() ->> 'ok')::boolean, 'the ledger of before still verifies'; END $$;

-- 2. A seal is a ledger line and verifies in all three ways.
SET LOCAL ROLE app_service;
DO $$
DECLARE
  r jsonb;
  k jsonb;
  l api.document_events;
BEGIN
  r := api.ghi_hop_den('{"process_instance_id": "pi-t1", "task_id": "task-t1", "quy_trinh": "chi-t1", "quyet_dinh": "duyet",
    "nguoi": "tp.t1", "noi_dung": {"v": 1, "ghi_chu": "Tiếng Việt có dấu", "so": [1, 2.50, {"a": null}]}}');
  ASSERT r ? 'seq' AND r ? 'hash' AND r ? 'bam' AND r ? 'at', 'the answer';
  SELECT * INTO l FROM api.document_events WHERE seq = (r ->> 'seq')::bigint;
  ASSERT l.kind = 'quyet-dinh' AND l.document_id IS NULL AND l.actor = 'tp.t1' AND l.hash = r ->> 'hash', 'the ledger line';
  ASSERT l.reason = 'quyet-dinh|pi-t1|task-t1|chi-t1|duyet|' || (r ->> 'bam'), l.reason;
  ASSERT (SELECT bam = r ->> 'bam' AND at = l.at FROM api.hop_den WHERE seq = l.seq), 'the row';
  ASSERT (api.verify_ledger() ->> 'ok')::boolean, 'the ledger still verifies';
  k := api.kiem_hop_den(jsonb_build_object('seq', l.seq));
  ASSERT (k ->> 'bam_khop')::boolean AND (k ->> 'so_khop')::boolean AND (k ->> 'chuoi_khop')::boolean, k::text;
  ASSERT (k -> 'dau_so' ->> 'seq')::bigint = l.seq AND k -> 'dau_so' ->> 'hash' = left(l.hash, 32), 'the anchor';
  ASSERT api.kiem_hop_den('{"seq": 999999999}') IS NULL AND api.kiem_hop_den('{}') IS NULL, 'no such record';
  -- A second seal chains after the first.
  r := api.ghi_hop_den('{"process_instance_id": "pi-t2", "task_id": "task-t2", "quy_trinh": "chi-t1", "quyet_dinh": "tu-choi",
    "nguoi": "gd", "noi_dung": {"v": 1, "yKien": "Chưa cần", "quyTac": {"dat": false, "lyDo": ["Thiếu báo giá"]}}}');
  k := api.kiem_hop_den(jsonb_build_object('seq', r -> 'seq'));
  ASSERT (k ->> 'bam_khop')::boolean AND (k ->> 'so_khop')::boolean AND (k ->> 'chuoi_khop')::boolean, 'a record that also holds the reason: ' || k::text;
  -- The one before it holds none of that, and is neither rewritten nor broken.
  k := api.kiem_hop_den(jsonb_build_object('seq', l.seq));
  ASSERT (k ->> 'bam_khop')::boolean AND (k ->> 'so_khop')::boolean AND (k ->> 'chuoi_khop')::boolean, 'the older record: ' || k::text;
  ASSERT (SELECT NOT noi_dung ? 'yKien' FROM api.hop_den WHERE seq = l.seq), 'the older record keeps its bytes';
  ASSERT (SELECT prev_hash = l.hash FROM api.document_events WHERE seq = (r ->> 'seq')::bigint), 'chained';
  -- 2b. Idempotent retry: when a seal was already committed (e.g. caller missed the response), repeating the exact same task_id
  -- returns the original seal without adding a duplicate hop_den row or a new ledger line; a conflicting payload for the same
  -- task_id is refused with unique_violation (23505).
  DECLARE
    r_again jsonb;
    ev_before bigint := (SELECT count(*) FROM api.document_events);
  BEGIN
    r_again := api.ghi_hop_den('{"process_instance_id": "pi-t1", "task_id": "task-t1", "quy_trinh": "chi-t1", "quyet_dinh": "duyet",
      "nguoi": "tp.t1", "noi_dung": {"v": 1, "ghi_chu": "Tiếng Việt có dấu", "so": [1, 2.50, {"a": null}]}}');
    ASSERT (r_again ->> 'seq')::bigint = l.seq AND r_again ->> 'hash' = l.hash AND (r_again ->> 'at')::timestamptz = l.at,
      'idempotent retry must return original seal: ' || coalesce(r_again::text, 'null');
    ASSERT (SELECT count(*) FROM api.hop_den WHERE task_id = 'task-t1') = 1, 'exactly one hop_den row per task_id';
    ASSERT (SELECT count(*) FROM api.document_events) = ev_before, 'no extra ledger event on idempotent retry';
    ASSERT (api.verify_ledger() ->> 'ok')::boolean, 'ledger stays valid after idempotent retry';
    BEGIN
      PERFORM api.ghi_hop_den('{"process_instance_id": "pi-t1", "task_id": "task-t1", "quy_trinh": "chi-t1", "quyet_dinh": "tu-choi",
        "nguoi": "tp.t1", "noi_dung": {"v": 1}}');
      ASSERT false, 'conflicting seal for the same task_id must be refused';
    EXCEPTION WHEN unique_violation THEN NULL;
    END;
  END;
  -- 4. Bad input.
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t", "quy_trinh": "q", "quyet_dinh": "khac", "nguoi": "u", "noi_dung": {}}');
    ASSERT false, 'decision'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t", "quy_trinh": "q", "quyet_dinh": "duyet", "nguoi": "", "noi_dung": {}}');
    ASSERT false, 'nguoi'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t", "quy_trinh": "q", "quyet_dinh": "duyet", "nguoi": "u", "noi_dung": [1]}');
    ASSERT false, 'body array'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t", "quy_trinh": "q", "quyet_dinh": "duyet", "nguoi": "u", "noi_dung": "x"}');
    ASSERT false, 'body text'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den(jsonb_build_object('process_instance_id', 'p', 'task_id', 't', 'quy_trinh', 'q', 'quyet_dinh', 'duyet',
      'nguoi', 'u', 'noi_dung', jsonb_build_object('x', repeat('a', 70000))));
    ASSERT false, 'body size'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p|x", "task_id": "t", "quy_trinh": "q", "quyet_dinh": "duyet", "nguoi": "u", "noi_dung": {}}');
    ASSERT false, 'pipe in pid'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t|", "quy_trinh": "q", "quyet_dinh": "duyet", "nguoi": "u", "noi_dung": {}}');
    ASSERT false, 'pipe in task'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ghi_hop_den('{"process_instance_id": "p", "task_id": "t", "quy_trinh": "|q", "quyet_dinh": "duyet", "nguoi": "u", "noi_dung": {}}');
    ASSERT false, 'pipe in process'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT (api.verify_ledger() ->> 'ok')::boolean, 'refusals leave the ledger intact';
  -- 6. The service reads the table, not the user.
  ASSERT (SELECT count(*) FROM api.hop_den) = 2, 'service reads';
END $$;

-- 3. Only a decision has no document.
RESET ROLE;
DO $$ BEGIN
  BEGIN INSERT INTO api.document_events (document_id, kind, actor, at, prev_hash, hash) VALUES (NULL, 'cap', 'x', now(), 'a', 'b');
    ASSERT false, 'cap without a document'; EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO api.document_events (document_id, kind, actor, at, prev_hash, hash)
    SELECT id, 'quyet-dinh', 'x', now(), 'a', 'b' FROM api.documents LIMIT 1;
    ASSERT false, 'a decision with a document'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

-- 5. Tamper: the body changes behind the triggers' back, the stored hash no longer matches; the ledger line is intact.
DO $$
DECLARE s bigint := (SELECT min(seq) FROM api.hop_den); k jsonb;
BEGIN
  BEGIN UPDATE api.hop_den SET nguoi = 'x'; ASSERT false, 'update'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN DELETE FROM api.hop_den; ASSERT false, 'delete'; EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN TRUNCATE api.hop_den; ASSERT false, 'truncate'; EXCEPTION WHEN raise_exception THEN NULL; END;
  ALTER TABLE api.hop_den DISABLE TRIGGER USER;
  UPDATE api.hop_den SET noi_dung = noi_dung || '{"x": 1}' WHERE seq = s;
  ALTER TABLE api.hop_den ENABLE TRIGGER USER;
  k := api.kiem_hop_den(jsonb_build_object('seq', s));
  ASSERT NOT (k ->> 'bam_khop')::boolean AND (k ->> 'so_khop')::boolean AND (k ->> 'chuoi_khop')::boolean, k::text;
  ALTER TABLE api.hop_den DISABLE TRIGGER USER;
  UPDATE api.hop_den SET quy_trinh = 'khac' WHERE seq = s + 1;
  ALTER TABLE api.hop_den ENABLE TRIGGER USER;
  k := api.kiem_hop_den(jsonb_build_object('seq', s + 1));
  ASSERT (k ->> 'bam_khop')::boolean AND NOT (k ->> 'so_khop')::boolean, 'a changed process breaks the ledger match: ' || k::text;
  BEGIN UPDATE api.hop_den SET nguoi = 'x'; ASSERT false, 'triggers are back'; EXCEPTION WHEN raise_exception THEN NULL; END;
END $$;

-- 6. The user can neither seal, check, nor read.
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.ghi_hop_den('{}'); ASSERT false, 'ghi'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.kiem_hop_den('{"seq": 1}'); ASSERT false, 'kiem'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.hop_den; ASSERT false, 'select'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

-- 7. The organization as of a date. d is 20 days ago (Vietnam); the head changes 5 days after d.
CREATE TEMP TABLE t_d AS SELECT ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 20) AS d;
GRANT SELECT ON t_d TO app_user, app_service;
DO $$
DECLARE
  d date := (SELECT t_d.d FROM t_d);
  y text := extract(year FROM d)::text;
  ts timestamptz := d::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
BEGIN
  -- Units born at 23:30 on d (the state on d) and at 03:00 the next day (not yet); a request whose date is not a date.
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
    ('Unit:t1y', 'Unit', 'Đơn vị thử t1y', 'org', '{"code": "t1y", "head": "h"}', ts + interval '23 hours 30 minutes'),
    ('Unit:t1x', 'Unit', 'Đơn vị thử t1x', 'org', '{"code": "t1x", "head": "h"}', ts + interval '27 hours'),
    ('Request:pi:t1bad', 'Request', 'Bad', 'process:t1p', jsonb_build_object('unit', 't1', 'year', y::int, 'amount', 5000, 'status', 'pending',
      'submittedAt', ''), ts),
    ('Request:pi:t1bad2', 'Request', 'Bad2', 'process:t1p', jsonb_build_object('unit', 't1', 'year', y::int, 'amount', 5000, 'status', 'pending',
      'submittedAt', 'hôm qua'), ts);
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to) VALUES
    ('Unit:t1', 'Unit', 'Đơn vị thử t1', 'org', '{"code": "t1", "head": "tp-cu"}', ts - interval '10 days', ts + interval '5 days'),
    ('Unit:t1', 'Unit', 'Đơn vị thử t1', 'org', '{"code": "t1", "head": "tp-t1"}', ts + interval '5 days', NULL),
    ('Role:tp-cu', 'Role', 'Trưởng phòng cũ', 'org', '{"code": "tp-cu"}', ts - interval '10 days', NULL),
    ('Role:tp-t1', 'Role', 'Trưởng phòng t1', 'org', '{"code": "tp-t1"}', ts - interval '10 days', NULL),
    ('Budget:t1:' || y, 'Budget', 'Ngân sách t1', 'unit:t1', jsonb_build_object('unit', 't1', 'year', y::int, 'limit', 1000, 'headThreshold', 100),
      ts - interval '10 days', ts + interval '3 days'),
    ('Budget:t1:' || y, 'Budget', 'Ngân sách t1', 'unit:t1', jsonb_build_object('unit', 't1', 'year', y::int, 'limit', 2000, 'headThreshold', 100),
      ts + interval '3 days', NULL);
  -- A was decided before d, B after d, C was submitted after d.
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
    ('Request:pi:t1a', 'Request', 'A', 'process:t1p', jsonb_build_object('unit', 't1', 'year', y::int, 'amount', 100, 'status', 'approved',
      'submittedAt', to_char(d - 5, 'YYYY-MM-DD'), 'decidedAt', to_char(d - 1, 'YYYY-MM-DD')), ts),
    ('Request:pi:t1b', 'Request', 'B', 'process:t1p', jsonb_build_object('unit', 't1', 'year', y::int, 'amount', 200, 'status', 'approved',
      'submittedAt', to_char(d - 3, 'YYYY-MM-DD'), 'decidedAt', to_char(d + 2, 'YYYY-MM-DD') || 'T09:00:00+07:00'), ts),
    ('Request:pi:t1c', 'Request', 'C', 'process:t1p', jsonb_build_object('unit', 't1', 'year', y::int, 'amount', 400, 'status', 'pending',
      'submittedAt', to_char(d + 1, 'YYYY-MM-DD')), ts);
  INSERT INTO ekg.scope_grant (scope, role) VALUES ('unit:t1', 'r-budget');
END $$;

SELECT set_config('request.jwt.claims', '{"preferred_username": "kt", "realm_access": {"roles": ["r-budget"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE
  d date := (SELECT t_d.d FROM t_d);
  r jsonb := api.ekg_tai_ngay(jsonb_build_object('ngay', to_char(d, 'YYYY-MM-DD')));
  u jsonb := (SELECT x FROM jsonb_array_elements(r -> 'don_vi') x WHERE x ->> 'unit' = 't1');
  c jsonb;
BEGIN
  ASSERT r ->> 'ngay' = to_char(d, 'YYYY-MM-DD') AND (r ->> 'nam')::int = extract(year FROM d), 'the date and year';
  ASSERT u ->> 'head' = 'tp-cu' AND u ->> 'head_label' = 'Trưởng phòng cũ', 'the head on d';
  ASSERT u ->> 'label' = 'Đơn vị thử t1' AND u -> 'tu_ngay' = 'null'::jsonb, u::text;
  ASSERT (u ->> 'han_muc')::numeric = 1000, 'the limit of d, not the later one: ' || u::text;
  ASSERT (u ->> 'da_duyet')::numeric = 100, 'approved by d: A';
  ASSERT (u ->> 'dang_cho')::numeric = 200, 'waiting on d: B';
  ASSERT (u ->> 'so_de_nghi')::int = 2, 'submitted up to d: A and B';
  ASSERT (SELECT x -> 'tu_ngay' FROM jsonb_array_elements(r -> 'don_vi') x WHERE x ->> 'unit' = 't1y') = 'null'::jsonb, 'a version from 23:30 on d is the state on d';
  ASSERT (SELECT x ->> 'tu_ngay' FROM jsonb_array_elements(r -> 'don_vi') x WHERE x ->> 'unit' = 't1x') = to_char(d + 1, 'YYYY-MM-DD'),
    'a version from 03:00 the next day is not the state on d';
  c := (SELECT x FROM jsonb_array_elements(r -> 'thay_doi') x WHERE x ->> 'key' = 'Unit:t1');
  ASSERT c ->> 'kind' = 'Unit' AND c -> 'truoc' ->> 'head' = 'tp-cu' AND c -> 'sau' ->> 'head' = 'tp-t1', 'the head change: ' || coalesce(c::text, 'none');
  c := (SELECT x FROM jsonb_array_elements(r -> 'thay_doi') x WHERE x ->> 'kind' = 'Budget' AND x ->> 'key' LIKE 'Budget:t1:%');
  ASSERT (c -> 'truoc' ->> 'limit')::numeric = 1000 AND (c -> 'sau' ->> 'limit')::numeric = 2000, 'the budget change';
  -- The head's label is that of the open Role node: today's head is tp-t1, so ask for today.
  r := api.ekg_tai_ngay(jsonb_build_object('ngay', to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD')));
  u := (SELECT x FROM jsonb_array_elements(r -> 'don_vi') x WHERE x ->> 'unit' = 't1');
  ASSERT u ->> 'head' = 'tp-t1' AND u ->> 'head_label' = 'Trưởng phòng t1', 'today: ' || u::text;
  ASSERT jsonb_array_length(r -> 'thay_doi') = 0 OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r -> 'thay_doi') x WHERE x ->> 'key' = 'Unit:t1'),
    'nothing after today';
  -- A bad date.
  BEGIN PERFORM api.ekg_tai_ngay(jsonb_build_object('ngay', to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1, 'YYYY-MM-DD')));
    ASSERT false, 'future'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_tai_ngay('{"ngay": "2026-13-01"}'); ASSERT false, 'month 13'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_tai_ngay('{"ngay": "1999-12-31"}'); ASSERT false, 'before 2000'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_tai_ngay('{"ngay": "hom qua"}'); ASSERT false, 'text'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_tai_ngay('{}'); ASSERT false, 'missing'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;

-- Without the grant: the unit is still listed, the money is not.
SELECT set_config('request.jwt.claims', '{"preferred_username": "nv", "realm_access": {"roles": ["nhan-vien"]}}', true);
DO $$
DECLARE
  u jsonb := (SELECT x FROM jsonb_array_elements(api.ekg_tai_ngay(jsonb_build_object('ngay', to_char((SELECT t_d.d FROM t_d), 'YYYY-MM-DD'))) -> 'don_vi') x
              WHERE x ->> 'unit' = 't1');
BEGIN
  ASSERT u ->> 'head' = 'tp-cu' AND u ->> 'label' = 'Đơn vị thử t1', 'still listed: ' || coalesce(u::text, 'none');
  ASSERT u -> 'han_muc' = 'null'::jsonb AND u -> 'da_duyet' = 'null'::jsonb AND u -> 'dang_cho' = 'null'::jsonb
    AND u -> 'so_de_nghi' = 'null'::jsonb, 'no money: ' || u::text;
END $$;
-- The service has no use for it.
SET LOCAL ROLE app_service;
DO $$ BEGIN
  BEGIN PERFORM api.ekg_tai_ngay('{"ngay": "2026-01-01"}'); ASSERT false, 'service'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- 8. A Budget synced before the spec: only its earliest version moves back to 1 January, never forward, and a re-run changes nothing.
RESET ROLE;
DO $$
DECLARE
  y int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  jan timestamptz := make_timestamptz(y, 1, 1, 0, 0, 0, 'Asia/Ho_Chi_Minh');
  n_moved int;
BEGIN
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to) VALUES
    ('Budget:t8:' || y, 'Budget', 'Ngân sách t8', 'org', jsonb_build_object('unit', 't8', 'year', y, 'limit', 1), jan + interval '200 days', jan + interval '250 days'),
    ('Budget:t8:' || y, 'Budget', 'Ngân sách t8', 'org', jsonb_build_object('unit', 't8', 'year', y, 'limit', 2), jan + interval '250 days', NULL),
    ('Budget:t8e:' || y, 'Budget', 'Ngân sách t8e', 'org', jsonb_build_object('unit', 't8e', 'year', y, 'limit', 3), jan - interval '1 day', NULL);
  ASSERT ekg.lui_ngan_sach() > 0, 'the first call moves rows';
  ASSERT (SELECT valid_from FROM ekg.node WHERE key = 'Budget:t8:' || y AND valid_to = jan + interval '250 days') = jan, 'earliest moved to 1 January';
  ASSERT (SELECT valid_from FROM ekg.node WHERE key = 'Budget:t8:' || y AND valid_to IS NULL) = jan + interval '250 days', 'later version untouched';
  ASSERT (SELECT valid_from FROM ekg.node WHERE key = 'Budget:t8e:' || y) = jan - interval '1 day', 'never moved forward';
  n_moved := ekg.lui_ngan_sach();
  ASSERT n_moved = 0, 're-run changes nothing';
END $$;
ROLLBACK;
