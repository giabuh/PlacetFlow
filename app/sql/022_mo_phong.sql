-- SPDX-License-Identifier: Apache-2.0
-- Policy simulation (app/server/ekg/mo-phong.ts): every open request of one budget year and the budgets of that year, read
-- from the current graph, for the BFF to run the approval-level tables again with other thresholds and limits. Read only;
-- the service only, like api.ekg_slice. Safe to run many times.

CREATE OR REPLACE FUNCTION api.ekg_mo_phong(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH arg AS (SELECT (p ->> 'year')::int AS year),
  live AS NOT MATERIALIZED (SELECT key, kind, label, props FROM ekg.node WHERE valid_to IS NULL)
  SELECT jsonb_build_object(
    'requests', coalesce((SELECT jsonb_agg(jsonb_build_object('key', l.key, 'label', l.label, 'unit', l.props ->> 'unit',
        'process', l.props ->> 'process', 'amount', l.props -> 'amount', 'hidden', l.props -> 'hidden', 'status', l.props ->> 'status',
        'submittedAt', l.props ->> 'submittedAt', 'decidedAt', l.props ->> 'decidedAt') ORDER BY l.props ->> 'submittedAt', l.key)
      FROM live l CROSS JOIN arg WHERE l.kind = 'Request' AND l.props ->> 'year' = arg.year::text), '[]'::jsonb),
    'budgets', coalesce((SELECT jsonb_agg(jsonb_build_object('unit', b.props ->> 'unit', 'label', coalesce(u.label, b.props ->> 'unit'),
        'limit', b.props -> 'limit', 'headThreshold', b.props -> 'headThreshold') ORDER BY b.props ->> 'unit')
      FROM live b CROSS JOIN arg LEFT JOIN live u ON u.key = 'Unit:' || (b.props ->> 'unit')
      WHERE b.kind = 'Budget' AND b.props ->> 'year' = arg.year::text), '[]'::jsonb))
$$;

REVOKE ALL ON FUNCTION api.ekg_mo_phong(jsonb) FROM PUBLIC, app_user;
GRANT EXECUTE ON FUNCTION api.ekg_mo_phong(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
