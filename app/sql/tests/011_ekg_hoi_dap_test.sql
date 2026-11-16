-- SPDX-License-Identifier: Apache-2.0
-- Questions and semantic precedents (011_ekg_hoi_dap.sql): every user read runs under the asker's row-level security; the
-- budget totals check the budget's readability; filters, keyword and vector ranking; the unit head reads their unit's requests;
-- only app_service writes ekg.van_ban. Everything is undone by the ROLLBACK.
BEGIN;
-- The fixture, as the migration user.
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Unit:t-a', 'Unit', 'Đơn vị A thử', 'org', '{"code": "t-a", "head": "t-truong-a"}', now() - interval '1 day'),
  ('Unit:t-b', 'Unit', 'Đơn vị B thử', 'org', '{"code": "t-b", "head": "t-truong-b"}', now() - interval '1 day'),
  ('Process:t-chi', 'Process', 'Quy trình chi thử', 'org', '{"key": "t-chi", "expense": true}', now() - interval '1 day'),
  ('Category:t-qc', 'Category', 'Quảng cáo thử', 'org', '{"code": "t-qc"}', now() - interval '1 day'),
  ('Vendor:mst:t1', 'Vendor', 'Nhà in thử', 'org', '{}', now() - interval '1 day'),
  ('Budget:t-a:2026', 'Budget', 'Ngân sách A 2026', 'unit:t-a', '{"unit": "t-a", "year": 2026, "limit": 100000000, "headThreshold": 20000000}',
   now() - interval '1 day'),
  ('Request:pi:t-r1', 'Request', 'Hồ sơ 1', 'process:t-chi', '{"submitter": "test-x", "unit": "t-a", "year": 2026, "amount": 1000000,
    "status": "approved", "category": "t-qc", "vendor": "Vendor:mst:t1", "process": "t-chi", "title": "In banner sự kiện",
    "reasons": ["Sự kiện", "Sự kiện", ""], "submittedAt": "2026-03-01", "decidedAt": "2026-03-05"}', now() - interval '1 day'),
  ('Request:pi:t-r2', 'Request', 'Hồ sơ 2', 'process:t-chi', '{"submitter": "khac", "unit": "t-a", "year": 2026, "amount": 5000000,
    "status": "pending", "process": "t-chi", "title": "In ấn standee hội chợ", "submittedAt": "2026-03-02"}', now() - interval '1 day'),
  ('Request:pi:t-r3', 'Request', 'Hồ sơ 3', 'process:t-chi', '{"submitter": "khac", "unit": "t-b", "year": 2026, "amount": 7000000,
    "status": "approved", "process": "t-chi", "title": "Mua máy in", "submittedAt": "2026-03-03", "decidedAt": "2026-03-06"}', now() - interval '1 day');
-- A closed version of a request: never counted, never readable as a row.
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to) VALUES
  ('Request:pi:t-cu', 'Request', 'Hồ sơ cũ', 'process:t-chi', '{"submitter": "test-x", "unit": "t-a", "year": 2026, "amount": 9000000,
    "status": "approved", "process": "t-chi"}', now() - interval '2 days', now() - interval '1 day');
INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES
  ('Request:pi:t-r1', 'Category:t-qc', 'inCategory', now() - interval '1 day'),
  ('Request:pi:t-r1', 'Vendor:mst:t1', 'pays', now() - interval '1 day'),
  ('Request:pi:t-r1', 'Budget:t-a:2026', 'chargedTo', now() - interval '1 day'),
  ('Request:pi:t-r2', 'Budget:t-a:2026', 'chargedTo', now() - interval '1 day');
INSERT INTO ekg.scope_grant (scope, role) VALUES ('process:t-chi', 't-duyet'), ('unit:t-a', 't-tc');
INSERT INTO ekg.van_ban (key, noi_dung, tu_khoa, bam, model, vec) VALUES
  ('Request:pi:t-r1', 'In banner sự kiện', 'in banner su kien', md5('In banner sự kiện · Quảng cáo thử · Nhà in thử · Đơn vị A thử · Sự kiện'),
   't-m', '[1,0,0]'),
  ('Request:pi:t-r2', 'In ấn standee hội chợ', 'in an standee hoi cho', md5('In ấn standee hội chợ'), 't-m', '[0.9,0.1,0]'),
  ('Request:pi:t-r3', 'Mua máy in', 'mua may in', 'cu', 't-m', '[0,1,0]');

