-- SPDX-License-Identifier: Apache-2.0
-- The knowledge graph (009_ekg.sql): written only through api.ekg_sync, which versions a changed row, closes a removed one and
-- refuses a payload that would break the graph; row-level security by scope; the slice and the budget view. Assertions are
-- relative to what is there: a running app may already have synced its own graph into this database.
BEGIN;
SET LOCAL ROLE app_service;
DO $$
DECLARE
  y int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  today text := to_char((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date, 'YYYY-MM-DD');
  base jsonb;
  r jsonb;
  v0 bigint := (api.ekg_state() ->> 'version')::bigint;
  v1 bigint;
BEGIN
  base := jsonb_build_object('at', now() - interval '1 hour', 'nodes', jsonb_build_array(
    jsonb_build_object('key', 'Unit:test-u', 'kind', 'Unit', 'label', 'Đơn vị thử', 'scope', 'org', 'props', jsonb_build_object('code', 'test-u')),
    jsonb_build_object('key', 'Person:cb:test-x', 'kind', 'Person', 'label', 'Người thử', 'scope', 'org',
      'props', jsonb_build_object('id', 'test-x', 'username', 'test-x', 'unit', 'test-u')),
    jsonb_build_object('key', 'Budget:test-u:' || y, 'kind', 'Budget', 'label', 'Ngân sách thử', 'scope', 'unit:test-u',
      'props', jsonb_build_object('unit', 'test-u', 'year', y, 'limit', 1000, 'headThreshold', 100)),
    jsonb_build_object('key', 'Vendor:mst:9999000001', 'kind', 'Vendor', 'label', 'Nhà cung cấp thử', 'scope', 'org',
      'props', jsonb_build_object('taxCodes', jsonb_build_array('9999000001'), 'bankAccounts', '[]'::jsonb)),
    jsonb_build_object('key', 'Request:pi:test-1', 'kind', 'Request', 'label', 'Hồ sơ thử', 'scope', 'process:test-p',
      'valid_from', now() - interval '10 days',
      'props', jsonb_build_object('submitter', 'test-x', 'unit', 'test-u', 'year', y, 'amount', 300, 'status', 'approved',
        'decidedAt', today, 'submittedAt', today, 'process', 'test-p', 'vendor', 'Vendor:mst:9999000001')),
    jsonb_build_object('key', 'Decision:pi:test-1:0', 'kind', 'Decision', 'label', 'Duyệt', 'scope', 'process:test-p', 'props', '{}'::jsonb),
    jsonb_build_object('key', 'Record:test_view:1', 'kind', 'Record', 'label', 'Liên hệ thử', 'scope', 'restricted', 'props', '{}'::jsonb)),
  'edges', jsonb_build_array(
    jsonb_build_object('src', 'Request:pi:test-1', 'dst', 'Budget:test-u:' || y, 'kind', 'chargedTo'),
    jsonb_build_object('src', 'Request:pi:test-1', 'dst', 'Person:cb:test-x', 'kind', 'submittedBy'),
    jsonb_build_object('src', 'Decision:pi:test-1:0', 'dst', 'Request:pi:test-1', 'kind', 'on'),
    jsonb_build_object('src', 'Record:test_view:1', 'dst', 'Person:cb:test-x', 'kind', 'sameAs'),
    jsonb_build_object('src', 'Vendor:mst:9999000001', 'dst', 'Record:test_view:1', 'kind', 'sharesContact',
      'props', jsonb_build_object('via', 'phone', 'tail', '456'))),
  'grants', jsonb_build_array(jsonb_build_object('scope', 'unit:test-u', 'role', 'test-reader')));

  r := api.ekg_sync(base);
  v1 := (r ->> 'version')::bigint;
  ASSERT v1 = v0 + 1, 'a sync that changes the graph bumps the version';
  ASSERT (SELECT count(*) FROM ekg.node WHERE (key LIKE '%test%' OR key = 'Vendor:mst:9999000001') AND valid_to IS NULL) = 7, 'seven open test nodes';
  ASSERT (SELECT valid_from FROM ekg.node WHERE key = 'Request:pi:test-1') < now() - interval '9 days', 'a new key keeps the valid time it came with';

  r := api.ekg_sync(base);
  ASSERT (r ->> 'inserted')::int = 0 AND (r ->> 'closed')::int = 0, 'the same payload writes nothing';
  ASSERT (r ->> 'version')::bigint = v1, 'and keeps the version';

  -- A changed budget is versioned; the removed decision is closed, never deleted.
  r := api.ekg_sync(jsonb_set(jsonb_set(base, '{at}', to_jsonb(now())),
    '{nodes}', (SELECT jsonb_agg(CASE WHEN n ->> 'kind' = 'Budget' THEN jsonb_set(n, '{props,limit}', '2000') ELSE n END)
                FROM jsonb_array_elements(base -> 'nodes') n WHERE n ->> 'kind' <> 'Decision')) ||
    jsonb_build_object('edges', (SELECT jsonb_agg(e) FROM jsonb_array_elements(base -> 'edges') e WHERE e ->> 'kind' <> 'on')));
  ASSERT (r ->> 'closed')::int = 3, 'the old budget, the decision and its edge are closed';
  ASSERT (SELECT count(*) FROM ekg.node WHERE key = 'Budget:test-u:' || y) = 2, 'two versions of the budget';
  ASSERT (SELECT (props ->> 'limit')::int FROM ekg.node WHERE key = 'Budget:test-u:' || y AND valid_to IS NULL) = 2000, 'the open one is new';
  ASSERT (SELECT o.valid_to = n.valid_from FROM ekg.node o JOIN ekg.node n ON n.key = o.key AND n.valid_to IS NULL
          WHERE o.key = 'Budget:test-u:' || y AND o.valid_to IS NOT NULL), 'versions meet without a gap';
  ASSERT (SELECT valid_to IS NOT NULL FROM ekg.node WHERE key = 'Decision:pi:test-1:0'), 'the decision is closed, not deleted';

  BEGIN PERFORM api.ekg_sync(jsonb_build_object('nodes', '[]'::jsonb, 'edges', '[]'::jsonb, 'grants', '[]'::jsonb));
    ASSERT false, 'an empty graph is refused (a failed read must never wipe the graph)';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_sync(jsonb_set(base, '{edges}', base -> 'edges' || jsonb_build_array(jsonb_build_object('src', 'Unit:test-u', 'dst', 'Unit:nowhere', 'kind', 'subOrganizationOf'))));
    ASSERT false, 'an edge to a node missing from the payload is refused';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_sync(jsonb_set(base, '{nodes}', base -> 'nodes' || jsonb_build_array(base -> 'nodes' -> 0)));
    ASSERT false, 'a duplicate key is refused';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN PERFORM api.ekg_sync(jsonb_set(base, '{grants}', '[{"scope": "restricted", "role": "test-reader"}]'));
    ASSERT false, 'nobody is granted personal data';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;

-- A submitter reads their own request and the org nodes, nothing else of theirs.
SELECT set_config('request.jwt.claims', '{"preferred_username": "test-x", "realm_access": {"roles": ["nhan-vien"]}}', true);
SET LOCAL ROLE app_user;
DO $$ BEGIN
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Unit:test-u'), 'org nodes are readable';
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Request:pi:test-1'), 'the submitter reads their own request';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Decision:pi:test-1:0'), 'not its decision';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key LIKE 'Budget:test-u:%'), 'not the budget, in no version';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Record:test_view:1'), 'not personal data';
  ASSERT EXISTS (SELECT 1 FROM ekg.edge WHERE src = 'Request:pi:test-1' AND kind = 'submittedBy'), 'an edge between readable nodes';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.edge WHERE src = 'Request:pi:test-1' AND kind = 'chargedTo'), 'an edge to an unreadable node is hidden';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.edge WHERE kind = 'sharesContact' AND src = 'Vendor:mst:9999000001'), 'so is a contact match';
  BEGIN PERFORM api.ekg_sync('{}'); ASSERT false, 'a user cannot sync';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_slice('{}'); ASSERT false, 'nor read a slice';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO ekg.node (key, kind, scope, valid_from) VALUES ('x', 'Unit', 'org', now()); ASSERT false, 'no direct writes';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM ekg.sync_state; ASSERT false, 'the sync state is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ekg_nguon; ASSERT false, 'the registry is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ekg_ngan_sach; ASSERT false, 'the budget indicators are service-only, like every lookup source';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- A granted role reads the scope it was granted, still not someone else's request.
