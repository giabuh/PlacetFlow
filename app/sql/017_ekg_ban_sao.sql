-- SPDX-License-Identifier: Apache-2.0
-- The digital twin (spec 10): four reads of the knowledge graph for the explorer and the export. Invoker rights on purpose (not
-- SECURITY DEFINER): the user_read policies of ekg.node / ekg.edge (009_ekg.sql) decide what each leader sees, as they do for
-- api.ekg_hoi_nut. Edges of kind sharesContact never leave. Safe to run many times; no table, no new kind.

-- Lower case without diacritics (đ = d), for search. translate only (no extension) folds every Vietnamese letter to ASCII; lower() then only sees ASCII, so the locale does not matter.
CREATE OR REPLACE FUNCTION ekg.bo_dau(t text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$
  SELECT lower(translate(t, 'aAàÀáÁảẢãÃạẠăĂằẰắẮẳẲẵẴặẶâÂầẦấẤẩẨẫẪậẬeEèÈéÉẻẺẽẼẹẸêÊềỀếẾểỂễỄệỆiIìÌíÍỉỈĩĨịỊoOòÒóÓỏỎõÕọỌôÔồỒốỐổỔỗỖộỘơƠờỜớỚởỞỡỠợỢuUùÙúÚủỦũŨụỤưƯừỪứỨửỬữỮựỰyYỳỲýÝỷỶỹỸỵỴđĐ', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiioooooooooooooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuuuyyyyyyyyyyyydd'))
$$;

-- Edge lookups by end, for every row (the 009 indexes cover open rows only, which an as-of filter cannot use).
CREATE INDEX IF NOT EXISTS ekg_edge_src_all ON ekg.edge (src);
CREATE INDEX IF NOT EXISTS ekg_edge_dst_all ON ekg.edge (dst);
-- The end of the Vietnam day p.ngay (timestamptz), or 'infinity' with no ngay: then "valid_from < e AND (valid_to IS NULL OR
-- valid_to >= e)" is exactly "open row". Same rule as api.ekg_tai_ngay. shortcut: neither form can use the partial open-row
-- indexes of 009 (dated or not), so node reads by kind scan the table; edge reads use the full indexes above. Fine for a graph
-- of some tens of thousands of rows; add dated/undated branches with partial-index predicates if it grows past that.
CREATE OR REPLACE FUNCTION ekg.ban_sao_luc(p jsonb) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s text := p ->> 'ngay';
  d date;
BEGIN
  IF s IS NULL THEN RETURN 'infinity'; END IF;
  BEGIN
    IF s !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'x'; END IF;
    d := s::date;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END;
  IF d > (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date OR d < date '2000-01-01' THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  RETURN (d + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh';
END $$;

-- The skeleton: at most 150 nodes of the 13 skeleton kinds in the fill order (no Request, Decision, Document, Record), the edges
-- among them, and per node 'an' = its visible links to visible nodes that are not drawn.
-- shortcut: about 0.9 s per skeleton load at 20,000 edges on a dense graph, because row-level security checks each edge touching a
-- drawn node; cache the skeleton per role or add a materialised drawn-node set if the graph grows past that.
CREATE OR REPLACE FUNCTION api.ekg_ban_sao_khung(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e timestamptz := ekg.ban_sao_luc(p);
  fill text[] := ARRAY['Organization', 'Unit', 'Process', 'Budget', 'Category', 'DataSource', 'Policy', 'Clause', 'Step', 'Role',
                       'Rule', 'Vendor', 'Person'];
  out jsonb;
BEGIN
  WITH el AS MATERIALIZED (
    SELECT n.key, n.kind, n.label FROM ekg.node n
    WHERE n.kind = ANY (fill) AND n.valid_from < e AND (n.valid_to IS NULL OR n.valid_to >= e)
    ORDER BY array_position(fill, n.kind), n.label, n.key LIMIT 151),
  ch AS MATERIALIZED (SELECT * FROM el ORDER BY array_position(fill, kind), label, key LIMIT 150),
  ed0 AS (
    SELECT x.src, x.dst, x.kind FROM ekg.edge x
    WHERE x.kind <> 'sharesContact' AND x.valid_from < e AND (x.valid_to IS NULL OR x.valid_to >= e)
      AND x.src IN (SELECT key FROM ch) AND x.dst IN (SELECT key FROM ch)
    ORDER BY x.src, x.dst, x.kind LIMIT 2000),
  -- Vendors and spending categories touch only requests, which the skeleton leaves out: draw them from the unit whose
  -- budget the requests were charged to (Unit "pays" Vendor, Unit "inCategory" Category), so they hang off the tree.
  qua AS (
    SELECT DISTINCT u.dst AS src, v.dst, v.kind FROM ekg.edge v
    JOIN ekg.edge c ON c.src = v.src AND c.kind = 'chargedTo' AND c.valid_from < e AND (c.valid_to IS NULL OR c.valid_to >= e)
    JOIN ekg.edge u ON u.src = c.dst AND u.kind = 'ofUnit' AND u.valid_from < e AND (u.valid_to IS NULL OR u.valid_to >= e)
    WHERE v.kind IN ('pays', 'inCategory') AND v.valid_from < e AND (v.valid_to IS NULL OR v.valid_to >= e)
      AND u.dst IN (SELECT key FROM ch) AND v.dst IN (SELECT key FROM ch)
    ORDER BY 1, 2, 3 LIMIT 1000),
  ed AS (SELECT * FROM ed0 UNION SELECT * FROM qua),
  -- 'an' in one pass: visible links from a drawn node to a visible node that is not drawn, one arm per end so each uses its index.
  an AS (
    SELECT t.k, count(*) AS n FROM (
      SELECT x.src AS k, x.dst AS o, x.id FROM ekg.edge x
      WHERE x.src IN (SELECT key FROM ch) AND x.dst NOT IN (SELECT key FROM ch)
        AND x.kind <> 'sharesContact' AND x.valid_from < e AND (x.valid_to IS NULL OR x.valid_to >= e)
      UNION ALL
      SELECT x.dst, x.src, x.id FROM ekg.edge x
      WHERE x.dst IN (SELECT key FROM ch) AND x.src NOT IN (SELECT key FROM ch)
        AND x.kind <> 'sharesContact' AND x.valid_from < e AND (x.valid_to IS NULL OR x.valid_to >= e)) t
    JOIN ekg.node o ON o.key = t.o AND o.valid_from < e AND (o.valid_to IS NULL OR o.valid_to >= e)
    GROUP BY t.k)
  SELECT jsonb_build_object(
    'nodes', coalesce((SELECT jsonb_agg(jsonb_build_object('key', c.key, 'kind', c.kind, 'label', c.label,
        'an', coalesce(a.n, 0)) ORDER BY array_position(fill, c.kind), c.label, c.key) FROM ch c LEFT JOIN an a ON a.k = c.key), '[]'),
    'edges', coalesce((SELECT jsonb_agg(jsonb_build_object('src', d.src, 'dst', d.dst, 'kind', d.kind)
      ORDER BY d.src, d.dst, d.kind) FROM ed d), '[]'),
    'limited', (SELECT count(*) FROM el) > 150) INTO out;
  RETURN out;
END $$;

-- shortcut: reads every open node (about 1.3 s at 20,000 nodes); add a pg_trgm index on ekg.bo_dau(label) when the graph grows.
-- Search by label without diacritics (or by exact key), open rows only. q 2..100 characters; %, _ and \ are literal.
CREATE OR REPLACE FUNCTION api.ekg_ban_sao_tim(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  q text := btrim(p ->> 'q');
  loai text := nullif(p ->> 'loai', '');
  f text;
BEGIN
  IF q IS NULL OR char_length(q) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  f := replace(replace(replace(ekg.bo_dau(q), '\', '\\'), '%', '\%'), '_', '\_');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('key', r.key, 'kind', r.kind, 'label', r.label)
      ORDER BY r.starts DESC, r.label, r.key)
    FROM (SELECT n.key, n.kind, n.label, ekg.bo_dau(n.label) LIKE f || '%' AS starts
          FROM ekg.node n
          WHERE n.valid_to IS NULL AND (loai IS NULL OR n.kind = loai)
            AND (ekg.bo_dau(n.label) LIKE '%' || f || '%' OR n.key = q)
          ORDER BY (ekg.bo_dau(n.label) LIKE f || '%') DESC, n.label, n.key LIMIT 20) r), '[]');
END $$;

-- One node and up to 60 of its links; null when no visible row has the key.
CREATE OR REPLACE FUNCTION api.ekg_ban_sao_nut(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e timestamptz := ekg.ban_sao_luc(p);
  k text := p ->> 'key';
BEGIN
  IF k IS NULL OR k = '' THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH n AS (SELECT * FROM ekg.node n WHERE n.key = k AND n.valid_from < e AND (n.valid_to IS NULL OR n.valid_to >= e)),
    links AS (
      SELECT x.kind AS canh, CASE WHEN x.src = k THEN 'ra' ELSE 'vao' END AS huong, o.key, o.kind,
        CASE WHEN o.kind = 'Decision' THEN coalesce((
          SELECT o.label || ' — ' || req.label
          FROM ekg.edge re
          JOIN ekg.node req ON req.key = re.dst AND req.valid_from < e AND (req.valid_to IS NULL OR req.valid_to >= e)
          WHERE re.src = o.key AND re.kind = 'on' AND re.valid_from < e AND (re.valid_to IS NULL OR re.valid_to >= e)
          LIMIT 1
        ), o.label) ELSE o.label END AS label,
        CASE WHEN o.kind IN ('Decision', 'Request', 'Document') THEN 1 ELSE 0 END AS prio,
        coalesce(o.props ->> 'at', o.props ->> 'submittedAt', o.valid_from::text) AS o_tu
      FROM n JOIN ekg.edge x ON (x.src = n.key OR x.dst = n.key)
        AND x.kind <> 'sharesContact' AND x.valid_from < e AND (x.valid_to IS NULL OR x.valid_to >= e)
      JOIN ekg.node o ON o.key = CASE WHEN x.src = k THEN x.dst ELSE x.src END
        AND o.valid_from < e AND (o.valid_to IS NULL OR o.valid_to >= e))
    SELECT jsonb_build_object('key', n.key, 'kind', n.kind, 'label', n.label, 'props', n.props, 'source', n.source,
      'tu', n.valid_from,
      'links', coalesce((SELECT jsonb_agg(jsonb_build_object('canh', l.canh, 'huong', l.huong, 'key', l.key, 'kind', l.kind,
                           'label', l.label) ORDER BY l.prio, l.canh, l.kind, l.o_tu DESC, l.label, l.key)
                         FROM (SELECT * FROM links ORDER BY prio, canh, kind, o_tu DESC, label, key LIMIT 60) l), '[]'),
      'total', (SELECT count(*) FROM links))
    FROM n);
END $$;

-- Keyset page of nodes or edges (by row id) for the export; as the user, so a hidden row is not in the page.
CREATE OR REPLACE FUNCTION api.ekg_ban_sao_xuat(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  e timestamptz := ekg.ban_sao_luc(p);
  phan text := p ->> 'phan';
  sau bigint := 0;
  lim int := 5000;
  rows jsonb;
BEGIN
  IF phan IS NULL OR phan NOT IN ('nut', 'canh') THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  BEGIN
    IF p ->> 'sau' IS NOT NULL THEN sau := (p ->> 'sau')::bigint; END IF;
    IF p ->> 'gioiHan' IS NOT NULL THEN lim := (p ->> 'gioiHan')::int; END IF;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END;
  IF sau < 0 OR lim NOT BETWEEN 1 AND 5000 THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  IF phan = 'nut' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'key', r.key, 'kind', r.kind, 'label', r.label, 'props', r.props,
             'source', r.source, 'tu', r.valid_from) ORDER BY r.id), '[]') INTO rows
    FROM (SELECT * FROM ekg.node n WHERE n.id > sau AND n.valid_from < e AND (n.valid_to IS NULL OR n.valid_to >= e)
          ORDER BY n.id LIMIT lim) r;
  ELSE
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'src', r.src, 'dst', r.dst, 'kind', r.kind, 'props', r.props,
             'tu', r.valid_from) ORDER BY r.id), '[]') INTO rows
    FROM (SELECT x.* FROM ekg.edge x
          -- both ends need a row the caller may read at that date (the edge policy only judges their newest row); LIMIT 1
          -- keeps the planner on a per-edge index lookup instead of a join that would run the node policy over every node
          CROSS JOIN LATERAL (SELECT 1 FROM ekg.node a WHERE a.key = x.src AND a.valid_from < e AND (a.valid_to IS NULL OR a.valid_to >= e) LIMIT 1) sa
          CROSS JOIN LATERAL (SELECT 1 FROM ekg.node b WHERE b.key = x.dst AND b.valid_from < e AND (b.valid_to IS NULL OR b.valid_to >= e) LIMIT 1) sb
          WHERE x.id > sau AND x.kind <> 'sharesContact' AND x.valid_from < e AND (x.valid_to IS NULL OR x.valid_to >= e)
          ORDER BY x.id LIMIT lim) r;
  END IF;
  RETURN jsonb_build_object('rows', rows, 'sau', (rows -> -1 ->> 'id')::bigint);
END $$;

REVOKE ALL ON FUNCTION ekg.bo_dau(text), ekg.ban_sao_luc(jsonb), api.ekg_ban_sao_khung(jsonb), api.ekg_ban_sao_tim(jsonb),
  api.ekg_ban_sao_nut(jsonb), api.ekg_ban_sao_xuat(jsonb) FROM PUBLIC, app_user, app_service;
GRANT EXECUTE ON FUNCTION ekg.bo_dau(text), ekg.ban_sao_luc(jsonb), api.ekg_ban_sao_khung(jsonb), api.ekg_ban_sao_tim(jsonb),
  api.ekg_ban_sao_nut(jsonb), api.ekg_ban_sao_xuat(jsonb) TO app_user;

NOTIFY pgrst, 'reload schema';
