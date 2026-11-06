-- SPDX-License-Identifier: Apache-2.0
-- The organization's knowledge graph (spec 1, docs/ARCHITECTURE.md "Đồ thị tri thức"). Nodes and edges are versioned rows: a
-- change closes the open row (valid_to) and inserts the new one, nothing is deleted, so the graph can be read as of any time.
-- Only api.ekg_sync writes, under an advisory lock, from the whole graph the BFF projects from the sources (ekg/project.js).
-- PostgREST does not expose this schema; app_user reads it under row-level security by scope, for the queries of spec 9.
CREATE SCHEMA IF NOT EXISTS ekg;

CREATE TABLE IF NOT EXISTS ekg.node (
  id bigserial PRIMARY KEY,
  key text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource',
    'Request', 'Decision', 'Document', 'Budget', 'Vendor', 'Category', 'Record')),
  label text NOT NULL DEFAULT '',
  -- Who may read it: org = every signed-in user, process:<key> and unit:<code> = the roles in ekg.scope_grant, restricted = no user.
  scope text NOT NULL CHECK (scope ~ '^(org|restricted|process:[a-z0-9-]+|unit:[a-z0-9-]+)$'),
  props jsonb NOT NULL DEFAULT '{}',
  source jsonb NOT NULL DEFAULT '{}',    -- prov:wasDerivedFrom: {kind: view|flowable|keycloak|import|derived, ref}
  valid_from timestamptz NOT NULL,       -- true in the world from
  valid_to timestamptz,                  -- open = current
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS node_open_key ON ekg.node (key) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS node_open_kind ON ekg.node (kind) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS node_key ON ekg.node (key);

CREATE TABLE IF NOT EXISTS ekg.edge (
  id bigserial PRIMARY KEY,
  src text NOT NULL,
  dst text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule', 'readsSource',
    'ofProcess', 'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy',
    'sameAs', 'sharesContact', 'suppliedBy')),
  props jsonb NOT NULL DEFAULT '{}',
  source jsonb NOT NULL DEFAULT '{}',
  valid_from timestamptz NOT NULL,
  valid_to timestamptz,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS edge_open ON ekg.edge (src, dst, kind) WHERE valid_to IS NULL;
CREATE INDEX IF NOT EXISTS edge_open_dst ON ekg.edge (dst, kind) WHERE valid_to IS NULL;

CREATE TABLE IF NOT EXISTS ekg.scope_grant (scope text NOT NULL, role text NOT NULL, PRIMARY KEY (scope, role));
CREATE TABLE IF NOT EXISTS ekg.sync_state (
  id int PRIMARY KEY CHECK (id = 1), version bigint NOT NULL DEFAULT 0, synced_at timestamptz, error text, error_at timestamptz
);
INSERT INTO ekg.sync_state (id) VALUES (1) ON CONFLICT DO NOTHING;

GRANT USAGE ON SCHEMA ekg TO app_user, app_service;
REVOKE ALL ON ekg.node, ekg.edge, ekg.scope_grant, ekg.sync_state FROM PUBLIC, app_user, app_service;
GRANT SELECT ON ekg.node, ekg.edge, ekg.scope_grant TO app_user, app_service;
GRANT SELECT ON ekg.sync_state TO app_service;

