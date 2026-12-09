-- SPDX-License-Identifier: Apache-2.0
-- Integration and data quality (spec 2, docs/ARCHITECTURE.md "Liên thông dữ liệu"). A department source is registered as
-- pending and becomes active when its owning head approves; a record named only by hand is linked to a vendor when its head
-- confirms (ekg.lien_ket); proposals and conflicts live in ekg.de_xuat, each carried to an inbox by the system process
-- xac-nhan-lien-thong. Only app_service reaches these, through the SECURITY DEFINER functions below; the BFF checks roles.
-- Every function that changes proposals takes the sync's advisory lock, so it never interleaves with api.ekg_sync.

-- The registry: status and the concepts a source is the master for. Rows from before spec 2 stay active with no master.
ALTER TABLE api.ekg_nguon
  ADD COLUMN IF NOT EXISTS trang_thai text NOT NULL DEFAULT 'hoat-dong' CHECK (trang_thai IN ('cho-xac-nhan', 'hoat-dong')),
  ADD COLUMN IF NOT EXISTS goc text[] NOT NULL DEFAULT '{}';
-- 009 created these CHECKs inline on databases that already exist; replace them with the spec 2 lists.
ALTER TABLE api.ekg_nguon DROP CONSTRAINT IF EXISTS ekg_nguon_thuc_the_check;
ALTER TABLE api.ekg_nguon ADD CONSTRAINT ekg_nguon_thuc_the_check CHECK (thuc_the IN ('Person', 'Vendor', 'Category', 'Asset'));
-- The names the BFF accepts (digits after the first character), and a leading _ as 009 allowed, so no existing row fails.
ALTER TABLE api.ekg_nguon DROP CONSTRAINT IF EXISTS ekg_nguon_view_check;
ALTER TABLE api.ekg_nguon ADD CONSTRAINT ekg_nguon_view_check CHECK (view ~ '^[a-z_][a-z0-9_]*$');
ALTER TABLE api.ekg_nguon DROP CONSTRAINT IF EXISTS ekg_nguon_khoa_check;
ALTER TABLE api.ekg_nguon ADD CONSTRAINT ekg_nguon_khoa_check CHECK (khoa ~ '^[a-z_][a-z0-9_]*$');
-- Only while the list is older than this file's: a later file widens it again and every start reruns this one.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'ekg.edge'::regclass AND conname = 'edge_kind_check'
                 AND pg_get_constraintdef(oid) LIKE '%''suppliedBy''%') THEN
    ALTER TABLE ekg.edge DROP CONSTRAINT IF EXISTS edge_kind_check;
    ALTER TABLE ekg.edge ADD CONSTRAINT edge_kind_check CHECK (kind IN ('memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule',
      'readsSource', 'ofProcess', 'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy',
      'sameAs', 'sharesContact', 'suppliedBy'));
  END IF;
END $$;

-- A head's answer to "is this record that vendor?": one confirmed vendor per record; rejected ones are never proposed again.
CREATE TABLE IF NOT EXISTS ekg.lien_ket (
  view text NOT NULL,
  record_id text NOT NULL,
  vendor_key text NOT NULL,
  trang_thai text NOT NULL CHECK (trang_thai IN ('dong-y', 'tu-choi')),
  nguoi text NOT NULL DEFAULT '',
  luc timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (view, record_id, vendor_key)
);
CREATE UNIQUE INDEX IF NOT EXISTS lien_ket_one_confirmed ON ekg.lien_ket (view, record_id) WHERE trang_thai = 'dong-y';

