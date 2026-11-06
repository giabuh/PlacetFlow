-- SPDX-License-Identifier: Apache-2.0
-- Integration and data quality (010_ekg_lien_thong.sql): registry status and master concepts; links and proposals only
-- app_service reaches, through RPCs; a decision bound to its process instance and applied once; the reconciliation states;
-- the slice's assets and conflicts (department names, no values); the map. Everything is undone by the ROLLBACK.
BEGIN;
-- As the owner: a row written before spec 2 is active with no master, and an unknown status is refused.
DO $$ BEGIN
  INSERT INTO api.ekg_nguon (view, khoa, thuc_the, nhan, phong_ban) VALUES ('test_cu', 'ma', 'Asset', 'Nguồn cũ', 'Phòng thử');
  ASSERT (SELECT trang_thai = 'hoat-dong' AND goc = '{}' FROM api.ekg_nguon WHERE view = 'test_cu'), 'active, no master';
  BEGIN INSERT INTO api.ekg_nguon (view, khoa, thuc_the, nhan, phong_ban, trang_thai) VALUES ('test_sai', 'ma', 'Vendor', 'x', 'y', 'nhap');
    ASSERT false, 'an unknown status is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

SET LOCAL ROLE app_service;
-- Registration: pending with an open proposal; sent again while pending it replaces the proposal and closes the old task;
-- approved once, by its own process instance only; an active source is not sent again.
DO $$
DECLARE
  map jsonb := '{"ten": "Asset.name", "ncc": "Asset.vendorName", "het": "Asset.expiresAt"}';
  entry jsonb;
  r jsonb;
  again jsonb;
BEGIN
  BEGIN INSERT INTO ekg.de_xuat (loai, khoa_van_tay) VALUES ('gop', 'x'); ASSERT false, 'proposals are written only through the RPCs';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  entry := jsonb_build_object('view', 'test_kho', 'khoa', 'ma', 'thuc_the', 'Asset', 'khai_niem', map, 'goc', '[]'::jsonb,
    'nhan', 'Tài sản thử', 'phong_ban', 'Kho thử', 'don_vi', 'test-kho', 'ca_nhan', false);
  r := api.ekg_nguon_luu(entry || '{"noi_dung": {"title": "lần 1"}}');
  ASSERT (SELECT trang_thai FROM api.ekg_nguon WHERE view = 'test_kho') = 'cho-xac-nhan', 'saved as pending';
  ASSERT (SELECT loai || ' ' || trang_thai || ' ' || don_vi FROM api.ekg_de_xuat WHERE id = (r ->> 'id')::bigint) = 'nguon mo test-kho', 'with an open proposal';
  ASSERT r -> 'close' = 'null'::jsonb, 'nothing to close the first time';
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', r -> 'id', 'pid', 'pi-nguon-1'));
  again := api.ekg_nguon_luu(entry || '{"noi_dung": {"title": "lần 2"}}');
  ASSERT again ->> 'id' = r ->> 'id' AND again ->> 'close' = 'pi-nguon-1', 'sent again: same proposal, old task closed';
  ASSERT (SELECT process_instance_id IS NULL AND noi_dung ->> 'title' = 'lần 2' FROM api.ekg_de_xuat WHERE id = (r ->> 'id')::bigint);
  ASSERT api.ekg_de_xuat_gan(jsonb_build_object('id', r -> 'id', 'pid', 'pi-nguon-2'));
  ASSERT NOT api.ekg_de_xuat_gan(jsonb_build_object('id', r -> 'id', 'pid', 'pi-nguon-3')), 'a second instance is refused';
  ASSERT NOT api.ekg_nguon_goc('{"view": "test_kho", "goc": []}'), 'goc changes only on an active source';
  BEGIN PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', r -> 'id', 'pid', 'pi-khac', 'decision', 'duyet', 'by', 'tp.kho'));
    ASSERT false, 'another instance cannot decide';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT (api.ekg_quyet_dinh(jsonb_build_object('id', r -> 'id', 'pid', 'pi-nguon-2', 'decision', 'duyet', 'by', 'tp.kho')) ->> 'applied')::boolean;
  ASSERT (SELECT trang_thai FROM api.ekg_nguon WHERE view = 'test_kho') = 'hoat-dong', 'approved: active';
  ASSERT NOT (api.ekg_quyet_dinh(jsonb_build_object('id', r -> 'id', 'pid', 'pi-nguon-2', 'decision', 'duyet', 'by', 'tp.kho')) ->> 'applied')::boolean,
    'a retried job changes nothing';
  ASSERT (SELECT ket_qua ->> 'by' FROM api.ekg_de_xuat WHERE id = (r ->> 'id')::bigint) = 'tp.kho';
  BEGIN PERFORM api.ekg_nguon_luu(entry || '{"noi_dung": {}}'); ASSERT false, 'an active source is not sent again';
  EXCEPTION WHEN object_not_in_prerequisite_state THEN NULL; END;
  ASSERT api.ekg_nguon_goc('{"view": "test_kho", "goc": ["Asset.name"]}'), 'goc within the mapped concepts';
  ASSERT NOT api.ekg_nguon_goc('{"view": "test_kho", "goc": ["Vendor.taxCode"]}'), 'never outside them';
