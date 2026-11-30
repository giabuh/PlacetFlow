-- SPDX-License-Identifier: Apache-2.0
-- Questions about the knowledge graph and semantic precedents (spec 9, D1). ekg.van_ban holds each open request's text, its
-- folded words and, when embeddings are on, its vector; only the indexer (app_service) writes it, through api.ekg_van_ban_luu.
-- The api.ekg_hoi_* functions are what the answering tools call with the asking user's token: they run under that user's
-- row-level security (SECURITY INVOKER), so an answer can only cite what the user may read. The one exception is the budget
-- totals (api.ekg_hoi_ngan_sach), which check the budget's readability themselves.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS ekg.van_ban (
  key text PRIMARY KEY,             -- a Request node key
  noi_dung text NOT NULL,           -- the embedded text
  tu_khoa text NOT NULL,            -- the same text folded (lower case, no diacritics, single spaces), by the BFF
  bam text NOT NULL,                -- md5 of noi_dung
  model text,                       -- null when embeddings are off
  vec public.vector,   -- shortcut: exact scan, no index; add an HNSW index on vec once one model is fixed and requests pass ~20,000
  cap_nhat timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ekg.van_ban ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ekg.van_ban FROM PUBLIC, app_user, app_service;
GRANT SELECT ON ekg.van_ban TO app_user, app_service;
DROP POLICY IF EXISTS service_read ON ekg.van_ban;
CREATE POLICY service_read ON ekg.van_ban FOR SELECT TO app_service USING (true);
DROP POLICY IF EXISTS user_read ON ekg.van_ban;
CREATE POLICY user_read ON ekg.van_ban FOR SELECT TO app_user USING (ekg.key_readable(key));

-- The filters every question tool shares, on a request's props; all optional, all ANDed.
CREATE OR REPLACE FUNCTION ekg.hoi_khop(r jsonb, p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (p ->> 'unit' IS NULL OR r ->> 'unit' = p ->> 'unit')
    AND (p ->> 'process' IS NULL OR r ->> 'process' = p ->> 'process')
    AND (p ->> 'category' IS NULL OR r ->> 'category' = p ->> 'category')
    AND (p ->> 'vendor' IS NULL OR r ->> 'vendor' = p ->> 'vendor')
    AND (p ->> 'status' IS NULL OR r ->> 'status' = p ->> 'status')
    AND (p ->> 'year' IS NULL OR r ->> 'year' = p ->> 'year')
    AND (p ->> 'min' IS NULL OR (r ->> 'amount')::numeric >= (p ->> 'min')::numeric)
    AND (p ->> 'max' IS NULL OR (r ->> 'amount')::numeric <= (p ->> 'max')::numeric)
$$;

-- The question's folded words; anything that is not a plain folded word is dropped, so a token is never a pattern.
CREATE OR REPLACE FUNCTION ekg.hoi_tu(p jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT ARRAY(SELECT DISTINCT t FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p -> 'tokens') = 'array' THEN p -> 'tokens' END) t
               WHERE t ~ '^[a-z0-9]+$')
$$;

CREATE OR REPLACE FUNCTION ekg.hoi_so_tu(tu_khoa text, toks text[]) RETURNS int
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::int FROM unnest(toks) t WHERE position(' ' || t || ' ' IN ' ' || coalesce(tu_khoa, '') || ' ') > 0
$$;

-- Keyword phrases (p.phrases: up to 6 arrays of folded words): a text matches when it has every word of at least one phrase.
-- A phrase with anything but plain folded words is dropped; with no valid phrase left, nothing is filtered.
CREATE OR REPLACE FUNCTION ekg.hoi_khop_cum(tu_khoa text, p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH ph AS (
    SELECT x FROM (SELECT x, o FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p -> 'phrases') = 'array' THEN p -> 'phrases' END)
                   WITH ORDINALITY e(x, o) ORDER BY o LIMIT 6) l
    WHERE jsonb_array_length(CASE WHEN jsonb_typeof(x) = 'array' THEN x END) BETWEEN 1 AND 12
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(x) = 'array' THEN x END) t
                      WHERE jsonb_typeof(t) IS DISTINCT FROM 'string' OR (t #>> '{}') !~ '^[a-z0-9]+$'))
  SELECT NOT EXISTS (SELECT 1 FROM ph)
    OR EXISTS (SELECT 1 FROM ph WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(ph.x) t
                                                  WHERE position(' ' || t || ' ' IN ' ' || coalesce(tu_khoa, '') || ' ') = 0))