-- Proposals: a source to confirm (nguon), a match to confirm (gop), a value to fix (xung-dot). khoa_van_tay identifies what
-- the proposal is about; its state is remembered across syncs, so an accepted difference never comes back.
CREATE TABLE IF NOT EXISTS ekg.de_xuat (
  id bigserial PRIMARY KEY,
  loai text NOT NULL CHECK (loai IN ('nguon', 'gop', 'xung-dot')),
  khoa_van_tay text NOT NULL UNIQUE,
  doi_tuong text NOT NULL DEFAULT '',          -- the node it is about: a Record (gop), a Vendor (xung-dot), a DataSource (nguon)
  noi_dung jsonb NOT NULL DEFAULT '{}',        -- what the task panel shows, with its title
  don_vi text NOT NULL DEFAULT '',             -- the unit whose head decides; '' = nobody (an unassigned conflict)
  trang_thai text NOT NULL DEFAULT 'mo' CHECK (trang_thai IN ('mo', 'cho-kiem-tra', 'da-xu-ly', 'chap-nhan', 'tu-dong-dong')),
  process_instance_id text,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  dong_luc timestamptz,
  ket_qua jsonb
);
CREATE INDEX IF NOT EXISTS de_xuat_open ON ekg.de_xuat (doi_tuong) WHERE trang_thai IN ('mo', 'cho-kiem-tra');

REVOKE ALL ON ekg.lien_ket, ekg.de_xuat FROM PUBLIC, app_user, app_service;
GRANT SELECT ON ekg.lien_ket, ekg.de_xuat TO app_service;
-- PostgREST serves only the api schema: the service reads both tables here.
CREATE OR REPLACE VIEW api.ekg_lien_ket AS SELECT view, record_id, vendor_key, trang_thai, nguoi, luc FROM ekg.lien_ket;
CREATE OR REPLACE VIEW api.ekg_de_xuat AS
  SELECT id, loai, khoa_van_tay, doi_tuong, noi_dung, don_vi, trang_thai, process_instance_id, tao_luc, dong_luc, ket_qua FROM ekg.de_xuat;
REVOKE ALL ON api.ekg_lien_ket, api.ekg_de_xuat FROM PUBLIC, app_user, app_service;
GRANT SELECT ON api.ekg_lien_ket, api.ekg_de_xuat TO app_service;

-- A decision or a reconciliation changes what api.ekg_slice returns: a new version empties the BFF's slice cache.
CREATE OR REPLACE FUNCTION ekg.bump() RETURNS void
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  UPDATE ekg.sync_state SET version = version + 1 WHERE id = 1
$$;
REVOKE ALL ON FUNCTION ekg.bump() FROM PUBLIC, app_user, app_service;

-- Save a registration as pending with its confirmation proposal. Sending a pending view again replaces both and returns the
-- old process instance for the BFF to delete. An active view is refused (55000): unregister it first.
CREATE OR REPLACE FUNCTION api.ekg_nguon_luu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v text := p ->> 'view';
  old_pid text;
  new_id bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));
  IF EXISTS (SELECT 1 FROM api.ekg_nguon WHERE view = v AND trang_thai = 'hoat-dong') THEN
    RAISE EXCEPTION 'ekg_nguon_luu: % is already active', v USING ERRCODE = '55000';
  END IF;
  INSERT INTO api.ekg_nguon (view, khoa, thuc_the, khai_niem, nhan, phong_ban, don_vi, ca_nhan, trang_thai, goc)
  VALUES (v, p ->> 'khoa', p ->> 'thuc_the', coalesce(p -> 'khai_niem', '{}'), p ->> 'nhan', p ->> 'phong_ban', coalesce(p ->> 'don_vi', ''),
          coalesce((p ->> 'ca_nhan')::boolean, true), 'cho-xac-nhan', ARRAY(SELECT jsonb_array_elements_text(coalesce(p -> 'goc', '[]'))))
  ON CONFLICT (view) DO UPDATE SET khoa = excluded.khoa, thuc_the = excluded.thuc_the, khai_niem = excluded.khai_niem, nhan = excluded.nhan,
    phong_ban = excluded.phong_ban, don_vi = excluded.don_vi, ca_nhan = excluded.ca_nhan, trang_thai = 'cho-xac-nhan', goc = excluded.goc;
  SELECT process_instance_id INTO old_pid FROM ekg.de_xuat WHERE khoa_van_tay = 'nguon:' || v AND trang_thai = 'mo';
  INSERT INTO ekg.de_xuat (loai, khoa_van_tay, doi_tuong, noi_dung, don_vi)
  VALUES ('nguon', 'nguon:' || v, 'DataSource:' || v, coalesce(p -> 'noi_dung', '{}'), coalesce(p ->> 'don_vi', ''))
  ON CONFLICT (khoa_van_tay) DO UPDATE SET noi_dung = excluded.noi_dung, don_vi = excluded.don_vi, trang_thai = 'mo', process_instance_id = NULL,
    tao_luc = now(), dong_luc = NULL, ket_qua = NULL
  RETURNING id INTO new_id;
  RETURN jsonb_build_object('id', new_id, 'close', old_pid);
