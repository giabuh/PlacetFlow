-- SPDX-License-Identifier: Apache-2.0
-- Questions by time and by reason (app/server/ekg/hoi-dap.js): a from/to range on the sending date shared by every question
-- tool, totals by month and by quarter, and the reasons requests were refused or sent back. Same rights as 011: every read
-- runs as the asking user, so row-level security decides each row. Safe to run many times.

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
    -- A request with no sending date is outside any range.
    AND (p ->> 'from' IS NULL OR coalesce(left(r ->> 'submittedAt', 10) >= p ->> 'from', false))
    AND (p ->> 'to' IS NULL OR coalesce(left(r ->> 'submittedAt', 10) <= p ->> 'to', false))
$$;

-- Totals by a field, or by the month or the quarter of the sending date. A field: the 20 largest by amount. A period: the
-- latest 20, given in time order, "Không rõ" (no date) first.
CREATE OR REPLACE FUNCTION api.ekg_hoi_tong_hop(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  by_ text := p ->> 'by';
  timed boolean;
  out jsonb;
BEGIN
  IF by_ IS NULL OR by_ NOT IN ('unit', 'process', 'category', 'vendor', 'status', 'year', 'month', 'quarter') THEN
    RAISE EXCEPTION 'ekg_hoi_tong_hop: unknown by %', by_ USING ERRCODE = '22023';
  END IF;
  timed := by_ IN ('month', 'quarter');
  WITH m AS (
    SELECT CASE by_
             WHEN 'month' THEN coalesce(substring(n.props ->> 'submittedAt' FROM '^\d{4}-\d{2}'), '')
             WHEN 'quarter' THEN coalesce(substring(n.props ->> 'submittedAt' FROM '^\d{4}') || '-Q'
               || ((substring(n.props ->> 'submittedAt' FROM '^\d{4}-(\d{2})')::int + 2) / 3)::text, '')
             ELSE coalesce(n.props ->> by_, '') END AS g,
           coalesce((n.props ->> 'amount')::numeric, 0) AS a
    FROM ekg.node n LEFT JOIN ekg.van_ban v ON v.key = n.key
    WHERE n.kind = 'Request' AND n.valid_to IS NULL AND ekg.hoi_khop(n.props, p)
      AND ekg.hoi_khop_cum(v.tu_khoa, p)
  ), gr AS (
    SELECT g, count(*) AS c, sum(a) AS a FROM m GROUP BY g
    ORDER BY CASE WHEN timed THEN NULL ELSE sum(a) END DESC NULLS LAST, CASE WHEN timed THEN g END DESC, g LIMIT 20
  )
  SELECT jsonb_build_object('count', (SELECT count(*) FROM m), 'amount', (SELECT coalesce(sum(a), 0) FROM m),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('group', g, 'count', c, 'amount', a, 'label',
        CASE WHEN g = '' THEN 'Không rõ'
             WHEN by_ = 'year' THEN g
             WHEN by_ = 'month' THEN 'Tháng ' || (split_part(g, '-', 2))::int || '/' || split_part(g, '-', 1)
             WHEN by_ = 'quarter' THEN 'Quý ' || right(g, 1) || '/' || left(g, 4)
             WHEN by_ = 'status' THEN CASE g WHEN 'approved' THEN 'Đã duyệt' WHEN 'rejected' THEN 'Bị từ chối' WHEN 'pending' THEN 'Đang chờ'
                                             WHEN 'returned' THEN 'Phải bổ sung' WHEN 'other' THEN 'Không thành' ELSE g END
             ELSE coalesce((SELECT l.label FROM ekg.node l WHERE l.valid_to IS NULL AND l.key =
                              CASE by_ WHEN 'unit' THEN 'Unit:' WHEN 'process' THEN 'Process:' WHEN 'category' THEN 'Category:' ELSE '' END || g), g)
        END)
      ORDER BY CASE WHEN timed THEN (g <> '')::int END, CASE WHEN timed THEN g END, CASE WHEN timed THEN NULL ELSE a END DESC, g) FROM gr), '[]'))
  INTO out;
  RETURN out;
END $$;

-- The reasons written on refused or sent-back requests: folded (case, runs of spaces), counted once per request, shown in
-- their most common spelling; the 10 most frequent, each with its 3 latest requests (the BFF whitelists what it reads of them).
CREATE OR REPLACE FUNCTION api.ekg_hoi_ly_do(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH m AS (
    SELECT n.key, n.label, n.props, coalesce((n.props ->> 'amount')::numeric, 0) AS a, n.props ->> 'submittedAt' AS d
    FROM ekg.node n LEFT JOIN ekg.van_ban v ON v.key = n.key
    WHERE n.kind = 'Request' AND n.valid_to IS NULL AND jsonb_typeof(n.props -> 'reasons') = 'array'
      AND ekg.hoi_khop(n.props, p) AND ekg.hoi_khop_cum(v.tu_khoa, p)
  ), said AS (
    SELECT m.key, m.label, m.props, m.a, m.d, btrim(regexp_replace(x, '\s+', ' ', 'g')) AS t
    FROM m, jsonb_array_elements_text(m.props -> 'reasons') x
  ), r AS (
    SELECT DISTINCT ON (key, lower(t)) key, label, props, a, d, t, lower(t) AS k FROM said WHERE t <> '' ORDER BY key, lower(t), t
  ), g AS (
    SELECT k, count(*) AS c, sum(a) AS amount FROM r GROUP BY k ORDER BY count(*) DESC, k LIMIT 10
  )
  SELECT jsonb_build_object('count', (SELECT count(DISTINCT key) FROM r),
    'groups', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'reason', (SELECT s.t FROM said s WHERE lower(s.t) = g.k GROUP BY s.t ORDER BY count(*) DESC, s.t LIMIT 1),
        'count', g.c, 'amount', g.amount,
        'examples', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', e.key, 'label', e.label, 'props', e.props) ORDER BY e.d DESC NULLS LAST, e.key), '[]')
                     FROM (SELECT * FROM r WHERE r.k = g.k ORDER BY r.d DESC NULLS LAST, r.key LIMIT 3) e))
      ORDER BY g.c DESC, g.k) FROM g), '[]'))
$$;

REVOKE ALL ON FUNCTION api.ekg_hoi_ly_do(jsonb) FROM PUBLIC, app_user, app_service;
GRANT EXECUTE ON FUNCTION api.ekg_hoi_ly_do(jsonb), api.ekg_hoi_tong_hop(jsonb) TO app_user;

NOTIFY pgrst, 'reload schema';