$$;
REVOKE ALL ON FUNCTION ekg.hoi_khop(jsonb, jsonb), ekg.hoi_tu(jsonb), ekg.hoi_so_tu(text, text[]), ekg.hoi_khop_cum(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION ekg.hoi_khop(jsonb, jsonb), ekg.hoi_tu(jsonb), ekg.hoi_so_tu(text, text[]), ekg.hoi_khop_cum(text, jsonb) TO app_user;

-- The text of every open request, with what is stored for it, so the indexer knows what to (re)embed.
CREATE OR REPLACE FUNCTION api.ekg_van_ban_nguon(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'noi_dung', x.t, 'bam', md5(x.t), 'bam_luu', v.bam, 'model', v.model)
                            ORDER BY x.key), '[]')
  FROM (
    SELECT r.key, coalesce(nullif(concat_ws(' · ',
        nullif(r.props ->> 'title', ''),
        nullif(c.label, ''),
        coalesce(nullif(vd.label, ''), nullif(r.props ->> 'vendorName', '')),
        nullif(u.label, ''),
        (SELECT string_agg(DISTINCT s, ' · ') FROM jsonb_array_elements_text(
           CASE WHEN jsonb_typeof(r.props -> 'reasons') = 'array' THEN r.props -> 'reasons' END) s WHERE s <> '')), ''), r.label) AS t
    FROM ekg.node r
    LEFT JOIN ekg.node c ON c.key = 'Category:' || (r.props ->> 'category') AND c.valid_to IS NULL
    LEFT JOIN ekg.node vd ON vd.key = r.props ->> 'vendor' AND vd.valid_to IS NULL
    LEFT JOIN ekg.node u ON u.key = 'Unit:' || (r.props ->> 'unit') AND u.valid_to IS NULL
    WHERE r.kind = 'Request' AND r.valid_to IS NULL
  ) x
  LEFT JOIN ekg.van_ban v ON v.key = x.key
$$;

-- Save the indexer's rows, then drop the rows of requests that are no longer open.
CREATE OR REPLACE FUNCTION api.ekg_van_ban_luu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  it jsonb;
  vv public.vector;
  n_saved int := 0;
  n_removed int;
BEGIN
  IF jsonb_typeof(p -> 'items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ekg_van_ban_luu: items must be an array' USING ERRCODE = '22023';
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p -> 'items') LOOP
    IF NOT EXISTS (SELECT 1 FROM ekg.node WHERE key = it ->> 'key' AND kind = 'Request' AND valid_to IS NULL) THEN
      RAISE EXCEPTION 'ekg_van_ban_luu: % is not an open request', it ->> 'key' USING ERRCODE = '22023';
    END IF;
    vv := CASE WHEN it ? 'vec' AND jsonb_typeof(it -> 'vec') = 'array' THEN (it ->> 'vec')::public.vector END;
    INSERT INTO ekg.van_ban (key, noi_dung, tu_khoa, bam, model, vec, cap_nhat)
    VALUES (it ->> 'key', it ->> 'noi_dung', it ->> 'tu_khoa', it ->> 'bam', CASE WHEN vv IS NOT NULL THEN it ->> 'model' END, vv, now())
    ON CONFLICT (key) DO UPDATE SET noi_dung = excluded.noi_dung, tu_khoa = excluded.tu_khoa, bam = excluded.bam,
      model = excluded.model, vec = excluded.vec, cap_nhat = now();
    n_saved := n_saved + 1;
  END LOOP;
  DELETE FROM ekg.van_ban v
  WHERE NOT EXISTS (SELECT 1 FROM ekg.node n WHERE n.key = v.key AND n.kind = 'Request' AND n.valid_to IS NULL);
  GET DIAGNOSTICS n_removed = ROW_COUNT;
  RETURN jsonb_build_object('saved', n_saved, 'removed', n_removed);
END $$;

