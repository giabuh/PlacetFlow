-- SPDX-License-Identifier: Apache-2.0
-- Public services (spec 2026-12-05 dich-vu-cong-khai, section 5): one ticket table for every pack. A row is the number
-- of one visit: service code, day, number, the identity hash and the citizen's token. Which step the case is at, which
-- counter called it and where it stands in line are NOT here: they are read from Flowable, which is why one case can pass
-- any number of called steps. Only the service reads and changes rows; a new row comes from cap_phieu alone.
-- Safe to run many times.
CREATE TABLE IF NOT EXISTS api.phieu_so (
  id bigserial PRIMARY KEY,
  ma text NOT NULL,
  ngay date NOT NULL,
  so integer NOT NULL CHECK (so > 0),
  tien_to text NOT NULL,
  dinh_danh_bam text,
  nguon text NOT NULL CHECK (nguon IN ('tu-xa', 'tai-cho')),
  process_instance_id text UNIQUE,
  ma_xem text UNIQUE,
  ket_qua text CHECK (ket_qua IN ('xong', 'vang', 'huy', 'het-gio', 'tu-choi')),
  tao_luc timestamptz NOT NULL DEFAULT now(),
  dong_luc timestamptz,
  UNIQUE (ma, ngay, so)
);
-- One active ticket per person per service per day.
CREATE UNIQUE INDEX IF NOT EXISTS phieu_so_mot_nguoi ON api.phieu_so (ma, ngay, dinh_danh_bam) WHERE ket_qua IS NULL;
CREATE INDEX IF NOT EXISTS phieu_so_dang_mo ON api.phieu_so (ngay) WHERE ket_qua IS NULL;
ALTER TABLE api.phieu_so ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON api.phieu_so FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, UPDATE, DELETE ON api.phieu_so TO app_service;
DROP POLICY IF EXISTS phieu_so_service ON api.phieu_so;
CREATE POLICY phieu_so_service ON api.phieu_so FOR ALL TO app_service USING (true) WITH CHECK (true);

-- Issues the next number of a service for today (Vietnam time), under one lock per service and day.
-- p: { ma, tien_to, dinh_danh_bam, nguon, tran, ma_xem }. Answers { ket: 'moi' | 'trung' | 'het-so', ... }.
CREATE OR REPLACE FUNCTION api.cap_phieu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_ma text := p ->> 'ma';
  v_bam text := p ->> 'dinh_danh_bam';
  v_nguon text := p ->> 'nguon';
  v_ngay date := (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date;
  cu api.phieu_so;
  moi api.phieu_so;
BEGIN
  IF coalesce(v_ma, '') = '' OR coalesce(v_bam, '') = '' OR coalesce(p ->> 'tien_to', '') = '' OR coalesce(p ->> 'ma_xem', '') = ''
     OR v_nguon IS NULL OR v_nguon NOT IN ('tu-xa', 'tai-cho') OR (p ->> 'tran') IS NULL THEN
    RAISE EXCEPTION 'cap_phieu: thieu tham so';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('phieu_so:' || v_ma || ':' || v_ngay::text));
  -- A row whose case never started (the service stopped between issuing and starting) would block its person all day.
  DELETE FROM api.phieu_so WHERE ma = v_ma AND ngay = v_ngay AND process_instance_id IS NULL AND ket_qua IS NULL AND tao_luc < now() - interval '2 minutes';
  SELECT * INTO cu FROM api.phieu_so WHERE ma = v_ma AND ngay = v_ngay AND dinh_danh_bam = v_bam AND ket_qua IS NULL;
  IF FOUND THEN
    RETURN jsonb_build_object('ket', 'trung', 'id', cu.id, 'so', cu.so, 'tien_to', cu.tien_to, 'ma_xem', cu.ma_xem, 'ngay', cu.ngay);
  END IF;
  IF v_nguon = 'tu-xa' AND (SELECT count(*) FROM api.phieu_so WHERE ma = v_ma AND ngay = v_ngay AND nguon = 'tu-xa' AND ket_qua IS DISTINCT FROM 'huy') >= (p ->> 'tran')::int THEN
    RETURN jsonb_build_object('ket', 'het-so');
  END IF;
  INSERT INTO api.phieu_so (ma, ngay, so, tien_to, dinh_danh_bam, nguon, ma_xem)
  VALUES (v_ma, v_ngay, coalesce((SELECT max(so) FROM api.phieu_so WHERE ma = v_ma AND ngay = v_ngay), 0) + 1, p ->> 'tien_to', v_bam, v_nguon, p ->> 'ma_xem')
  RETURNING * INTO moi;
  RETURN jsonb_build_object('ket', 'moi', 'id', moi.id, 'so', moi.so, 'tien_to', moi.tien_to, 'ma_xem', moi.ma_xem, 'ngay', moi.ngay);