END $$;

-- Returned with a comment: still pending, the comment kept for the registration screen.
DO $$
DECLARE r jsonb;
BEGIN
  r := api.ekg_nguon_luu('{"view": "test_tra", "khoa": "ma", "thuc_the": "Vendor", "khai_niem": {}, "nhan": "Trả", "phong_ban": "P", "don_vi": "test-kho", "ca_nhan": false, "noi_dung": {}}');
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', r -> 'id', 'pid', 'pi-tra'));
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', r -> 'id', 'pid', 'pi-tra', 'decision', 'tra-lai', 'by', 'tp.kho', 'note', 'Thiếu cột mã số thuế'));
  ASSERT (SELECT trang_thai FROM api.ekg_nguon WHERE view = 'test_tra') = 'cho-xac-nhan', 'returned: still pending';
  ASSERT (SELECT ket_qua ->> 'decision' || ': ' || (ket_qua ->> 'note') FROM api.ekg_de_xuat WHERE id = (r ->> 'id')::bigint) = 'tra-lai: Thiếu cột mã số thuế';
END $$;

-- Reconciliation and decisions on matches and conflicts.
DO $$
DECLARE
  gop jsonb := jsonb_build_object('loai', 'gop', 'khoa_van_tay', 'gop:test_kho:TS-1:Vendor:mst:9999000001,Vendor:mst:9999000002',
    'doi_tuong', 'Record:test_kho:TS-1', 'don_vi', 'test-kho', 'noi_dung', jsonb_build_object('title', 'Xác nhận nhà cung cấp: “Van Khe” (Kho thử)',
      'subject', jsonb_build_object('key', 'Record:test_kho:TS-1', 'view', 'test_kho', 'id', 'TS-1'),
      'candidates', '[{"key": "Vendor:mst:9999000001"}, {"key": "Vendor:mst:9999000002"}]'::jsonb));
  khac jsonb := jsonb_build_object('loai', 'gop', 'khoa_van_tay', 'gop:test_kho:TS-2:Vendor:mst:9999000001,Vendor:mst:9999000002',
    'doi_tuong', 'Record:test_kho:TS-2', 'don_vi', 'test-kho', 'noi_dung', jsonb_build_object('title', 't2',
      'subject', jsonb_build_object('key', 'Record:test_kho:TS-2', 'view', 'test_kho', 'id', 'TS-2'),
      'candidates', '[{"key": "Vendor:mst:9999000001"}, {"key": "Vendor:mst:9999000002"}]'::jsonb));
  lech jsonb := jsonb_build_object('loai', 'xung-dot', 'khoa_van_tay', 'xung-dot:Vendor:mst:9999000001:bankAccount:test_kt:111,222',
    'doi_tuong', 'Vendor:mst:9999000001', 'don_vi', 'test-kt', 'noi_dung', jsonb_build_object('title', 'Dữ liệu lệch: Số tài khoản của Nhà cung cấp thử',
      'concept', 'bankAccount', 'values', '["111", "222"]'::jsonb, 'master', jsonb_build_object('view', 'test_mh', 'department', 'Phòng Mua thử'),
      'deviating', jsonb_build_object('view', 'test_kt', 'department', 'Phòng Kế thử', 'unit', 'test-kt')));
  r jsonb;
  g bigint;
  k bigint;
  x bigint;
  v0 bigint := (api.ekg_state() ->> 'version')::bigint;