-- What a question can be narrowed by: the names the planner may use, all from nodes the user can read.
CREATE OR REPLACE FUNCTION api.ekg_hoi_danh_muc(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH pr AS (SELECT props ->> 'key' AS key, label AS name FROM ekg.node
              WHERE kind = 'Process' AND valid_to IS NULL AND coalesce((props ->> 'expense')::boolean, false))
  SELECT jsonb_build_object(
    -- head: the unit head's role, so "phòng mình" can be read as the unit the asker heads; member: the asker's Person is
    -- memberOf it (read as the asker sees the graph), for one who heads none.
    'units', coalesce((SELECT jsonb_agg(jsonb_build_object('code', coalesce(u.props ->> 'code', substr(u.key, 6)), 'name', u.label, 'head', u.props ->> 'head',
                         'member', EXISTS (SELECT 1 FROM ekg.edge x JOIN ekg.node pn ON pn.key = x.src AND pn.kind = 'Person' AND pn.valid_to IS NULL
                           WHERE x.dst = u.key AND x.kind = 'memberOf' AND x.valid_to IS NULL
                             AND pn.props ->> 'username' = current_setting('request.jwt.claims', true)::json ->> 'preferred_username')) ORDER BY u.label)
                       FROM ekg.node u WHERE u.kind = 'Unit' AND u.valid_to IS NULL), '[]'),
    'processes', coalesce((SELECT jsonb_agg(jsonb_build_object('key', key, 'name', name) ORDER BY name) FROM pr), '[]'),
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('code', props ->> 'code', 'name', label) ORDER BY label)
                            FROM ekg.node WHERE kind = 'Category' AND valid_to IS NULL), '[]'),
    -- shortcut: a catalog of 200 vendors; above that, search vendors by name instead of listing them
    'vendors', coalesce((SELECT jsonb_agg(jsonb_build_object('key', key, 'name', label) ORDER BY label)
                         FROM (SELECT key, label FROM ekg.node WHERE kind = 'Vendor' AND valid_to IS NULL ORDER BY label, key LIMIT 200) v), '[]'),
    'years', coalesce((SELECT jsonb_agg(y ORDER BY y DESC) FROM (SELECT DISTINCT (props ->> 'year')::int AS y FROM ekg.node
                       WHERE kind = 'Request' AND valid_to IS NULL AND props ->> 'year' IS NOT NULL) ys), '[]'),
    'expense', EXISTS (SELECT 1 FROM pr))
$$;

-- The requests matching the filters, ranked by the question's vector, else by its words, else newest first.
CREATE OR REPLACE FUNCTION api.ekg_hoi_ho_so(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  toks text[] := ekg.hoi_tu(p);
  lim int := least(greatest(coalesce((p ->> 'limit')::int, 8), 1), 10);
  q public.vector;
  out jsonb;
BEGIN
  IF p ? 'vec' AND p ? 'model' THEN
    IF jsonb_typeof(p -> 'vec') IS DISTINCT FROM 'array' OR jsonb_array_length(p -> 'vec') > 4096 THEN
      RAISE EXCEPTION 'ekg_hoi_ho_so: vec must be an array of at most 4096 numbers' USING ERRCODE = '22023';
    END IF;
    q := (p ->> 'vec')::public.vector;
  END IF;
  WITH m AS (
    SELECT n.key, n.label, n.props,
      CASE WHEN q IS NOT NULL THEN round((1 - (v.vec OPERATOR(public.<=>) q))::numeric, 4)
           ELSE ekg.hoi_so_tu(v.tu_khoa, toks) END AS score
    FROM ekg.node n LEFT JOIN ekg.van_ban v ON v.key = n.key
    WHERE n.kind = 'Request' AND n.valid_to IS NULL AND ekg.hoi_khop(n.props, p)
      AND (q IS NULL OR (v.model = p ->> 'model' AND v.vec IS NOT NULL AND public.vector_dims(v.vec) = public.vector_dims(q)))
  ), k AS (SELECT * FROM m WHERE q IS NOT NULL OR cardinality(toks) = 0 OR score > 0)
  SELECT jsonb_build_object('total', (SELECT count(*) FROM k),
    'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('key', key, 'label', label, 'props', props, 'score', score) ORDER BY o)
                      -- sap_xep 'so-tien': the largest first ("đề nghị nào lớn nhất"); else the best match, then the newest.
                      FROM (SELECT k.*, row_number() OVER (ORDER BY CASE WHEN p ->> 'sap_xep' = 'so-tien' AND jsonb_typeof(props -> 'amount') = 'number'
                              THEN (props ->> 'amount')::numeric END DESC NULLS LAST, score DESC, props ->> 'submittedAt' DESC NULLS LAST, key) AS o FROM k) r
                      WHERE o <= lim), '[]'))
  INTO out;
  RETURN out;
END $$;

