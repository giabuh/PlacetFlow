-- SPDX-License-Identifier: Apache-2.0
-- The digital twin reads (017_ekg_ban_sao.sql): invoker rights, so the row-level security of ekg.node / ekg.edge decides what a
-- director and a process admin see; the skeleton and its fill order; as of a date; accent-free search; the node panel; keyset
-- export; errors and grants. The graph is emptied inside the transaction and everything is undone by the ROLLBACK.
BEGIN;
DELETE FROM ekg.edge;
DELETE FROM ekg.node;
DELETE FROM ekg.scope_grant;
INSERT INTO ekg.scope_grant (scope, role) VALUES ('unit:bs-a', 'ban-giam-doc');
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Organization:bs', 'Organization', 'Tổ chức thử', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-a', 'Unit', 'Đơn vị A thử', 'org', '{"code": "bs-a"}', now() - interval '30 days'),
  ('Process:bs-p', 'Process', 'Quy trình thử', 'org', '{"key": "bs-p"}', now() - interval '30 days'),
  ('Budget:bs-a:2026', 'Budget', 'Ngân sách A 2026', 'unit:bs-a', '{"unit": "bs-a", "year": 2026, "limit": 1000}', now() - interval '30 days'),
  ('Person:bs-1', 'Person', 'Người một', 'org', '{"username": "bs-1"}', now() - interval '30 days'),
  ('Person:bs-2', 'Person', 'Người hai', 'org', '{"username": "bs-2"}', now() - interval '30 days'),
  ('Vendor:bs-r', 'Vendor', 'Nhà cung cấp kín', 'restricted', '{}', now() - interval '30 days'),
  ('Request:pi:bs-1', 'Request', 'Hồ sơ một', 'org', '{"unit": "bs-a"}', now() - interval '30 days'),
  ('Request:pi:bs-hid', 'Request', 'Hồ sơ kín', 'process:bs-hid', '{"unit": "bs-a"}', now() - interval '30 days'),
  ('Record:bs-1', 'Record', 'Bản ghi', 'org', '{}', now() - interval '30 days'),
  -- A node with two versions, and one created after the date the as-of cases ask for.
  ('Unit:bs-v', 'Unit', 'Phòng Marketing', 'org', '{}', now() - interval '5 days'),
  ('Unit:bs-new', 'Unit', 'Phòng mới lập', 'org', '{}', now() - interval '1 day'),
  ('Unit:bs-k', 'Unit', 'Khối phòng marketing', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-pct', 'Unit', '100% đạt', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-pct2', 'Unit', '100 đạt', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-us', 'Unit', 'a_b', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-us2', 'Unit', 'axb', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-bs', 'Unit', 'Tên x\y', 'org', '{}', now() - interval '30 days'),
  ('Unit:bs-hub', 'Unit', 'Trung tâm', 'org', '{}', now() - interval '30 days');
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to)
  VALUES ('Unit:bs-v', 'Unit', 'Phòng Cũ Marketing', 'org', '{}', now() - interval '10 days', now() - interval '5 days');
-- Readable now, but unreadable until 2 days ago: a unit and a request (the request is not in the skeleton, so it counts in 'an').
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to) VALUES
  ('Unit:bs-gone', 'Unit', 'Đơn vị lộ muộn', 'unit:bs-sec', '{}', now() - interval '30 days', now() - interval '2 days'),
  ('Request:pi:bs-gone', 'Request', 'Hồ sơ lộ muộn', 'process:bs-hid', '{"unit": "bs-a"}', now() - interval '30 days', now() - interval '2 days');
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Unit:bs-gone', 'Unit', 'Đơn vị lộ muộn', 'org', '{}', now() - interval '2 days'),
  ('Request:pi:bs-gone', 'Request', 'Hồ sơ lộ muộn', 'org', '{"unit": "bs-a"}', now() - interval '2 days');
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from)
  SELECT 'Person:bs-m' || i, 'Person', 'Cùng nhãn ' || lpad(i::text, 2, '0'), 'org', '{}', now() - interval '30 days' FROM generate_series(1, 25) i;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from)
  SELECT 'Person:bs-h' || i, 'Person', 'Liên kết ' || lpad(i::text, 2, '0'), 'org', '{}', now() - interval '30 days' FROM generate_series(1, 70) i;
INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES
  ('Budget:bs-a:2026', 'Unit:bs-a', 'ofUnit', now() - interval '30 days'),
  ('Person:bs-1', 'Unit:bs-a', 'memberOf', now() - interval '30 days'),
  ('Person:bs-1', 'Person:bs-2', 'sharesContact', now() - interval '30 days'),
  ('Person:bs-1', 'Record:bs-1', 'sharesContact', now() - interval '30 days'),
  ('Request:pi:bs-1', 'Unit:bs-a', 'ofUnit', now() - interval '30 days'),
  ('Request:pi:bs-1', 'Budget:bs-a:2026', 'chargedTo', now() - interval '30 days'),
  ('Request:pi:bs-1', 'Vendor:bs-r', 'pays', now() - interval '30 days'),
  ('Request:pi:bs-hid', 'Unit:bs-a', 'ofUnit', now() - interval '30 days'),
  ('Request:pi:bs-gone', 'Unit:bs-a', 'ofUnit', now() - interval '30 days'),
  ('Unit:bs-gone', 'Unit:bs-a', 'subOrganizationOf', now() - interval '30 days'),
  ('Person:bs-2', 'Unit:bs-gone', 'memberOf', now() - interval '30 days');
INSERT INTO ekg.edge (src, dst, kind, valid_from) SELECT 'Person:bs-h' || i, 'Unit:bs-hub', 'memberOf', now() - interval '30 days'
  FROM generate_series(1, 70) i;

-- 0. bo_dau: every Vietnamese vowel with its tones in both cases, and đ.
DO $$ BEGIN
  ASSERT ekg.bo_dau('àáảãạằắẳẵặầấẩẫậaăâ') = 'aaaaaaaaaaaaaaaaaa', 'vowel a lower';
  ASSERT ekg.bo_dau('ÀÁẢÃẠẰẮẲẴẶẦẤẨẪẬAĂÂ') = 'aaaaaaaaaaaaaaaaaa', 'vowel a upper';
  ASSERT ekg.bo_dau('èéẻẽẹềếểễệeê') = 'eeeeeeeeeeee', 'vowel e lower';
  ASSERT ekg.bo_dau('ÈÉẺẼẸỀẾỂỄỆEÊ') = 'eeeeeeeeeeee', 'vowel e upper';
  ASSERT ekg.bo_dau('ìíỉĩịi') = 'iiiiii', 'vowel i lower';
  ASSERT ekg.bo_dau('ÌÍỈĨỊI') = 'iiiiii', 'vowel i upper';
  ASSERT ekg.bo_dau('òóỏõọồốổỗộờớởỡợoôơ') = 'oooooooooooooooooo', 'vowel o lower';
  ASSERT ekg.bo_dau('ÒÓỎÕỌỒỐỔỖỘỜỚỞỠỢOÔƠ') = 'oooooooooooooooooo', 'vowel o upper';
  ASSERT ekg.bo_dau('ùúủũụừứửữựuư') = 'uuuuuuuuuuuu', 'vowel u lower';
  ASSERT ekg.bo_dau('ÙÚỦŨỤỪỨỬỮỰUƯ') = 'uuuuuuuuuuuu', 'vowel u upper';
  ASSERT ekg.bo_dau('ỳýỷỹỵy') = 'yyyyyy', 'vowel y lower';
  ASSERT ekg.bo_dau('ỲÝỶỸỴY') = 'yyyyyy', 'vowel y upper';
  ASSERT ekg.bo_dau('Đường Điện Biên Phủ đ') = 'duong dien bien phu d', 'đ, Đ and plain letters';
  ASSERT ekg.bo_dau('') = '' AND ekg.bo_dau(NULL) IS NULL, 'edges';
END $$;