BEGIN
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(gop, khac, lech)));
  g := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = gop ->> 'khoa_van_tay');
  k := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = khac ->> 'khoa_van_tay');
  x := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = lech ->> 'khoa_van_tay');
  ASSERT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $g && @.loai == "gop" && @.don_vi == "test-kho")', jsonb_build_object('g', g)), 'a new proposal needs a task';
  ASSERT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $x && @.title == "Dữ liệu lệch: Số tài khoản của Nhà cung cấp thử")', jsonb_build_object('x', x)), 'with its title';
  ASSERT (api.ekg_state() ->> 'version')::bigint > v0, 'the slice cache must refresh';
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', g, 'pid', 'pi-gop'));
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', k, 'pid', 'pi-khac'));
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', x, 'pid', 'pi-lech'));
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(gop, khac, lech)));
  ASSERT NOT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $g || @.id == $k || @.id == $x)', jsonb_build_object('g', g, 'k', k, 'x', x)), 'one task per proposal';

  BEGIN PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', g, 'pid', 'pi-gop', 'decision', 'dong-y', 'by', 'tp.kho', 'vendor', 'Vendor:mst:1'));
    ASSERT false, 'only a candidate can be confirmed';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', g, 'pid', 'pi-gop', 'decision', 'dong-y', 'by', 'tp.kho', 'vendor', 'Vendor:mst:9999000001'));
  ASSERT (SELECT trang_thai || ' ' || nguoi FROM api.ekg_lien_ket WHERE view = 'test_kho' AND record_id = 'TS-1' AND vendor_key = 'Vendor:mst:9999000001') = 'dong-y tp.kho';
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = g) = 'da-xu-ly';
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', k, 'pid', 'pi-khac', 'decision', 'khong-phai', 'by', 'tp.kho'));
  ASSERT (SELECT count(*) FROM api.ekg_lien_ket WHERE view = 'test_kho' AND record_id = 'TS-2' AND trang_thai = 'tu-choi') = 2, 'every candidate shown is rejected';

  -- Reported fixed but the values still differ on the next sync: open again, with a note and a new task.
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', x, 'pid', 'pi-lech', 'decision', 'da-sua', 'by', 'ketoan'));
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = x) = 'cho-kiem-tra';
  -- The decision is timed by clock_timestamp() after its lock (not now()), so a sync read with clock_timestamp() here reads after it.
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(lech), 'readAt', clock_timestamp()));
  ASSERT (SELECT trang_thai = 'mo' AND process_instance_id IS NULL AND ket_qua IS NULL AND noi_dung ->> 'lanTruoc' = 'Lần trước báo đã sửa nhưng dữ liệu vẫn lệch'
          FROM api.ekg_de_xuat WHERE id = x), 'reopened with a note';
  ASSERT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $x)', jsonb_build_object('x', x)), 'and a new task';
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = g) = 'da-xu-ly', 'a decided match that is gone stays decided';
  -- Fixed this time: gone on the next sync.
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', x, 'pid', 'pi-lech-2'));
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', x, 'pid', 'pi-lech-2', 'decision', 'da-sua', 'by', 'ketoan'));
  PERFORM api.ekg_de_xuat_dong_bo('{"items": []}');
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = x) = 'da-xu-ly', 'checked and gone: fixed';
END $$;

-- A decision taken while a sync was reading stays: that sync's items are older than it. A sync that read after it reopens.
DO $$
DECLARE
  g jsonb := '{"loai": "gop", "khoa_van_tay": "gop:test_kho:TS-5:Vendor:mst:9999000001", "doi_tuong": "Record:test_kho:TS-5", "don_vi": "test-kho",
    "noi_dung": {"title": "t5", "subject": {"view": "test_kho", "id": "TS-5"}, "candidates": [{"key": "Vendor:mst:9999000001"}]}}';
  x jsonb := '{"loai": "xung-dot", "khoa_van_tay": "xung-dot:Vendor:mst:9999000005:bankAccount:test_kt:5,6", "doi_tuong": "Vendor:mst:9999000005",
    "don_vi": "test-kt", "noi_dung": {"title": "x5"}}';
  items jsonb := jsonb_build_array(g, x);
  r jsonb;
  ig bigint;
  ix bigint;
  read_at timestamptz;
