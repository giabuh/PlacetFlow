-- SPDX-License-Identifier: Apache-2.0
BEGIN;
-- As the owner: a unit, requests of process 'bh-test' (live, imported, old, bad date, no reasons, one closed) and their decisions.
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Unit:bh-u', 'Unit', 'Phòng thử', 'org', '{}', now());
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from)
SELECT 'Request:bh-' || v.k, 'Request', v.k, 'org', v.props, now()
FROM (VALUES
  ('live',  jsonb_build_object('process', 'bh-test', 'unit', 'bh-u', 'category', 'thiet-bi', 'amount', 25000000, 'submittedAt', to_char(current_date - 5, 'YYYY-MM-DD'))),
  ('imp',   jsonb_build_object('process', 'bh-test', 'unit', 'bh-x', 'category', 'in', 'amount', 300, 'decidedAt', to_char(current_date - 10, 'YYYY-MM-DD'))),
  ('old',   jsonb_build_object('process', 'bh-test', 'unit', 'bh-u', 'submittedAt', to_char(current_date - 400, 'YYYY-MM-DD'))),
  ('bad',   jsonb_build_object('process', 'bh-test', 'unit', 'bh-u', 'submittedAt', '31/12/2026')),
  ('none',  jsonb_build_object('process', 'bh-test', 'unit', 'bh-u', 'amount', 'abc', 'submittedAt', to_char(current_date - 1, 'YYYY-MM-DD'))),
  ('other', jsonb_build_object('process', 'khac', 'unit', 'bh-u', 'submittedAt', to_char(current_date - 1, 'YYYY-MM-DD')))) v(k, props);
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to)
VALUES ('Request:bh-closed', 'Request', 'c', 'org', jsonb_build_object('process', 'bh-test', 'submittedAt', to_char(current_date, 'YYYY-MM-DD')), now() - interval '1 day', now());
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from)
SELECT 'Decision:bh-' || v.k, 'Decision', v.k, 'org', jsonb_build_object('decision', v.dec, 'reason', v.rs), now()
FROM (VALUES ('l1', 'tu-choi', ' Thiếu báo giá '), ('l2', 'duyet', 'Đạt'), ('i1', 'bo-sung', 'Thiếu hợp đồng'), ('o1', 'tu-choi', 'Quá hạn'),
  ('n1', 'tu-choi', '   '), ('n2', 'bo-sung', NULL), ('x1', 'tu-choi', 'Lý do bị loại')) v(k, dec, rs);
INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES
  ('Decision:bh-l1', 'Request:bh-live', 'on', now()), ('Decision:bh-l2', 'Request:bh-live', 'on', now()),
  ('Decision:bh-i1', 'Request:bh-imp', 'on', now()), ('Decision:bh-o1', 'Request:bh-old', 'on', now()),
  ('Decision:bh-n1', 'Request:bh-none', 'on', now()), ('Decision:bh-n2', 'Request:bh-none', 'on', now());
INSERT INTO ekg.edge (src, dst, kind, valid_from, valid_to) VALUES ('Decision:bh-x1', 'Request:bh-live', 'on', now() - interval '1 day', now());

SET LOCAL ROLE app_service;
DO $$ DECLARE r jsonb; BEGIN
  r := api.ekg_bai_hoc_nguon(jsonb_build_object('quy_trinh', 'bh-test', 'tu', to_char(current_date - 365, 'YYYY-MM-DD')));
  ASSERT jsonb_array_length(r) = 3, r::text;                                  -- live, imp, none; not old, bad, other, closed
  ASSERT r -> 0 ->> 'key' = 'Request:bh-none' AND r -> 1 ->> 'key' = 'Request:bh-live' AND r -> 2 ->> 'key' = 'Request:bh-imp', 'newest first';
  ASSERT r -> 0 -> 'reasons' = '[]' AND r -> 0 -> 'amount' = 'null', 'empty reasons excluded, bad amount null';
  ASSERT jsonb_array_length(r -> 1 -> 'reasons') = 1 AND r -> 1 -> 'reasons' -> 0 = '{"decision":"tu-choi","reason":"Thiếu báo giá"}', r -> 1 ->> 'reasons';
  ASSERT r -> 1 ->> 'unit_label' = 'Phòng thử' AND r -> 1 ->> 'unit' = 'bh-u' AND r -> 1 ->> 'category' = 'thiet-bi' AND (r -> 1 ->> 'amount')::numeric = 25000000, 'live row';
  ASSERT r -> 1 ->> 'at' = to_char(current_date - 5, 'YYYY-MM-DD'), 'at';
  ASSERT r -> 2 ->> 'unit_label' IS NULL AND r -> 2 ->> 'at' = to_char(current_date - 10, 'YYYY-MM-DD') AND r -> 2 -> 'reasons' -> 0 ->> 'decision' = 'bo-sung', 'imported row falls back to decidedAt';
  r := api.ekg_bai_hoc_nguon(jsonb_build_object('quy_trinh', 'bh-test', 'tu', to_char(current_date - 500, 'YYYY-MM-DD')));
  ASSERT jsonb_array_length(r) = 4, 'a wider window adds the old request';
  ASSERT api.ekg_bai_hoc_nguon('{"quy_trinh":"khong-co","tu":"2020-01-01"}') = '[]', 'nothing';
  -- 22023 cases
  BEGIN PERFORM api.ekg_bai_hoc_nguon('{"tu":"2020-01-01"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_bai_hoc_nguon('{"quy_trinh":"a","tu":"hôm qua"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"khoa":"k","nguoi":"u"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","nguoi":"u"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu(jsonb_build_object('quy_trinh', 'a', 'khoa', repeat('x', 301), 'nguoi', 'u')); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k","nguoi":"u","an":"true"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k","nguoi":"u","luat":[1]}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k","nguoi":"u","phien_ban":1.5}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k","nguoi":"u","phien_ban":"3"}'); ASSERT false; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  -- upsert changes only the given keys
  r := api.bai_hoc_luu('{"quy_trinh":"bh-test","khoa":"thieu bao gia","nguoi":"a","an":true}');
  ASSERT (r ->> 'an')::boolean AND r -> 'luat' = 'null' AND r -> 'phien_ban' = 'null' AND r ->> 'nguoi' = 'a', r::text;
  r := api.bai_hoc_luu('{"quy_trinh":"bh-test","khoa":"thieu bao gia","nguoi":"b","luat":{"text":"t","min":1},"phien_ban":4}');
  ASSERT (r ->> 'an')::boolean AND r -> 'luat' ->> 'text' = 't' AND (r ->> 'phien_ban')::int = 4 AND r ->> 'nguoi' = 'b', 'an kept: ' || r::text;
  r := api.bai_hoc_luu('{"quy_trinh":"bh-test","khoa":"thieu bao gia","nguoi":"b","an":false}');
  ASSERT NOT (r ->> 'an')::boolean AND r -> 'luat' ->> 'text' = 't' AND (r ->> 'phien_ban')::int = 4, 'luat kept: ' || r::text;
  ASSERT (SELECT count(*) FROM api.bai_hoc WHERE quy_trinh = 'bh-test') = 1, 'one row';
END $$;

RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.ekg_bai_hoc_nguon('{"quy_trinh":"bh-test","tu":"2020-01-01"}'); ASSERT false, 'a user cannot read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.bai_hoc_luu('{"quy_trinh":"a","khoa":"k","nguoi":"u"}'); ASSERT false, 'a user cannot write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.bai_hoc; ASSERT false, 'a user cannot select the table'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