-- 1. A submitter reads their own request only.
SELECT set_config('request.jwt.claims', '{"preferred_username": "test-x", "realm_access": {"roles": ["nhan-vien"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE
  n jsonb;
  c jsonb;
BEGIN
  ASSERT (api.ekg_hoi_ho_so('{}') ->> 'total')::int = 1, 'only their own request';
  ASSERT api.ekg_hoi_ho_so('{}') -> 'rows' -> 0 ->> 'key' = 'Request:pi:t-r1';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "unit"}') ->> 'count')::int = 1, 'the totals count only what they read';
  ASSERT api.ekg_hoi_tuong_tu('{"key": "Request:pi:t-r2"}') = '[]', 'no precedents of a hidden request';
  ASSERT api.ekg_hoi_nut('{"key": "Request:pi:t-r2"}') IS NULL, 'a hidden node is null';
  ASSERT api.ekg_hoi_nut('{"key": "Request:pi:t-cu"}') IS NULL, 'a closed node is null';
  n := api.ekg_hoi_nut('{"key": "Request:pi:t-r1"}');
  ASSERT jsonb_path_exists(n, '$.links[*] ? (@.edge == "inCategory" && @.dir == "out" && @.key == "Category:t-qc" && @.label == "Quảng cáo thử")'), 'its category';
  ASSERT jsonb_path_exists(n, '$.links[*] ? (@.edge == "pays" && @.key == "Vendor:mst:t1")'), 'its vendor';
  ASSERT jsonb_array_length(n -> 'links') = 2, 'no link to the hidden budget';
  ASSERT api.ekg_hoi_ngan_sach('{"year": 2026}') = '[]', 'no totals of a budget they cannot read';
  c := api.ekg_hoi_danh_muc('{}');
  ASSERT jsonb_path_exists(c, '$.units[*] ? (@.code == "t-a" && @.name == "Đơn vị A thử")') AND jsonb_path_exists(c, '$.units[*] ? (@.code == "t-b")'), 'units';
  ASSERT jsonb_path_exists(c, '$.processes[*] ? (@.key == "t-chi")'), 'the expense process';
  ASSERT jsonb_path_exists(c, '$.categories[*] ? (@.code == "t-qc")'), 'categories';
  ASSERT jsonb_path_exists(c, '$.vendors[*] ? (@.key == "Vendor:mst:t1" && @.name == "Nhà in thử")'), 'vendors';
  ASSERT c -> 'years' = '[2026]', 'years of the readable requests';
  ASSERT (c ->> 'expense')::boolean, 'an expense process exists';
  BEGIN INSERT INTO ekg.van_ban (key, noi_dung, tu_khoa, bam) VALUES ('x', 'x', 'x', 'x'); ASSERT false, 'no direct writes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_van_ban_nguon('{}'); ASSERT false, 'a user cannot read the indexer source';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_van_ban_luu('{"items": []}'); ASSERT false, 'nor save the index';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- 2. A reviewer of the process reads every request of it: filters and ranking.
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-nguoi-duyet", "realm_access": {"roles": ["t-duyet"]}}', true);
DO $$
DECLARE
  r jsonb;
  t jsonb;
