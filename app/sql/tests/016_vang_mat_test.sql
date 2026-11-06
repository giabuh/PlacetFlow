-- SPDX-License-Identifier: Apache-2.0
-- Decisions per person and process (016_vang_mat.sql): counts, the date boundary, rows that must be dropped, closed rows
-- ignored, input checks, grants. Test rows use their own names (t1-*); everything is undone by the ROLLBACK.
BEGIN;
INSERT INTO ekg.node (key, kind, scope, props, valid_from, valid_to) VALUES
  ('Person:t1-an', 'Person', 'org', '{"username": "t1-an"}', now(), NULL),
  ('Person:t1-binh', 'Person', 'org', '{"username": "t1-binh"}', now(), NULL),
  ('Person:t1-none', 'Person', 'org', '{"username": ""}', now(), NULL),
  ('Person:t1-nul', 'Person', 'org', '{}', now(), NULL),
  ('Person:t1-old', 'Person', 'org', '{"username": "t1-old"}', now(), now()),
  ('Request:t1-a', 'Request', 'org', '{"process": "t1-chi"}', now(), NULL),
  ('Request:t1-b', 'Request', 'org', '{"process": "t1-mua"}', now(), NULL),
  ('Request:t1-np', 'Request', 'org', '{}', now(), NULL),
  ('Request:t1-old', 'Request', 'org', '{"process": "t1-chi"}', now(), now()),
  ('Decision:t1-1', 'Decision', 'org', '{"at": "2026-08-10"}', now(), NULL),
  ('Decision:t1-2', 'Decision', 'org', '{"at": "2026-08-11"}', now(), NULL),
  ('Decision:t1-3', 'Decision', 'org', '{"at": "2026-08-09"}', now(), NULL),
  ('Decision:t1-4', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL),
  ('Decision:t1-5', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL),
  ('Decision:t1-6', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL),
  ('Decision:t1-7', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL),
  ('Decision:t1-8', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL),
  ('Decision:t1-9', 'Decision', 'org', '{"at": "2026-09-01"}', now(), now()),
  ('Decision:t1-10', 'Decision', 'org', '{}', now(), NULL),
  ('Decision:t1-13', 'Decision', 'org', '{"at": "2026-09-01"}', now(), NULL);
-- 1,2 an/t1-chi; 3 before tu; 4 an/t1-mua; 5 binh/t1-chi; 6 empty username; 7 no process; 8 closed person; 9 closed decision;
-- 10 no date; the closed edge and the closed request add nothing.
INSERT INTO ekg.edge (src, dst, kind, valid_from, valid_to) VALUES
  ('Decision:t1-1', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-1', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-2', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-2', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-3', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-3', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-4', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-4', 'Request:t1-b', 'on', now(), NULL),
  ('Decision:t1-5', 'Person:t1-binh', 'by', now(), NULL), ('Decision:t1-5', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-6', 'Person:t1-none', 'by', now(), NULL), ('Decision:t1-6', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-7', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-7', 'Request:t1-np', 'on', now(), NULL),
  ('Decision:t1-8', 'Person:t1-old', 'by', now(), NULL), ('Decision:t1-8', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-9', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-9', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-10', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-10', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-13', 'Person:t1-nul', 'by', now(), NULL), ('Decision:t1-13', 'Request:t1-a', 'on', now(), NULL);
-- A decision whose "by" edge was closed, and one whose request was closed.
INSERT INTO ekg.node (key, kind, scope, props, valid_from) VALUES
  ('Decision:t1-11', 'Decision', 'org', '{"at": "2026-09-01"}', now()), ('Decision:t1-12', 'Decision', 'org', '{"at": "2026-09-01"}', now());
INSERT INTO ekg.edge (src, dst, kind, valid_from, valid_to) VALUES
  ('Decision:t1-11', 'Person:t1-an', 'by', now(), now()), ('Decision:t1-11', 'Request:t1-a', 'on', now(), NULL),
  ('Decision:t1-12', 'Person:t1-an', 'by', now(), NULL), ('Decision:t1-12', 'Request:t1-old', 'on', now(), NULL);

SET LOCAL ROLE app_service;
DO $$
DECLARE r jsonb;
BEGIN
  r := (SELECT coalesce(jsonb_agg(x ORDER BY x ->> 'username', x ->> 'quy_trinh'), '[]')
        FROM jsonb_array_elements(api.ekg_quyet_dinh_theo_nguoi('{"tu": "2026-08-10"}')) x WHERE x ->> 'username' LIKE 't1-%');
  ASSERT r = '[{"username": "t1-an", "quy_trinh": "t1-chi", "so": 2}, {"username": "t1-an", "quy_trinh": "t1-mua", "so": 1},
               {"username": "t1-binh", "quy_trinh": "t1-chi", "so": 1}]'::jsonb, r::text;
  -- Unfiltered: no row without a username or a process, whatever the demo data holds.
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(api.ekg_quyet_dinh_theo_nguoi('{"tu": "2000-01-01"}')) x
                     WHERE coalesce(x ->> 'username', '') = '' OR coalesce(x ->> 'quy_trinh', '') = ''), 'no empty username or process';
  -- The boundary is inclusive: the 9th is in with an earlier tu.
  ASSERT (SELECT (x ->> 'so')::int FROM jsonb_array_elements(api.ekg_quyet_dinh_theo_nguoi('{"tu": "2026-08-09"}')) x
          WHERE x ->> 'username' = 't1-an' AND x ->> 'quy_trinh' = 't1-chi') = 3, 'tu is inclusive';
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(api.ekg_quyet_dinh_theo_nguoi('{"tu": "2026-12-01"}')) x WHERE x ->> 'username' LIKE 't1-%'), 'later tu';
  -- Empty answer is an array, not null.
  ASSERT jsonb_typeof(api.ekg_quyet_dinh_theo_nguoi('{"tu": "2999-01-01"}')) = 'array', 'array';
  BEGIN PERFORM api.ekg_quyet_dinh_theo_nguoi('{}'); ASSERT false, 'missing'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_quyet_dinh_theo_nguoi('{"tu": "10/08/2026"}'); ASSERT false, 'format'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_quyet_dinh_theo_nguoi('{"tu": 5}'); ASSERT false, 'number'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.ekg_quyet_dinh_theo_nguoi(NULL); ASSERT false, 'null'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
  ASSERT has_function_privilege('app_service', 'api.ekg_quyet_dinh_theo_nguoi(jsonb)', 'EXECUTE'), 'service executes';
  ASSERT NOT has_function_privilege('app_user', 'api.ekg_quyet_dinh_theo_nguoi(jsonb)', 'EXECUTE'), 'user cannot';
  ASSERT NOT has_function_privilege('anon', 'api.ekg_quyet_dinh_theo_nguoi(jsonb)', 'EXECUTE'), 'anon cannot';
END $$;
ROLLBACK;