SELECT set_config('request.jwt.claims', '{"preferred_username": "someone", "realm_access": {"roles": ["test-reader"]}}', true);
DO $$ BEGIN
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key LIKE 'Budget:test-u:%'), 'a granted role reads the budget';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Request:pi:test-1'), 'but not a request it holds no grant for';
END $$;

-- The head of a unit reads its requests, except one whose figures the read rules of its process hide.
RESET ROLE;
INSERT INTO ekg.node (key, kind, scope, props, valid_from) VALUES
  ('Unit:test-h', 'Unit', 'org', '{"code": "test-h", "head": "test-head"}', now()),
  ('Request:pi:test-h1', 'Request', 'process:test-p', '{"unit": "test-h", "submitter": "test-x"}', now()),
  ('Request:pi:test-h2', 'Request', 'restricted', '{"unit": "test-h", "submitter": "test-x", "hidden": true}', now());
SET LOCAL ROLE app_user;
SELECT set_config('request.jwt.claims', '{"preferred_username": "someone", "realm_access": {"roles": ["test-head"]}}', true);
DO $$ BEGIN
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Request:pi:test-h1'), 'the head reads a request of the unit';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Request:pi:test-h2'), 'but not one with hidden figures';
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username": "test-x", "realm_access": {"roles": ["nhan-vien"]}}', true);
DO $$ BEGIN
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Request:pi:test-h2'), 'who sent it still does';
END $$;
RESET ROLE;
DELETE FROM ekg.node WHERE key IN ('Unit:test-h', 'Request:pi:test-h1', 'Request:pi:test-h2');

