-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ DECLARE a uuid; b uuid; v jsonb; BEGIN
  a := api.issue_document('{"process_instance_id":"t1","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ab","approved_by":"canbo.ctsv","is_exception":false}');
  b := api.issue_document('{"process_instance_id":"t1","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ab","approved_by":"canbo.ctsv","is_exception":false}');
  ASSERT a = b, 'idempotent per process';
  ASSERT api.quota_used('2280600001', 'vay-von'), 'quota used';
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'status' = 'hop-le' AND v->>'student_tail' = '0001' AND v ? 'name_short' AND NOT v ? 'full_name';
  ASSERT api.verify_document(jsonb_build_object('id', a, 'at', now() + interval '31 days'))->>'status' = 'het-han';
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'test', 'actor', 'canbo.ctsv'));
  ASSERT api.verify_document(jsonb_build_object('id', a))->>'status' = 'da-thu-hoi';
  ASSERT NOT api.quota_used('2280600001', 'vay-von'), 'revoke frees quota';
  ASSERT api.verify_document(jsonb_build_object('id', gen_random_uuid()))->>'status' = 'khong-ton-tai';
  ASSERT (api.verify_ledger()->>'ok')::bool;
  ASSERT NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'document_list' AND column_name = 'student_id');
  ASSERT api.document_expiry('2026-12-20T10:00:00Z') < '2027-01-01T00:00:00+07';
  BEGIN UPDATE api.document_events SET reason = 'x'; ASSERT false, 'update must fail';
  EXCEPTION WHEN others THEN NULL; END;
END $$;

-- Extra checks beyond the brief.
DO $$ DECLARE a uuid; q uuid; v jsonb; BEGIN
  -- BFF-supplied id is kept; name is shortened; no full id leaks.
  a := api.issue_document(jsonb_build_object('id', 'b6a1c0de-0000-4000-8000-000000000001', 'process_instance_id', 't2',
    'holder_id', '2280600001', 'doc_type', 'xe-buyt', 'pdf_sha256', 'cd', 'approved_by', 'canbo.ctsv', 'is_exception', false));
  ASSERT a = 'b6a1c0de-0000-4000-8000-000000000001';
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'name_short' = 'Nguyễn V. A.', v->>'name_short';
  ASSERT position('2280600001' IN v::text) = 0, 'full student id must not leak';
  ASSERT api.verify_document('{"id":"not-a-uuid"}')->>'status' = 'khong-ton-tai';
  ASSERT v->'revoked_at' = 'null'::jsonb;
  -- Revoking twice or an unknown id fails.
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'r', 'actor', 'canbo.ctsv'));
  ASSERT (api.verify_document(jsonb_build_object('id', a))->>'revoked_at')::timestamptz BETWEEN now() AND clock_timestamp();
  BEGIN PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'r', 'actor', 'canbo.ctsv')); ASSERT false, 'double revoke';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  BEGIN PERFORM api.revoke_document(jsonb_build_object('id', gen_random_uuid(), 'reason', 'r', 'actor', 'x')); ASSERT false, 'unknown';
  EXCEPTION WHEN raise_exception THEN NULL; END;
  -- Expiry: 30 days inside the semester; semester end 23:59:59 Vietnam time otherwise.
  ASSERT api.document_expiry('2026-10-01T03:00:00Z') = timestamptz '2026-10-31T03:00:00Z';
  ASSERT api.document_expiry('2026-12-20T10:00:00Z') = timestamptz '2026-12-31T23:59:59+07';
  ASSERT api.document_expiry('2027-07-20T10:00:00Z') = timestamptz '2027-07-31T23:59:59+07';
  -- Seed exists once for 2280600003 this semester.
  ASSERT (SELECT count(*) FROM api.documents d, api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
          WHERE d.holder_id = '2280600003' AND d.doc_type = 'vay-von'
            AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh') = 1;
  ASSERT api.quota_used('2280600003', 'vay-von');
  ASSERT NOT api.quota_used('2280600003', 'nvqs');
  -- issue_document enforces the quota itself (t1 was revoked above, so one vay-von is free again).
  q := api.issue_document('{"process_instance_id":"t3","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}');
  ASSERT api.issue_document('{"process_instance_id":"t3","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}') = q,
    'idempotency is checked before quota';
  BEGIN PERFORM api.issue_document('{"process_instance_id":"t4","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}');
    ASSERT false, 'second live vay-von must fail';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'quota:%', SQLERRM; END;
  PERFORM api.issue_document('{"process_instance_id":"t5","holder_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":true,"exception_note":"ngoại lệ"}');
  PERFORM api.issue_document('{"process_instance_id":"t6","holder_id":"2280600001","doc_type":"xe-buyt","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}');
END $$;

-- app_user: reads own documents through the view, never writes, cannot call ledger functions.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"2280600001"}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.document_list) >= 2;
  ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id <> '2280600001') = 0;
  BEGIN PERFORM count(*) FROM api.document_events; ASSERT false, 'app_user reads raw events';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT (SELECT bool_and(status = 'da-thu-hoi') FROM api.document_list WHERE id = 'b6a1c0de-0000-4000-8000-000000000001');
  BEGIN INSERT INTO api.documents (process_instance_id, holder_id, doc_type, issued_at, expires_at, pdf_sha256, approved_by, is_exception)
    VALUES ('x', '2280600001', 'xe-buyt', now(), now(), 'x', 'x', false); ASSERT false, 'app_user insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO api.document_events (document_id, kind, actor, at, prev_hash, hash)
    VALUES ('b6a1c0de-0000-4000-8000-000000000001', 'thu-hoi', 'x', now(), 'x', 'x'); ASSERT false, 'app_user event insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.issue_document('{}'); ASSERT false, 'app_user execute';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"2280600002"}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list) = 0; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"canbo.ctsv","realm_access":{"roles":["ctsv"]}}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id = '2280600003') >= 1;
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"giamdoc","realm_access":{"roles":["ban-giam-doc"]}}', true);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id = '2280600001') >= 2, 'board sees organization-wide issued documents';
  ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id = '2280600003') >= 1;