END $$;

-- The master concepts of an active source; only concepts the source maps. It changes who is asked to fix a conflict, not the graph.
CREATE OR REPLACE FUNCTION api.ekg_nguon_goc(p jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  want text[] := ARRAY(SELECT DISTINCT jsonb_array_elements_text(coalesce(p -> 'goc', '[]')));
  n int;
BEGIN
  UPDATE api.ekg_nguon SET goc = want
  WHERE view = p ->> 'view' AND trang_thai = 'hoat-dong' AND want <@ ARRAY(SELECT e.value FROM jsonb_each_text(khai_niem) AS e);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

-- Undo a registration: the source, its links and the proposals about it. Returns the open tasks' instances to delete.
CREATE OR REPLACE FUNCTION api.ekg_nguon_xoa(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v text := p ->> 'view';
  pids jsonb;
  n int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));
  WITH gone AS (
    DELETE FROM ekg.de_xuat WHERE khoa_van_tay = 'nguon:' || v OR noi_dung -> 'subject' ->> 'view' = v OR noi_dung -> 'deviating' ->> 'view' = v
    RETURNING process_instance_id, trang_thai)
  SELECT coalesce(jsonb_agg(process_instance_id) FILTER (WHERE process_instance_id IS NOT NULL AND trang_thai = 'mo'), '[]') INTO pids FROM gone;
  DELETE FROM ekg.lien_ket WHERE view = v;
  DELETE FROM api.ekg_nguon WHERE view = v;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM ekg.bump();
  RETURN jsonb_build_object('removed', n = 1, 'close', pids);
END $$;

