-- SPDX-License-Identifier: Apache-2.0
BEGIN;
SET LOCAL ROLE app_service;
DO $$ DECLARE a uuid; b uuid; v jsonb; BEGIN
  a := api.issue_document('{"process_instance_id":"t1","student_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ab","approved_by":"canbo.ctsv","is_exception":false}');
  b := api.issue_document('{"process_instance_id":"t1","student_id":"2280600001","doc_type":"vay-von","pdf_sha256":"ab","approved_by":"canbo.ctsv","is_exception":false}');
  ASSERT a = b, 'idempotent per process';
  ASSERT NOT (api.check_eligibility('{"initiator":"2280600001","docType":"vay-von"}')->>'ok')::bool, 'quota used';
  ASSERT (api.check_eligibility('{"initiator":"2280600001","docType":"xe-buyt"}')->>'ok')::bool, 'no quota for bus';
  v := api.verify_document(jsonb_build_object('id', a));
  ASSERT v->>'status' = 'hop-le' AND v->>'student_tail' = '0001' AND v ? 'name_short' AND NOT v ? 'full_name';
  ASSERT api.verify_document(jsonb_build_object('id', a, 'at', now() + interval '31 days'))->>'status' = 'het-han';
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'test', 'actor', 'canbo.ctsv'));
  ASSERT api.verify_document(jsonb_build_object('id', a))->>'status' = 'da-thu-hoi';
  ASSERT (api.check_eligibility('{"initiator":"2280600001","docType":"vay-von"}')->>'ok')::bool, 'revoke frees quota';
  ASSERT api.verify_document(jsonb_build_object('id', gen_random_uuid()))->>'status' = 'khong-ton-tai';
  ASSERT (api.verify_ledger()->>'ok')::bool;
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
  ASSERT NOT (api.check_eligibility('{"initiator":"2280600003","docType":"vay-von"}')->>'ok')::bool;
  ASSERT (api.check_eligibility('{"initiator":"2280600003","docType":"nvqs"}')->>'ok')::bool;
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
  ASSERT (SELECT count(*) FROM api.document_list WHERE student_id <> '2280600001') = 0;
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
  ASSERT (SELECT count(*) FROM api.document_list WHERE student_id = '2280600003') >= 1;
END $$;

-- Owner level: the trigger itself blocks UPDATE/DELETE; tampering breaks the chain.
RESET ROLE;
-- student_changed: a live document whose student became disciplined is flagged (claims are still ctsv).
DO $$ DECLARE a uuid; BEGIN
  a := api.issue_document('{"process_instance_id":"t7","student_id":"2280600004","doc_type":"xe-buyt","pdf_sha256":"ef","approved_by":"canbo.ctsv","is_exception":false}');
  ASSERT NOT (SELECT student_changed FROM api.document_list WHERE id = a);
  INSERT INTO ctsv.ho_so (mssv, bi_ky_luat) VALUES ('2280600004', true) ON CONFLICT (mssv) DO UPDATE SET bi_ky_luat = true;
  ASSERT (SELECT student_changed FROM api.document_list WHERE id = a);
  PERFORM api.revoke_document(jsonb_build_object('id', a, 'reason', 'r', 'actor', 'canbo.ctsv'));
  ASSERT NOT (SELECT student_changed FROM api.document_list WHERE id = a), 'revoked documents are not flagged';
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