END $$;

-- Owner level: the trigger itself blocks UPDATE/DELETE; tampering breaks the chain.
RESET ROLE;
-- student_changed: a live document whose student became disciplined is flagged (claims are still ctsv).
DO $$ DECLARE a uuid; BEGIN
  a := api.issue_document('{"process_instance_id":"t7","holder_id":"2280600004","doc_type":"xe-buyt","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}');
  ASSERT NOT (SELECT student_changed FROM api.document_list WHERE id = a);
  INSERT INTO ctsv.ho_so (mssv, bi_ky_luat) VALUES ('2280600004', true) ON CONFLICT (mssv) DO UPDATE SET bi_ky_luat = true;
  ASSERT (SELECT student_changed FROM api.document_list WHERE id = a);
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'r', 'actor', 'canbo.ctsv'));
  ASSERT NOT (SELECT student_changed FROM api.document_list WHERE id = a), 'revoked documents are not flagged';
END $$;
-- A holder in neither nhan_su.can_bo nor dao_tao.sinh_vien: no name, no student fields, no masked id.
DO $$ DECLARE a uuid; v jsonb; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 't-other-1', 'holder_id', 'khach.0987654321', 'doc_type', 'x',
    'pdf_sha256', 'aa', 'approved_by', 'canbo.ctsv'));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'status' = 'hop-le', v::text;
  ASSERT NOT (v ? 'holder_name') AND NOT (v ? 'name_short') AND NOT (v ? 'student_tail'), v::text;