BEGIN
  ASSERT (api.ekg_hoi_ho_so('{}') ->> 'total')::int = 3, 'all three open requests';
  ASSERT api.ekg_hoi_ho_so('{}') -> 'rows' -> 0 ->> 'key' = 'Request:pi:t-r3', 'newest first without a question';
  ASSERT (api.ekg_hoi_ho_so('{"unit": "t-a"}') ->> 'total')::int = 2, 'by unit';
  ASSERT (api.ekg_hoi_ho_so('{"status": "pending"}') ->> 'total')::int = 1, 'by status';
  ASSERT (api.ekg_hoi_ho_so('{"min": 2000000, "max": 6000000}') ->> 'total')::int = 1, 'by amount, inclusive bounds';
  ASSERT (api.ekg_hoi_ho_so('{"min": 5000000, "max": 5000000}') ->> 'total')::int = 1, 'bounds are inclusive';
  ASSERT (api.ekg_hoi_ho_so('{"vendor": "Vendor:mst:t1", "category": "t-qc", "process": "t-chi", "year": 2026}') ->> 'total')::int = 1, 'combined';
  r := api.ekg_hoi_ho_so('{"tokens": ["standee", "hoi"]}');
  ASSERT r -> 'rows' -> 0 ->> 'key' = 'Request:pi:t-r2' AND (r -> 'rows' -> 0 ->> 'score')::int = 2, 'two words matched';
  ASSERT (r ->> 'total')::int = 1 AND jsonb_array_length(r -> 'rows') = 1, 'rows with no word are dropped';
  ASSERT (api.ekg_hoi_ho_so('{"tokens": ["in"]}') ->> 'total')::int = 3, 'a whole word, in every text';
  ASSERT (api.ekg_hoi_ho_so('{"tokens": ["ban"]}') ->> 'total')::int = 0, 'never part of a word';
  ASSERT (api.ekg_hoi_ho_so('{"tokens": ["in%"]}') ->> 'total')::int = 3, 'a bad token is dropped, no token is left';
  r := api.ekg_hoi_ho_so('{"vec": [1, 0, 0], "model": "t-m"}');
  ASSERT (SELECT array_agg(e ->> 'key' ORDER BY i) FROM jsonb_array_elements(r -> 'rows') WITH ORDINALITY a(e, i))
    = ARRAY['Request:pi:t-r1', 'Request:pi:t-r2', 'Request:pi:t-r3'], 'ordered by distance';
  ASSERT (r -> 'rows' -> 0 ->> 'score')::numeric = 1, 'cosine similarity as the score';
  ASSERT (api.ekg_hoi_ho_so('{"vec": [1, 0, 0], "model": "khac"}') ->> 'total')::int = 0, 'only vectors of the same model';
  BEGIN PERFORM api.ekg_hoi_ho_so(jsonb_build_object('vec', (SELECT jsonb_agg(0) FROM generate_series(1, 4097)), 'model', 't-m'));
    ASSERT false, 'a vector longer than 4096 is refused';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  ASSERT jsonb_array_length(api.ekg_hoi_ho_so('{"limit": 50}') -> 'rows') <= 10, 'at most 10 rows';
  ASSERT jsonb_array_length(api.ekg_hoi_ho_so('{"limit": 1}') -> 'rows') = 1, 'the limit is applied';
  r := api.ekg_hoi_tuong_tu('{"key": "Request:pi:t-r1"}');
  ASSERT (SELECT array_agg(e ->> 'key' ORDER BY i) FROM jsonb_array_elements(r) WITH ORDINALITY a(e, i))
    = ARRAY['Request:pi:t-r2', 'Request:pi:t-r3'], 'nearest first, itself excluded';
  ASSERT (r -> 0 ->> 'similarity')::numeric >= 0.9, 'R2 is close';
  ASSERT jsonb_array_length(api.ekg_hoi_tuong_tu('{"key": "Request:pi:t-r1", "limit": 1}')) = 1, 'the limit is applied';
  t := api.ekg_hoi_tong_hop('{"by": "status"}');
  ASSERT (t ->> 'count')::int = 3 AND (t ->> 'amount')::numeric = 13000000, 'totals of all';
  ASSERT t -> 'groups' -> 0 @> '{"group": "approved", "label": "Đã duyệt", "count": 2, "amount": 8000000}', 'approved first, by amount';
  ASSERT t -> 'groups' -> 1 @> '{"group": "pending", "label": "Đang chờ", "count": 1, "amount": 5000000}', 'then pending';
  t := api.ekg_hoi_tong_hop('{"by": "unit"}');
  ASSERT jsonb_path_exists(t, '$.groups[*] ? (@.group == "t-a" && @.label == "Đơn vị A thử" && @.count == 2)'), 'unit labels';
  ASSERT jsonb_path_exists(t, '$.groups[*] ? (@.group == "t-b" && @.label == "Đơn vị B thử")');
  t := api.ekg_hoi_tong_hop('{"by": "category"}');
  ASSERT jsonb_path_exists(t, '$.groups[*] ? (@.group == "" && @.label == "Không rõ" && @.count == 2)'), 'a missing group';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "phrases": [["may"], ["banner"]]}') ->> 'count')::int = 2, 'two phrases: a row matches either';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "phrases": [["in", "banner"]]}') ->> 'count')::int = 1, 'one phrase: every word, only R1';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "phrases": [["quang", "cao"]]}') ->> 'count')::int = 0, 'quang cao must not match "bao cao" or part of a phrase';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "phrases": [["in%"], []]}') ->> 'count')::int = 3, 'bad phrases are dropped, nothing is filtered';
  BEGIN PERFORM api.ekg_hoi_tong_hop('{"by": "submitter"}'); ASSERT false, 'an unknown grouping is refused';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;