BEGIN
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', items));
  ig := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = g ->> 'khoa_van_tay');
  ix := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = x ->> 'khoa_van_tay');
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', ig, 'pid', 'pi-doc-g'));
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', ix, 'pid', 'pi-doc-x'));
  -- Read in this same transaction, before the decisions: a decision's time is when it ran, not when its transaction began.
  read_at := clock_timestamp();
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', ig, 'pid', 'pi-doc-g', 'decision', 'khong-phai', 'by', 'tp.kho'));
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', ix, 'pid', 'pi-doc-x', 'decision', 'da-sua', 'by', 'ketoan'));
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', items, 'readAt', read_at));
  ASSERT (SELECT trang_thai = 'da-xu-ly' AND ket_qua ->> 'decision' = 'khong-phai' AND process_instance_id = 'pi-doc-g' FROM api.ekg_de_xuat WHERE id = ig),
    'a match decided after the read stays decided';
  ASSERT (SELECT trang_thai = 'cho-kiem-tra' AND ket_qua ->> 'decision' = 'da-sua' AND process_instance_id = 'pi-doc-x' FROM api.ekg_de_xuat WHERE id = ix),
    'a fix reported after the read waits for a sync that read after it';
  ASSERT NOT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $g || @.id == $x)', jsonb_build_object('g', ig, 'x', ix)), 'no new task';
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', items, 'readAt', clock_timestamp()));
  ASSERT (SELECT trang_thai = 'mo' AND ket_qua IS NULL AND process_instance_id IS NULL FROM api.ekg_de_xuat WHERE id = ig), 'read after: back, fresh';
  ASSERT (SELECT trang_thai = 'mo' AND ket_qua IS NULL AND noi_dung ? 'lanTruoc' FROM api.ekg_de_xuat WHERE id = ix), 'read after: reopened with a note';
  ASSERT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $g)', jsonb_build_object('g', ig))
    AND jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $x)', jsonb_build_object('x', ix)), 'each with a new task';
END $$;

-- Registered view and key names may carry digits after the first character, as the BFF accepts, and still start with _ as 009 allowed; never uppercase.
DO $$ BEGIN
  PERFORM api.ekg_nguon_luu('{"view": "kho_2026", "khoa": "ma_ts1", "thuc_the": "Asset", "khai_niem": {}, "nhan": "Kho 2026", "phong_ban": "P", "noi_dung": {}}');
  ASSERT (SELECT khoa FROM api.ekg_nguon WHERE view = 'kho_2026') = 'ma_ts1';
  PERFORM api.ekg_nguon_luu('{"view": "_kho_cu", "khoa": "_id", "thuc_the": "Asset", "khai_niem": {}, "nhan": "Kho cũ", "phong_ban": "P", "noi_dung": {}}');
  ASSERT (SELECT khoa FROM api.ekg_nguon WHERE view = '_kho_cu') = '_id', 'a leading _ as 009 allowed';
  BEGIN PERFORM api.ekg_nguon_luu('{"view": "Kho", "khoa": "ma", "thuc_the": "Asset", "khai_niem": {}, "nhan": "x", "phong_ban": "P", "noi_dung": {}}');
    ASSERT false, 'an uppercase view is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM api.ekg_nguon_luu('{"view": "kho_x", "khoa": "1ma", "thuc_the": "Asset", "khai_niem": {}, "nhan": "x", "phong_ban": "P", "noi_dung": {}}');
    ASSERT false, 'a key starting with a digit is refused';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

-- Open and gone: closed by itself with its task; back again: a fresh proposal. Unassigned: no task. Accepted: never again.
DO $$
DECLARE
  a jsonb := '{"loai": "gop", "khoa_van_tay": "gop:test_kho:TS-9:Vendor:mst:9999000001", "doi_tuong": "Record:test_kho:TS-9", "don_vi": "test-kho", "noi_dung": {"title": "t9"}}';
  u jsonb := '{"loai": "xung-dot", "khoa_van_tay": "xung-dot:Vendor:mst:9999000001:taxCode:-:1,2", "doi_tuong": "Vendor:mst:9999000001", "don_vi": "", "noi_dung": {"title": "u"}}';
  c jsonb := '{"loai": "xung-dot", "khoa_van_tay": "xung-dot:Vendor:mst:9999000003:bankAccount:test_kt:3,4", "doi_tuong": "Vendor:mst:9999000003", "don_vi": "test-kt", "noi_dung": {"title": "c"}}';
  r jsonb;
  ida bigint;
  idu bigint;
  idc bigint;