-- Counts and amounts of the matching requests, grouped by one property. A keyword is phrases: all words of one phrase.
CREATE OR REPLACE FUNCTION api.ekg_hoi_tong_hop(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  by_ text := p ->> 'by';
  out jsonb;
BEGIN
  IF by_ IS NULL OR by_ NOT IN ('unit', 'process', 'category', 'vendor', 'status', 'year') THEN
    RAISE EXCEPTION 'ekg_hoi_tong_hop: unknown by %', by_ USING ERRCODE = '22023';
  END IF;
  WITH m AS (
    SELECT coalesce(n.props ->> by_, '') AS g, coalesce((n.props ->> 'amount')::numeric, 0) AS a
    FROM ekg.node n LEFT JOIN ekg.van_ban v ON v.key = n.key
    WHERE n.kind = 'Request' AND n.valid_to IS NULL AND ekg.hoi_khop(n.props, p)
      AND ekg.hoi_khop_cum(v.tu_khoa, p)
  ), gr AS (SELECT g, count(*) AS c, sum(a) AS a FROM m GROUP BY g ORDER BY a DESC, g LIMIT 20)
  SELECT jsonb_build_object('count', (SELECT count(*) FROM m), 'amount', (SELECT coalesce(sum(a), 0) FROM m),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('group', g, 'count', c, 'amount', a, 'label',
        CASE WHEN g = '' THEN 'Không rõ'
             WHEN by_ = 'year' THEN g
             WHEN by_ = 'status' THEN CASE g WHEN 'approved' THEN 'Đã duyệt' WHEN 'rejected' THEN 'Bị từ chối' WHEN 'pending' THEN 'Đang chờ'
                                             WHEN 'returned' THEN 'Phải bổ sung' WHEN 'other' THEN 'Không thành' ELSE g END
             ELSE coalesce((SELECT l.label FROM ekg.node l WHERE l.valid_to IS NULL AND l.key =
                              CASE by_ WHEN 'unit' THEN 'Unit:' WHEN 'process' THEN 'Process:' WHEN 'category' THEN 'Category:' ELSE '' END || g), g)
        END) ORDER BY a DESC, g) FROM gr), '[]'))
  INTO out;
  RETURN out;
END $$;

-- Approved = requests decided in the budget's year (decidedAt, a Vietnam date); pending = requests sent in that year.
-- A budget reader may see the budget's totals (as the impact panel shows them), not the requests behind them.
-- SECURITY DEFINER so the sums cover every request; the budget itself is checked against the caller's claims, which this
-- function still sees.
CREATE OR REPLACE FUNCTION api.ekg_hoi_ngan_sach(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg((jsonb_build_object('key', b.key, 'label', b.label, 'unit', b.props ->> 'unit', 'year', (b.props ->> 'year')::int,
      'limit', b.props -> 'limit', 'headThreshold', b.props -> 'headThreshold', 'approved', s.approved, 'pending', s.pending)
    || jsonb_strip_nulls(jsonb_build_object('ti_le_da_dung', ns.ti_le_da_dung, 'so_ngay_den_khi_can', ns.so_ngay_den_khi_can,
      'can_truoc_cuoi_nam', ns.can_truoc_cuoi_nam, 'so_ngay_sau_cho', pnd.ngay, 'can_sau_cho', pnd.can)))
    ORDER BY CASE WHEN ns.so_ngay_den_khi_can >= 0 THEN 0 ELSE 1 END, ns.so_ngay_den_khi_can, ns.ti_le_da_dung DESC NULLS LAST, b.label, b.key), '[]')
  FROM ekg.node b
  CROSS JOIN (SELECT extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS nam, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS hom_nay) y
  LEFT JOIN api.ekg_ngan_sach ns ON ns.don_vi = b.props ->> 'unit' AND (b.props ->> 'year')::int = y.nam
  CROSS JOIN LATERAL (
    SELECT coalesce(sum((r.props ->> 'amount')::numeric) FILTER (WHERE r.props ->> 'status' = 'approved'
                     AND left(r.props ->> 'decidedAt', 4) = ((b.props ->> 'year')::int)::text), 0) AS approved,
           coalesce(sum((r.props ->> 'amount')::numeric) FILTER (WHERE r.props ->> 'status' = 'pending'
                     AND (r.props ->> 'year')::int = (b.props ->> 'year')::int), 0) AS pending,
           coalesce(sum((r.props ->> 'amount')::numeric) FILTER (WHERE r.props ->> 'status' = 'approved'
                     AND (r.props ->> 'decidedAt') ~ '^\d{4}-\d{2}-\d{2}$'
                     AND (r.props ->> 'decidedAt')::date > y.hom_nay - 90), 0) AS chi_90
    FROM ekg.node r WHERE r.kind = 'Request' AND r.valid_to IS NULL AND r.props ->> 'unit' = b.props ->> 'unit') s
  CROSS JOIN LATERAL (
    SELECT ngay, CASE WHEN ngay IS NULL THEN NULL ELSE ngay >= 0 AND y.hom_nay + ngay < make_date(y.nam, 12, 31) END AS can
    FROM (SELECT CASE WHEN ns.don_vi IS NULL OR s.pending <= 0 THEN NULL
                      WHEN s.chi_90 = 0 THEN -1
                      ELSE least(36500, greatest(0, floor(((b.props ->> 'limit')::numeric - s.approved - s.pending) / (s.chi_90 / 90.0))))::int END AS ngay) x) pnd
  WHERE b.kind = 'Budget' AND b.valid_to IS NULL AND (b.props ->> 'year')::int = (p ->> 'year')::int
    AND (p ->> 'unit' IS NULL OR b.props ->> 'unit' = p ->> 'unit')
    AND ekg.readable(b.scope, b.kind, b.props) AND ekg.key_readable(b.key)