-- After each sync: the matches and conflicts the data has now (by fingerprint) against what is stored.
--   open, gone                 -> tu-dong-dong, its instance returned in `close`
--   reported fixed, gone       -> da-xu-ly
--   reported fixed, present    -> mo again, with a note, a new task
--   auto-closed or fixed, back -> mo, fresh
--   open, present              -> content refreshed (the note of an earlier round kept)
--   new                        -> mo
--   accepted (chap-nhan)       -> never reopened
-- A row decided after `readAt` (when the sync began reading) is not reopened: the items are older than the decision.
-- `start` lists every open proposal of a unit without an instance (new ones, and starts that failed before), sources included.
-- shortcut: `start` has one entry per open item and the sync starts one Flowable instance for each; batch the starts if a unit holds thousands.
CREATE OR REPLACE FUNCTION api.ekg_de_xuat_dong_bo(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  closing jsonb;
  c int;
  changed int := 0;
  read_at timestamptz := coalesce((p ->> 'readAt')::timestamptz, now());
BEGIN
  IF jsonb_typeof(p -> 'items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ekg_de_xuat_dong_bo: items must be an array' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));
  DROP TABLE IF EXISTS pg_temp.ekg_want_item;
  CREATE TEMP TABLE ekg_want_item ON COMMIT DROP AS
    SELECT DISTINCT ON (x.khoa_van_tay) x.loai, x.khoa_van_tay, coalesce(x.doi_tuong, '') AS doi_tuong, coalesce(x.don_vi, '') AS don_vi,
           coalesce(x.noi_dung, '{}') AS noi_dung
    FROM jsonb_to_recordset(p -> 'items') AS x(loai text, khoa_van_tay text, doi_tuong text, don_vi text, noi_dung jsonb)
    WHERE x.loai IN ('gop', 'xung-dot') AND x.khoa_van_tay IS NOT NULL;

  WITH gone AS (
    UPDATE ekg.de_xuat d SET trang_thai = 'tu-dong-dong', dong_luc = now()
    WHERE d.loai IN ('gop', 'xung-dot') AND d.trang_thai = 'mo' AND NOT EXISTS (SELECT 1 FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay)
    RETURNING d.process_instance_id)
  SELECT coalesce(jsonb_agg(process_instance_id) FILTER (WHERE process_instance_id IS NOT NULL), '[]'), count(*) INTO closing, c FROM gone;
  changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'da-xu-ly', dong_luc = now()
  WHERE d.trang_thai = 'cho-kiem-tra' AND NOT EXISTS (SELECT 1 FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET noi_dung = w.noi_dung || CASE WHEN d.noi_dung ? 'lanTruoc' THEN jsonb_build_object('lanTruoc', d.noi_dung -> 'lanTruoc') ELSE '{}' END,
    don_vi = w.don_vi, doi_tuong = w.doi_tuong
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai = 'mo'
    AND ((d.noi_dung - 'lanTruoc') IS DISTINCT FROM w.noi_dung OR d.don_vi <> w.don_vi OR d.doi_tuong <> w.doi_tuong);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'mo', noi_dung = w.noi_dung || jsonb_build_object('lanTruoc', 'Lần trước báo đã sửa nhưng dữ liệu vẫn lệch'),
    don_vi = w.don_vi, doi_tuong = w.doi_tuong, process_instance_id = NULL, ket_qua = NULL, dong_luc = NULL
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai = 'cho-kiem-tra'
    AND (d.ket_qua IS NULL OR (d.ket_qua ->> 'at')::timestamptz < read_at);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'mo', noi_dung = w.noi_dung, don_vi = w.don_vi, doi_tuong = w.doi_tuong, process_instance_id = NULL,
    ket_qua = NULL, dong_luc = NULL, tao_luc = now()
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai IN ('tu-dong-dong', 'da-xu-ly')
    AND (d.ket_qua IS NULL OR (d.ket_qua ->> 'at')::timestamptz < read_at);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  INSERT INTO ekg.de_xuat (loai, khoa_van_tay, doi_tuong, noi_dung, don_vi)
  SELECT w.loai, w.khoa_van_tay, w.doi_tuong, w.noi_dung, w.don_vi FROM ekg_want_item w
  ON CONFLICT (khoa_van_tay) DO NOTHING;
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  IF changed > 0 THEN PERFORM ekg.bump(); END IF;
  RETURN jsonb_build_object(
    'start', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'loai', d.loai, 'don_vi', d.don_vi, 'title', d.noi_dung ->> 'title') ORDER BY d.id)
      FROM ekg.de_xuat d WHERE d.trang_thai = 'mo' AND d.process_instance_id IS NULL AND d.don_vi <> ''), '[]'),
    'close', closing);
END $$;