END $$;
-- Generalised ledger: any holder, process and template; new columns are sealed by the chain.
DO $$ DECLARE a uuid; b uuid; v jsonb; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 't-gen-1', 'holder_id', 'gv.an', 'doc_type', 'duyet-de-cuong',
    'pdf_sha256', 'aa', 'approved_by', 'pdt.lan', 'issuer_group', 'phong-dao-tao', 'process_key', 'duyet-de-cuong',
    'template', 'ban-hanh-de-cuong', 'source_sha256', 'bb'));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'status' = 'hop-le' AND v->>'template' = 'ban-hanh-de-cuong' AND v->>'source_sha256' = 'bb', v::text;
  ASSERT v->>'holder_name' = 'Nguyễn Văn An' AND NOT v ? 'student_tail', v::text;
  ASSERT (SELECT expires_at FROM api.documents WHERE id = a) >= make_timestamptz(extract(year FROM now())::int, 7, 31, 0, 0, 0, 'Asia/Ho_Chi_Minh');
  ASSERT (api.verify_ledger()->>'ok')::bool;
  -- Rewriting a sealed new column breaks the chain (simulated as the owner, bypassing the trigger).
  ALTER TABLE api.documents DISABLE TRIGGER append_only;
  UPDATE api.documents SET source_sha256 = 'cc' WHERE id = a;
  ASSERT NOT (api.verify_ledger()->>'ok')::bool, 'source hash must be sealed';
  UPDATE api.documents SET source_sha256 = 'bb' WHERE id = a;
  -- Moving a value into the neighbouring column (issuer_group -> source_sha256) must break the chain too.
  UPDATE api.documents SET issuer_group = NULL, source_sha256 = 'phong-dao-tao|bb' WHERE id = a;
  ASSERT NOT (api.verify_ledger()->>'ok')::bool, 'values must not shift between sealed columns';
  UPDATE api.documents SET issuer_group = 'phong-dao-tao', source_sha256 = 'bb' WHERE id = a;
  ASSERT (api.verify_ledger()->>'ok')::bool;
  -- Metadata is sealed exactly as stored: adding a key with a null value is a change.
  ALTER TABLE api.documents ENABLE TRIGGER append_only;
  b := api.issue_document(jsonb_build_object('process_instance_id', 't-gen-3', 'holder_id', 'gv.an', 'doc_type', 'x',
    'pdf_sha256', 'aa', 'approved_by', 'pdt.lan', 'metadata', jsonb_build_object('ghi_chu', 'y')));
  ALTER TABLE api.documents DISABLE TRIGGER append_only;
  UPDATE api.documents SET metadata = metadata || '{"them": null}' WHERE id = b;
  ASSERT NOT (api.verify_ledger()->>'ok')::bool, 'nested nulls in metadata must be sealed';
  UPDATE api.documents SET metadata = '{"ghi_chu": "y"}' WHERE id = b;
  ASSERT (api.verify_ledger()->>'ok')::bool;
  ALTER TABLE api.documents ENABLE TRIGGER append_only;
  -- Bus letters still need a student; quota still applies only to certificates.
  ASSERT api.document_expiry('2026-12-20T10:00:00Z', 'phieu-phe-duyet') = make_timestamptz(2026, 12, 31, 23, 59, 59, 'Asia/Ho_Chi_Minh');
  ASSERT api.document_expiry('2026-09-01T10:00:00Z', 'ban-hanh-de-cuong') = make_timestamptz(2027, 7, 31, 23, 59, 59, 'Asia/Ho_Chi_Minh');
  BEGIN PERFORM api.issue_document('{"process_instance_id":"t-gen-2","holder_id":"x","doc_type":"","pdf_sha256":"a","approved_by":"b"}');
    ASSERT false, 'empty doc_type'; EXCEPTION WHEN check_violation THEN NULL; END;
