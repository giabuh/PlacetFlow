-- SPDX-License-Identifier: Apache-2.0
-- Devices and readings (033_ot.sql): api.ot_ghi writes known devices' readings once, keeps the latest and reports breaches;
-- api.ot_mo_su_co keeps one open incident per metric; people cannot touch any of it. Everything is undone by the ROLLBACK.
BEGIN;
INSERT INTO api.ot_thiet_bi (id, ten) VALUES ('t-tb', 'Thiết bị thử');
INSERT INTO api.ot_nguong (thiet_bi, chi_so, ten, toi_thieu, toi_da, quy_trinh, nguoi_de_nghi) VALUES
  ('t-tb', 'nhiet-do', 'Nhiệt độ', 10, 30, 'mua-sam', 't-nv');
SET LOCAL ROLE app_service;
DO $$
DECLARE
  t timestamptz := date_trunc('second', now());
  batch jsonb := jsonb_build_object('chiSo', jsonb_build_array(
    jsonb_build_object('thietBi', 't-tb', 'chiSo', 'nhiet-do', 'giaTri', 25, 'donVi', '°C', 'luc', t - interval '10 seconds'),
    jsonb_build_object('thietBi', 't-tb', 'chiSo', 'nhiet-do', 'giaTri', 33.5, 'donVi', '°C', 'luc', t),
    jsonb_build_object('thietBi', 't-khong-co', 'chiSo', 'nhiet-do', 'giaTri', 1, 'luc', t)));
  r jsonb;
  c jsonb;
BEGIN
  r := api.ot_ghi(batch);
  ASSERT (r ->> 'nhan')::int = 2 AND (r ->> 'boQua')::int = 1, 'two readings written, the unknown device skipped';
  ASSERT jsonb_array_length(r -> 'vuot') = 1 AND (r -> 'vuot' -> 0 ->> 'giaTri')::float = 33.5, 'the breach is the latest reading';
  ASSERT r -> 'vuot' -> 0 ->> 'quyTrinh' = 'mua-sam' AND r -> 'vuot' -> 0 ->> 'nguoiDeNghi' = 't-nv', 'with its rule';
  r := api.ot_ghi(batch);
  ASSERT (r ->> 'nhan')::int = 0 AND jsonb_array_length(r -> 'vuot') = 0, 'a replayed batch writes nothing and breaches nothing';
  r := api.ot_ghi(jsonb_build_object('chiSo', jsonb_build_array(
    jsonb_build_object('thietBi', 't-tb', 'chiSo', 'nhiet-do', 'giaTri', 5, 'luc', t - interval '1 minute'))));
  ASSERT (SELECT gia_tri FROM api.ot_moi_nhat WHERE thiet_bi = 't-tb' AND chi_so = 'nhiet-do') = 33.5, 'a late reading does not replace the latest';

  c := api.ot_mo_su_co('{"thietBi": "t-tb", "chiSo": "nhiet-do"}');
  ASSERT (c ->> 'moi')::boolean, 'the first claim opens the incident';
  r := api.ot_mo_su_co('{"thietBi": "t-tb", "chiSo": "nhiet-do"}');
  ASSERT NOT (r ->> 'moi')::boolean AND r ->> 'id' = c ->> 'id', 'a second claim gets the open one';
  UPDATE api.ot_su_co SET kiem_luc = now() - interval '6 minutes' WHERE id = (c ->> 'id')::bigint;
  r := api.ot_mo_su_co('{"thietBi": "t-tb", "chiSo": "nhiet-do"}');
  ASSERT (r ->> 'moi')::boolean AND r ->> 'id' = c ->> 'id', 'an unfinished opening is taken over as the same incident';
  r := api.ot_mo_su_co('{"thietBi": "t-tb", "chiSo": "nhiet-do"}');
  ASSERT NOT (r ->> 'moi')::boolean, 'by one caller only';
  UPDATE api.ot_su_co SET mo = false WHERE id = (c ->> 'id')::bigint;
  r := api.ot_mo_su_co('{"thietBi": "t-tb", "chiSo": "nhiet-do"}');
  ASSERT (r ->> 'moi')::boolean AND r ->> 'id' <> c ->> 'id', 'after it closes a new one opens';

  r := (SELECT d FROM jsonb_array_elements(api.ot_tong_quan() -> 'thietBi') d WHERE d ->> 'id' = 't-tb');
  ASSERT (r -> 'chiSo' -> 0 ->> 'vuot')::boolean, 'the overview flags the breach';
  ASSERT jsonb_array_length(r -> 'chiSo' -> 0 -> 'lichSu') = 3, 'with the history';
  ASSERT (r -> 'chiSo' -> 0 -> 'suCo' ->> 'mo')::boolean, 'and the open incident';
  ASSERT (api.ot_tong_quan() ->> 'coSoLieu')::boolean, 'readings exist';

  BEGIN INSERT INTO api.ot_thiet_bi (id, ten) VALUES ('t-tb2', 'x'); ASSERT false, 'the service adds a device';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE api.ot_chi_so SET gia_tri = 0; ASSERT false, 'the service rewrites a reading';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.ot_chi_so; ASSERT false, 'app_user reads readings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.ot_tong_quan(); ASSERT false, 'app_user calls the overview';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM api.ot_ghi('{}'); ASSERT false, 'anon writes readings';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
