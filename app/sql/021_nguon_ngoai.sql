-- SPDX-License-Identifier: Apache-2.0
-- Sources read from a CSV link (app/server/ekg/nguon-ngoai.js): a department without its own database still feeds the
-- graph. api.nguon_ngoai holds the link and the optional token; only the BFF (app_service) reads it and the token never
-- leaves the BFF. api.nguon_ngoai_nap loads one read: the table nguon_ngoai.<slug> (text columns named as the header,
-- normalised by the BFF), all rows replaced in one transaction, the view api.ngoai_<slug> over it and its row in the
-- source catalog with ngoai = true. From there the source goes the usual way: the AI proposes the columns' meaning, the
-- owner's head confirms, the sync reads the view. The ngoai_ prefix keeps the view off every name api already has.
-- Safe to run many times.

CREATE SCHEMA IF NOT EXISTS nguon_ngoai;
REVOKE ALL ON SCHEMA nguon_ngoai FROM PUBLIC;

ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS ngoai boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS api.nguon_ngoai (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z][a-z0-9_]{0,39}$'),
  ten text NOT NULL CHECK (length(ten) BETWEEN 1 AND 100),
  phong_ban text NOT NULL CHECK (length(phong_ban) BETWEEN 1 AND 100),
  url text NOT NULL CHECK (url ~ '^https://'),
  token text,
  doc_luc timestamptz,                -- the last good read
  so_dong int,
  loi text,                           -- the last read's error; the data of the last good read stays
  loi_luc timestamptz,
  tao_boi text NOT NULL DEFAULT '',
  tao_luc timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.nguon_ngoai IS 'Nguồn dữ liệu đọc từ link CSV: link, token (chỉ BFF đọc), lần đọc gần nhất';
REVOKE ALL ON api.nguon_ngoai FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT, UPDATE ON api.nguon_ngoai TO app_service;

-- p: { slug, ten, phong_ban, cot: [name…], nhan_cot: [header…], dong: [[value…]…] }. Returns the rows loaded.
CREATE OR REPLACE FUNCTION api.nguon_ngoai_nap(p jsonb) RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s text := p ->> 'slug';
  cols text[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p -> 'cot', '[]')));
  have text[];
  n int;
BEGIN
  IF s IS NULL OR s !~ '^[a-z][a-z0-9_]{0,39}$' THEN
    RAISE EXCEPTION 'nguon_ngoai_nap: bad slug' USING ERRCODE = '22023';
  END IF;
  IF coalesce(array_length(cols, 1), 0) NOT BETWEEN 1 AND 40 OR (SELECT count(DISTINCT c) FROM unnest(cols) c) <> array_length(cols, 1)
     OR EXISTS (SELECT 1 FROM unnest(cols) c WHERE c !~ '^[a-z][a-z0-9_]{0,39}$') THEN
    RAISE EXCEPTION 'nguon_ngoai_nap: bad columns' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p -> 'dong') IS DISTINCT FROM 'array' OR jsonb_array_length(p -> 'dong') > 5000 THEN
    RAISE EXCEPTION 'nguon_ngoai_nap: rows must be an array of at most 5000' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('nguon_ngoai:' || s));
  -- Other columns than last time: a new table, and the view goes with the old one.
  IF to_regclass(format('nguon_ngoai.%I', s)) IS NOT NULL THEN
    have := ARRAY(SELECT attname::text FROM pg_attribute WHERE attrelid = format('nguon_ngoai.%I', s)::regclass AND attnum > 0 AND NOT attisdropped ORDER BY attnum);
    IF have IS DISTINCT FROM cols THEN EXECUTE format('DROP TABLE nguon_ngoai.%I CASCADE', s); END IF;
  END IF;
  EXECUTE format('CREATE TABLE IF NOT EXISTS nguon_ngoai.%I (%s)', s,
    (SELECT string_agg(format('%I text NOT NULL DEFAULT %L', c, ''), ', ' ORDER BY i) FROM unnest(cols) WITH ORDINALITY u(c, i)));
  EXECUTE format('TRUNCATE nguon_ngoai.%I', s);
  EXECUTE format('INSERT INTO nguon_ngoai.%I SELECT %s FROM jsonb_array_elements($1) r', s,
    (SELECT string_agg(format('coalesce(r ->> %s, %L)', i - 1, ''), ', ' ORDER BY i) FROM unnest(cols) WITH ORDINALITY u(c, i)))
    USING p -> 'dong';
  GET DIAGNOSTICS n = ROW_COUNT;
  EXECUTE format('CREATE OR REPLACE VIEW api.%I AS SELECT * FROM nguon_ngoai.%I', 'ngoai_' || s, s);
  EXECUTE format('REVOKE ALL ON api.%I FROM PUBLIC, anon, app_user', 'ngoai_' || s);
  EXECUTE format('GRANT SELECT ON api.%I TO app_service', 'ngoai_' || s);
  -- A source may hold people's data: restricted unless the one adding it says ca_nhan false; a reload keeps the catalog's.
  INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot, nhan_mau, phong_ban_mau, ca_nhan, ngoai)
  VALUES ('ngoai_' || s, p ->> 'ten', p ->> 'phong_ban',
          (SELECT jsonb_object_agg(c, jsonb_build_object('nhan', coalesce(p -> 'nhan_cot' ->> (i - 1)::int, c), 'kieu', 'text', 'thu_tu', i))
           FROM unnest(cols) WITH ORDINALITY u(c, i)),
          p ->> 'ten', p ->> 'phong_ban', coalesce((p ->> 'ca_nhan')::boolean, true), true)
  ON CONFLICT (view) DO UPDATE SET nhan = excluded.nhan, phong_ban = excluded.phong_ban, cot = excluded.cot,
    nhan_mau = excluded.nhan_mau, phong_ban_mau = excluded.phong_ban_mau, ngoai = true,
    ca_nhan = CASE WHEN p ? 'ca_nhan' THEN excluded.ca_nhan ELSE api.nguon_du_lieu.ca_nhan END;
  -- PostgREST learns the new view when this transaction commits.
  NOTIFY pgrst, 'reload schema';
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION api.nguon_ngoai_nap(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.nguon_ngoai_nap(jsonb) TO app_service;

NOTIFY pgrst, 'reload schema';
