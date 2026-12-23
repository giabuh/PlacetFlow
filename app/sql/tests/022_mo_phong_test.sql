-- SPDX-License-Identifier: Apache-2.0
-- Policy simulation read (022_mo_phong.sql): the open requests and budgets of one year, unit names joined; closed versions
-- and other years left out; end users cannot call it. The graph is emptied inside the transaction, undone by the ROLLBACK.
BEGIN;
DELETE FROM ekg.edge;
DELETE FROM ekg.node;
INSERT INTO ekg.node (key, kind, label, scope, props, valid_from, valid_to) VALUES
  ('Unit:mp-a', 'Unit', 'Phòng thử', 'org', '{"code": "mp-a"}', now() - interval '30 days', NULL),
  ('Budget:mp-a:2026', 'Budget', 'Ngân sách thử 2026', 'unit:mp-a', '{"unit": "mp-a", "year": 2026, "limit": 600, "headThreshold": 50}', now() - interval '30 days', NULL),
  ('Budget:mp-a:2027', 'Budget', 'Ngân sách thử 2027', 'unit:mp-a', '{"unit": "mp-a", "year": 2027, "limit": 700, "headThreshold": 50}', now() - interval '30 days', NULL),
  ('Request:import:mp-1', 'Request', 'Khoản một', 'org',
   '{"unit": "mp-a", "year": 2026, "process": "mua-sam", "amount": 35, "status": "approved", "submittedAt": "2026-03-02", "decidedAt": "2026-03-02"}',
   now() - interval '30 days', NULL),
  ('Request:import:mp-old', 'Request', 'Bản cũ', 'org', '{"unit": "mp-a", "year": 2026, "process": "mua-sam", "amount": 1, "status": "approved"}',
   now() - interval '30 days', now() - interval '1 day'),
  ('Request:import:mp-2', 'Request', 'Năm trước', 'org', '{"unit": "mp-a", "year": 2025, "process": "mua-sam", "amount": 9, "status": "approved"}',
   now() - interval '30 days', NULL);
SET LOCAL ROLE app_service;
DO $$
DECLARE r jsonb := api.ekg_mo_phong('{"year": 2026}');
BEGIN
  ASSERT jsonb_array_length(r -> 'requests') = 1, 'one open request of 2026';
  ASSERT r -> 'requests' -> 0 ->> 'key' = 'Request:import:mp-1', 'the open one';
  ASSERT (r -> 'requests' -> 0 ->> 'amount')::numeric = 35 AND r -> 'requests' -> 0 ->> 'process' = 'mua-sam'
    AND r -> 'requests' -> 0 ->> 'status' = 'approved' AND r -> 'requests' -> 0 ->> 'decidedAt' = '2026-03-02', 'its fields';
  ASSERT r -> 'requests' -> 0 ? 'hidden', 'whether its figures may be listed';
  ASSERT jsonb_array_length(r -> 'budgets') = 1, 'the budget of 2026 only';
  ASSERT r -> 'budgets' -> 0 ->> 'label' = 'Phòng thử' AND (r -> 'budgets' -> 0 ->> 'headThreshold')::numeric = 50
    AND (r -> 'budgets' -> 0 ->> 'limit')::numeric = 600, 'unit name, threshold, limit';
END $$;
RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.ekg_mo_phong('{"year": 2026}'); ASSERT false, 'an end user cannot read it';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