-- The slice the impact route reads, and the indicators rules read.
SET LOCAL ROLE app_service;
DO $$
DECLARE
  y int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  s jsonb;
BEGIN
  s := api.ekg_slice(jsonb_build_object('exclude', 'Request:pi:other', 'unit', 'test-u', 'year', y, 'process', 'test-p',
    'submitter', 'test-x', 'vendorTaxCode', '9999000001', 'category', NULL));
  ASSERT s -> 'budget' ->> 'key' = 'Budget:test-u:' || y, 'the budget of the unit and year';
  ASSERT (s -> 'budget' -> 'props' ->> 'limit')::int = 2000, 'its open version';
  ASSERT s -> 'nextBudget' = 'null'::jsonb, 'no budget for next year';
  ASSERT s -> 'submitter' ->> 'key' = 'Person:cb:test-x', 'the submitter by username';
  ASSERT s -> 'vendor' ->> 'key' = 'Vendor:mst:9999000001', 'the vendor by tax code';
  ASSERT jsonb_path_exists(s -> 'peers', '$[*] ? (@.key == "Request:pi:test-1")'), 'a peer request of the same unit';
  ASSERT s -> 'contacts' -> 0 ->> 'via' = 'phone' AND s -> 'contacts' -> 0 ->> 'tail' = '456', 'the contact match, masked';
  ASSERT s -> 'contacts' -> 0 -> 'person' ->> 'key' = 'Person:cb:test-x', 'and who it is';
  ASSERT (api.ekg_slice(jsonb_build_object('exclude', 'Request:pi:test-1', 'unit', 'test-u', 'year', y)) -> 'peers') = '[]'::jsonb,
    'the request itself is never its own peer';
  ASSERT (SELECT da_duyet FROM api.ekg_ngan_sach WHERE don_vi = 'test-u') = 300, 'approved spending of the year';
  ASSERT (SELECT ti_le_da_dung FROM api.ekg_ngan_sach WHERE don_vi = 'test-u') = 15, 'floor(300 / 2000 * 100)';
  ASSERT (SELECT toc_do_chi_thang FROM api.ekg_ngan_sach WHERE don_vi = 'test-u') = 100, '300 in 90 days is 100 a month';
  ASSERT (SELECT so_ngay_den_khi_can FROM api.ekg_ngan_sach WHERE don_vi = 'test-u') = 510, 'floor(1700 / (300 / 90))';
  ASSERT NOT (SELECT can_truoc_cuoi_nam FROM api.ekg_ngan_sach WHERE don_vi = 'test-u'), '510 days is past the year end';
  ASSERT NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'ekg_ngan_sach'), 'the indicators are not personal data';
END $$;

