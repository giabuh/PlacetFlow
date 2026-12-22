-- SPDX-License-Identifier: Apache-2.0
-- IT/OT convergence (app/server/ot): devices, their sensor readings, a threshold rule per device and metric, and the incidents a
-- breach opens. Readings arrive signed through POST /ot/chi-so and are written only through api.ot_ghi, which can insert
-- readings and nothing else; one open incident per device and metric (the partial unique index) is what de-duplicates the
-- request a breach starts. Readings older than 7 days are dropped by api.ot_don_dep (called hourly by the app).
-- Closed to people; only the BFF (app_service) reads and writes. Safe to run many times.

CREATE TABLE IF NOT EXISTS api.ot_thiet_bi (
  id text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]{1,40}$'),
  ten text NOT NULL,
  vi_tri text NOT NULL DEFAULT '',
  don_vi text NOT NULL DEFAULT ''
);
COMMENT ON TABLE api.ot_thiet_bi IS 'Thiết bị gửi số liệu cảm biến (bản sao số của tài sản)';

-- A rule with quy_trinh starts that process as nguoi_de_nghi when breached; mau is the start form, whose string values may
-- name {thietBi}, {chiSo}, {giaTri}, {nguong}, {moTa} and {bangChung} (the key of the readings file).
CREATE TABLE IF NOT EXISTS api.ot_nguong (
  thiet_bi text NOT NULL REFERENCES api.ot_thiet_bi (id) ON DELETE CASCADE,
  chi_so text NOT NULL CHECK (chi_so ~ '^[a-z0-9-]{1,40}$'),
  ten text NOT NULL DEFAULT '',
  toi_thieu double precision,
  toi_da double precision,
  quy_trinh text,
  nguoi_de_nghi text,
  mau jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (thiet_bi, chi_so),
  CHECK (toi_thieu IS NOT NULL OR toi_da IS NOT NULL),
  CHECK (quy_trinh IS NULL OR nguoi_de_nghi IS NOT NULL)
);
COMMENT ON TABLE api.ot_nguong IS 'Ngưỡng của từng chỉ số thiết bị và quy trình được mở khi vượt ngưỡng';