-- 1. A director (budget grant): sees the Budget and its edges, never the restricted Vendor or a sharesContact edge.
SELECT set_config('request.jwt.claims', '{"preferred_username": "bs-dir", "realm_access": {"roles": ["ban-giam-doc"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE
  k jsonb := api.ekg_ban_sao_khung('{}');
  n jsonb;
  x jsonb;
  tm jsonb;
BEGIN
  ASSERT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Budget:bs-a:2026")'), 'the director sees the Budget';
  ASSERT jsonb_path_exists(k, '$.edges[*] ? (@.src == "Budget:bs-a:2026" && @.dst == "Unit:bs-a" && @.kind == "ofUnit")'), 'and its edge';
  ASSERT NOT jsonb_path_exists(k, '$.nodes[*] ? (@.kind == "Request" || @.kind == "Record" || @.key == "Vendor:bs-r")'), 'no history, no hidden vendor';
  ASSERT NOT jsonb_path_exists(k, '$.edges[*] ? (@.kind == "sharesContact")'), 'no sharesContact in the skeleton';
  ASSERT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Unit:bs-new")'), 'a current node is drawn';
  ASSERT NOT (k ->> 'limited')::boolean, 'not limited';
  -- the fill order: Organization first, then Unit, Process, Budget, Person
  ASSERT k -> 'nodes' -> 0 ->> 'kind' = 'Organization', 'Organization first';
  ASSERT (SELECT bool_and(a.pos <= a.nxt) FROM (SELECT array_position(ARRAY['Organization', 'Unit', 'Process', 'Budget', 'Category',
      'DataSource', 'Policy', 'Clause', 'Step', 'Role', 'Rule', 'Vendor', 'Person'], e ->> 'kind') AS pos,
      lead(array_position(ARRAY['Organization', 'Unit', 'Process', 'Budget', 'Category', 'DataSource', 'Policy', 'Clause', 'Step',
      'Role', 'Rule', 'Vendor', 'Person'], e ->> 'kind')) OVER (ORDER BY i) AS nxt
    FROM jsonb_array_elements(k -> 'nodes') WITH ORDINALITY t(e, i)) a WHERE a.nxt IS NOT NULL), 'nodes follow the fill order';
  -- an: only readable, undrawn ends (Request:pi:bs-1 yes, the hidden request no, Record via sharesContact no)
  ASSERT (SELECT (e ->> 'an')::int FROM jsonb_array_elements(k -> 'nodes') e WHERE e ->> 'key' = 'Unit:bs-a') = 2, 'an of the unit';
  ASSERT (SELECT (e ->> 'an')::int FROM jsonb_array_elements(k -> 'nodes') e WHERE e ->> 'key' = 'Budget:bs-a:2026') = 1, 'an of the budget';
  ASSERT (SELECT (e ->> 'an')::int FROM jsonb_array_elements(k -> 'nodes') e WHERE e ->> 'key' = 'Person:bs-1') = 0, 'sharesContact does not count';

  n := api.ekg_ban_sao_nut('{"key": "Budget:bs-a:2026"}');
  ASSERT n ->> 'kind' = 'Budget' AND (n ->> 'total')::int = 2, 'the Budget node and its two links';
  ASSERT jsonb_path_exists(n, '$.links[*] ? (@.canh == "chargedTo" && @.huong == "vao" && @.key == "Request:pi:bs-1")'), 'in link';
  ASSERT jsonb_path_exists(n, '$.links[*] ? (@.canh == "ofUnit" && @.huong == "ra" && @.key == "Unit:bs-a")'), 'out link';
  ASSERT n ->> 'tu' IS NOT NULL AND n ? 'source' AND n -> 'props' ->> 'unit' = 'bs-a';
  ASSERT api.ekg_ban_sao_nut('{"key": "Vendor:bs-r"}') IS NULL, 'a restricted vendor is null';
  ASSERT api.ekg_ban_sao_nut('{"key": "Request:pi:bs-hid"}') IS NULL, 'a hidden request is null';
  ASSERT api.ekg_ban_sao_nut('{"key": "Nope:x"}') IS NULL, 'an unknown key is null';
  n := api.ekg_ban_sao_nut('{"key": "Request:pi:bs-1"}');
  ASSERT (n ->> 'total')::int = 2 AND NOT jsonb_path_exists(n, '$.links[*] ? (@.key == "Vendor:bs-r")'), 'no link to the restricted vendor';
  n := api.ekg_ban_sao_nut('{"key": "Person:bs-1"}');
  ASSERT (n ->> 'total')::int = 1 AND NOT jsonb_path_exists(n, '$.links[*] ? (@.canh == "sharesContact")'), 'no sharesContact link';
  n := api.ekg_ban_sao_nut('{"key": "Unit:bs-hub"}');
  ASSERT jsonb_array_length(n -> 'links') = 60 AND (n ->> 'total')::int = 70, 'links capped at 60, real total';

  -- export: complete keyset paging with no duplicates, no sharesContact, no hidden rows
  x := api.ekg_ban_sao_xuat('{"phan": "nut", "gioiHan": 500}');
  ASSERT jsonb_path_exists(x, '$.rows[*] ? (@.key == "Budget:bs-a:2026")'), 'the director exports the Budget';
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.key == "Vendor:bs-r" || @.key == "Request:pi:bs-hid")'), 'no hidden node in the export';
  x := api.ekg_ban_sao_xuat('{"phan": "nut", "gioiHan": 5000}'); -- the largest page is accepted; 5001 is refused below
  x := api.ekg_ban_sao_xuat('{"phan": "canh", "gioiHan": 500}');
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.kind == "sharesContact")'), 'no sharesContact in the export';
  ASSERT jsonb_path_exists(x, '$.rows[*] ? (@.dst == "Budget:bs-a:2026")'), 'the Budget edge is exported';
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.dst == "Vendor:bs-r")'), 'no edge to the restricted vendor';

  -- search: accents, literal %, _ and \, order, cap, bounds
  tm := api.ekg_ban_sao_tim('{"q": "phong marketing"}');
  ASSERT tm -> 0 ->> 'key' = 'Unit:bs-v' AND tm -> 1 ->> 'key' = 'Unit:bs-k' AND jsonb_array_length(tm) = 2, 'accent-free, prefix first, old version out';
  ASSERT jsonb_array_length(api.ekg_ban_sao_tim('{"q": "PHÒNG MARKETING"}')) = 2, 'upper case folds';
  ASSERT api.ekg_ban_sao_tim('{"q": "0% d"}') = '[{"key": "Unit:bs-pct", "kind": "Unit", "label": "100% đạt"}]', '% is literal';
  ASSERT api.ekg_ban_sao_tim('{"q": "a_b"}') -> 0 ->> 'key' = 'Unit:bs-us' AND jsonb_array_length(api.ekg_ban_sao_tim('{"q": "a_b"}')) = 1, '_ is literal';
  ASSERT api.ekg_ban_sao_tim(jsonb_build_object('q', 'x\y')) -> 0 ->> 'key' = 'Unit:bs-bs', '\ is literal';
  ASSERT api.ekg_ban_sao_tim('{"q": "Budget:bs-a:2026"}') -> 0 ->> 'key' = 'Budget:bs-a:2026', 'an exact key';
  ASSERT jsonb_array_length(api.ekg_ban_sao_tim('{"q": "cung nhan"}')) = 20, 'capped at 20';
  ASSERT jsonb_array_length(api.ekg_ban_sao_tim('{"q": "cung nhan", "loai": "Unit"}')) = 0, 'loai filters';
  ASSERT api.ekg_ban_sao_tim('{"q": "nha cung cap kin"}') = '[]', 'no restricted vendor in search';
  ASSERT api.ekg_ban_sao_tim('{"q": "phong cu marketing"}') = '[]', 'closed rows are not searched';
  ASSERT jsonb_array_length(api.ekg_ban_sao_tim('{"q": "  ab  "}')) = 0, 'trimmed';