-- The indicators on odd data: a fraction and a tiny spend against a big limit do not throw, the days are capped, and the last
-- 90 days run across 1 January while the year total does not (a December approval is in chi_90 in January, never in da_duyet).
RESET ROLE;
INSERT INTO ekg.node (key, kind, scope, props, valid_from) VALUES
  ('Budget:test-z:' || extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 'Budget', 'org',
   jsonb_build_object('unit', 'test-z', 'year', extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 'limit', 1), now()),
  ('Request:pi:test-z1', 'Request', 'org', jsonb_build_object('unit', 'test-z', 'status', 'approved', 'amount', 30000000,
   'decidedAt', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date), now()),
  ('Budget:test-w:' || extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 'Budget', 'org',
   jsonb_build_object('unit', 'test-w', 'year', extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, 'limit', 1000000000), now()),
  ('Request:pi:test-w1', 'Request', 'org', jsonb_build_object('unit', 'test-w', 'status', 'approved', 'amount', 5.5,
   'decidedAt', (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date), now()),
  ('Request:pi:test-w2', 'Request', 'org', jsonb_build_object('unit', 'test-w', 'status', 'approved', 'amount', 9000,
   'decidedAt', make_date(extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int - 1, 12, 31)), now());
SET LOCAL ROLE app_service;
DO $$
DECLARE
  hom_nay date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  last_dec date := make_date(extract(year FROM hom_nay)::int - 1, 12, 31);
BEGIN
  ASSERT (SELECT da_duyet FROM api.ekg_ngan_sach WHERE don_vi = 'test-w') = 6, 'a fraction is rounded, last year is not in the year total';
  ASSERT (SELECT ti_le_da_dung FROM api.ekg_ngan_sach WHERE don_vi = 'test-w') = 0, 'a tiny share is 0';
  ASSERT (SELECT so_ngay_den_khi_can FROM api.ekg_ngan_sach WHERE don_vi = 'test-w') = 36500, 'a huge number of days is capped';
  ASSERT (SELECT ti_le_da_dung FROM api.ekg_ngan_sach WHERE don_vi = 'test-z') = 1000000, 'a share above the int range is capped';
  -- The chi_90 check across 1 January only bites from about 1 January to 30 March: a SQL test cannot fake now().
  ASSERT (SELECT toc_do_chi_thang FROM api.ekg_ngan_sach WHERE don_vi = 'test-w') = round((5.5 + CASE WHEN last_dec > hom_nay - 90 THEN 9000 ELSE 0 END) / 3),
    'the last 90 days include 31 December when it is that recent';
END $$;

-- A key whose scope tightens: no version of it, nor its edges, stays readable.
SET LOCAL ROLE app_service;
DO $$
BEGIN
  PERFORM api.ekg_sync(jsonb_build_object('at', now() + interval '1 minute',
    'nodes', (SELECT jsonb_agg(jsonb_build_object('key', key, 'kind', kind, 'label', label, 'source', source, 'props', props,
                'scope', CASE WHEN key = 'Person:cb:test-x' THEN 'restricted' ELSE scope END)) FROM ekg.node WHERE valid_to IS NULL),
    'edges', (SELECT jsonb_agg(jsonb_build_object('src', src, 'dst', dst, 'kind', kind, 'props', props, 'source', source)) FROM ekg.edge WHERE valid_to IS NULL),
    'grants', (SELECT coalesce(jsonb_agg(jsonb_build_object('scope', scope, 'role', role)), '[]') FROM ekg.scope_grant)));
END $$;
SELECT set_config('request.jwt.claims', '{"preferred_username": "test-x", "realm_access": {"roles": ["nhan-vien"]}}', true);
SET LOCAL ROLE app_user;
DO $$ BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Person:cb:test-x'), 'neither version of a tightened node is readable';
  ASSERT NOT EXISTS (SELECT 1 FROM ekg.edge WHERE src = 'Person:cb:test-x' OR dst = 'Person:cb:test-x'), 'nor its edges';
  ASSERT EXISTS (SELECT 1 FROM ekg.node WHERE key = 'Unit:test-u'), 'other org nodes stay readable';
END $$;

-- The slice never hands out a record of a personal source: only the org one is a vendor record.
SET LOCAL ROLE app_service;
DO $$
DECLARE
  n jsonb := '[{"key": "DataSource:v", "kind": "DataSource", "label": "Nguồn thử", "scope": "org", "props": {"view": "v", "department": "d"}},
    {"key": "Record:v:org", "kind": "Record", "label": "Bản ghi chung", "scope": "org", "props": {}},
    {"key": "Record:v:res", "kind": "Record", "label": "Bản ghi cá nhân", "scope": "restricted", "props": {}}]';
  e jsonb := '[{"src": "Record:v:org", "dst": "DataSource:v", "kind": "fromSource"}, {"src": "Record:v:res", "dst": "DataSource:v", "kind": "fromSource"},
    {"src": "Record:v:org", "dst": "Vendor:mst:9999000001", "kind": "sameAs"}, {"src": "Record:v:res", "dst": "Vendor:mst:9999000001", "kind": "sameAs"}]';
  r jsonb;
BEGIN
  PERFORM api.ekg_sync(jsonb_build_object('at', now() + interval '2 minutes',
    'nodes', (SELECT jsonb_agg(jsonb_build_object('key', key, 'kind', kind, 'label', label, 'source', source, 'props', props, 'scope', scope)) FROM ekg.node WHERE valid_to IS NULL) || n,
    'edges', (SELECT jsonb_agg(jsonb_build_object('src', src, 'dst', dst, 'kind', kind, 'props', props, 'source', source)) FROM ekg.edge WHERE valid_to IS NULL) || e,
    'grants', '[]'::jsonb));
  r := api.ekg_slice('{"vendorTaxCode": "9999000001"}') -> 'vendorRecords';
  ASSERT jsonb_array_length(r) = 1 AND r -> 0 ->> 'key' = 'Record:v:org', 'a restricted record is left out of vendorRecords';
END $$;
ROLLBACK;
