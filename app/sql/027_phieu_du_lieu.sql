-- SPDX-License-Identifier: Apache-2.0
-- Liên thông, luồng ghi: a data change ticket (phiếu thay đổi dữ liệu) asks the department that owns a source to add or change
-- one row of its own data, because a request was approved or two departments disagree. PlacetFlow never writes the row: the owner
-- agrees (or switched on "áp ngay"), the change goes the way the source takes data, and a later read of the source closes the
-- ticket when the new values are there (app/server/ekg/phieu.ts). api.nguon_ghi holds per source the owner's switch and the
-- receive address and secret IT set for mức 3 (only the BFF reads them). A ticket is created only by api.phieu_tao and changes
-- state only by api.phieu_chuyen, which logs who and when. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.nguon_ghi (
  view text PRIMARY KEY CHECK (view ~ '^[a-z][a-z0-9_]*$'),
  ap_ngay boolean NOT NULL DEFAULT false,
  dia_chi text CHECK (dia_chi ~ '^https?://'),
  khoa_bi_mat text,
  sua_boi text NOT NULL DEFAULT '',
  sua_luc timestamptz NOT NULL DEFAULT now(),
  CHECK ((dia_chi IS NULL) = (khoa_bi_mat IS NULL))
);
COMMENT ON TABLE api.nguon_ghi IS 'Cách một nguồn nhận phiếu thay đổi: áp ngay (trưởng phòng chủ bật), địa chỉ nhận và khóa bí mật (chỉ BFF đọc)';
REVOKE ALL ON api.nguon_ghi FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.nguon_ghi TO app_service;