END $$;

-- 1b. Keyset paging walks every readable row once.
DO $$
DECLARE
  ph text;
  sau bigint;
  r jsonb;
  ids bigint[];
  want int;
BEGIN
  FOREACH ph IN ARRAY ARRAY['nut', 'canh'] LOOP
    ids := '{}'; sau := NULL;
    LOOP
      r := api.ekg_ban_sao_xuat(jsonb_build_object('phan', ph, 'gioiHan', 40) || CASE WHEN sau IS NULL THEN '{}' ELSE jsonb_build_object('sau', sau) END);
      EXIT WHEN jsonb_array_length(r -> 'rows') = 0;
      ASSERT jsonb_array_length(r -> 'rows') <= 40;
      ids := ids || ARRAY(SELECT (e ->> 'id')::bigint FROM jsonb_array_elements(r -> 'rows') e);
      sau := (r ->> 'sau')::bigint;
    END LOOP;
    want := CASE ph WHEN 'nut' THEN (SELECT count(*) FROM ekg.node WHERE valid_to IS NULL)
                    ELSE (SELECT count(*) FROM ekg.edge WHERE valid_to IS NULL AND kind <> 'sharesContact') END;
    ASSERT cardinality(ids) = want AND (SELECT count(DISTINCT i) FROM unnest(ids) i) = want AND want > 40, 'complete paging of ' || ph;
  END LOOP;
  ASSERT api.ekg_ban_sao_xuat('{"phan": "nut", "sau": 999999999999}') = '{"rows": [], "sau": null}', 'past the end';
