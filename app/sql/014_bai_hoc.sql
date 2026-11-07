-- SPDX-License-Identifier: Apache-2.0
-- Lessons from sent-back requests: one read over the graph and the administrator's choices about a lesson. Safe to run many times.

-- The reject and supplement reasons of a process since a date. RLS hides Request/Decision rows from a process administrator,
-- so this runs as the owner and only the service calls it; the BFF decides who sees the output.
CREATE OR REPLACE FUNCTION api.ekg_bai_hoc_nguon(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF jsonb_typeof(p -> 'quy_trinh') IS DISTINCT FROM 'string' OR p ->> 'quy_trinh' = ''
     OR coalesce(p ->> 'tu', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  RETURN coalesce((
    -- shortcut: 5000 requests per process and year; page them beyond that
    SELECT jsonb_agg(jsonb_build_object('key', x.key, 'unit', x.unit, 'unit_label', x.unit_label, 'category', x.category,
                                        'amount', x.amount, 'at', x.at, 'reasons', x.reasons) ORDER BY x.at DESC, x.key)
    FROM (
      SELECT r.key, r.props ->> 'unit' AS unit, u.label AS unit_label, r.props ->> 'category' AS category,
             CASE WHEN r.props ->> 'amount' ~ '^-?\d+(\.\d+)?$' THEN (r.props ->> 'amount')::numeric END AS amount, r.at,
             (SELECT coalesce(jsonb_agg(jsonb_build_object('decision', d.props ->> 'decision', 'reason', btrim(d.props ->> 'reason')) ORDER BY d.key), '[]')
              FROM ekg.edge e JOIN ekg.node d ON d.key = e.src AND d.valid_to IS NULL AND d.kind = 'Decision'
              WHERE e.dst = r.key AND e.kind = 'on' AND e.valid_to IS NULL
                AND d.props ->> 'decision' IN ('tu-choi', 'bo-sung') AND btrim(coalesce(d.props ->> 'reason', '')) <> '') AS reasons
      FROM (
        SELECT n.key, n.props, left(coalesce(n.props ->> 'submittedAt', n.props ->> 'decidedAt'), 10) AS at
        FROM ekg.node n WHERE n.kind = 'Request' AND n.valid_to IS NULL AND n.props ->> 'process' = p ->> 'quy_trinh'
      ) r
      LEFT JOIN ekg.node u ON u.key = 'Unit:' || (r.props ->> 'unit') AND u.valid_to IS NULL AND u.kind = 'Unit'
      -- a date that does not look like YYYY-MM-DD is skipped
      WHERE r.at ~ '^\d{4}-\d{2}-\d{2}$' AND r.at >= p ->> 'tu'
      ORDER BY r.at DESC, r.key LIMIT 5000
    ) x), '[]');
END $$;

CREATE TABLE IF NOT EXISTS api.bai_hoc (
  quy_trinh text NOT NULL,
  khoa text NOT NULL CHECK (length(khoa) BETWEEN 1 AND 300),
  an boolean NOT NULL DEFAULT false,
  luat jsonb,
  phien_ban int,
  nguoi text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quy_trinh, khoa));
ALTER TABLE api.bai_hoc ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api.bai_hoc FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT ON api.bai_hoc TO app_service;
DROP POLICY IF EXISTS service_read ON api.bai_hoc;
CREATE POLICY service_read ON api.bai_hoc FOR SELECT TO app_service USING (true);

-- Upsert by (quy_trinh, khoa); only the keys present in p change.
CREATE OR REPLACE FUNCTION api.bai_hoc_luu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE r api.bai_hoc;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p -> 'quy_trinh') IS DISTINCT FROM 'string' OR length(p ->> 'quy_trinh') NOT BETWEEN 1 AND 200
     OR jsonb_typeof(p -> 'khoa') IS DISTINCT FROM 'string' OR length(p ->> 'khoa') NOT BETWEEN 1 AND 300
     OR jsonb_typeof(p -> 'nguoi') IS DISTINCT FROM 'string' OR length(p ->> 'nguoi') NOT BETWEEN 1 AND 200
     OR (p ? 'an' AND jsonb_typeof(p -> 'an') IS DISTINCT FROM 'boolean')
     OR (p ? 'luat' AND jsonb_typeof(p -> 'luat') IS DISTINCT FROM 'object')
     OR (p ? 'phien_ban' AND (jsonb_typeof(p -> 'phien_ban') IS DISTINCT FROM 'number' OR p ->> 'phien_ban' !~ '^\d{1,9}$')) THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  INSERT INTO api.bai_hoc AS b (quy_trinh, khoa, nguoi, an, luat, phien_ban)
  VALUES (p ->> 'quy_trinh', p ->> 'khoa', p ->> 'nguoi', coalesce((p ->> 'an')::boolean, false), p -> 'luat', (p ->> 'phien_ban')::int)
  ON CONFLICT (quy_trinh, khoa) DO UPDATE SET nguoi = excluded.nguoi, at = now(),
    an = CASE WHEN p ? 'an' THEN excluded.an ELSE b.an END,
    luat = CASE WHEN p ? 'luat' THEN excluded.luat ELSE b.luat END,
    phien_ban = CASE WHEN p ? 'phien_ban' THEN excluded.phien_ban ELSE b.phien_ban END
  RETURNING b.* INTO r;
  RETURN to_jsonb(r);
END $$;

REVOKE ALL ON FUNCTION api.ekg_bai_hoc_nguon(jsonb), api.bai_hoc_luu(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.ekg_bai_hoc_nguon(jsonb), api.bai_hoc_luu(jsonb) TO app_service;
COMMENT ON FUNCTION api.ekg_bai_hoc_nguon(jsonb) IS 'Lý do trả về và bổ sung của một quy trình từ một ngày; chỉ dịch vụ gọi';
COMMENT ON FUNCTION api.bai_hoc_luu(jsonb) IS 'Ghi lựa chọn của quản trị về một bài học (ẩn, luật đã áp dụng); chỉ dịch vụ gọi';
NOTIFY pgrst, 'reload schema';