END $$;

CREATE OR REPLACE FUNCTION api.phieu_tu_xa(p jsonb) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT count(*)::int FROM api.phieu_so
  WHERE ma = p ->> 'ma' AND ngay = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AND nguon = 'tu-xa' AND ket_qua IS DISTINCT FROM 'huy'
$$;

-- The ledger takes a fourth kind, 'uu-tien' (a priority mark at a counter), also without a document. Guarded like the
-- block in 013_hop_den.sql, which skips its own narrower list once this one is in place. DDL only.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'api.document_events'::regclass AND conname = 'document_events_kind_check'
                 AND pg_get_constraintdef(oid) LIKE '%uu-tien%') THEN
    ALTER TABLE api.document_events DROP CONSTRAINT IF EXISTS document_events_kind_check;
    ALTER TABLE api.document_events ADD CONSTRAINT document_events_kind_check CHECK (kind IN ('cap', 'thu-hoi', 'quyet-dinh', 'uu-tien'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'api.document_events'::regclass AND conname = 'document_events_document_check'
                 AND pg_get_constraintdef(oid) LIKE '%uu-tien%') THEN
    ALTER TABLE api.document_events DROP CONSTRAINT IF EXISTS document_events_document_check;
    ALTER TABLE api.document_events ADD CONSTRAINT document_events_document_check CHECK ((kind IN ('quyet-dinh', 'uu-tien')) = (document_id IS NULL));
  END IF;
END $$;

-- A staff member raised someone's priority by hand: one event in the hash ledger, with the number, the day and the
-- reason, and no personal data. The kind 'uu-tien' has no document, like 'quyet-dinh' (the DO block above widens the CHECKs).
CREATE OR REPLACE FUNCTION api.ghi_uu_tien(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF coalesce(p ->> 'ly_do', '') NOT IN ('nguoi-cao-tuoi', 'khuyet-tat', 'mang-thai', 'tre-nho', 'khac') OR coalesce(p ->> 'so_phieu', '') = '' OR length(p ->> 'so_phieu') > 80
     OR position('|' in p ->> 'so_phieu') > 0 OR coalesce(p ->> 'nguoi', '') = '' THEN
    RAISE EXCEPTION 'ghi_uu_tien: tham so khong hop le';
  END IF;
  PERFORM api.append_document_event(NULL, 'uu-tien',
    'uu-tien|' || (p ->> 'so_phieu') || '|' || ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::text || '|' || (p ->> 'ly_do'),
    p ->> 'nguoi', clock_timestamp());
END $$;

-- Retention (section 9): what PostgreSQL holds about one ended case of a process that set a retention period. The
-- service role has no DELETE on these tables, hence a definer function. The anonymous ticket row stays for counts.
CREATE OR REPLACE FUNCTION api.xoa_luu_tru(p jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_pid text := p ->> 'process_instance_id';
BEGIN
  IF coalesce(v_pid, '') = '' THEN RAISE EXCEPTION 'xoa_luu_tru: thieu process_instance_id'; END IF;
  DELETE FROM api.plugin_run WHERE process_instance_id = v_pid;
  DELETE FROM api.requests WHERE process_instance_id = v_pid;
  UPDATE api.phieu_so SET dinh_danh_bam = NULL, ma_xem = NULL WHERE process_instance_id = v_pid;
END $$;

REVOKE ALL ON FUNCTION api.cap_phieu(jsonb), api.phieu_tu_xa(jsonb), api.ghi_uu_tien(jsonb), api.xoa_luu_tru(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.cap_phieu(jsonb), api.phieu_tu_xa(jsonb), api.ghi_uu_tien(jsonb), api.xoa_luu_tru(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