-- The started instance of an open proposal. false: it has one already (two starts raced) or is no longer open.
CREATE OR REPLACE FUNCTION api.ekg_de_xuat_gan(p jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE n int;
BEGIN
  UPDATE ekg.de_xuat SET process_instance_id = p ->> 'pid'
  WHERE id = (p ->> 'id')::bigint AND trang_thai = 'mo' AND process_instance_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n = 1;
END $$;

-- The worker's decision, in one transaction, once: a retried job finds the proposal decided and changes nothing. Only the
-- process instance that carries the proposal may decide it (42501 otherwise).
CREATE OR REPLACE FUNCTION api.ekg_quyet_dinh(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  d ekg.de_xuat;
  dec text := p ->> 'decision';
  who text := coalesce(p ->> 'by', '');
  result jsonb;
  subject_view text;
  subject_id text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));
  SELECT * INTO d FROM ekg.de_xuat WHERE id = (p ->> 'id')::bigint FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('applied', false, 'reason', 'missing'); END IF;
  IF coalesce(p ->> 'pid', '') = '' OR d.process_instance_id IS DISTINCT FROM p ->> 'pid' THEN
    RAISE EXCEPTION 'ekg_quyet_dinh: proposal % belongs to another process instance', d.id USING ERRCODE = '42501';
  END IF;
  IF d.trang_thai <> 'mo' OR d.ket_qua IS NOT NULL THEN RETURN jsonb_build_object('applied', false, 'reason', 'decided'); END IF;
  -- When it was applied, after the lock: a sync's readAt is compared with it, and now() would be the transaction's start.
  result := jsonb_build_object('decision', dec, 'by', who, 'note', coalesce(p ->> 'note', ''), 'vendor', p ->> 'vendor', 'at', clock_timestamp());
  subject_view := d.noi_dung -> 'subject' ->> 'view';
  subject_id := d.noi_dung -> 'subject' ->> 'id';
  IF d.loai = 'nguon' AND dec = 'duyet' THEN
    UPDATE api.ekg_nguon SET trang_thai = 'hoat-dong' WHERE view = substr(d.khoa_van_tay, length('nguon:') + 1);
    UPDATE ekg.de_xuat SET trang_thai = 'da-xu-ly', dong_luc = now(), ket_qua = result WHERE id = d.id;
  ELSIF d.loai = 'nguon' AND dec = 'tra-lai' THEN
    UPDATE ekg.de_xuat SET trang_thai = 'da-xu-ly', dong_luc = now(), ket_qua = result WHERE id = d.id;
  ELSIF d.loai = 'gop' AND dec = 'dong-y' THEN
    IF NOT coalesce(d.noi_dung -> 'candidates', '[]') @> jsonb_build_array(jsonb_build_object('key', p ->> 'vendor')) THEN
      RAISE EXCEPTION 'ekg_quyet_dinh: % is not a candidate of proposal %', p ->> 'vendor', d.id USING ERRCODE = '22023';
    END IF;
    -- The newest confirmation of a record wins.
    DELETE FROM ekg.lien_ket WHERE view = subject_view AND record_id = subject_id AND trang_thai = 'dong-y' AND vendor_key <> p ->> 'vendor';
    INSERT INTO ekg.lien_ket (view, record_id, vendor_key, trang_thai, nguoi) VALUES (subject_view, subject_id, p ->> 'vendor', 'dong-y', who)
    ON CONFLICT (view, record_id, vendor_key) DO UPDATE SET trang_thai = 'dong-y', nguoi = excluded.nguoi, luc = now();
    UPDATE ekg.de_xuat SET trang_thai = 'da-xu-ly', dong_luc = now(), ket_qua = result WHERE id = d.id;
  ELSIF d.loai = 'gop' AND dec = 'khong-phai' THEN
    INSERT INTO ekg.lien_ket (view, record_id, vendor_key, trang_thai, nguoi)
    SELECT subject_view, subject_id, c ->> 'key', 'tu-choi', who FROM jsonb_array_elements(coalesce(d.noi_dung -> 'candidates', '[]')) AS c
    ON CONFLICT (view, record_id, vendor_key) DO UPDATE SET trang_thai = 'tu-choi', nguoi = excluded.nguoi, luc = now();
    UPDATE ekg.de_xuat SET trang_thai = 'da-xu-ly', dong_luc = now(), ket_qua = result WHERE id = d.id;
  ELSIF d.loai = 'xung-dot' AND dec = 'da-sua' THEN
    UPDATE ekg.de_xuat SET trang_thai = 'cho-kiem-tra', ket_qua = result WHERE id = d.id;
  ELSIF d.loai = 'xung-dot' AND dec = 'chap-nhan' THEN
    UPDATE ekg.de_xuat SET trang_thai = 'chap-nhan', dong_luc = now(), ket_qua = result WHERE id = d.id;
  ELSE
    RAISE EXCEPTION 'ekg_quyet_dinh: decision % does not apply to a % proposal', dec, d.loai USING ERRCODE = '22023';
  END IF;
  PERFORM ekg.bump();
  RETURN jsonb_build_object('applied', true, 'loai', d.loai, 'decision', dec);
