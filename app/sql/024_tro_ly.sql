-- SPDX-License-Identifier: Apache-2.0
-- The assistant's log (server/tro-ly/): one row per question asked on the web or in the team chat. The service writes through
-- api.tro_ly_ghi, which works out the asker's units here, in one place: their unit in nhan_su.can_bo and every unit whose head
-- role they hold. People read api.tro_ly_nhat_ky_xem with their own token: leaders and system administrators every row with
-- its answer, a unit head the questions touching their units without the answers (an answer can hold the asker's own data),
-- anyone else nothing. The table itself is closed to people. Safe to run many times.

-- The hard-coded bot's table (commit 5ad280d), on databases that ran it.
DROP TABLE IF EXISTS api.chat_bot_logs;

CREATE TABLE IF NOT EXISTS api.tro_ly_nhat_ky (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  username text NOT NULL,
  ho_ten text NOT NULL DEFAULT '',
  don_vi text[] NOT NULL DEFAULT '{}',
  kenh text NOT NULL CHECK (kenh IN ('web', 'rieng', 'kenh', 'lenh')),
  kenh_ten text NOT NULL DEFAULT '',
  lenh text,
  cau_hoi text NOT NULL,
  tra_loi text NOT NULL DEFAULT '',
  cach text NOT NULL CHECK (cach IN ('luat', 'ai', 'dung-san')),
  ket_qua text NOT NULL CHECK (ket_qua IN ('tra-loi', 'khong-du', 'gioi-han', 'ban', 'loi', 'chua-lien-ket')),
  so_can_cu int NOT NULL DEFAULT 0,
  ms int NOT NULL DEFAULT 0
);
COMMENT ON TABLE api.tro_ly_nhat_ky IS 'Nhật ký câu hỏi gửi trợ lý (web và chat)';
CREATE INDEX IF NOT EXISTS tro_ly_nhat_ky_at ON api.tro_ly_nhat_ky (at DESC);
CREATE INDEX IF NOT EXISTS tro_ly_nhat_ky_don_vi ON api.tro_ly_nhat_ky USING gin (don_vi);

-- p: {username, ho_ten, roles[], kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms}. Texts are cut so one
-- pasted page cannot grow the log.
CREATE OR REPLACE FUNCTION api.tro_ly_ghi(p jsonb) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  INSERT INTO api.tro_ly_nhat_ky (username, ho_ten, don_vi, kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms)
  SELECT p ->> 'username', coalesce(p ->> 'ho_ten', ''),
    ARRAY(SELECT d FROM (SELECT c.don_vi AS d FROM nhan_su.can_bo c WHERE c.ma_cb = p ->> 'username'
                         UNION
                         SELECT u.ma_dv FROM nhan_su.don_vi u
                         WHERE u.nhom_truong IS NOT NULL AND coalesce(p -> 'roles', '[]') ? u.nhom_truong) x ORDER BY d),
    p ->> 'kenh', left(coalesce(p ->> 'kenh_ten', ''), 100), left(p ->> 'lenh', 40), left(p ->> 'cau_hoi', 2000),
    left(coalesce(p ->> 'tra_loi', ''), 4000), p ->> 'cach', p ->> 'ket_qua',
    coalesce((p ->> 'so_can_cu')::int, 0), coalesce((p ->> 'ms')::int, 0)
$$;
REVOKE ALL ON FUNCTION api.tro_ly_ghi(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.tro_ly_ghi(jsonb) TO app_service;

-- What the caller's realm roles let them read. Runs as the view's owner, so it can read nhan_su.don_vi; the caller is known
-- only from the claims PostgREST set.
CREATE OR REPLACE VIEW api.tro_ly_nhat_ky_xem WITH (security_barrier) AS
WITH r AS (SELECT coalesce(current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles', '[]') AS roles),
q AS (SELECT r.roles ? 'ban-giam-doc' OR r.roles ? 'quan-tri-he-thong' AS lanh_dao,
             ARRAY(SELECT u.ma_dv FROM nhan_su.don_vi u WHERE u.nhom_truong IS NOT NULL AND r.roles ? u.nhom_truong) AS truong
      FROM r)
SELECT n.id, n.at, n.username, n.ho_ten, n.don_vi, n.kenh, n.kenh_ten, n.lenh, n.cau_hoi,
       CASE WHEN q.lanh_dao THEN n.tra_loi END AS tra_loi, n.cach, n.ket_qua, n.so_can_cu, n.ms
FROM api.tro_ly_nhat_ky n, q
WHERE q.lanh_dao OR n.don_vi && q.truong;
COMMENT ON VIEW api.tro_ly_nhat_ky_xem IS 'Nhật ký trợ lý theo quyền người đọc';

CREATE OR REPLACE FUNCTION api.tro_ly_xem_duoc() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT r ? 'ban-giam-doc' OR r ? 'quan-tri-he-thong'
      OR EXISTS (SELECT 1 FROM nhan_su.don_vi u WHERE u.nhom_truong IS NOT NULL AND r ? u.nhom_truong)
  FROM (SELECT coalesce(current_setting('request.jwt.claims', true)::jsonb -> 'realm_access' -> 'roles', '[]') AS r) x
$$;
REVOKE ALL ON FUNCTION api.tro_ly_xem_duoc() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION api.tro_ly_xem_duoc() TO app_user;

REVOKE ALL ON api.tro_ly_nhat_ky, api.tro_ly_nhat_ky_xem FROM PUBLIC, anon, app_user, app_service;
-- SELECT for the 180-day clean-up's filter, DELETE for the clean-up itself (server/tro-ly/nhat-ky.js).
GRANT SELECT, DELETE ON api.tro_ly_nhat_ky TO app_service;
GRANT SELECT ON api.tro_ly_nhat_ky_xem TO app_user;

NOTIFY pgrst, 'reload schema';