-- A node is readable by a user when its scope is org, when one of the user's realm roles holds a grant on its scope, or when it
-- is a request the user sent. restricted is never granted (api.ekg_sync refuses it).
CREATE OR REPLACE FUNCTION ekg.readable(p_scope text, p_kind text, p_props jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT p_scope = 'org'
    OR EXISTS (SELECT 1 FROM ekg.scope_grant g WHERE g.scope = p_scope
               AND (current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles') ? g.role)
    OR (p_kind = 'Request' AND p_props ->> 'submitter' = current_setting('request.jwt.claims', true)::jsonb ->> 'preferred_username')
$$;
REVOKE ALL ON FUNCTION ekg.readable(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ekg.readable(text, text, jsonb) TO app_user;

-- A key is judged by its newest row, so an old version written under a looser scope never leaks once the scope tightens.
-- SECURITY DEFINER: it must see every version, which the caller's own row-level security hides.
CREATE OR REPLACE FUNCTION ekg.key_readable(p_key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT ekg.readable(n.scope, n.kind, n.props) FROM ekg.node n WHERE n.key = p_key
                   ORDER BY (n.valid_to IS NULL) DESC, n.valid_from DESC, n.id DESC LIMIT 1), false)
$$;
REVOKE ALL ON FUNCTION ekg.key_readable(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ekg.key_readable(text) TO app_user;

ALTER TABLE ekg.node ENABLE ROW LEVEL SECURITY;
ALTER TABLE ekg.edge ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_read ON ekg.node;
CREATE POLICY service_read ON ekg.node FOR SELECT TO app_service USING (true);
DROP POLICY IF EXISTS user_read ON ekg.node;
CREATE POLICY user_read ON ekg.node FOR SELECT TO app_user USING (ekg.readable(scope, kind, props) AND ekg.key_readable(key));
DROP POLICY IF EXISTS service_read ON ekg.edge;
CREATE POLICY service_read ON ekg.edge FOR SELECT TO app_service USING (true);
-- An edge says something about both ends, so it is readable only when both are.
DROP POLICY IF EXISTS user_read ON ekg.edge;
CREATE POLICY user_read ON ekg.edge FOR SELECT TO app_user USING (ekg.key_readable(src) AND ekg.key_readable(dst));

-- The whole desired graph in, the difference written: a row that is gone or changed is closed at `at`, a key with no open row
-- is inserted (from its own valid time when it is new, from `at` when it is a new version). Refuses an empty graph, so a sync
-- whose sources failed to read can never wipe it.
CREATE OR REPLACE FUNCTION api.ekg_sync(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  at timestamptz := coalesce((p ->> 'at')::timestamptz, now());
  c int;
  n_inserted int := 0;
  n_closed int := 0;
  grants_changed boolean;
  v bigint;
BEGIN
  IF jsonb_typeof(p -> 'nodes') IS DISTINCT FROM 'array' OR jsonb_typeof(p -> 'edges') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p -> 'grants') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ekg_sync: nodes, edges and grants must be arrays' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p -> 'nodes') = 0 THEN
    RAISE EXCEPTION 'ekg_sync: refusing an empty graph' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));

  DROP TABLE IF EXISTS pg_temp.ekg_want_node, pg_temp.ekg_want_edge;
  CREATE TEMP TABLE ekg_want_node ON COMMIT DROP AS
    SELECT x.key, x.kind, coalesce(x.label, '') AS label, x.scope, coalesce(x.props, '{}') AS props,
           coalesce(x.source, '{}') AS source, coalesce(x.valid_from, at) AS valid_from
    FROM jsonb_to_recordset(p -> 'nodes') AS x(key text, kind text, label text, scope text, props jsonb, source jsonb, valid_from timestamptz);
  CREATE TEMP TABLE ekg_want_edge ON COMMIT DROP AS
    SELECT x.src, x.dst, x.kind, coalesce(x.props, '{}') AS props, coalesce(x.source, '{}') AS source
    FROM jsonb_to_recordset(p -> 'edges') AS x(src text, dst text, kind text, props jsonb, source jsonb);
  IF EXISTS (SELECT 1 FROM ekg_want_node GROUP BY key HAVING count(*) > 1)
     OR EXISTS (SELECT 1 FROM ekg_want_edge GROUP BY src, dst, kind HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'ekg_sync: duplicate node key or edge' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM ekg_want_edge e WHERE NOT EXISTS (SELECT 1 FROM ekg_want_node n WHERE n.key = e.src)
                                              OR NOT EXISTS (SELECT 1 FROM ekg_want_node n WHERE n.key = e.dst)) THEN
    RAISE EXCEPTION 'ekg_sync: an edge names a node that is not in the payload' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p -> 'grants') AS g(scope text, role text)
             WHERE g.scope IS NULL OR g.scope !~ '^(process|unit):[a-z0-9-]+$' OR g.role IS NULL OR g.role !~ '^[a-z0-9-]+$') THEN
    RAISE EXCEPTION 'ekg_sync: a grant names a scope that cannot be granted, or a malformed role' USING ERRCODE = '22023';
  END IF;

  UPDATE ekg.node o SET valid_to = at
  WHERE o.valid_to IS NULL AND NOT EXISTS (SELECT 1 FROM ekg_want_node w WHERE w.key = o.key AND w.kind = o.kind
    AND w.label = o.label AND w.scope = o.scope AND w.props = o.props AND w.source = o.source);
  GET DIAGNOSTICS c = ROW_COUNT; n_closed := n_closed + c;
  INSERT INTO ekg.node (key, kind, label, scope, props, source, valid_from, recorded_at)
  SELECT w.key, w.kind, w.label, w.scope, w.props, w.source,
         CASE WHEN EXISTS (SELECT 1 FROM ekg.node h WHERE h.key = w.key) THEN at ELSE w.valid_from END, at
  FROM ekg_want_node w WHERE NOT EXISTS (SELECT 1 FROM ekg.node o WHERE o.key = w.key AND o.valid_to IS NULL);
  GET DIAGNOSTICS c = ROW_COUNT; n_inserted := n_inserted + c;

  UPDATE ekg.edge o SET valid_to = at
  WHERE o.valid_to IS NULL AND NOT EXISTS (SELECT 1 FROM ekg_want_edge w WHERE w.src = o.src AND w.dst = o.dst AND w.kind = o.kind
    AND w.props = o.props AND w.source = o.source);
  GET DIAGNOSTICS c = ROW_COUNT; n_closed := n_closed + c;
  INSERT INTO ekg.edge (src, dst, kind, props, source, valid_from, recorded_at)
  SELECT w.src, w.dst, w.kind, w.props, w.source, at, at
  FROM ekg_want_edge w WHERE NOT EXISTS (SELECT 1 FROM ekg.edge o WHERE o.src = w.src AND o.dst = w.dst AND o.kind = w.kind AND o.valid_to IS NULL);
  GET DIAGNOSTICS c = ROW_COUNT; n_inserted := n_inserted + c;

  grants_changed := (SELECT array_agg(scope || ' ' || role ORDER BY scope || ' ' || role) FROM ekg.scope_grant)
    IS DISTINCT FROM (SELECT array_agg(DISTINCT g.scope || ' ' || g.role ORDER BY g.scope || ' ' || g.role)
                      FROM jsonb_to_recordset(p -> 'grants') AS g(scope text, role text));
  IF grants_changed THEN
    DELETE FROM ekg.scope_grant;
    INSERT INTO ekg.scope_grant (scope, role) SELECT DISTINCT g.scope, g.role FROM jsonb_to_recordset(p -> 'grants') AS g(scope text, role text);
  END IF;

  UPDATE ekg.sync_state SET version = version + CASE WHEN n_inserted + n_closed > 0 OR grants_changed THEN 1 ELSE 0 END,
    synced_at = at, error = NULL, error_at = NULL WHERE id = 1 RETURNING version INTO v;
  RETURN jsonb_build_object('nodes', (SELECT count(*) FROM ekg.node WHERE valid_to IS NULL),
    'edges', (SELECT count(*) FROM ekg.edge WHERE valid_to IS NULL), 'inserted', n_inserted, 'closed', n_closed, 'version', v, 'at', at);