END $$;

-- The map (spec 2, C9): per source with records, how many are linked to an entity; per pair of sources, the entities they
-- share; the open proposals. Counts, names and titles only, never a value. 'pid' is the task's process instance: the BFF
-- uses it to find the task and never sends it on.
-- shortcut: lists every open proposal, no LIMIT; page it once open proposals pass a few thousand.
CREATE OR REPLACE FUNCTION api.ekg_ban_do() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH live AS NOT MATERIALIZED (SELECT key, kind, label, scope, props FROM ekg.node WHERE valid_to IS NULL),
  rec AS (
    SELECT f.dst AS source, r.key,
           EXISTS (SELECT 1 FROM ekg.edge s WHERE s.src = r.key AND s.kind IN ('sameAs', 'suppliedBy') AND s.valid_to IS NULL) AS linked
    FROM live r JOIN ekg.edge f ON f.src = r.key AND f.kind = 'fromSource' AND f.valid_to IS NULL WHERE r.kind = 'Record'),
  ent AS (
    SELECT DISTINCT s.dst AS entity, f.dst AS source FROM ekg.edge s
    JOIN ekg.edge f ON f.src = s.src AND f.kind = 'fromSource' AND f.valid_to IS NULL
    WHERE s.kind IN ('sameAs', 'suppliedBy') AND s.valid_to IS NULL)
  SELECT jsonb_build_object(
    'sources', coalesce((SELECT jsonb_agg(jsonb_build_object('key', ds.key, 'view', ds.props ->> 'view', 'label', ds.label,
        'department', ds.props ->> 'department',
        'unit', (SELECT substr(o.dst, length('Unit:') + 1) FROM ekg.edge o WHERE o.src = ds.key AND o.kind = 'ownedBy' AND o.valid_to IS NULL LIMIT 1),
        'records', (SELECT count(*) FROM rec WHERE rec.source = ds.key),
        'linked', (SELECT count(*) FROM rec WHERE rec.source = ds.key AND rec.linked)) ORDER BY ds.key)
      FROM live ds WHERE ds.kind = 'DataSource' AND EXISTS (SELECT 1 FROM rec WHERE rec.source = ds.key)), '[]'::jsonb),
    'links', coalesce((SELECT jsonb_agg(jsonb_build_object('a', x.a, 'b', x.b, 'shared', x.n) ORDER BY x.a, x.b)
      FROM (SELECT e1.source AS a, e2.source AS b, count(DISTINCT e1.entity) AS n
            FROM ent e1 JOIN ent e2 ON e1.entity = e2.entity AND e1.source < e2.source GROUP BY 1, 2) x), '[]'::jsonb),
    'open', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'loai', d.loai, 'state', d.trang_thai, 'unit', d.don_vi,
        'title', d.noi_dung ->> 'title', 'taoLuc', d.tao_luc, 'pid', d.process_instance_id,
        'view', coalesce(d.noi_dung -> 'subject' ->> 'view', d.noi_dung -> 'deviating' ->> 'view',
                         CASE WHEN d.loai = 'nguon' THEN substr(d.khoa_van_tay, length('nguon:') + 1) END)) ORDER BY d.id)
      FROM ekg.de_xuat d WHERE d.trang_thai IN ('mo', 'cho-kiem-tra')), '[]'::jsonb),
    'state', api.ekg_state())