END $$;
-- The issuing group sees what it issued; another group does not.
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username":"pdt.lan","realm_access":{"roles":["phong-dao-tao"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE process_key = 'duyet-de-cuong') >= 1; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"gv.an","realm_access":{"roles":["giang-vien"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE holder_id = 'gv.an') >= 1; END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username":"nv.hcth","realm_access":{"roles":["nhan-vien"]}}', true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM api.document_list WHERE process_key = 'duyet-de-cuong') = 0; END $$;
RESET ROLE;
-- Ledger anchors. Each block undoes itself: the blocks below this one need the chain intact.
-- Right anchors match; a wrong or malformed one is a mismatch, and none of them raises.
DO $$ DECLARE h jsonb; z text := repeat('0', 32); one text := repeat('1', 32); bad jsonb; BEGIN
  BEGIN
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO h FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    ASSERT api.check_anchors(jsonb_build_object('moc', h)) = '{}';
    ASSERT api.check_anchors(jsonb_build_object('nho', h)) = '{}';
    ASSERT api.check_anchors(jsonb_build_object('moc', jsonb_build_object('seq', 0, 'hash', z))) = '{}', 'empty-ledger anchor';
    ASSERT api.check_anchors('{}') = '{}';
    FOREACH bad IN ARRAY ARRAY[
      jsonb_build_object('seq', 0, 'hash', one),
      jsonb_build_object('seq', (h->>'seq')::bigint + 1000, 'hash', h->'hash'),
      jsonb_build_object('seq', h->'seq', 'hash', upper(h->>'hash')),
      jsonb_build_object('seq', -1, 'hash', z),
      jsonb_build_object('seq', h->'seq', 'hash', (SELECT e.hash FROM api.document_events e WHERE e.seq = (h->>'seq')::bigint)),
      jsonb_build_object('seq', h->>'seq', 'hash', h->'hash'),
      '"x"',
      jsonb_build_object('seq', 1.5, 'hash', z),
      jsonb_build_object('seq', (h->>'seq')::numeric + 0.4, 'hash', h->'hash'),  -- a bigint cast would round it onto the head
      jsonb_build_object('seq', 1e30, 'hash', z),
      'null',
      jsonb_build_array(h),
      jsonb_build_object('seq', h->'seq'),
      jsonb_build_object('hash', h->'hash'),
      jsonb_build_object('seq', h->'seq', 'hash', (h->>'hash') || E'\n'),
      jsonb_build_object('seq', h->'seq', 'hash', jsonb_build_array(h->'hash')),
      jsonb_build_object('seq', 9223372036854775808, 'hash', z)
    ]::jsonb[] LOOP
      ASSERT api.check_anchors(jsonb_build_object('moc', bad)) = '{moc}', bad::text;
    END LOOP;
    -- A number written with a zero fraction is still that integer, and must not trip a text-to-bigint cast.
    ASSERT api.check_anchors(jsonb_build_object('moc', jsonb_build_object('seq', (h->>'seq')::numeric(20, 1), 'hash', h->'hash'))) = '{}';
    ASSERT api.check_anchors(jsonb_build_object('moc', jsonb_build_object('seq', 9223372036854775807, 'hash', z))) = '{moc}', 'largest bigint';
    ASSERT api.check_anchors(jsonb_build_object('moc', h, 'nho', jsonb_build_object('seq', 0, 'hash', one))) = '{nho}';
    ASSERT api.check_anchors(jsonb_build_object('moc', jsonb_build_object('seq', 0, 'hash', one), 'nho', h)) = '{moc}';
    ASSERT api.check_anchors(jsonb_build_object('moc', 'null'::jsonb, 'nho', jsonb_build_object('seq', 0, 'hash', one))) = '{moc,nho}', 'report order';
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- verify_document with anchors: the shapes the BFF and the page rely on.
DO $$ DECLARE h jsonb; t3 uuid; v jsonb; one jsonb := jsonb_build_object('seq', 0, 'hash', repeat('1', 32)); BEGIN
  BEGIN
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO h FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    SELECT d.id INTO t3 FROM api.documents d WHERE d.process_instance_id = 't3';
    v := api.verify_document(jsonb_build_object('id', t3, 'moc', h));
    ASSERT v->'moc_khop' = 'true'::jsonb AND v->'dau_so' = h AND NOT v ? 'nho_khop' AND v->>'status' = 'hop-le' AND v->>'pdf_sha256' = 'ef', v::text;
    v := api.verify_document(jsonb_build_object('id', t3, 'nho', h));
    ASSERT v->'nho_khop' = 'true'::jsonb AND v->'dau_so' = h AND NOT v ? 'moc_khop', v::text;
    v := api.verify_document(jsonb_build_object('id', t3));
    ASSERT NOT v ? 'moc_khop' AND NOT v ? 'nho_khop' AND v->'dau_so' = h AND v ? 'revoked_at', v::text;
    v := api.verify_document(jsonb_build_object('id', gen_random_uuid(), 'moc', h));
    ASSERT v = jsonb_build_object('status', 'khong-ton-tai', 'dau_so', h), v::text;
    v := api.verify_document(jsonb_build_object('id', gen_random_uuid()));
    ASSERT v = jsonb_build_object('status', 'khong-ton-tai', 'dau_so', h), v::text;
    ASSERT api.verify_document(jsonb_build_object('id', gen_random_uuid(), 'moc', one))
      = '{"status":"khong-xac-minh","khong_khop":["moc"]}'::jsonb;
    ASSERT api.verify_document(jsonb_build_object('id', t3, 'nho', one))
      = '{"status":"khong-xac-minh","khong_khop":["nho"]}'::jsonb;
    ASSERT api.verify_document(jsonb_build_object('id', t3, 'moc', one, 'nho', '"x"'::jsonb))
      = '{"status":"khong-xac-minh","khong_khop":["moc","nho"]}'::jsonb;
    ASSERT api.verify_document(jsonb_build_object('id', 'not-a-uuid', 'moc', one)) = '{"status":"khong-ton-tai"}'::jsonb, 'id is checked first';
    SET LOCAL ROLE app_service;
    ASSERT api.verify_document(jsonb_build_object('id', t3, 'moc', h))->'moc_khop' = 'true'::jsonb;
    ASSERT api.check_anchors(jsonb_build_object('moc', h)) = '{}';
    SET LOCAL ROLE app_user;
    BEGIN PERFORM api.check_anchors('{}'); ASSERT false, 'app_user must not check anchors';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- An empty ledger answers with the empty anchor.
