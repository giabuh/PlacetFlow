-- SPDX-License-Identifier: Apache-2.0
-- The risk bulletin's read (018_ban_tin.sql): every vendor–staff contact match (tail only), the open data conflicts, this
-- year's budget indicators and the assets whose term ends inside the asked window, never a restricted record or a value.
-- Only app_service calls it. Everything is undone by the ROLLBACK.
BEGIN;
SET LOCAL ROLE app_service;
DO $$
DECLARE
  y int := extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int;
  b jsonb;
  lech jsonb := jsonb_build_object('loai', 'xung-dot', 'khoa_van_tay', 'xung-dot:Vendor:mst:9999000001:bankAccount:test_kt:5550001111,6660002222',
    'doi_tuong', 'Vendor:mst:9999000001', 'don_vi', 'test-kt', 'noi_dung', jsonb_build_object('title', 'Dữ liệu lệch', 'concept', 'bankAccount',
      'values', '["5550001111", "6660002222"]'::jsonb, 'master', jsonb_build_object('view', 'test_mh', 'department', 'Phòng Mua thử'),
      'deviating', jsonb_build_object('view', 'test_kt', 'department', 'Phòng Kế thử', 'unit', 'test-kt')));
  lech_cung jsonb := jsonb_build_object('loai', 'xung-dot', 'khoa_van_tay', 'xung-dot:Vendor:mst:9999000001:bankAccount:test_mh_ngoai:5550001111,7770003333',
    'doi_tuong', 'Vendor:mst:9999000001', 'don_vi', 'test-mh', 'noi_dung', jsonb_build_object('title', 'Dữ liệu lệch', 'concept', 'bankAccount',
      'values', '["5550001111", "7770003333"]'::jsonb, 'master', jsonb_build_object('view', 'test_mh', 'label', 'Nhà cung cấp', 'department', 'Phòng Mua thử'),
      'deviating', jsonb_build_object('view', 'test_mh_ngoai', 'label', 'Nhà cung cấp (phần mềm)', 'department', 'Phòng Mua thử', 'unit', 'test-mh')));