-- 3. A budget reader sees the budget's totals, not the requests behind them.
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-ke-toan", "realm_access": {"roles": ["t-tc"]}}', true);
DO $$
DECLARE b jsonb := api.ekg_hoi_ngan_sach('{"year": 2026}');
BEGIN
  ASSERT jsonb_array_length(b) = 1, 'one budget';
  ASSERT b -> 0 @> '{"key": "Budget:t-a:2026", "unit": "t-a", "year": 2026, "limit": 100000000, "headThreshold": 20000000,
    "approved": 1000000, "pending": 5000000}', 'the totals of its unit and year, not the closed version';
  ASSERT api.ekg_hoi_ngan_sach('{"year": 2026, "unit": "t-b"}') = '[]', 'by unit';
  ASSERT api.ekg_hoi_ngan_sach('{"year": 2025}') = '[]', 'by year';
  -- A request sent 2025-12-29 and decided 2026-01-05 is approved spending of 2026, not of 2025.
  RESET ROLE;
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
    ('Budget:t-a:2025', 'Budget', 'Ngân sách A 2025', 'unit:t-a', '{"unit": "t-a", "year": 2025, "limit": 100000000, "headThreshold": 20000000}', now() - interval '1 day'),
    ('Request:pi:t-qua-nam', 'Request', 'Hồ sơ qua năm', 'process:t-chi', '{"submitter": "khac", "unit": "t-a", "year": 2025, "amount": 300000,
      "status": "approved", "process": "t-chi", "submittedAt": "2025-12-29", "decidedAt": "2026-01-05"}', now() - interval '1 day');
  SET LOCAL ROLE app_user;
  ASSERT (api.ekg_hoi_ngan_sach('{"year": 2026}') -> 0 ->> 'approved')::numeric = 1300000, 'counted in the year it was decided';
  ASSERT (api.ekg_hoi_ngan_sach('{"year": 2025}') -> 0 ->> 'approved')::numeric = 0, 'not in the year it was sent';
  RESET ROLE;
  DELETE FROM ekg.node WHERE key IN ('Budget:t-a:2025', 'Request:pi:t-qua-nam');
  SET LOCAL ROLE app_user;
  ASSERT (api.ekg_hoi_ho_so('{}') ->> 'total')::int = 0, 'it reads no request';
END $$;

-- 3b. Current-year budget rows carry ekg_ngan_sach indicators and sort by earliest run-out first.
RESET ROLE;
DO $$
DECLARE
  cur_year int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  today date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  b jsonb;
BEGIN
  INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
    ('Unit:t-rn1', 'Unit', 'Đơn vị Chậm', 'org', '{"code": "t-rn1"}', now() - interval '1 day'),
    ('Unit:t-rn2', 'Unit', 'Đơn vị Sớm', 'org', '{"code": "t-rn2"}', now() - interval '1 day'),
    ('Unit:t-rn3', 'Unit', 'Đơn vị Chưa Chi', 'org', '{"code": "t-rn3"}', now() - interval '1 day'),
    ('Budget:t-rn1:' || cur_year, 'Budget', 'Ngân sách Chậm ' || cur_year, 'unit:t-rn1',
     jsonb_build_object('unit', 't-rn1', 'year', cur_year, 'limit', 100000000, 'headThreshold', 20000000), now() - interval '1 day'),
    ('Budget:t-rn2:' || cur_year, 'Budget', 'Ngân sách Sớm ' || cur_year, 'unit:t-rn2',
     jsonb_build_object('unit', 't-rn2', 'year', cur_year, 'limit', 100000000, 'headThreshold', 20000000), now() - interval '1 day'),
    ('Budget:t-rn3:' || cur_year, 'Budget', 'Ngân sách Chưa Chi ' || cur_year, 'unit:t-rn3',
     jsonb_build_object('unit', 't-rn3', 'year', cur_year, 'limit', 100000000, 'headThreshold', 20000000), now() - interval '1 day'),
    ('Request:pi:t-rn1', 'Request', 'Chi chậm', 'process:t-chi',
     jsonb_build_object('submitter', 'khac', 'unit', 't-rn1', 'year', cur_year, 'amount', 10000000, 'status', 'approved', 'process', 't-chi', 'decidedAt', to_char(today - 10, 'YYYY-MM-DD')),
     now() - interval '1 day'),
    ('Request:pi:t-rn2', 'Request', 'Chi sớm', 'process:t-chi',
     jsonb_build_object('submitter', 'khac', 'unit', 't-rn2', 'year', cur_year, 'amount', 90000000, 'status', 'approved', 'process', 't-chi', 'decidedAt', to_char(today - 10, 'YYYY-MM-DD')),
     now() - interval '1 day'),
    ('Request:pi:t-rn2-cho', 'Request', 'Đang chờ sớm', 'process:t-chi',
     jsonb_build_object('submitter', 'khac', 'unit', 't-rn2', 'year', cur_year, 'amount', 5000000, 'status', 'pending', 'process', 't-chi', 'submittedAt', to_char(today - 2, 'YYYY-MM-DD')),
     now() - interval '1 day');
  INSERT INTO ekg.scope_grant (scope, role) VALUES ('unit:t-rn1', 't-tc-rn'), ('unit:t-rn2', 't-tc-rn'), ('unit:t-rn3', 't-tc-rn');
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-ke-toan-rn", "realm_access": {"roles": ["t-tc-rn"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE
  cur_year int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  b jsonb := api.ekg_hoi_ngan_sach(jsonb_build_object('year', cur_year));