END $$;

-- 2. A process admin without budget grants: no Budget, no edge to it, in any of the four reads.
SELECT set_config('request.jwt.claims', '{"preferred_username": "bs-adm", "realm_access": {"roles": ["quan-tri-quy-trinh"]}}', true);
DO $$
DECLARE
  k jsonb := api.ekg_ban_sao_khung('{}');
  n jsonb;
  x jsonb;
BEGIN
  ASSERT NOT jsonb_path_exists(k, '$.nodes[*] ? (@.kind == "Budget")'), 'no Budget in the skeleton';
  ASSERT NOT jsonb_path_exists(k, '$.edges[*] ? (@.src like_regex "^Budget:" || @.dst like_regex "^Budget:")'), 'no edge to a Budget';
  ASSERT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Unit:bs-a")'), 'but the unit';
  ASSERT (SELECT (e ->> 'an')::int FROM jsonb_array_elements(k -> 'nodes') e WHERE e ->> 'key' = 'Unit:bs-a') = 2, 'an without the budget';
  ASSERT api.ekg_ban_sao_nut('{"key": "Budget:bs-a:2026"}') IS NULL, 'the Budget node is null';
  n := api.ekg_ban_sao_nut('{"key": "Unit:bs-a"}');
  ASSERT NOT jsonb_path_exists(n, '$.links[*] ? (@.kind == "Budget")'), 'the unit has no Budget link';
  ASSERT api.ekg_ban_sao_tim('{"q": "ngan sach a"}') = '[]', 'no Budget in search';
  x := api.ekg_ban_sao_xuat('{"phan": "nut"}');
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.kind == "Budget")'), 'no Budget row in the export';
  x := api.ekg_ban_sao_xuat('{"phan": "canh"}');
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.src like_regex "^Budget:" || @.dst like_regex "^Budget:")'), 'no edge whose far end is a Budget';
  ASSERT NOT jsonb_path_exists(x, '$.rows[*] ? (@.kind == "sharesContact")');
END $$;

-- 3. As of a date: the old version of a re-labelled node, and a node created later is hidden.
DO $$
DECLARE
  d text := to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 7, 'YYYY-MM-DD');
  k jsonb;
BEGIN
  k := api.ekg_ban_sao_khung(jsonb_build_object('ngay', d));
  ASSERT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Unit:bs-v" && @.label == "Phòng Cũ Marketing")'), 'the old label in the skeleton';
  ASSERT NOT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Unit:bs-new")'), 'a later node is hidden';
  ASSERT api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-v', 'ngay', d)) ->> 'label' = 'Phòng Cũ Marketing', 'nut as of';
  ASSERT api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-new', 'ngay', d)) IS NULL, 'nut of a later node';
  ASSERT api.ekg_ban_sao_nut('{"key": "Unit:bs-v"}') ->> 'label' = 'Phòng Marketing', 'today: the new label';
  ASSERT jsonb_path_exists(api.ekg_ban_sao_xuat(jsonb_build_object('phan', 'nut', 'ngay', d)), '$.rows[*] ? (@.label == "Phòng Cũ Marketing")');
  ASSERT NOT jsonb_path_exists(api.ekg_ban_sao_xuat(jsonb_build_object('phan', 'nut', 'ngay', d)), '$.rows[*] ? (@.label == "Phòng Marketing")');
  -- a link to a node that was unreadable at the date is neither counted, nor listed, nor exported
  ASSERT (SELECT (e ->> 'an')::int FROM jsonb_array_elements(k -> 'nodes') e WHERE e ->> 'key' = 'Unit:bs-a') = 1, 'an as of: the later-readable request is not counted';
  ASSERT NOT jsonb_path_exists(api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-a', 'ngay', d)), '$.links[*] ? (@.key == "Request:pi:bs-gone")'), 'nut as of: not listed';
  ASSERT (api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-a', 'ngay', d)) ->> 'total')::int
       = (api.ekg_ban_sao_nut('{"key": "Unit:bs-a"}') ->> 'total')::int - 2, 'nut as of: total without the two later-readable links';
  ASSERT api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-gone', 'ngay', d)) IS NULL, 'nut of a key unreadable then';
  ASSERT NOT jsonb_path_exists(api.ekg_ban_sao_xuat(jsonb_build_object('phan', 'canh', 'ngay', d)), '$.rows[*] ? (@.src == "Unit:bs-gone" || @.src == "Request:pi:bs-gone")'),
    'xuat canh as of: no edge from a node unreadable then';
  ASSERT NOT jsonb_path_exists(api.ekg_ban_sao_xuat(jsonb_build_object('phan', 'canh', 'ngay', d)), '$.rows[*] ? (@.dst == "Unit:bs-gone")'),
    'xuat canh as of: no edge to a node unreadable then';
  ASSERT jsonb_path_exists(api.ekg_ban_sao_xuat('{"phan": "canh"}'), '$.rows[*] ? (@.src == "Person:bs-2" && @.dst == "Unit:bs-gone")'), 'the edge to it exists today';
  ASSERT jsonb_path_exists(api.ekg_ban_sao_xuat('{"phan": "canh"}'), '$.rows[*] ? (@.src == "Unit:bs-gone" && @.dst == "Unit:bs-a")'), 'xuat canh today: present';
  ASSERT jsonb_path_exists(api.ekg_ban_sao_xuat('{"phan": "canh"}'), '$.rows[*] ? (@.src == "Request:pi:bs-gone")'), 'and the request edge';
  ASSERT api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-new', 'ngay', to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD'))) IS NOT NULL,
    'today is allowed';
