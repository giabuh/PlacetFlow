-- SPDX-License-Identifier: Apache-2.0
-- The risk bulletin's read (docs/ARCHITECTURE.md "Bản tin rủi ro"), in one bounded read: every vendor whose phone, email or
-- bank account a staff record shares (the tail only, as the slice masks it), the open data conflicts (departments, no values),
-- this year's budget indicators (api.ekg_ngan_sach) and the assets whose term ends from p.from to p.until (ISO dates; never a
-- restricted record). Only app_service calls it; the BFF picks the items and filters them by viewer (server/ekg/ban-tin.js).
CREATE OR REPLACE FUNCTION api.ekg_ban_tin(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH live AS NOT MATERIALIZED (SELECT key, kind, label, scope, props FROM ekg.node WHERE valid_to IS NULL),
  own AS (SELECT o.src AS source, substr(o.dst, length('Unit:') + 1) AS unit FROM ekg.edge o WHERE o.kind = 'ownedBy' AND o.valid_to IS NULL)
  SELECT jsonb_build_object(
    'contacts', coalesce((SELECT jsonb_agg(jsonb_build_object('vendor', jsonb_build_object('key', v.key, 'label', v.label),
        'via', e.props ->> 'via', 'tail', e.props ->> 'tail', 'record', rec.key,
        'person', CASE WHEN per.key IS NULL THEN NULL ELSE jsonb_build_object('key', per.key, 'label', per.label, 'unit', per.props ->> 'unit',
          'unitLabel', (SELECT u.label FROM live u WHERE u.key = 'Unit:' || (per.props ->> 'unit'))) END) ORDER BY v.key, rec.key)
      FROM ekg.edge e JOIN live v ON v.key = e.src JOIN live rec ON rec.key = e.dst
      LEFT JOIN ekg.edge sa ON sa.src = rec.key AND sa.kind = 'sameAs' AND sa.valid_to IS NULL
      LEFT JOIN live per ON per.key = sa.dst AND per.kind = 'Person'
      WHERE e.kind = 'sharesContact' AND e.valid_to IS NULL), '[]'::jsonb),
    'conflicts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id,
        'vendor', CASE WHEN v.key IS NULL THEN NULL ELSE jsonb_build_object('key', v.key, 'label', v.label) END,
        'concept', d.noi_dung ->> 'concept', 'master', d.noi_dung -> 'master' ->> 'department', 'deviating', d.noi_dung -> 'deviating' ->> 'department',
        'unit', nullif(d.don_vi, ''), 'openedAt', d.tao_luc, 'state', d.trang_thai)
        || jsonb_strip_nulls(jsonb_build_object(
          'masterSource', coalesce(nullif(d.noi_dung -> 'master' ->> 'label', ''),
            CASE WHEN d.noi_dung -> 'master' ->> 'department' = d.noi_dung -> 'deviating' ->> 'department'
              THEN (SELECT ds.label FROM live ds WHERE ds.key = 'DataSource:' || (d.noi_dung -> 'master' ->> 'view')) END),
          'deviatingSource', coalesce(nullif(d.noi_dung -> 'deviating' ->> 'label', ''),
            CASE WHEN d.noi_dung -> 'master' ->> 'department' = d.noi_dung -> 'deviating' ->> 'department'
              THEN (SELECT ds.label FROM live ds WHERE ds.key = 'DataSource:' || (d.noi_dung -> 'deviating' ->> 'view')) END))) ORDER BY d.id)
      FROM ekg.de_xuat d LEFT JOIN live v ON v.key = d.doi_tuong
      WHERE d.loai = 'xung-dot' AND d.trang_thai IN ('mo', 'cho-kiem-tra')), '[]'::jsonb),
    'budgets', coalesce((SELECT jsonb_agg(jsonb_build_object('unit', b.don_vi, 'unitLabel', (SELECT u.label FROM live u WHERE u.key = 'Unit:' || b.don_vi),
        'limit', b.han_muc, 'approved', b.da_duyet, 'burnPerMonth', b.toc_do_chi_thang, 'daysLeft', b.so_ngay_den_khi_can) ORDER BY b.don_vi)
      FROM api.ekg_ngan_sach b), '[]'::jsonb),
    'assets', coalesce((SELECT jsonb_agg(jsonb_build_object('key', a.key, 'label', a.label, 'name', a.props ->> 'name', 'expiresAt', a.props ->> 'expiresAt',
        'unit', own.unit, 'unitLabel', (SELECT u.label FROM live u WHERE u.key = 'Unit:' || own.unit), 'department', ds.props ->> 'department')
        ORDER BY a.props ->> 'expiresAt', a.key)
      FROM live a JOIN ekg.edge f ON f.src = a.key AND f.kind = 'fromSource' AND f.valid_to IS NULL JOIN live ds ON ds.key = f.dst
      LEFT JOIN own ON own.source = ds.key
      WHERE a.kind = 'Record' AND a.scope <> 'restricted' AND a.props ->> 'expiresAt' BETWEEN p ->> 'from' AND p ->> 'until'), '[]'::jsonb),
    'state', api.ekg_state())
$$;
REVOKE ALL ON FUNCTION api.ekg_ban_tin(jsonb) FROM PUBLIC, app_user;
GRANT EXECUTE ON FUNCTION api.ekg_ban_tin(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