BEGIN
  ASSERT (SELECT array_agg(e ->> 'unit' ORDER BY i) FROM jsonb_array_elements(b) WITH ORDINALITY a(e, i))
    = ARRAY['t-rn2', 't-rn1', 't-rn3'], 'sorted by earliest exhaustion first, no-burn last';
  ASSERT (b -> 0 ->> 'ti_le_da_dung')::int = 90, 'used pct from ekg_ngan_sach (approved only)';
  ASSERT (b -> 0 ->> 'so_ngay_den_khi_can')::int = 10, 'days left from ekg_ngan_sach (approved only: 10M / 1M per day)';
  ASSERT (b -> 0 ->> 'so_ngay_sau_cho')::int = 5, 'days left including pending (5M / 1M per day), matching impact.js';
  ASSERT NOT (b -> 1 ? 'so_ngay_sau_cho'), 'unit without pending omits so_ngay_sau_cho';
  ASSERT (b -> 2 ->> 'so_ngay_den_khi_can')::int = -1, 'no recent burn is -1';
END $$;
RESET ROLE;
DELETE FROM ekg.scope_grant WHERE role = 't-tc-rn';
DELETE FROM ekg.node WHERE key IN ('Unit:t-rn1', 'Unit:t-rn2', 'Unit:t-rn3', 'Request:pi:t-rn1', 'Request:pi:t-rn2', 'Request:pi:t-rn2-cho') OR key LIKE 'Budget:t-rn%';
SET LOCAL ROLE app_user;

-- 7. The head of a unit reads that unit's requests, not another unit's.
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tp-a", "realm_access": {"roles": ["t-truong-a"]}}', true);
DO $$ BEGIN
  ASSERT (api.ekg_hoi_ho_so('{}') ->> 'total')::int = 2, 'the head of t-a reads R1 and R2';
  ASSERT api.ekg_hoi_nut('{"key": "Request:pi:t-r3"}') IS NULL, 'not R3';
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tp-b", "realm_access": {"roles": ["t-truong-b"]}}', true);
DO $$ BEGIN
  ASSERT (api.ekg_hoi_ho_so('{}') ->> 'total')::int = 1, 'the head of t-b reads R3';
END $$;
RESET ROLE;

-- 5 and 6. The indexer: the text of every open request; saving refuses what is not one; closed requests are cleaned.
SELECT set_config('request.jwt.claims', '{}', true);
SET LOCAL ROLE app_service;
DO $$
DECLARE
  s jsonb := api.ekg_van_ban_nguon('{}');
  r1 jsonb;
  r jsonb;