BEGIN
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(a, u, c)));
  ida := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = a ->> 'khoa_van_tay');
  idu := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = u ->> 'khoa_van_tay');
  idc := (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = c ->> 'khoa_van_tay');
  ASSERT NOT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $u)', jsonb_build_object('u', idu)), 'an unassigned conflict starts no task';
  BEGIN PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', idu, 'decision', 'chap-nhan', 'by', 'ketoan')); ASSERT false, 'no pid cannot decide an instance-less proposal';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', ida, 'pid', 'pi-tu-dong'));
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(u, c)));
  ASSERT r -> 'close' ? 'pi-tu-dong', 'its task is closed';
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = ida) = 'tu-dong-dong', 'an open proposal that is gone closes itself';
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(a, u, c)));
  ASSERT (SELECT trang_thai = 'mo' AND process_instance_id IS NULL FROM api.ekg_de_xuat WHERE id = ida), 'back again: open, fresh';
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', idc, 'pid', 'pi-chap'));
  PERFORM api.ekg_quyet_dinh(jsonb_build_object('id', idc, 'pid', 'pi-chap', 'decision', 'chap-nhan', 'by', 'ketoan', 'note', 'Tài khoản phụ đã đăng ký'));
  r := api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(a, u, c)));
  ASSERT (SELECT trang_thai FROM api.ekg_de_xuat WHERE id = idc) = 'chap-nhan'
    AND NOT jsonb_path_exists(r -> 'start', '$[*] ? (@.id == $c)', jsonb_build_object('c', idc)), 'an accepted difference never reopens';
END $$;

-- The slice: the vendor's assets (never a restricted record) and its open conflicts (department names, no values); the map.
DO $$
DECLARE
  s jsonb;
  m jsonb;
  lech jsonb := jsonb_build_object('loai', 'xung-dot', 'khoa_van_tay', 'xung-dot:Vendor:mst:9999000001:bankAccount:test_kt:5550001111,6660002222',
    'doi_tuong', 'Vendor:mst:9999000001', 'don_vi', 'test-kt', 'noi_dung', jsonb_build_object('title', 'Dữ liệu lệch', 'concept', 'bankAccount',
      'values', '["5550001111", "6660002222"]'::jsonb, 'master', jsonb_build_object('view', 'test_mh', 'department', 'Phòng Mua thử'),
      'deviating', jsonb_build_object('view', 'test_kt', 'department', 'Phòng Kế thử', 'unit', 'test-kt')));
BEGIN
  PERFORM api.ekg_sync(jsonb_build_object('at', now(), 'grants', '[]'::jsonb,
    'nodes', '[{"key": "Unit:test-kho", "kind": "Unit", "label": "Kho thử", "scope": "org", "props": {"code": "test-kho"}},
      {"key": "Vendor:mst:9999000001", "kind": "Vendor", "label": "Nhà cung cấp thử", "scope": "org", "props": {"taxCodes": ["9999000001"], "bankAccounts": []}},
      {"key": "DataSource:test_kho", "kind": "DataSource", "label": "Tài sản thử", "scope": "org", "props": {"view": "test_kho", "department": "Kho thử"}},
      {"key": "DataSource:test_mh", "kind": "DataSource", "label": "Nhà cung cấp thử", "scope": "org", "props": {"view": "test_mh", "department": "Phòng Mua thử"}},
      {"key": "Record:test_kho:TS-1", "kind": "Record", "label": "Tài sản thử: TS-1", "scope": "org",
       "props": {"view": "test_kho", "id": "TS-1", "name": "Bản quyền", "purchasedAt": "2025-11-25", "expiresAt": "2026-11-25"}},
      {"key": "Record:test_kho:TS-2", "kind": "Record", "label": "Tài sản thử: TS-2", "scope": "restricted", "props": {"view": "test_kho", "id": "TS-2"}},
      {"key": "Record:test_kho:TS-3", "kind": "Record", "label": "Tài sản thử: TS-3", "scope": "org", "props": {"view": "test_kho", "id": "TS-3"}},
      {"key": "Record:test_mh:1", "kind": "Record", "label": "Nhà cung cấp thử: 1", "scope": "org", "props": {"view": "test_mh", "id": "1"}}]'::jsonb,
    'edges', '[{"src": "Record:test_kho:TS-1", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_kho:TS-2", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_kho:TS-3", "dst": "DataSource:test_kho", "kind": "fromSource"},
      {"src": "Record:test_mh:1", "dst": "DataSource:test_mh", "kind": "fromSource"},
      {"src": "DataSource:test_kho", "dst": "Unit:test-kho", "kind": "ownedBy"},
      {"src": "Record:test_kho:TS-1", "dst": "Vendor:mst:9999000001", "kind": "suppliedBy", "props": {"confirmedBy": "tp.kho"}},
      {"src": "Record:test_kho:TS-2", "dst": "Vendor:mst:9999000001", "kind": "suppliedBy"},
      {"src": "Record:test_mh:1", "dst": "Vendor:mst:9999000001", "kind": "sameAs", "props": {"via": "taxCode"}}]'::jsonb));
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(lech)));
  s := api.ekg_slice('{"vendorTaxCode": "9999000001"}');
  ASSERT jsonb_array_length(s -> 'assets') = 1 AND s -> 'assets' -> 0 ->> 'key' = 'Record:test_kho:TS-1', 'the vendor''s assets, never a restricted one';
  ASSERT s -> 'assets' -> 0 -> 'source' ->> 'department' = 'Kho thử' AND s -> 'assets' -> 0 -> 'props' ->> 'expiresAt' = '2026-11-25';
  ASSERT s -> 'conflicts' = '[{"concept": "bankAccount", "master": "Phòng Mua thử", "deviating": "Phòng Kế thử", "state": "mo"}]'::jsonb, 'the open conflict, no values';
  ASSERT (api.ekg_slice('{"vendorTaxCode": "1"}') -> 'assets') = '[]'::jsonb, 'no vendor, no assets';
  m := api.ekg_ban_do();
  ASSERT jsonb_path_exists(m -> 'sources', '$[*] ? (@.view == "test_kho" && @.records == 3 && @.linked == 2 && @.unit == "test-kho")'), 'records, linked and owner per source';
  ASSERT m -> 'links' @> '[{"a": "DataSource:test_kho", "b": "DataSource:test_mh", "shared": 1}]'::jsonb, 'two sources share one entity';
  ASSERT jsonb_path_exists(m -> 'open', '$[*] ? (@.loai == "xung-dot" && @.view == "test_kt" && @.unit == "test-kt")'), 'the open items';
  ASSERT position('5550001111' in m::text) = 0 AND position('5550001111' in s::text) = 0, 'never a value';
