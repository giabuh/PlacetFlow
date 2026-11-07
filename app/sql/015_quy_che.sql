-- SPDX-License-Identifier: Apache-2.0
-- Spec 4, internal regulations as a graph (docs/superpowers/specs/2026-11-06-ekg-quy-che-design.md, C1). A regulation is split
-- into clauses ("Điều 4", "Điều 4.2"); a person links each clause to a rule row or an approval step. Service tables only: the
-- BFF reads them with the service token and writes through the SECURITY DEFINER functions below; roles are checked in the BFF.
-- The graph gains Policy and Clause nodes and hasClause and enforcedBy edges.

-- Widen the graph's kinds (009 made these inline, so the constraints carry the default names).
-- Each widening runs only while the list lacks this file's newest kind: every start reruns all files in order, and an
-- older file's list must never replace a newer one once rows of the new kinds exist.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'ekg.node'::regclass AND conname = 'node_kind_check'
                 AND pg_get_constraintdef(oid) LIKE '%''Clause''%') THEN
    ALTER TABLE ekg.node DROP CONSTRAINT IF EXISTS node_kind_check;
    ALTER TABLE ekg.node ADD CONSTRAINT node_kind_check CHECK (kind IN ('Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource',
      'Request', 'Decision', 'Document', 'Budget', 'Vendor', 'Category', 'Record', 'Policy', 'Clause'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'ekg.edge'::regclass AND conname = 'edge_kind_check'
                 AND pg_get_constraintdef(oid) LIKE '%''enforcedBy''%') THEN
    ALTER TABLE ekg.edge DROP CONSTRAINT IF EXISTS edge_kind_check;
    ALTER TABLE ekg.edge ADD CONSTRAINT edge_kind_check CHECK (kind IN ('memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule',
      'readsSource', 'ofProcess', 'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy',
      'sameAs', 'sharesContact', 'suppliedBy', 'hasClause', 'enforcedBy'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS api.quy_che (
  ma text PRIMARY KEY CHECK (ma ~ '^[a-z0-9-]{2,60}$'),
  ten text NOT NULL,
  phien_ban int NOT NULL,
  nguoi text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE api.quy_che IS 'Quy chế nội bộ: mã, tên và phiên bản mới nhất; chỉ dịch vụ đọc';

-- bam = md5 of the folded clause text; every version keeps its own clauses.
CREATE TABLE IF NOT EXISTS api.quy_che_dieu (
  ma text NOT NULL REFERENCES api.quy_che (ma),
  phien_ban int NOT NULL,
  ref text NOT NULL,
  thu_tu int NOT NULL,
  tieu_de text NOT NULL DEFAULT '',
  noi_dung text NOT NULL DEFAULT '',
  bam text NOT NULL,
  PRIMARY KEY (ma, phien_ban, ref)
);
COMMENT ON TABLE api.quy_che_dieu IS 'Các Điều và khoản của từng phiên bản quy chế; chỉ dịch vụ đọc';

-- dich: <decision key without the deploy pin>#<rule id> for luat, the task id for buoc. bam_* = what was confirmed.
CREATE TABLE IF NOT EXISTS api.quy_che_lien_ket (
  ma text NOT NULL,
  ref text NOT NULL,
  loai text NOT NULL CHECK (loai IN ('luat', 'buoc')),
  quy_trinh text NOT NULL,
  dich text NOT NULL,
  trang_thai text NOT NULL CHECK (trang_thai IN ('de-xuat', 'dong-y', 'tu-choi')),
  nguon text NOT NULL CHECK (nguon IN ('ai', 'tu-khoa', 'nguoi')),
  ly_do text,
  bam_dieu text,
  bam_dich text,
  nguoi text,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ma, ref, loai, quy_trinh, dich)
);
COMMENT ON TABLE api.quy_che_lien_ket IS 'Liên kết giữa một Điều với một dòng luật hoặc một bước duyệt; chỉ dịch vụ đọc';

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['quy_che', 'quy_che_dieu', 'quy_che_lien_ket'] LOOP
    EXECUTE format('ALTER TABLE api.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS service_read ON api.%I', t);
    EXECUTE format('CREATE POLICY service_read ON api.%I FOR SELECT TO app_service USING (true)', t);
    EXECUTE format('REVOKE ALL ON api.%I FROM PUBLIC, anon, app_user, app_service', t);
    EXECUTE format('GRANT SELECT ON api.%I TO app_service', t);
  END LOOP;
END $$;

-- Registers a regulation or a new version of it. The same refs with the same hashes as the latest version change nothing.
CREATE OR REPLACE FUNCTION api.quy_che_luu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  m text := p ->> 'ma';
  d jsonb := p -> 'dieu';
  c jsonb;
  v int;
  moi_ver int;
BEGIN
  IF jsonb_typeof(p -> 'ma') IS DISTINCT FROM 'string' OR m !~ '^[a-z0-9-]{2,60}$'
     OR jsonb_typeof(p -> 'ten') IS DISTINCT FROM 'string' OR (p ->> 'ten') = '' OR length(p ->> 'ten') > 300
     OR jsonb_typeof(p -> 'nguoi') IS DISTINCT FROM 'string' OR (p ->> 'nguoi') = ''
     OR jsonb_typeof(d) IS DISTINCT FROM 'array' OR jsonb_array_length(d) = 0 OR jsonb_array_length(d) > 500 THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  FOR c IN SELECT * FROM jsonb_array_elements(d) LOOP
    IF jsonb_typeof(c) IS DISTINCT FROM 'object'
       OR jsonb_typeof(c -> 'ref') IS DISTINCT FROM 'string' OR (c ->> 'ref') = ''
       OR jsonb_typeof(c -> 'thu_tu') IS DISTINCT FROM 'number' OR (c ->> 'thu_tu') !~ '^[0-9]{1,9}$'
       OR jsonb_typeof(c -> 'bam') IS DISTINCT FROM 'string' OR (c ->> 'bam') = ''
       OR jsonb_typeof(c -> 'noi_dung') IS DISTINCT FROM 'string' OR length(c ->> 'noi_dung') > 20000
       OR jsonb_typeof(c -> 'tieu_de') IS DISTINCT FROM 'string' THEN
      RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT x ->> 'ref') FROM jsonb_array_elements(d) x) <> jsonb_array_length(d) THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;

  -- Two uploads of one regulation must not both take the next number.
  PERFORM pg_advisory_xact_lock(hashtextextended('quy_che:' || m, 0));
  SELECT phien_ban INTO v FROM api.quy_che WHERE ma = m;
  IF v IS NOT NULL AND NOT EXISTS (
       (SELECT ref, bam FROM api.quy_che_dieu WHERE ma = m AND phien_ban = v
        EXCEPT SELECT x ->> 'ref', x ->> 'bam' FROM jsonb_array_elements(d) x)
       UNION ALL
       (SELECT x ->> 'ref', x ->> 'bam' FROM jsonb_array_elements(d) x
        EXCEPT SELECT ref, bam FROM api.quy_che_dieu WHERE ma = m AND phien_ban = v)) THEN
    RETURN jsonb_build_object('ma', m, 'phien_ban', v, 'moi', false);
  END IF;

  moi_ver := coalesce(v, 0) + 1;
  INSERT INTO api.quy_che (ma, ten, phien_ban, nguoi) VALUES (m, p ->> 'ten', moi_ver, p ->> 'nguoi')
    ON CONFLICT (ma) DO UPDATE SET ten = excluded.ten, phien_ban = excluded.phien_ban, nguoi = excluded.nguoi, at = now();
  INSERT INTO api.quy_che_dieu (ma, phien_ban, ref, thu_tu, tieu_de, noi_dung, bam)
    SELECT m, moi_ver, x ->> 'ref', (x ->> 'thu_tu')::int, x ->> 'tieu_de', x ->> 'noi_dung', x ->> 'bam' FROM jsonb_array_elements(d) x;
  RETURN jsonb_build_object('ma', m, 'phien_ban', moi_ver, 'moi', true);
END $$;
REVOKE ALL ON FUNCTION api.quy_che_luu(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.quy_che_luu(jsonb) TO app_service;
COMMENT ON FUNCTION api.quy_che_luu(jsonb) IS 'Đăng ký quy chế hoặc phiên bản mới; cùng nội dung với bản mới nhất thì không đổi gì; chỉ dịch vụ gọi';

-- Upserts one link; the BFF has checked who may do it.
CREATE OR REPLACE FUNCTION api.quy_che_lien_ket_luu(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  k text;
  r api.quy_che_lien_ket;
BEGIN
  FOREACH k IN ARRAY ARRAY['ma', 'ref', 'loai', 'quy_trinh', 'dich', 'trang_thai', 'nguon', 'nguoi'] LOOP
    IF jsonb_typeof(p -> k) IS DISTINCT FROM 'string' OR (p ->> k) = '' OR length(p ->> k) > 500 THEN
      RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023', DETAIL = k;
    END IF;
  END LOOP;
  IF p ->> 'loai' NOT IN ('luat', 'buoc') OR p ->> 'trang_thai' NOT IN ('de-xuat', 'dong-y', 'tu-choi')
     OR p ->> 'nguon' NOT IN ('ai', 'tu-khoa', 'nguoi')
     OR (p ? 'ly_do' AND jsonb_typeof(p -> 'ly_do') NOT IN ('string', 'null'))
     OR (p ? 'bam_dieu' AND jsonb_typeof(p -> 'bam_dieu') NOT IN ('string', 'null'))
     OR (p ? 'bam_dich' AND jsonb_typeof(p -> 'bam_dich') NOT IN ('string', 'null')) THEN
    RAISE EXCEPTION 'Thiếu hoặc sai thông tin' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM api.quy_che WHERE ma = p ->> 'ma') THEN
    RAISE EXCEPTION 'Không tìm thấy quy chế này' USING ERRCODE = '22023';
  END IF;
  INSERT INTO api.quy_che_lien_ket (ma, ref, loai, quy_trinh, dich, trang_thai, nguon, ly_do, bam_dieu, bam_dich, nguoi)
    VALUES (p ->> 'ma', p ->> 'ref', p ->> 'loai', p ->> 'quy_trinh', p ->> 'dich', p ->> 'trang_thai', p ->> 'nguon',
            p ->> 'ly_do', p ->> 'bam_dieu', p ->> 'bam_dich', p ->> 'nguoi')
    ON CONFLICT (ma, ref, loai, quy_trinh, dich) DO UPDATE SET trang_thai = excluded.trang_thai, nguon = excluded.nguon,
      ly_do = excluded.ly_do, bam_dieu = excluded.bam_dieu, bam_dich = excluded.bam_dich, nguoi = excluded.nguoi, at = now()
    -- An đề xuất only refreshes an đề xuất: a link a person confirmed or rejected is never reset.
    WHERE excluded.trang_thai <> 'de-xuat' OR api.quy_che_lien_ket.trang_thai = 'de-xuat'
    RETURNING * INTO r;
  IF NOT FOUND THEN -- skipped: answer with the row that stays
    SELECT * INTO r FROM api.quy_che_lien_ket
      WHERE ma = p ->> 'ma' AND ref = p ->> 'ref' AND loai = p ->> 'loai' AND quy_trinh = p ->> 'quy_trinh' AND dich = p ->> 'dich';
  END IF;
  RETURN to_jsonb(r);
END $$;
REVOKE ALL ON FUNCTION api.quy_che_lien_ket_luu(jsonb) FROM PUBLIC, anon, app_user;
GRANT EXECUTE ON FUNCTION api.quy_che_lien_ket_luu(jsonb) TO app_service;
COMMENT ON FUNCTION api.quy_che_lien_ket_luu(jsonb) IS 'Ghi một liên kết giữa Điều và dòng luật hoặc bước duyệt; đề xuất không ghi đè liên kết đã đồng ý hoặc từ chối; chỉ dịch vụ gọi';
NOTIFY pgrst, 'reload schema';
