-- SPDX-License-Identifier: Apache-2.0
-- What-if absence (spec 8): how many decisions each person made per process since a date, read from the graph (live and
-- imported ledger rows alike). Service only; no table, no new kind. Safe to run many times.

CREATE OR REPLACE FUNCTION api.ekg_quyet_dinh_theo_nguoi(p jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tu text := CASE WHEN jsonb_typeof(p -> 'tu') = 'string' THEN p ->> 'tu' END;
BEGIN
  IF tu IS NULL OR tu !~ '^\d{4}-\d{2}-\d{2}$' THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('username', g.username, 'quy_trinh', g.quy_trinh, 'so', g.so) ORDER BY g.username, g.quy_trinh)
    FROM (
      SELECT u.props ->> 'username' AS username, r.props ->> 'process' AS quy_trinh, count(*) AS so
      FROM ekg.node d
      JOIN ekg.edge b ON b.src = d.key AND b.kind = 'by' AND b.valid_to IS NULL
      JOIN ekg.node u ON u.key = b.dst AND u.kind = 'Person' AND u.valid_to IS NULL
      JOIN ekg.edge o ON o.src = d.key AND o.kind = 'on' AND o.valid_to IS NULL
      JOIN ekg.node r ON r.key = o.dst AND r.kind = 'Request' AND r.valid_to IS NULL
      WHERE d.kind = 'Decision' AND d.valid_to IS NULL AND d.props ->> 'at' >= tu
        AND coalesce(u.props ->> 'username', '') <> '' AND coalesce(r.props ->> 'process', '') <> ''
      GROUP BY 1, 2
    ) g), '[]'::jsonb);
END $$;
COMMENT ON FUNCTION api.ekg_quyet_dinh_theo_nguoi(jsonb) IS 'Số quyết định của từng người theo quy trình từ ngày tu (YYYY-MM-DD), đọc từ đồ thị tri thức; chỉ dịch vụ gọi';
REVOKE ALL ON FUNCTION api.ekg_quyet_dinh_theo_nguoi(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.ekg_quyet_dinh_theo_nguoi(jsonb) TO app_service;
NOTIFY pgrst, 'reload schema';