END $$;

-- 4. Errors.
DO $$
DECLARE
  bad text;
  fn text;
BEGIN
  FOREACH bad IN ARRAY ARRAY['2026-13-45', 'abc', '1999-12-31', '2026-1-1', to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1, 'YYYY-MM-DD')] LOOP
    BEGIN PERFORM api.ekg_ban_sao_khung(jsonb_build_object('ngay', bad)); ASSERT false, 'khung ' || bad;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
    BEGIN PERFORM api.ekg_ban_sao_nut(jsonb_build_object('key', 'Unit:bs-a', 'ngay', bad)); ASSERT false, 'nut ' || bad;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
    BEGIN PERFORM api.ekg_ban_sao_xuat(jsonb_build_object('phan', 'nut', 'ngay', bad)); ASSERT false, 'xuat ' || bad;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;
  FOREACH bad IN ARRAY ARRAY['a', ' a ', repeat('a', 101), ''] LOOP
    BEGIN PERFORM api.ekg_ban_sao_tim(jsonb_build_object('q', bad)); ASSERT false, 'tim [' || length(bad) || ']';
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;
  BEGIN PERFORM api.ekg_ban_sao_tim('{}'); ASSERT false, 'tim without q'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT jsonb_array_length(api.ekg_ban_sao_tim(jsonb_build_object('q', repeat('a', 100)))) = 0, '100 characters are allowed';
  BEGIN PERFORM api.ekg_ban_sao_nut('{}'); ASSERT false, 'nut without key'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  FOREACH bad IN ARRAY ARRAY['{}', '{"phan": "x"}', '{"phan": "nut", "gioiHan": 0}', '{"phan": "nut", "gioiHan": 5001}',
      '{"phan": "nut", "gioiHan": "a"}', '{"phan": "nut", "sau": "a"}', '{"phan": "nut", "sau": -1}'] LOOP
    BEGIN PERFORM api.ekg_ban_sao_xuat(bad::jsonb); ASSERT false, 'xuat ' || bad;
    EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  END LOOP;
END $$;

-- 5. Grants: app_service cannot run them (and neither can anon), app_user can.
SET LOCAL ROLE app_service;
DO $$ BEGIN
  BEGIN PERFORM api.ekg_ban_sao_khung('{}'); ASSERT false, 'khung'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_ban_sao_tim('{"q": "ab"}'); ASSERT false, 'tim'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_ban_sao_nut('{"key": "a"}'); ASSERT false, 'nut'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_ban_sao_xuat('{"phan": "nut"}'); ASSERT false, 'xuat'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
          WHERE s.nspname = 'api' AND p.proname LIKE 'ekg\_ban\_sao\_%' AND p.prosecdef) = 0, 'invoker rights';
  ASSERT (SELECT count(*) FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
          WHERE s.nspname = 'api' AND p.proname LIKE 'ekg\_ban\_sao\_%' AND has_function_privilege('app_user', p.oid, 'EXECUTE')
            AND NOT has_function_privilege('app_service', p.oid, 'EXECUTE') AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')) = 4;
END $$;

-- 6. The cap: exactly 150 eligible is not limited, 151 is, and the extra node is the last in the order.
DELETE FROM ekg.edge;
DELETE FROM ekg.node;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from)
  SELECT 'Unit:cap' || lpad(i::text, 3, '0'), 'Unit', 'Phòng ' || lpad(i::text, 3, '0'), 'org', '{}', now() - interval '1 day' FROM generate_series(1, 150) i;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES ('Organization:cap', 'Organization', 'Zzz', 'org', '{}', now() - interval '1 day');