DO $$ DECLARE empty jsonb := jsonb_build_object('seq', 0, 'hash', repeat('0', 32)); BEGIN
  BEGIN
    ALTER TABLE api.document_events DISABLE TRIGGER USER;
    DELETE FROM api.document_events;
    ALTER TABLE api.document_events ENABLE TRIGGER USER;
    ASSERT api.verify_document(jsonb_build_object('id', gen_random_uuid()))->'dau_so' = empty;
    ASSERT api.check_anchors(jsonb_build_object('moc', empty)) = '{}';
    ASSERT api.check_anchors(jsonb_build_object('moc', jsonb_build_object('seq', 1, 'hash', repeat('0', 32)))) = '{moc}';
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- An edit that leaves the stored hashes alone: only recomputing the chain sees it, from the edited line onwards.
DO $$ DECLARE target bigint; before_it jsonb; at_it jsonb; h jsonb; BEGIN
  BEGIN
    SELECT e.seq, jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO target, at_it
    FROM api.document_events e JOIN api.documents d ON d.id = e.document_id WHERE d.process_instance_id = 't3' AND e.kind = 'cap';
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO before_it FROM api.document_events e WHERE e.seq < target ORDER BY e.seq DESC LIMIT 1;
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO h FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    ASSERT api.check_anchors(jsonb_build_object('moc', at_it, 'nho', h)) = '{}';
    ALTER TABLE api.document_events DISABLE TRIGGER USER;
    UPDATE api.document_events SET actor = 'gia mao' WHERE seq = target;
    ALTER TABLE api.document_events ENABLE TRIGGER USER;
    ASSERT api.check_anchors(jsonb_build_object('moc', at_it)) = '{moc}', 'the edited line itself';
    ASSERT api.check_anchors(jsonb_build_object('nho', h)) = '{nho}', 'a line after it';
    ASSERT api.check_anchors(jsonb_build_object('moc', before_it)) = '{}', 'a line before it';
    ASSERT api.check_anchors(jsonb_build_object('moc', before_it, 'nho', h)) = '{nho}', 'one walk, two answers';
    -- A deleted line with nothing recomputed: every remaining line still hashes correctly, only prev_hash shows the gap.
    ALTER TABLE api.document_events DISABLE TRIGGER USER;
    DELETE FROM api.document_events WHERE seq = target;
    ALTER TABLE api.document_events ENABLE TRIGGER USER;
    ASSERT api.check_anchors(jsonb_build_object('nho', h)) = '{nho}', 'a line after the gap';
    ASSERT api.check_anchors(jsonb_build_object('moc', before_it)) = '{}', 'a line before the gap';
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- The attack in spec section 1: delete a revocation, recompute every later line. verify_ledger cannot see it; an
-- anchor from after the deleted line can.
DO $$ DECLARE a uuid; b uuid; gone bigint; gone_anchor jsonb; paper_a jsonb; witness jsonb; r api.document_events; prev text; next_hash text; BEGIN
  BEGIN
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO paper_a FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    a := api.issue_document(jsonb_build_object('process_instance_id', 't-moc-a', 'holder_id', 'nv.hcth', 'doc_type', 'phieu-xac-nhan-chung',
      'template', 'phieu-xac-nhan-chung', 'pdf_sha256', 'aa', 'approved_by', 'tp.hcth'));
    PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'phat hanh nham', 'actor', 'tp.hcth'));
    SELECT e.seq, jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO gone, gone_anchor
    FROM api.document_events e WHERE e.document_id = a AND e.kind = 'thu-hoi';
    b := api.issue_document(jsonb_build_object('process_instance_id', 't-moc-b', 'holder_id', 'nv.hcth', 'doc_type', 'phieu-xac-nhan-chung',
      'template', 'phieu-xac-nhan-chung', 'pdf_sha256', 'aa', 'approved_by', 'tp.hcth'));
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO witness FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    ASSERT api.check_anchors(jsonb_build_object('moc', paper_a, 'nho', witness)) = '{}', 'both match before the rewrite';
    ASSERT api.verify_document(jsonb_build_object('id', a, 'moc', paper_a, 'nho', witness))->>'status' = 'da-thu-hoi';

    ALTER TABLE api.document_events DISABLE TRIGGER USER;
    DELETE FROM api.document_events WHERE seq = gone;
    SELECT e.hash INTO prev FROM api.document_events e WHERE e.seq < gone ORDER BY e.seq DESC LIMIT 1;
    FOR r IN SELECT * FROM api.document_events e WHERE e.seq > gone ORDER BY e.seq LOOP
      next_hash := api.document_event_hash(prev, r.document_id, r.kind, r.reason, r.actor, r.at);
      UPDATE api.document_events SET prev_hash = prev, hash = next_hash WHERE seq = r.seq;
      prev := next_hash;
    END LOOP;
    ALTER TABLE api.document_events ENABLE TRIGGER USER;

    ASSERT api.verify_ledger()->>'ok' = 'true', 'the old weakness: a recomputed chain looks intact';
    ASSERT api.check_anchors(jsonb_build_object('moc', paper_a)) = '{}', 'an anchor from before the deleted line still matches';
    ASSERT api.check_anchors(jsonb_build_object('nho', witness)) = '{nho}', 'an anchor from after it does not';
    ASSERT api.check_anchors(jsonb_build_object('nho', gone_anchor)) = '{nho}', 'an anchor on the deleted line does not';
    -- The limit we document: A's own paper predates its revocation, so alone it cannot see the deletion.
    ASSERT api.verify_document(jsonb_build_object('id', a, 'moc', paper_a))->>'status' = 'hop-le';
    ASSERT api.verify_document(jsonb_build_object('id', a, 'moc', paper_a, 'nho', witness))
      = '{"status":"khong-xac-minh","khong_khop":["nho"]}'::jsonb;
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- Spec target: under 200 ms for 10 000 events. Fails only above a second, so a loaded CI machine does not flake.
DO $$ DECLARE d uuid; h jsonb; n bigint; t0 timestamptz; ms numeric; BEGIN
  BEGIN
    FOR i IN 1 .. 5000 LOOP
      d := api.issue_document(jsonb_build_object('process_instance_id', 'perf-' || i, 'holder_id', 'nv.hcth', 'doc_type', 'phieu-xac-nhan-chung',
        'template', 'phieu-xac-nhan-chung', 'pdf_sha256', 'aa', 'approved_by', 'tp.hcth'));
      PERFORM api.append_document_event(d, 'thu-hoi', 'perf', 'tp.hcth', clock_timestamp());
    END LOOP;
    SELECT jsonb_build_object('seq', e.seq, 'hash', left(e.hash, 32)) INTO h FROM api.document_events e ORDER BY e.seq DESC LIMIT 1;
    SELECT count(*) INTO n FROM api.document_events;
    t0 := clock_timestamp();
    ASSERT api.check_anchors(jsonb_build_object('moc', h)) = '{}';
    ms := extract(epoch FROM clock_timestamp() - t0) * 1000;
    RAISE NOTICE 'check_anchors over % events: % ms', n, round(ms);
    ASSERT ms < 1000, format('check_anchors took %s ms', round(ms));
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
END $$;
-- Rewriting a document row breaks the chain at its 'cap' event.
DO $$ DECLARE v jsonb; target bigint; BEGIN
  SELECT e.seq INTO target FROM api.document_events e JOIN api.documents d ON d.id = e.document_id
  WHERE d.process_instance_id = 't3' AND e.kind = 'cap';
  ASSERT (api.verify_ledger()->>'ok')::bool;
  BEGIN
    SET LOCAL session_replication_role = replica;
    UPDATE api.documents SET pdf_sha256 = 'gia mao' WHERE process_instance_id = 't3';
    SET LOCAL session_replication_role = origin;
    v := api.verify_ledger();
    ASSERT NOT (v->>'ok')::bool AND (v->>'first_broken_seq')::bigint = target, v::text;
    RAISE EXCEPTION 'undo';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM = 'undo', SQLERRM; END;
  ASSERT (api.verify_ledger()->>'ok')::bool, 'undone';