BEGIN
  PERFORM api.ekg_sync(jsonb_build_object('at', now(), 'grants', '[]'::jsonb,
    'nodes', jsonb_build_array(
      '{"key": "Unit:test-kho", "kind": "Unit", "label": "Kho thử", "scope": "org", "props": {"code": "test-kho"}}'::jsonb,
      '{"key": "Unit:test-xuong", "kind": "Unit", "label": "Xưởng thử", "scope": "org", "props": {"code": "test-xuong"}}'::jsonb,
      jsonb_build_object('key', 'Budget:test-kho:' || y, 'kind', 'Budget', 'label', 'Ngân sách Kho thử ' || y, 'scope', 'unit:test-kho',
        'props', jsonb_build_object('unit', 'test-kho', 'year', y, 'limit', 100000000)),
      '{"key": "Vendor:mst:9999000001", "kind": "Vendor", "label": "Garage thử", "scope": "org", "props": {"taxCodes": ["9999000001"]}}'::jsonb,
      '{"key": "Person:cb:nv.thu", "kind": "Person", "label": "Nhân viên thử", "scope": "org", "props": {"username": "nv.thu", "unit": "test-xuong"}}'::jsonb,
      '{"key": "DataSource:test_kho", "kind": "DataSource", "label": "Tài sản thử", "scope": "org", "props": {"view": "test_kho", "department": "Kho thử"}}'::jsonb,
      '{"key": "DataSource:test_ns", "kind": "DataSource", "label": "Liên hệ thử", "scope": "org", "props": {"view": "test_ns", "department": "Nhân sự thử"}}'::jsonb,
      jsonb_build_object('key', 'Record:test_kho:TS-1', 'kind', 'Record', 'label', 'Tài sản thử: TS-1', 'scope', 'org',
        'props', jsonb_build_object('view', 'test_kho', 'id', 'TS-1', 'name', 'Máy nén', 'expiresAt', (current_date + 10)::text)),
      jsonb_build_object('key', 'Record:test_kho:TS-2', 'kind', 'Record', 'label', 'Tài sản thử: TS-2', 'scope', 'restricted',
        'props', jsonb_build_object('view', 'test_kho', 'id', 'TS-2', 'expiresAt', (current_date + 10)::text)),
      jsonb_build_object('key', 'Record:test_kho:TS-3', 'kind', 'Record', 'label', 'Tài sản thử: TS-3', 'scope', 'org',
        'props', jsonb_build_object('view', 'test_kho', 'id', 'TS-3', 'expiresAt', (current_date + 90)::text)),
      '{"key": "Record:test_ns:nv.thu", "kind": "Record", "label": "Liên hệ thử: nv.thu", "scope": "restricted", "props": {"view": "test_ns", "id": "nv.thu"}}'::jsonb),
    'edges', '[{"src": "Record:test_kho:TS-1", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_kho:TS-2", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_kho:TS-3", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_ns:nv.thu", "dst": "DataSource:test_ns", "kind": "fromSource"},
      {"src": "DataSource:test_kho", "dst": "Unit:test-kho", "kind": "ownedBy"},
      {"src": "Record:test_ns:nv.thu", "dst": "Person:cb:nv.thu", "kind": "sameAs", "props": {"via": "id"}},
      {"src": "Vendor:mst:9999000001", "dst": "Record:test_ns:nv.thu", "kind": "sharesContact", "props": {"via": "phone", "tail": "103"}}]'::jsonb));
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(lech, lech_cung)));

  b := api.ekg_ban_tin(jsonb_build_object('from', current_date::text, 'until', (current_date + 30)::text));
  ASSERT b -> 'contacts' = jsonb_build_array(jsonb_build_object('vendor', '{"key": "Vendor:mst:9999000001", "label": "Garage thử"}'::jsonb,
    'via', 'phone', 'tail', '103', 'record', 'Record:test_ns:nv.thu',
    'person', '{"key": "Person:cb:nv.thu", "label": "Nhân viên thử", "unit": "test-xuong", "unitLabel": "Xưởng thử"}'::jsonb)), 'the contact match, tail only';
  ASSERT jsonb_array_length(b -> 'conflicts') = 2 AND b -> 'conflicts' -> 0 ->> 'unit' = 'test-kt'
    AND b -> 'conflicts' -> 0 ->> 'master' = 'Phòng Mua thử' AND b -> 'conflicts' -> 0 ->> 'deviating' = 'Phòng Kế thử'
    AND b -> 'conflicts' -> 0 -> 'vendor' ->> 'label' = 'Garage thử' AND b -> 'conflicts' -> 0 ->> 'openedAt' IS NOT NULL
    AND b -> 'conflicts' -> 1 ->> 'masterSource' = 'Nhà cung cấp'
    AND b -> 'conflicts' -> 1 ->> 'deviatingSource' = 'Nhà cung cấp (phần mềm)', 'the open conflicts and source labels';
  ASSERT jsonb_path_exists(b -> 'budgets', '$[*] ? (@.unit == "test-kho" && @.limit == 100000000 && @.daysLeft == -1 && @.unitLabel == "Kho thử")'), 'the budget indicators';
  ASSERT (SELECT array_agg(a ->> 'key') FROM jsonb_array_elements(b -> 'assets') a) = ARRAY['Record:test_kho:TS-1'], 'inside the window, never restricted';
  ASSERT b -> 'assets' -> 0 ->> 'unit' = 'test-kho' AND b -> 'assets' -> 0 ->> 'department' = 'Kho thử' AND b -> 'assets' -> 0 ->> 'name' = 'Máy nén', 'the asset''s owner';
  ASSERT position('5550001111' in b::text) = 0 AND position('6660002222' in b::text) = 0, 'never a value';
  ASSERT b ? 'state', 'with the sync state';
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.ekg_ban_tin('{}'); ASSERT false, 'the bulletin goes through the BFF'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