BEGIN
  ASSERT (SELECT array_agg(e ->> 'key' ORDER BY e ->> 'key') FROM jsonb_array_elements(s) e WHERE e ->> 'key' LIKE 'Request:pi:t-%')
    = ARRAY['Request:pi:t-r1', 'Request:pi:t-r2', 'Request:pi:t-r3'], 'open requests only';
  r1 := (SELECT e FROM jsonb_array_elements(s) e WHERE e ->> 'key' = 'Request:pi:t-r1');
  ASSERT r1 ->> 'noi_dung' = 'In banner sự kiện · Quảng cáo thử · Nhà in thử · Đơn vị A thử · Sự kiện', 'its parts, empty and repeated ones dropped';
  ASSERT r1 ->> 'bam' = md5(r1 ->> 'noi_dung') AND r1 ->> 'bam_luu' = r1 ->> 'bam' AND r1 ->> 'model' = 't-m', 'unchanged: nothing to embed';
  ASSERT (SELECT e ->> 'bam_luu' = 'cu' AND e ->> 'bam' <> 'cu' FROM jsonb_array_elements(s) e WHERE e ->> 'key' = 'Request:pi:t-r3'), 'changed: re-embed';
  BEGIN PERFORM api.ekg_van_ban_luu('{"items": [{"key": "Unit:t-a", "noi_dung": "x", "tu_khoa": "x", "bam": "x"}]}');
    ASSERT false, 'only a request';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_van_ban_luu('{"items": [{"key": "Request:pi:t-cu", "noi_dung": "x", "tu_khoa": "x", "bam": "x"}]}');
    ASSERT false, 'only an open request';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  r := api.ekg_van_ban_luu('{"items": [{"key": "Request:pi:t-r3", "noi_dung": "Mua máy in", "tu_khoa": "mua may in", "bam": "moi", "model": "t-m"}]}');
  ASSERT (r ->> 'saved')::int = 1, 'saved';
  ASSERT (SELECT bam = 'moi' AND vec IS NULL AND model IS NULL FROM ekg.van_ban WHERE key = 'Request:pi:t-r3'), 'no vector: no model';
  r := api.ekg_van_ban_luu('{"items": [{"key": "Request:pi:t-r3", "noi_dung": "Mua máy in", "tu_khoa": "mua may in", "bam": "moi", "model": "t-m", "vec": [0, 1, 0]}]}');
  ASSERT (SELECT model = 't-m' AND vec IS NOT NULL FROM ekg.van_ban WHERE key = 'Request:pi:t-r3'), 'with a vector';
  BEGIN PERFORM api.ekg_hoi_ho_so('{}'); ASSERT false, 'the service cannot call the user reads';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_hoi_ngan_sach('{"year": 2026}'); ASSERT false, 'nor the budget totals';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE ekg.node SET valid_to = now() WHERE key = 'Request:pi:t-r3' AND valid_to IS NULL;
SET LOCAL ROLE app_service;
DO $$
DECLARE r jsonb := api.ekg_van_ban_luu('{"items": []}');
BEGIN
  ASSERT (r ->> 'removed')::int >= 1, 'a closed request is cleaned';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.van_ban WHERE key = 'Request:pi:t-r3'), 'its row is gone';
END $$;
-- Largest first when asked ("đề nghị nào lớn nhất"): an old request that is the largest leads only then.
RESET ROLE;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES ('Request:pi:t-big', 'Request', 'Hồ sơ lớn', 'org',
  '{"unit": "t-a", "year": 2026, "amount": 9000000, "submittedAt": "2025-01-01", "status": "approved"}', now() - interval '1 day');
DO $$ BEGIN
  ASSERT api.ekg_hoi_ho_so('{"unit": "t-a", "sap_xep": "so-tien"}') -> 'rows' -> 0 ->> 'key' = 'Request:pi:t-big', 'largest first';
  ASSERT api.ekg_hoi_ho_so('{"unit": "t-a"}') -> 'rows' -> 0 ->> 'key' <> 'Request:pi:t-big', 'newest first otherwise';
END $$;
-- The catalog marks the units the asker's Person is a member of.
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES ('Person:t-thanh-vien', 'Person', 'Thành viên', 'org', '{"username": "t-tv"}', now() - interval '1 day');
INSERT INTO ekg.edge (src, dst, kind, valid_from) SELECT 'Person:t-thanh-vien', key, 'memberOf', now() - interval '1 day' FROM ekg.node
  WHERE kind = 'Unit' AND valid_to IS NULL ORDER BY key LIMIT 1;
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tv"}', true);
DO $$ DECLARE u jsonb := api.ekg_hoi_danh_muc('{}') -> 'units'; BEGIN
  ASSERT (SELECT count(*) FROM jsonb_array_elements(u) e WHERE (e ->> 'member')::boolean) = 1, u::text;
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username": "nguoi-khac"}', true);
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(api.ekg_hoi_danh_muc('{}') -> 'units') e WHERE (e ->> 'member')::boolean), 'not someone else''s';
END $$;
ROLLBACK;