END $$;

-- Undo a registration: the source, its links and its proposals go, and the open task is closed.
DO $$
DECLARE
  a jsonb := '{"loai": "gop", "khoa_van_tay": "gop:test_kho:TS-7:Vendor:mst:9999000001", "doi_tuong": "Record:test_kho:TS-7", "don_vi": "test-kho",
    "noi_dung": {"title": "t7", "subject": {"view": "test_kho", "id": "TS-7"}}}';
  r jsonb;
BEGIN
  PERFORM api.ekg_de_xuat_dong_bo(jsonb_build_object('items', jsonb_build_array(a)));
  PERFORM api.ekg_de_xuat_gan(jsonb_build_object('id', (SELECT id FROM api.ekg_de_xuat WHERE khoa_van_tay = a ->> 'khoa_van_tay'), 'pid', 'pi-xoa'));
  r := api.ekg_nguon_xoa('{"view": "test_kho"}');
  ASSERT (r ->> 'removed')::boolean AND r -> 'close' ? 'pi-xoa', 'removed, its open task closed';
  ASSERT NOT EXISTS (SELECT 1 FROM api.ekg_nguon WHERE view = 'test_kho');
  ASSERT NOT EXISTS (SELECT 1 FROM api.ekg_lien_ket WHERE view = 'test_kho'), 'its links go with it';
  ASSERT NOT EXISTS (SELECT 1 FROM api.ekg_de_xuat WHERE khoa_van_tay = 'nguon:test_kho' OR noi_dung -> 'subject' ->> 'view' = 'test_kho'), 'and its proposals';
  ASSERT NOT (api.ekg_nguon_xoa('{"view": "test_kho"}') ->> 'removed')::boolean, 'twice: nothing to remove';
END $$;

-- A signed-in user, even a system administrator, reaches none of it directly: the BFF checks the role, then calls as the service.
SELECT set_config('request.jwt.claims', '{"preferred_username": "test-x", "realm_access": {"roles": ["quan-tri-he-thong"]}}', true);
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM ekg.de_xuat; ASSERT false, 'users never read proposals'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM ekg.lien_ket; ASSERT false, 'nor links'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ekg_de_xuat; ASSERT false, 'nor through the api view'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ekg_lien_ket; ASSERT false, 'nor the links view'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_quyet_dinh('{}'); ASSERT false, 'nor decide'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_nguon_luu('{}'); ASSERT false, 'nor register'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_de_xuat_dong_bo('{}'); ASSERT false, 'nor reconcile'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_ban_do(); ASSERT false, 'the map goes through the BFF'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ekg_slice('{}'); ASSERT false, 'and so does the slice'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