END $$;
-- The organization's name is sealed with the paper; a row from before it answers none, and hashes do not move.
SET LOCAL ROLE app_service;
DO $$ DECLARE a uuid; v jsonb; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 'org-1', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'x', 'template', 'phieu-xac-nhan-chung', 'metadata', jsonb_build_object('org_name', 'Công ty Ánh Dương')));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v ->> 'org_name' = 'Công ty Ánh Dương', v::text;
  ASSERT NOT (v ? 'metadata'), 'only the name leaves the metadata';
  a := api.issue_document(jsonb_build_object('process_instance_id', 'org-2', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'x', 'template', 'phieu-xac-nhan-chung'));
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT NOT (v ? 'org_name'), 'an older paper has no sealed name: ' || v::text;
  ASSERT (api.verify_ledger() ->> 'ok')::bool;
END $$;
-- Re-issue: only a revoked document, once; the public page shows the revocation's kind, never its note, and links the two.
DO $$ DECLARE a uuid; b uuid; v jsonb; first jsonb := jsonb_build_object('process_instance_id', 'cap-lai-1', 'holder_id', 'nobody',
    'doc_type', 'khac', 'pdf_sha256', 'ab', 'approved_by', 'tp', 'issuer_group', 'tp', 'template', 'phieu-xac-nhan-chung');
  again jsonb; BEGIN
  a := api.issue_document(first);
  again := jsonb_build_object('replaces', a, 'pdf_sha256', 'cd', 'note', 'Sửa: Mã số thuế', 'actor', 'tp2');
  BEGIN PERFORM api.reissue_document(again); ASSERT false, 'not revoked yet';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'cap-lai:%', SQLERRM; END;
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'Thông tin trên văn bản sai: ghi sai mã số thuế', 'actor', 'tp'));
  b := api.reissue_document(again);
  ASSERT b <> a;
  ASSERT api.issue_document(first) = a, 'a retried first issue still answers the first document';
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v ->> 'revoke_kind' = 'Thông tin trên văn bản sai' AND v ->> 'replaced_by' = b::text, v::text;
  ASSERT position('ghi sai' IN v::text) = 0, 'the note stays inside';
  v := api.verify_document(jsonb_build_object('id', b));
  ASSERT v ->> 'status' = 'hop-le' AND v ->> 'replaces' = a::text AND NOT (v ? 'replaced_by'), v::text;
  ASSERT (SELECT actor FROM api.document_events WHERE document_id = b) = 'tp2';
  BEGIN PERFORM api.reissue_document(again); ASSERT false, 'replaced twice';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'cap-lai:%', SQLERRM; END;
  -- A reason from before the kinds shows no kind.
  a := api.issue_document(jsonb_build_object('process_instance_id', 'cap-lai-cu', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'tp', 'template', 'phieu-xac-nhan-chung'));
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'Cấp nhầmlẫn kiểu cũ', 'actor', 'tp'));
  ASSERT NOT (api.verify_document(jsonb_build_object('id', a)) ? 'revoke_kind');
  ASSERT (api.verify_ledger() ->> 'ok')::bool;