$$;

-- The part of the graph one request's impact needs, in one bounded read (moved here from 009 for its spec 2 keys): its budget
-- (this year and next), unit, submitter, vendor and category, the requests that can be its precedents or share its budget
-- (three years at most), the department records merged into its vendor, the vendor's contact matches (masked; the contact
-- record itself stays restricted), the assets other departments hold from the vendor, and its open conflicts (no values).
-- shortcut: peers are three years of requests with no LIMIT, read on every impact view; a cap would break the budget sums, so pre-aggregate per unit and year when requests pass ~50,000.
CREATE OR REPLACE FUNCTION api.ekg_slice(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH arg AS (
    SELECT p ->> 'exclude' AS exclude, p ->> 'unit' AS unit, (p ->> 'year')::int AS year, nullif(p ->> 'vendorTaxCode', '') AS tax,
           nullif(p ->> 'category', '') AS category, p ->> 'process' AS process, p ->> 'submitter' AS submitter
  ),
  -- Inlined into every use, so each lookup by key takes the open-key index.
  live AS NOT MATERIALIZED (SELECT key, kind, label, scope, props FROM ekg.node WHERE valid_to IS NULL),
  vendor AS (SELECT l.* FROM live l, arg WHERE l.kind = 'Vendor' AND arg.tax IS NOT NULL AND l.props -> 'taxCodes' ? arg.tax ORDER BY l.key LIMIT 1)
  SELECT jsonb_build_object(
    'budget', (SELECT jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) FROM live l, arg WHERE l.key = 'Budget:' || arg.unit || ':' || arg.year),
    'nextBudget', (SELECT jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) FROM live l, arg WHERE l.key = 'Budget:' || arg.unit || ':' || (arg.year + 1)),
    'unit', (SELECT jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) FROM live l, arg WHERE l.key = 'Unit:' || arg.unit),
    'submitter', (SELECT jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) FROM live l, arg
                  WHERE l.kind = 'Person' AND l.props ->> 'username' = arg.submitter ORDER BY l.key LIMIT 1),
    'vendor', (SELECT jsonb_build_object('key', v.key, 'label', v.label, 'props', v.props) FROM vendor v),
    'category', (SELECT jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) FROM live l, arg WHERE l.key = 'Category:' || arg.category),
    'peers', coalesce((SELECT jsonb_agg(jsonb_build_object('key', l.key, 'label', l.label, 'props', l.props) ORDER BY l.key)
      FROM live l, arg WHERE l.kind = 'Request' AND l.key IS DISTINCT FROM arg.exclude
        AND (l.props ->> 'year')::int >= arg.year - 2
        AND (l.props ->> 'unit' = arg.unit
          OR l.props ->> 'vendor' = (SELECT key FROM vendor)
          OR (arg.category IS NOT NULL AND l.props ->> 'category' = arg.category)
          OR (arg.category IS NULL AND l.props ->> 'process' = arg.process))), '[]'::jsonb),
    'vendorRecords', coalesce((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'label', r.label, 'props', r.props,
        'source', jsonb_build_object('view', ds.props ->> 'view', 'label', ds.label, 'department', ds.props ->> 'department')) ORDER BY r.key)
      FROM ekg.edge s JOIN live r ON r.key = s.src
      JOIN ekg.edge f ON f.src = r.key AND f.kind = 'fromSource' AND f.valid_to IS NULL JOIN live ds ON ds.key = f.dst
      WHERE r.scope <> 'restricted' AND s.kind = 'sameAs' AND s.valid_to IS NULL AND s.dst = (SELECT key FROM vendor)), '[]'::jsonb),
    'contacts', coalesce((SELECT jsonb_agg(jsonb_build_object('via', e.props ->> 'via', 'tail', e.props ->> 'tail',
        'record', jsonb_build_object('key', rec.key, 'label', rec.label),
        'person', CASE WHEN per.key IS NULL THEN NULL ELSE jsonb_build_object('key', per.key, 'label', per.label, 'props', per.props,
          'unitLabel', (SELECT u.label FROM live u WHERE u.key = 'Unit:' || (per.props ->> 'unit'))) END) ORDER BY rec.key)
      FROM ekg.edge e JOIN live rec ON rec.key = e.dst
      LEFT JOIN ekg.edge sa ON sa.src = rec.key AND sa.kind = 'sameAs' AND sa.valid_to IS NULL
      LEFT JOIN live per ON per.key = sa.dst AND per.kind = 'Person'
      WHERE e.kind = 'sharesContact' AND e.valid_to IS NULL AND e.src = (SELECT key FROM vendor)), '[]'::jsonb),
    'assets', coalesce((SELECT jsonb_agg(jsonb_build_object('key', a.key, 'label', a.label, 'props', a.props,
        'source', jsonb_build_object('view', ds.props ->> 'view', 'label', ds.label, 'department', ds.props ->> 'department')) ORDER BY a.key)
      FROM ekg.edge s JOIN live a ON a.key = s.src
      JOIN ekg.edge f ON f.src = a.key AND f.kind = 'fromSource' AND f.valid_to IS NULL JOIN live ds ON ds.key = f.dst
      WHERE a.scope <> 'restricted' AND s.kind = 'suppliedBy' AND s.valid_to IS NULL AND s.dst = (SELECT key FROM vendor)), '[]'::jsonb),
    'conflicts', coalesce((SELECT jsonb_agg(jsonb_build_object('concept', d.noi_dung ->> 'concept', 'master', d.noi_dung -> 'master' ->> 'department',
        'deviating', d.noi_dung -> 'deviating' ->> 'department', 'state', d.trang_thai)
        || jsonb_strip_nulls(jsonb_build_object(
          'masterSource', coalesce(nullif(d.noi_dung -> 'master' ->> 'label', ''),
            CASE WHEN d.noi_dung -> 'master' ->> 'department' = d.noi_dung -> 'deviating' ->> 'department'
              THEN (SELECT ds.label FROM live ds WHERE ds.key = 'DataSource:' || (d.noi_dung -> 'master' ->> 'view')) END),
          'deviatingSource', coalesce(nullif(d.noi_dung -> 'deviating' ->> 'label', ''),
            CASE WHEN d.noi_dung -> 'master' ->> 'department' = d.noi_dung -> 'deviating' ->> 'department'
              THEN (SELECT ds.label FROM live ds WHERE ds.key = 'DataSource:' || (d.noi_dung -> 'deviating' ->> 'view')) END))) ORDER BY d.id)
      FROM ekg.de_xuat d WHERE d.loai = 'xung-dot' AND d.trang_thai IN ('mo', 'cho-kiem-tra') AND d.doi_tuong = (SELECT key FROM vendor)), '[]'::jsonb),
    'state', api.ekg_state())
$$;

REVOKE ALL ON FUNCTION api.ekg_slice(jsonb), api.ekg_ban_do(), api.ekg_nguon_luu(jsonb), api.ekg_nguon_goc(jsonb), api.ekg_nguon_xoa(jsonb),
  api.ekg_de_xuat_dong_bo(jsonb), api.ekg_de_xuat_gan(jsonb), api.ekg_quyet_dinh(jsonb) FROM PUBLIC, app_user;
GRANT EXECUTE ON FUNCTION api.ekg_slice(jsonb), api.ekg_ban_do(), api.ekg_nguon_luu(jsonb), api.ekg_nguon_goc(jsonb), api.ekg_nguon_xoa(jsonb),
  api.ekg_de_xuat_dong_bo(jsonb), api.ekg_de_xuat_gan(jsonb), api.ekg_quyet_dinh(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