$$;

-- One node and its neighbours, for a citation chip. Null when the node is not open or not readable.
CREATE OR REPLACE FUNCTION api.ekg_hoi_nut(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('key', n.key, 'kind', n.kind, 'label', n.label, 'props', n.props,
    'links', coalesce((SELECT jsonb_agg(jsonb_build_object('edge', l.edge, 'dir', l.dir, 'key', l.key, 'kind', l.kind, 'label', l.label)
                                        ORDER BY l.kind, l.label, l.key)
                       FROM (SELECT e.kind AS edge, d.dir, o.key, o.kind, o.label
                             FROM ekg.edge e
                             CROSS JOIN LATERAL (SELECT CASE WHEN e.src = n.key THEN 'out' ELSE 'in' END AS dir,
                                                        CASE WHEN e.src = n.key THEN e.dst ELSE e.src END AS other) d
                             JOIN ekg.node o ON o.key = d.other AND o.valid_to IS NULL
                               AND o.kind IN ('Request', 'Budget', 'Vendor', 'Unit', 'Category', 'Process')
                             WHERE e.valid_to IS NULL AND (e.src = n.key OR e.dst = n.key)
                             ORDER BY o.kind, o.label, o.key LIMIT 30) l), '[]'))
  FROM ekg.node n
  WHERE n.key = p ->> 'key' AND n.valid_to IS NULL AND n.kind IN ('Request', 'Budget', 'Vendor', 'Unit', 'Category', 'Process')
$$;

-- The readable requests nearest to a request's stored vector (same model), for the precedents panel.
CREATE OR REPLACE FUNCTION api.ekg_hoi_tuong_tu(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH s AS (SELECT v.vec, v.model FROM ekg.van_ban v JOIN ekg.node n ON n.key = v.key AND n.kind = 'Request' AND n.valid_to IS NULL
             WHERE v.key = p ->> 'key' AND v.vec IS NOT NULL AND v.model IS NOT NULL)
  SELECT coalesce(jsonb_agg(jsonb_build_object('key', x.key, 'label', x.label, 'props', x.props, 'similarity', round((1 - x.d)::numeric, 2))
                            ORDER BY x.d, x.key), '[]')
  FROM (SELECT n.key, n.label, n.props, v.vec OPERATOR(public.<=>) s.vec AS d
        FROM s JOIN ekg.van_ban v ON v.model = s.model AND v.vec IS NOT NULL AND v.key <> p ->> 'key'
          AND public.vector_dims(v.vec) = public.vector_dims(s.vec)
        JOIN ekg.node n ON n.key = v.key AND n.kind = 'Request' AND n.valid_to IS NULL
        ORDER BY d, n.key LIMIT least(greatest(coalesce((p ->> 'limit')::int, 3), 1), 5)) x
$$;

REVOKE ALL ON FUNCTION api.ekg_van_ban_nguon(jsonb), api.ekg_van_ban_luu(jsonb), api.ekg_hoi_danh_muc(jsonb), api.ekg_hoi_ho_so(jsonb),
  api.ekg_hoi_tong_hop(jsonb), api.ekg_hoi_ngan_sach(jsonb), api.ekg_hoi_nut(jsonb), api.ekg_hoi_tuong_tu(jsonb) FROM PUBLIC, app_user, app_service;
GRANT EXECUTE ON FUNCTION api.ekg_van_ban_nguon(jsonb), api.ekg_van_ban_luu(jsonb) TO app_service;
GRANT EXECUTE ON FUNCTION api.ekg_hoi_danh_muc(jsonb), api.ekg_hoi_ho_so(jsonb), api.ekg_hoi_tong_hop(jsonb), api.ekg_hoi_ngan_sach(jsonb),
  api.ekg_hoi_nut(jsonb), api.ekg_hoi_tuong_tu(jsonb) TO app_user;

NOTIFY pgrst, 'reload schema';