CREATE TABLE IF NOT EXISTS api.phieu_du_lieu (
  id bigserial PRIMARY KEY,
  khoa_van_tay text NOT NULL UNIQUE,
  view text NOT NULL,
  nguon_nhan text NOT NULL DEFAULT '',
  phong_ban text NOT NULL DEFAULT '',
  don_vi text NOT NULL DEFAULT '',
  thao_tac text NOT NULL CHECK (thao_tac IN ('them', 'sua')),
  khoa_cot text NOT NULL,
  khoa_gia_tri text NOT NULL,
  truong jsonb NOT NULL DEFAULT '[]',           -- [{ cot, nhan, cu, moi, khaiNiem }]: only the columns the block or the conflict names
  ly_do jsonb NOT NULL DEFAULT '{}',            -- { loai: 'ho-so' | 'xung-dot', tieuDe, ... }
  ho_so text,                                   -- the request's process instance
  de_xuat_id bigint,                            -- the conflict (ekg.de_xuat)
  trang_thai text NOT NULL DEFAULT 'cho-xac-nhan'
    CHECK (trang_thai IN ('cho-xac-nhan', 'dang-ap-dung', 'da-gui', 'da-khop', 'tu-choi', 'gui-loi')),
  muc text CHECK (muc IN ('tep', 'tu-doc', 'ghi')),
  process_instance_id text,                     -- the confirmation or applying task that carries it
  tao_boi text NOT NULL,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  doi_luc timestamptz NOT NULL DEFAULT now(),
  gui_lan int NOT NULL DEFAULT 0,
  gui_sau timestamptz,
  gui_than text,                                -- the exact signed body, so a retry sends the same bytes
  gui_loi text,
  loi_nhan text,                                -- the department's message on a refusal (409)
  khop_luc timestamptz,
  khop_ban text
);
COMMENT ON TABLE api.phieu_du_lieu IS 'Phiếu thay đổi dữ liệu phòng ban: nguồn, khóa, trường cũ → mới, lý do, trạng thái';
CREATE INDEX IF NOT EXISTS phieu_du_lieu_mo ON api.phieu_du_lieu (trang_thai) WHERE trang_thai IN ('cho-xac-nhan', 'dang-ap-dung', 'da-gui', 'gui-loi');
CREATE INDEX IF NOT EXISTS phieu_du_lieu_ho_so ON api.phieu_du_lieu (ho_so) WHERE ho_so IS NOT NULL;
CREATE INDEX IF NOT EXISTS phieu_du_lieu_de_xuat ON api.phieu_du_lieu (de_xuat_id) WHERE de_xuat_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS api.phieu_du_lieu_nhat_ky (
  phieu_id bigint NOT NULL REFERENCES api.phieu_du_lieu (id) ON DELETE CASCADE,
  trang_thai text NOT NULL,
  boi text NOT NULL,
  luc timestamptz NOT NULL DEFAULT clock_timestamp(),
  ghi_chu text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS phieu_du_lieu_nhat_ky_phieu ON api.phieu_du_lieu_nhat_ky (phieu_id);

REVOKE ALL ON api.phieu_du_lieu, api.phieu_du_lieu_nhat_ky FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT ON api.phieu_du_lieu, api.phieu_du_lieu_nhat_ky TO app_service;
-- The sender's bookkeeping and the task that carries a ticket; the state itself only through api.phieu_chuyen.
GRANT UPDATE (gui_lan, gui_sau, gui_loi, process_instance_id) ON api.phieu_du_lieu TO app_service;

-- p: the ticket's columns, plus `luc` (when its first log line happened, e.g. when the conflict was found). A fingerprint seen
-- before returns that ticket unchanged with moi = false: a retried worker creates nothing twice.
CREATE OR REPLACE FUNCTION api.phieu_tao(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r api.phieu_du_lieu;
BEGIN
  INSERT INTO api.phieu_du_lieu (khoa_van_tay, view, nguon_nhan, phong_ban, don_vi, thao_tac, khoa_cot, khoa_gia_tri, truong, ly_do, ho_so,
    de_xuat_id, tao_boi)
  VALUES (p ->> 'khoa_van_tay', p ->> 'view', coalesce(p ->> 'nguon_nhan', ''), coalesce(p ->> 'phong_ban', ''), coalesce(p ->> 'don_vi', ''),
    p ->> 'thao_tac', p ->> 'khoa_cot', p ->> 'khoa_gia_tri', coalesce(p -> 'truong', '[]'), coalesce(p -> 'ly_do', '{}'), p ->> 'ho_so',
    (p ->> 'de_xuat_id')::bigint, coalesce(p ->> 'tao_boi', 'he-thong'))
  ON CONFLICT (khoa_van_tay) DO NOTHING
  RETURNING * INTO r;
  IF NOT FOUND THEN
    SELECT * INTO r FROM api.phieu_du_lieu WHERE khoa_van_tay = p ->> 'khoa_van_tay';
    RETURN to_jsonb(r) || '{"moi": false}';
  END IF;
  INSERT INTO api.phieu_du_lieu_nhat_ky (phieu_id, trang_thai, boi, luc)
  VALUES (r.id, 'cho-xac-nhan', r.tao_boi, coalesce((p ->> 'luc')::timestamptz, clock_timestamp()));
  RETURN to_jsonb(r) || '{"moi": true}';
END $$;

-- p: { id, den, boi, ghi_chu, muc, gui_than, loi_nhan, khop_ban }. NULL when the ticket is gone or the move is not one of the
-- lifecycle's: a retried caller learns the move happened before by reading the ticket.
CREATE OR REPLACE FUNCTION api.phieu_chuyen(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r api.phieu_du_lieu;
  den text := p ->> 'den';
BEGIN
  SELECT * INTO r FROM api.phieu_du_lieu WHERE id = (p ->> 'id')::bigint FOR UPDATE;
  IF NOT FOUND OR NOT coalesce((r.trang_thai, den) IN (('cho-xac-nhan', 'dang-ap-dung'), ('cho-xac-nhan', 'tu-choi'), ('dang-ap-dung', 'da-gui'),
      ('dang-ap-dung', 'da-khop'), ('dang-ap-dung', 'tu-choi'), ('dang-ap-dung', 'gui-loi'), ('da-gui', 'da-khop'), ('gui-loi', 'da-khop')), false) THEN
    RETURN NULL;
  END IF;
  UPDATE api.phieu_du_lieu SET trang_thai = den, doi_luc = clock_timestamp(),
    muc = coalesce(p ->> 'muc', muc),
    gui_than = coalesce(p ->> 'gui_than', gui_than),
    gui_sau = CASE WHEN den = 'dang-ap-dung' AND p ->> 'muc' = 'ghi' THEN clock_timestamp() ELSE gui_sau END,
    loi_nhan = coalesce(p ->> 'loi_nhan', loi_nhan),
    khop_luc = CASE WHEN den = 'da-khop' THEN clock_timestamp() ELSE khop_luc END,
    khop_ban = coalesce(p ->> 'khop_ban', khop_ban)
  WHERE id = r.id
  RETURNING * INTO r;
  INSERT INTO api.phieu_du_lieu_nhat_ky (phieu_id, trang_thai, boi, ghi_chu)
  VALUES (r.id, den, coalesce(p ->> 'boi', 'he-thong'), coalesce(p ->> 'ghi_chu', ''));
  RETURN to_jsonb(r);
END $$;

REVOKE ALL ON FUNCTION api.phieu_tao(jsonb), api.phieu_chuyen(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.phieu_tao(jsonb), api.phieu_chuyen(jsonb) TO app_service;

-- 010's reconciliation, with one rule more (Liên thông, luồng ghi): a reported fix whose data change ticket is still open waits
-- for that ticket instead of reopening. Keep the rest equal to 010.
-- After each sync: the matches and conflicts the data has now (by fingerprint) against what is stored.
--   open, gone                 -> tu-dong-dong, its instance returned in `close`
--   reported fixed, gone       -> da-xu-ly
--   reported fixed, present    -> mo again, with a note, a new task
--   auto-closed or fixed, back -> mo, fresh
--   open, present              -> content refreshed (the note of an earlier round kept)
--   new                        -> mo
--   accepted (chap-nhan)       -> never reopened
-- A row decided after `readAt` (when the sync began reading) is not reopened: the items are older than the decision.
-- `start` lists every open proposal of a unit without an instance (new ones, and starts that failed before), sources included.
-- shortcut: `start` has one entry per open item and the sync starts one Flowable instance for each; batch the starts if a unit holds thousands.
CREATE OR REPLACE FUNCTION api.ekg_de_xuat_dong_bo(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  closing jsonb;
  c int;
  changed int := 0;
  read_at timestamptz := coalesce((p ->> 'readAt')::timestamptz, now());
BEGIN
  IF jsonb_typeof(p -> 'items') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'ekg_de_xuat_dong_bo: items must be an array' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('ekg_sync'));
  DROP TABLE IF EXISTS pg_temp.ekg_want_item;
  CREATE TEMP TABLE ekg_want_item ON COMMIT DROP AS
    SELECT DISTINCT ON (x.khoa_van_tay) x.loai, x.khoa_van_tay, coalesce(x.doi_tuong, '') AS doi_tuong, coalesce(x.don_vi, '') AS don_vi,
           coalesce(x.noi_dung, '{}') AS noi_dung
    FROM jsonb_to_recordset(p -> 'items') AS x(loai text, khoa_van_tay text, doi_tuong text, don_vi text, noi_dung jsonb)
    WHERE x.loai IN ('gop', 'xung-dot') AND x.khoa_van_tay IS NOT NULL;

  WITH gone AS (
    UPDATE ekg.de_xuat d SET trang_thai = 'tu-dong-dong', dong_luc = now()
    WHERE d.loai IN ('gop', 'xung-dot') AND d.trang_thai = 'mo' AND NOT EXISTS (SELECT 1 FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay)
    RETURNING d.process_instance_id)
  SELECT coalesce(jsonb_agg(process_instance_id) FILTER (WHERE process_instance_id IS NOT NULL), '[]'), count(*) INTO closing, c FROM gone;
  changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'da-xu-ly', dong_luc = now()
  WHERE d.trang_thai = 'cho-kiem-tra' AND NOT EXISTS (SELECT 1 FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET noi_dung = w.noi_dung || CASE WHEN d.noi_dung ? 'lanTruoc' THEN jsonb_build_object('lanTruoc', d.noi_dung -> 'lanTruoc') ELSE '{}' END,
    don_vi = w.don_vi, doi_tuong = w.doi_tuong
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai = 'mo'
    AND ((d.noi_dung - 'lanTruoc') IS DISTINCT FROM w.noi_dung OR d.don_vi <> w.don_vi OR d.doi_tuong <> w.doi_tuong);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'mo', noi_dung = w.noi_dung || jsonb_build_object('lanTruoc', 'Lần trước báo đã sửa nhưng dữ liệu vẫn lệch'),
    don_vi = w.don_vi, doi_tuong = w.doi_tuong, process_instance_id = NULL, ket_qua = NULL, dong_luc = NULL
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai = 'cho-kiem-tra'
    AND (d.ket_qua IS NULL OR (d.ket_qua ->> 'at')::timestamptz < read_at)
    AND NOT EXISTS (SELECT 1 FROM api.phieu_du_lieu t WHERE t.de_xuat_id = d.id AND t.trang_thai IN ('cho-xac-nhan', 'dang-ap-dung', 'da-gui'));
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  UPDATE ekg.de_xuat d SET trang_thai = 'mo', noi_dung = w.noi_dung, don_vi = w.don_vi, doi_tuong = w.doi_tuong, process_instance_id = NULL,
    ket_qua = NULL, dong_luc = NULL, tao_luc = now()
  FROM ekg_want_item w WHERE w.khoa_van_tay = d.khoa_van_tay AND d.trang_thai IN ('tu-dong-dong', 'da-xu-ly')
    AND (d.ket_qua IS NULL OR (d.ket_qua ->> 'at')::timestamptz < read_at);
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  INSERT INTO ekg.de_xuat (loai, khoa_van_tay, doi_tuong, noi_dung, don_vi)
  SELECT w.loai, w.khoa_van_tay, w.doi_tuong, w.noi_dung, w.don_vi FROM ekg_want_item w
  ON CONFLICT (khoa_van_tay) DO NOTHING;
  GET DIAGNOSTICS c = ROW_COUNT; changed := changed + c;
  IF changed > 0 THEN PERFORM ekg.bump(); END IF;
  RETURN jsonb_build_object(
    'start', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'loai', d.loai, 'don_vi', d.don_vi, 'title', d.noi_dung ->> 'title') ORDER BY d.id)
      FROM ekg.de_xuat d WHERE d.trang_thai = 'mo' AND d.process_instance_id IS NULL AND d.don_vi <> ''), '[]'),
    'close', closing);
END $$;

NOTIFY pgrst, 'reload schema';