SELECT set_config('request.jwt.claims', '{"preferred_username": "bs-adm", "realm_access": {"roles": ["quan-tri-quy-trinh"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE k jsonb := api.ekg_ban_sao_khung('{}');
BEGIN
  ASSERT jsonb_array_length(k -> 'nodes') = 150 AND (k ->> 'limited')::boolean, '151 eligible: 150 drawn, limited';
  ASSERT k -> 'nodes' -> 0 ->> 'key' = 'Organization:cap', 'the earlier kind is kept';
  ASSERT NOT jsonb_path_exists(k, '$.nodes[*] ? (@.key == "Unit:cap150")'), 'the last of the order is cut';
END $$;
RESET ROLE;
DELETE FROM ekg.node WHERE key = 'Organization:cap';
SELECT set_config('request.jwt.claims', '{"preferred_username": "bs-adm", "realm_access": {"roles": ["quan-tri-quy-trinh"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE k jsonb := api.ekg_ban_sao_khung('{}');
BEGIN
  ASSERT jsonb_array_length(k -> 'nodes') = 150 AND NOT (k ->> 'limited')::boolean, '150 eligible: not limited';
END $$;
-- 7. Vendors and categories touch only requests: the skeleton draws them from the unit charged (Unit pays Vendor, Unit
-- inCategory Category); a vendor the asker may not read gets no such edge.
RESET ROLE;
DELETE FROM ekg.edge;
DELETE FROM ekg.node;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Unit:q-a', 'Unit', 'Đơn vị A', 'org', '{}', now() - interval '1 day'),
  ('Budget:q-a', 'Budget', 'Ngân sách A', 'unit:bs-a', '{}', now() - interval '1 day'),
  ('Vendor:q-v', 'Vendor', 'Nhà cung cấp mở', 'org', '{}', now() - interval '1 day'),
  ('Vendor:q-r', 'Vendor', 'Nhà cung cấp kín', 'restricted', '{}', now() - interval '1 day'),
  ('Category:q-c', 'Category', 'Loại chi', 'org', '{}', now() - interval '1 day'),
  ('Request:pi:q-1', 'Request', 'Hồ sơ', 'org', '{}', now() - interval '1 day');
INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES
  ('Budget:q-a', 'Unit:q-a', 'ofUnit', now() - interval '1 day'),
  ('Request:pi:q-1', 'Budget:q-a', 'chargedTo', now() - interval '1 day'),
  ('Request:pi:q-1', 'Vendor:q-v', 'pays', now() - interval '1 day'),
  ('Request:pi:q-1', 'Vendor:q-r', 'pays', now() - interval '1 day'),
  ('Request:pi:q-1', 'Category:q-c', 'inCategory', now() - interval '1 day');
SELECT set_config('request.jwt.claims', '{"preferred_username": "bs-dir", "realm_access": {"roles": ["ban-giam-doc"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE k jsonb := api.ekg_ban_sao_khung('{}');
BEGIN
  ASSERT jsonb_path_exists(k, '$.edges[*] ? (@.src == "Unit:q-a" && @.dst == "Vendor:q-v" && @.kind == "pays")'), k::text;
  ASSERT jsonb_path_exists(k, '$.edges[*] ? (@.src == "Unit:q-a" && @.dst == "Category:q-c" && @.kind == "inCategory")'), k::text;
  ASSERT NOT jsonb_path_exists(k, '$.edges[*] ? (@.dst == "Vendor:q-r")'), 'no edge to a vendor not readable';
  ASSERT jsonb_array_length(k -> 'edges') = 3, 'ofUnit and the two drawn from requests: ' || k::text;
END $$;
ROLLBACK;
