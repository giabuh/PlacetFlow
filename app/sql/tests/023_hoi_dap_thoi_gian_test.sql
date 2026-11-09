-- SPDX-License-Identifier: Apache-2.0
-- Time and reasons for questions (023_hoi_dap_thoi_gian.sql): from/to on the sending date, totals by month and quarter in
-- time order, the reasons tool (case and spaces folded, a request counted once per reason, examples), row-level security.
-- Every assertion filters on the test process, so the demo data never mixes in. Everything is undone by the ROLLBACK.
BEGIN;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from) VALUES
  ('Request:pi:tg-1', 'Request', 'Một', 'process:t-tg', '{"submitter": "k", "unit": "t-a", "year": 2026, "amount": 1000000, "status": "rejected",
    "process": "t-tg", "submittedAt": "2026-02-10", "reasons": ["Thiếu báo giá", " thiếu  báo giá ", ""]}', now() - interval '1 day'),
  ('Request:pi:tg-2', 'Request', 'Hai', 'process:t-tg', '{"submitter": "k", "unit": "t-a", "year": 2026, "amount": 2000000, "status": "rejected",
    "process": "t-tg", "submittedAt": "2026-03-31", "reasons": ["THIẾU BÁO GIÁ"]}', now() - interval '1 day'),
  ('Request:pi:tg-3', 'Request', 'Ba', 'process:t-tg', '{"submitter": "k", "unit": "t-a", "year": 2026, "amount": 4000000, "status": "returned",
    "process": "t-tg", "submittedAt": "2026-04-01", "reasons": ["Bổ sung hợp đồng"]}', now() - interval '1 day'),
  ('Request:pi:tg-4', 'Request', 'Bốn', 'process:t-tg', '{"submitter": "k", "unit": "t-a", "year": 2026, "amount": 8000000, "status": "approved",
    "process": "t-tg", "submittedAt": "2026-10-15"}', now() - interval '1 day'),
  ('Request:pi:tg-5', 'Request', 'Năm', 'process:t-tg', '{"submitter": "k", "unit": "t-a", "year": 2026, "amount": 16000000, "status": "approved",
    "process": "t-tg"}', now() - interval '1 day');
INSERT INTO ekg.scope_grant (scope, role) VALUES ('process:t-tg', 't-tg-doc');

SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tg-sep", "realm_access": {"roles": ["t-tg-doc"]}}', true);
SET LOCAL ROLE app_user;
DO $$
DECLARE t jsonb;
BEGIN
  -- from/to: both ends count; a request with no sending date is out once a range is asked.
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "process": "t-tg", "from": "2026-02-10", "to": "2026-03-31"}') ->> 'count')::int = 2, 'both ends';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "process": "t-tg"}') ->> 'count')::int = 5, 'no range: all five';
  ASSERT (api.ekg_hoi_tong_hop('{"by": "status", "process": "t-tg", "from": "2026-01-01"}') ->> 'count')::int = 4, 'no date: out of a range';
  ASSERT (api.ekg_hoi_ho_so('{"process": "t-tg", "from": "2026-10-01", "to": "2026-10-31", "tokens": []}') -> 'rows' -> 0 ->> 'key') = 'Request:pi:tg-4', 'the list too';
  -- By month and by quarter: in time order, labelled; no date is "Không rõ".
  t := api.ekg_hoi_tong_hop('{"by": "month", "process": "t-tg"}');
  ASSERT (SELECT array_agg(g ->> 'label') FROM jsonb_array_elements(t -> 'groups') g) = '{Không rõ,Tháng 2/2026,Tháng 3/2026,Tháng 4/2026,Tháng 10/2026}', 'months in time order';
  t := api.ekg_hoi_tong_hop('{"by": "quarter", "process": "t-tg", "from": "2026-01-01"}');
  ASSERT (SELECT array_agg(g ->> 'label') FROM jsonb_array_elements(t -> 'groups') g) = '{Quý 1/2026,Quý 2/2026,Quý 4/2026}', 'quarters';
  ASSERT (t -> 'groups' -> 0 ->> 'amount')::numeric = 3000000 AND (t -> 'groups' -> 0 ->> 'count')::int = 2, 'Q1: two requests';
  -- A field still orders by amount, largest first.
  t := api.ekg_hoi_tong_hop('{"by": "status", "process": "t-tg"}');
  ASSERT t -> 'groups' -> 0 ->> 'label' = 'Đã duyệt', 'by amount';
  -- Reasons: folded, once per request, empty skipped, the most common spelling shown, newest example first.
  t := api.ekg_hoi_ly_do('{"process": "t-tg"}');
  ASSERT (t ->> 'count')::int = 3, 'three requests carry a reason';
  ASSERT jsonb_array_length(t -> 'groups') = 2, 'two reasons';
  ASSERT lower(t -> 'groups' -> 0 ->> 'reason') = 'thiếu báo giá', 'the top reason';
  ASSERT (t -> 'groups' -> 0 ->> 'count')::int = 2 AND (t -> 'groups' -> 0 ->> 'amount')::numeric = 3000000, 'tg-1 counted once';
  ASSERT t -> 'groups' -> 0 -> 'examples' -> 0 ->> 'key' = 'Request:pi:tg-2', 'newest example first';
  ASSERT (api.ekg_hoi_ly_do('{"process": "t-tg", "status": "returned"}') -> 'groups' -> 0 ->> 'reason') = 'Bổ sung hợp đồng', 'filters apply';
  ASSERT (api.ekg_hoi_ly_do('{"process": "t-tg", "from": "2026-03-01", "to": "2026-03-31"}') ->> 'count')::int = 1, 'time applies';
  BEGIN PERFORM api.ekg_hoi_tong_hop('{"by": "tuan"}'); ASSERT false, 'unknown grouping';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
-- Someone with no grant reads no reason of these requests.
SELECT set_config('request.jwt.claims', '{"preferred_username": "t-tg-ngoai", "realm_access": {"roles": ["nhan-vien"]}}', true);
SET LOCAL ROLE app_user;
DO $$ BEGIN
  ASSERT (api.ekg_hoi_ly_do('{"process": "t-tg"}') ->> 'count')::int = 0, 'row-level security';
END $$;
RESET ROLE;
ROLLBACK;