CREATE TABLE IF NOT EXISTS api.ot_chi_so (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thiet_bi text NOT NULL REFERENCES api.ot_thiet_bi (id) ON DELETE CASCADE,
  chi_so text NOT NULL CHECK (chi_so ~ '^[a-z0-9-]{1,40}$'),
  gia_tri double precision NOT NULL,
  don_vi_do text NOT NULL DEFAULT '',
  luc timestamptz NOT NULL,
  nhan_luc timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.ot_chi_so IS 'Số liệu cảm biến theo thời gian';
-- The same reading sent twice (a replayed or retried batch) is written once.
CREATE UNIQUE INDEX IF NOT EXISTS ot_chi_so_mot_lan ON api.ot_chi_so (thiet_bi, chi_so, luc);
CREATE INDEX IF NOT EXISTS ot_chi_so_luc ON api.ot_chi_so (luc);

-- The latest reading of each metric, so the overview never scans the history.
CREATE TABLE IF NOT EXISTS api.ot_moi_nhat (
  thiet_bi text NOT NULL REFERENCES api.ot_thiet_bi (id) ON DELETE CASCADE,
  chi_so text NOT NULL,
  gia_tri double precision NOT NULL,
  don_vi_do text NOT NULL DEFAULT '',
  luc timestamptz NOT NULL,
  PRIMARY KEY (thiet_bi, chi_so)
);

CREATE TABLE IF NOT EXISTS api.ot_su_co (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  thiet_bi text NOT NULL REFERENCES api.ot_thiet_bi (id) ON DELETE CASCADE,
  chi_so text NOT NULL,
  mo boolean NOT NULL DEFAULT true,
  pid text,
  tieu_de text,
  bang_chung jsonb,
  loi text,
  tao_luc timestamptz NOT NULL DEFAULT now(),
  kiem_luc timestamptz NOT NULL DEFAULT now(),
  dong_luc timestamptz
);
COMMENT ON TABLE api.ot_su_co IS 'Sự cố vượt ngưỡng và đề nghị đã mở cho nó';
CREATE UNIQUE INDEX IF NOT EXISTS ot_su_co_mot_mo ON api.ot_su_co (thiet_bi, chi_so) WHERE mo;
CREATE INDEX IF NOT EXISTS ot_su_co_gan_nhat ON api.ot_su_co (thiet_bi, chi_so, id DESC);

-- p = {"chiSo": [{thietBi, chiSo, giaTri, donVi, luc}]}, checked by the app. A reading of an unknown device is skipped.
-- Returns {nhan, boQua, vuot}: vuot is the latest breaching reading of each metric written now, with its rule.
CREATE OR REPLACE FUNCTION api.ot_ghi(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  r jsonb;
BEGIN
  WITH vao AS (
    SELECT x ->> 'thietBi' AS thiet_bi, x ->> 'chiSo' AS chi_so, (x ->> 'giaTri')::double precision AS gia_tri,
           coalesce(x ->> 'donVi', '') AS don_vi_do, (x ->> 'luc')::timestamptz AS luc
    FROM jsonb_array_elements(coalesce(p -> 'chiSo', '[]'::jsonb)) x
  ), ghi AS (
    INSERT INTO api.ot_chi_so (thiet_bi, chi_so, gia_tri, don_vi_do, luc)
    SELECT v.thiet_bi, v.chi_so, v.gia_tri, v.don_vi_do, v.luc FROM vao v JOIN api.ot_thiet_bi t ON t.id = v.thiet_bi
    ON CONFLICT DO NOTHING
    RETURNING thiet_bi, chi_so, gia_tri, don_vi_do, luc
  ), cuoi AS (
    SELECT DISTINCT ON (thiet_bi, chi_so) * FROM ghi ORDER BY thiet_bi, chi_so, luc DESC
  ), moi AS (
    INSERT INTO api.ot_moi_nhat AS m (thiet_bi, chi_so, gia_tri, don_vi_do, luc)
    SELECT thiet_bi, chi_so, gia_tri, don_vi_do, luc FROM cuoi
    ON CONFLICT (thiet_bi, chi_so) DO UPDATE SET gia_tri = excluded.gia_tri, don_vi_do = excluded.don_vi_do, luc = excluded.luc
      WHERE m.luc < excluded.luc
  ), vuot AS (
    SELECT DISTINCT ON (g.thiet_bi, g.chi_so) g.thiet_bi, g.chi_so, g.gia_tri, g.don_vi_do, g.luc,
           t.ten AS ten_thiet_bi, n.ten, n.toi_thieu, n.toi_da, n.quy_trinh, n.nguoi_de_nghi, n.mau
    FROM ghi g JOIN api.ot_nguong n USING (thiet_bi, chi_so) JOIN api.ot_thiet_bi t ON t.id = g.thiet_bi
    WHERE g.gia_tri > n.toi_da OR g.gia_tri < n.toi_thieu
    ORDER BY g.thiet_bi, g.chi_so, g.luc DESC
  )
  SELECT jsonb_build_object(
    'nhan', (SELECT count(*) FROM ghi),
    'boQua', (SELECT count(*) FROM vao) - (SELECT count(*) FROM ghi),
    'vuot', coalesce((SELECT jsonb_agg(jsonb_build_object('thietBi', thiet_bi, 'tenThietBi', ten_thiet_bi, 'chiSo', chi_so,
      'tenChiSo', ten, 'giaTri', gia_tri, 'donVi', don_vi_do, 'luc', luc, 'toiThieu', toi_thieu, 'toiDa', toi_da,
      'quyTrinh', quy_trinh, 'nguoiDeNghi', nguoi_de_nghi, 'mau', mau)) FROM vuot), '[]'::jsonb))
  INTO r;
  RETURN r;
END $$;

-- p = {thietBi, chiSo}. Claims the one open incident of a metric: {moi: true, id} when this call opened it, else the open
-- one. A claim left without a request for 5 minutes (the app stopped while starting it) is closed first.
CREATE OR REPLACE FUNCTION api.ot_mo_su_co(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tb text := p ->> 'thietBi';
  cs text := p ->> 'chiSo';
  r jsonb;
BEGIN
  -- An opening left unfinished for 5 minutes is taken over as the same incident: its request may already have been sent.
  UPDATE api.ot_su_co SET kiem_luc = now()
    WHERE thiet_bi = tb AND chi_so = cs AND mo AND pid IS NULL AND kiem_luc < now() - interval '5 minutes'
    RETURNING jsonb_build_object('moi', true, 'id', id) INTO r;
  IF r IS NULL THEN
    INSERT INTO api.ot_su_co (thiet_bi, chi_so) VALUES (tb, cs) ON CONFLICT (thiet_bi, chi_so) WHERE mo DO NOTHING
      RETURNING jsonb_build_object('moi', true, 'id', id) INTO r;
  END IF;
  IF r IS NULL THEN
    SELECT jsonb_build_object('moi', false, 'id', id, 'pid', pid, 'kiemLuc', kiem_luc) INTO r
      FROM api.ot_su_co WHERE thiet_bi = tb AND chi_so = cs AND mo;
  END IF;
  RETURN r;
END $$;

-- The device page: every device, each metric's latest value, its last 60 readings (oldest first), rule and latest incident.
CREATE OR REPLACE FUNCTION api.ot_tong_quan() RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
    'coSoLieu', EXISTS (SELECT 1 FROM api.ot_moi_nhat),
    'thietBi', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'ten', t.ten, 'viTri', t.vi_tri, 'donVi', t.don_vi,
      'chiSo', coalesce((SELECT jsonb_agg(jsonb_build_object(
          'chiSo', m.chi_so, 'ten', coalesce(nullif(n.ten, ''), m.chi_so), 'giaTri', m.gia_tri, 'donVi', m.don_vi_do, 'luc', m.luc,
          'toiThieu', n.toi_thieu, 'toiDa', n.toi_da, 'vuot', coalesce(m.gia_tri > n.toi_da OR m.gia_tri < n.toi_thieu, false),
          'lichSu', coalesce((SELECT jsonb_agg(jsonb_build_object('luc', h.luc, 'giaTri', h.gia_tri) ORDER BY h.luc)
            FROM (SELECT luc, gia_tri FROM api.ot_chi_so c WHERE c.thiet_bi = m.thiet_bi AND c.chi_so = m.chi_so
                  ORDER BY luc DESC LIMIT 60) h), '[]'::jsonb),
          'suCo', (SELECT jsonb_build_object('mo', s.mo, 'pid', s.pid, 'tieuDe', s.tieu_de, 'taoLuc', s.tao_luc, 'loi', s.loi)
            FROM api.ot_su_co s WHERE s.thiet_bi = m.thiet_bi AND s.chi_so = m.chi_so ORDER BY s.id DESC LIMIT 1))
          ORDER BY m.chi_so)
        FROM api.ot_moi_nhat m LEFT JOIN api.ot_nguong n ON n.thiet_bi = m.thiet_bi AND n.chi_so = m.chi_so
        WHERE m.thiet_bi = t.id), '[]'::jsonb))
      ORDER BY t.ten) FROM api.ot_thiet_bi t), '[]'::jsonb))
$$;

CREATE OR REPLACE FUNCTION api.ot_don_dep() RETURNS int
LANGUAGE sql SET search_path = pg_catalog, pg_temp AS $$
  WITH xoa AS (DELETE FROM api.ot_chi_so WHERE luc < now() - interval '7 days' RETURNING 1) SELECT count(*)::int FROM xoa
$$;

REVOKE ALL ON api.ot_thiet_bi, api.ot_nguong, api.ot_chi_so, api.ot_moi_nhat, api.ot_su_co FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT ON api.ot_thiet_bi, api.ot_nguong, api.ot_moi_nhat TO app_service;
GRANT SELECT, INSERT, DELETE ON api.ot_chi_so TO app_service;
GRANT INSERT, UPDATE ON api.ot_moi_nhat TO app_service;
GRANT SELECT, INSERT, UPDATE ON api.ot_su_co TO app_service;
REVOKE ALL ON FUNCTION api.ot_ghi(jsonb), api.ot_mo_su_co(jsonb), api.ot_tong_quan(), api.ot_don_dep() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.ot_ghi(jsonb), api.ot_mo_su_co(jsonb), api.ot_tong_quan(), api.ot_don_dep() TO app_service;

NOTIFY pgrst, 'reload schema';