END $$;

-- A failed sync leaves the graph as it was and says why, for the panel's stale warning.
CREATE OR REPLACE FUNCTION api.ekg_sync_error(p jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  UPDATE ekg.sync_state SET error = left(coalesce(p ->> 'error', 'unknown'), 500), error_at = now() WHERE id = 1
$$;

CREATE OR REPLACE FUNCTION api.ekg_state() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('version', version, 'syncedAt', synced_at, 'error', error, 'errorAt', error_at) FROM ekg.sync_state WHERE id = 1
$$;

-- The part of the graph one request's impact needs, in one bounded read: its budget (this year and next), unit, submitter,
-- vendor and category, the requests that can be its precedents or share its budget (three years at most), the department
-- records merged into its vendor, and the vendor's contact matches (masked; the contact record itself stays restricted).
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
    'state', api.ekg_state())
$$;

REVOKE ALL ON FUNCTION api.ekg_sync(jsonb), api.ekg_sync_error(jsonb), api.ekg_state(), api.ekg_slice(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.ekg_sync(jsonb), api.ekg_sync_error(jsonb), api.ekg_state(), api.ekg_slice(jsonb) TO app_service;

-- Department views the graph links, with what their columns mean (concepts of server/ekg/concepts.js). Separate from
-- api.nguon_du_lieu, whose rows are lookup sources a process reads and whose `cot` is pinned by the AI evaluation.
CREATE TABLE IF NOT EXISTS api.ekg_nguon (
  view text PRIMARY KEY CHECK (view ~ '^[a-z_]+$'),
  khoa text NOT NULL CHECK (khoa ~ '^[a-z_]+$'),                      -- the view's own key column
  thuc_the text NOT NULL CHECK (thuc_the IN ('Person', 'Vendor', 'Category', 'Asset')),
  khai_niem jsonb NOT NULL DEFAULT '{}',                               -- column -> concept, e.g. {"mst": "Vendor.taxCode"}
  nhan text NOT NULL,
  phong_ban text NOT NULL,
  don_vi text NOT NULL DEFAULT '',                                     -- the owning unit code (ownedBy), when known
  ca_nhan boolean NOT NULL DEFAULT true                                -- holds a person's data: its records are restricted
);
COMMENT ON TABLE api.ekg_nguon IS 'Nguồn dữ liệu của các phòng ban được liên kết vào đồ thị tri thức';
REVOKE ALL ON api.ekg_nguon FROM app_user, app_service;
GRANT SELECT ON api.ekg_nguon TO app_service;

-- Budget indicators read from the graph, for rule tables (spec B8): approved spending only, so the value never depends on
-- whether the request being routed is in the graph yet. -1 days: no spending in 90 days, no projection.
CREATE OR REPLACE VIEW api.ekg_ngan_sach AS
WITH y AS (SELECT extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS nam, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS hom_nay),
b AS (SELECT n.props ->> 'unit' AS don_vi, (n.props ->> 'limit')::bigint AS han_muc FROM ekg.node n, y
      WHERE n.valid_to IS NULL AND n.kind = 'Budget' AND (n.props ->> 'year')::int = y.nam),
s AS (SELECT n.props ->> 'unit' AS don_vi, sum((n.props ->> 'amount')::bigint) AS da_duyet,
             sum((n.props ->> 'amount')::bigint) FILTER (WHERE (n.props ->> 'decidedAt')::date > y.hom_nay - 90) AS chi_90
      FROM ekg.node n, y WHERE n.valid_to IS NULL AND n.kind = 'Request' AND n.props ->> 'status' = 'approved'
        AND extract(year FROM (n.props ->> 'decidedAt')::date) = y.nam GROUP BY 1),
k AS (SELECT b.don_vi, b.han_muc, coalesce(s.da_duyet, 0)::bigint AS da_duyet, coalesce(s.chi_90, 0)::bigint AS chi_90 FROM b LEFT JOIN s USING (don_vi)),
d AS (SELECT k.*, CASE WHEN k.chi_90 = 0 THEN -1 ELSE greatest(0, floor((k.han_muc - k.da_duyet) / (k.chi_90 / 90.0)))::int END AS ngay FROM k)
SELECT d.don_vi, d.han_muc, d.da_duyet,
       floor(100.0 * d.da_duyet / nullif(d.han_muc, 0))::int AS ti_le_da_dung,
       (d.chi_90 / 3)::bigint AS toc_do_chi_thang,
       d.ngay AS so_ngay_den_khi_can,
       d.ngay >= 0 AND y.hom_nay + d.ngay < make_date(y.nam, 12, 31) AS can_truoc_cuoi_nam
FROM d CROSS JOIN y;
COMMENT ON VIEW api.ekg_ngan_sach IS 'Chỉ số ngân sách năm nay tính từ đồ thị tri thức (chỉ khoản đã duyệt)';
REVOKE ALL ON api.ekg_ngan_sach FROM app_user, app_service;
GRANT SELECT ON api.ekg_ngan_sach TO app_service;

INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot, nhan_mau, phong_ban_mau, ca_nhan)
VALUES ('ekg_ngan_sach', 'Chỉ số ngân sách từ đồ thị', 'Tài chính', '{
    "don_vi": {"nhan": "Đơn vị", "kieu": "text", "thu_tu": 1},
    "han_muc": {"nhan": "Hạn mức năm", "kieu": "number", "thu_tu": 2},
    "da_duyet": {"nhan": "Đã duyệt", "kieu": "number", "thu_tu": 3},
    "ti_le_da_dung": {"nhan": "Tỉ lệ đã dùng (%)", "kieu": "number", "thu_tu": 4},
    "toc_do_chi_thang": {"nhan": "Tốc độ chi mỗi tháng", "kieu": "number", "thu_tu": 5},
    "so_ngay_den_khi_can": {"nhan": "Số ngày đến khi cạn (-1: chưa chi)", "kieu": "number", "thu_tu": 6},
    "can_truoc_cuoi_nam": {"nhan": "Cạn trước cuối năm", "kieu": "boolean", "thu_tu": 7}}', 'Chỉ số ngân sách từ đồ thị', 'Tài chính', false)
ON CONFLICT (view) DO UPDATE SET
  nhan = CASE WHEN api.nguon_du_lieu.nhan = api.nguon_du_lieu.nhan_mau THEN excluded.nhan ELSE api.nguon_du_lieu.nhan END,
  phong_ban = CASE WHEN api.nguon_du_lieu.phong_ban = api.nguon_du_lieu.phong_ban_mau THEN excluded.phong_ban ELSE api.nguon_du_lieu.phong_ban END,
  cot = excluded.cot, nhan_mau = excluded.nhan_mau, phong_ban_mau = excluded.phong_ban_mau, ca_nhan = excluded.ca_nhan;

NOTIFY pgrst, 'reload schema';