END $$;
-- A re-issue of a budgeted slip: no more money than originally approved, the same unit.
DO $$ DECLARE a uuid; b uuid; c uuid; BEGIN
  a := api.issue_document(jsonb_build_object('process_instance_id', 'cap-lai-2', 'holder_id', 'nobody', 'doc_type', 'khac', 'pdf_sha256', 'ab',
    'approved_by', 'tp', 'issuer_group', 'ban-giam-doc', 'template', 'phieu-phe-duyet', 'metadata', jsonb_build_object('don_vi', 'x', 'so_tien', 100)));
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'Cấp nhầm', 'actor', 'tp'));
  BEGIN PERFORM api.reissue_document(jsonb_build_object('replaces', a, 'pdf_sha256', 'cd', 'note', 'n', 'actor', 'tp',
    'metadata', jsonb_build_object('don_vi', 'x', 'so_tien', 101))); ASSERT false, 'more money';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'cap-lai:%', SQLERRM; END;
  BEGIN PERFORM api.reissue_document(jsonb_build_object('replaces', a, 'pdf_sha256', 'cd', 'note', 'n', 'actor', 'tp',
    'metadata', jsonb_build_object('don_vi', 'y', 'so_tien', 100))); ASSERT false, 'another unit';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'cap-lai:%', SQLERRM; END;
  b := api.reissue_document(jsonb_build_object('replaces', a, 'pdf_sha256', 'cd', 'note', 'n', 'actor', 'tp',
    'metadata', jsonb_build_object('don_vi', 'x', 'so_tien', 80)));
  ASSERT b IS NOT NULL;
  PERFORM api.revoke_document(jsonb_build_object('id', b, 'reason', 'Thông tin trên văn bản sai: gõ nhầm số tiền', 'actor', 'tp'));
  c := api.reissue_document(jsonb_build_object('replaces', b, 'pdf_sha256', 'ef', 'note', 'n2', 'actor', 'tp',
    'metadata', jsonb_build_object('don_vi', 'x', 'so_tien', 95)));
  ASSERT c IS NOT NULL, 'second re-issue may correct upward within the original approved amount';
  PERFORM api.revoke_document(jsonb_build_object('id', c, 'reason', 'Cấp nhầm', 'actor', 'tp'));
  BEGIN PERFORM api.reissue_document(jsonb_build_object('replaces', c, 'pdf_sha256', '11', 'note', 'n3', 'actor', 'tp',
    'metadata', jsonb_build_object('don_vi', 'x', 'so_tien', 101))); ASSERT false, 'more than originally approved';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE 'cap-lai:%', SQLERRM; END;
END $$;
RESET ROLE;
DO $$ DECLARE v jsonb; BEGIN
  BEGIN UPDATE api.document_events SET reason = 'x'; ASSERT false, 'update must fail';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE '%append-only%'; END;
  BEGIN DELETE FROM api.documents; ASSERT false, 'delete must fail';
  EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM LIKE '%append-only%'; END;
  ALTER TABLE api.document_events DISABLE TRIGGER USER;
  UPDATE api.document_events SET reason = 'gia mao' WHERE seq = (SELECT max(seq) FROM api.document_events);
  ALTER TABLE api.document_events ENABLE TRIGGER USER;
  v := api.verify_ledger();
  ASSERT NOT (v->>'ok')::bool AND (v->>'first_broken_seq')::bigint = (SELECT max(seq) FROM api.document_events), v::text;
END $$;
ROLLBACK;
