-- SPDX-License-Identifier: Apache-2.0
BEGIN;
-- The graph accepts the new kinds (owner role).
INSERT INTO ekg.node (key, kind, scope, valid_from) VALUES ('Policy:t', 'Policy', 'org', now()), ('Clause:t:Điều 1', 'Clause', 'org', now());
INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES ('Policy:t', 'Clause:t:Điều 1', 'hasClause', now()), ('Clause:t:Điều 1', 'Rule:x', 'enforcedBy', now());
DO $$ BEGIN
  BEGIN INSERT INTO ekg.node (key, kind, scope, valid_from) VALUES ('X:t', 'Nope', 'org', now()); ASSERT false, 'unknown node kind';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN INSERT INTO ekg.edge (src, dst, kind, valid_from) VALUES ('a', 'b', 'nope', now()); ASSERT false, 'unknown edge kind';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

SET LOCAL ROLE app_service;
DO $$ DECLARE r jsonb; d jsonb; bad jsonb; BEGIN
  d := '[{"ref":"Điều 1","thu_tu":1,"tieu_de":"Phạm vi","noi_dung":"a","bam":"h1"},{"ref":"Điều 2","thu_tu":2,"tieu_de":"Mức","noi_dung":"b","bam":"h2"}]';
  r := api.quy_che_luu(jsonb_build_object('ma', 'qc-test', 'ten', 'Quy chế thử', 'nguoi', 'qt', 'dieu', d));
  ASSERT r = '{"ma":"qc-test","phien_ban":1,"moi":true}', r::text;
  -- identical set: unchanged, nothing written
  r := api.quy_che_luu(jsonb_build_object('ma', 'qc-test', 'ten', 'Quy chế thử', 'nguoi', 'qt', 'dieu', d));
  ASSERT r = '{"ma":"qc-test","phien_ban":1,"moi":false}', r::text;
  ASSERT (SELECT count(*) FROM api.quy_che_dieu WHERE ma = 'qc-test') = 2, 'no second copy';
  -- a changed hash bumps the version; both versions are kept
  r := api.quy_che_luu(jsonb_build_object('ma', 'qc-test', 'ten', 'Quy chế thử', 'nguoi', 'qt',
    'dieu', '[{"ref":"Điều 1","thu_tu":1,"tieu_de":"Phạm vi","noi_dung":"a","bam":"h1"},{"ref":"Điều 2","thu_tu":2,"tieu_de":"Mức","noi_dung":"c","bam":"h3"}]'::jsonb));
  ASSERT r = '{"ma":"qc-test","phien_ban":2,"moi":true}', r::text;
  ASSERT (SELECT count(*) FROM api.quy_che_dieu WHERE ma = 'qc-test') = 4;
  ASSERT (SELECT phien_ban FROM api.quy_che WHERE ma = 'qc-test') = 2;

  FOREACH bad IN ARRAY ARRAY[
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[]}'::jsonb,
    '{"ma":"qc-x","ten":"t","nguoi":"n"}',
    '{"ma":"Bad Ma","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":1,"tieu_de":"","noi_dung":"x","bam":"h"}]}',
    '{"ma":"qc-x","ten":"","nguoi":"n","dieu":[{"ref":"a","thu_tu":1,"tieu_de":"","noi_dung":"x","bam":"h"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":1,"tieu_de":"","noi_dung":"x","bam":"h"},{"ref":"a","thu_tu":2,"tieu_de":"","noi_dung":"y","bam":"h2"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"","thu_tu":1,"tieu_de":"","noi_dung":"x","bam":"h"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":1,"tieu_de":"","noi_dung":"x"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":1.5,"tieu_de":"","noi_dung":"x","bam":"h"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":1e12,"tieu_de":"","noi_dung":"x","bam":"h"}]}',
    '{"ma":"qc-x","ten":"t","nguoi":"n","dieu":[{"ref":"a","thu_tu":-1,"tieu_de":"","noi_dung":"x","bam":"h"}]}'
  ] LOOP
    BEGIN PERFORM api.quy_che_luu(bad); ASSERT false, bad::text;
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
  END LOOP;
  BEGIN PERFORM api.quy_che_luu(jsonb_build_object('ma', 'qc-x', 'ten', 't', 'nguoi', 'n', 'dieu',
      (SELECT jsonb_agg(jsonb_build_object('ref', 'Điều ' || i, 'thu_tu', i, 'tieu_de', '', 'noi_dung', 'x', 'bam', 'h' || i)) FROM generate_series(1, 501) i)));
    ASSERT false, '501 clauses';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
  BEGIN PERFORM api.quy_che_luu(jsonb_build_object('ma', 'qc-x', 'ten', 't', 'nguoi', 'n', 'dieu',
      jsonb_build_array(jsonb_build_object('ref', 'a', 'thu_tu', 1, 'tieu_de', '', 'noi_dung', repeat('x', 20001), 'bam', 'h'))));
    ASSERT false, 'clause over 20000';
  EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
  ASSERT NOT EXISTS (SELECT 1 FROM api.quy_che WHERE ma = 'qc-x'), 'a refused call writes nothing';

  -- links: upsert, keeps one row per key
  r := api.quy_che_lien_ket_luu('{"ma":"qc-test","ref":"Điều 1","loai":"luat","quy_trinh":"mua-sam","dich":"cap-duyet#r4","trang_thai":"de-xuat","nguon":"ai","ly_do":"gần nghĩa","nguoi":"qt"}');
  ASSERT r ->> 'trang_thai' = 'de-xuat' AND r ->> 'nguon' = 'ai', r::text;
  r := api.quy_che_lien_ket_luu('{"ma":"qc-test","ref":"Điều 1","loai":"luat","quy_trinh":"mua-sam","dich":"cap-duyet#r4","trang_thai":"dong-y","nguon":"nguoi","bam_dieu":"h1","bam_dich":"z","nguoi":"qt"}');
  ASSERT r ->> 'trang_thai' = 'dong-y' AND r ->> 'bam_dieu' = 'h1', r::text;
  ASSERT (SELECT count(*) FROM api.quy_che_lien_ket WHERE ma = 'qc-test') = 1;
  -- a proposal never resets a settled link, and answers with the row that stays
  r := api.quy_che_lien_ket_luu('{"ma":"qc-test","ref":"Điều 1","loai":"luat","quy_trinh":"mua-sam","dich":"cap-duyet#r4","trang_thai":"de-xuat","nguon":"ai","ly_do":"mới","nguoi":"qt2"}');
  ASSERT r ->> 'trang_thai' = 'dong-y' AND r ->> 'nguon' = 'nguoi' AND r ->> 'ly_do' IS NULL, r::text;
  ASSERT (SELECT trang_thai || nguoi FROM api.quy_che_lien_ket WHERE ma = 'qc-test') = 'dong-yqt';
  -- a proposal still refreshes an older proposal
  r := api.quy_che_lien_ket_luu('{"ma":"qc-test","ref":"Điều 1","loai":"luat","quy_trinh":"mua-sam","dich":"cap-duyet#r9","trang_thai":"de-xuat","nguon":"ai","ly_do":"cũ","nguoi":"qt"}');
  r := api.quy_che_lien_ket_luu('{"ma":"qc-test","ref":"Điều 1","loai":"luat","quy_trinh":"mua-sam","dich":"cap-duyet#r9","trang_thai":"de-xuat","nguon":"tu-khoa","ly_do":"mới","nguoi":"qt2"}');
  ASSERT r ->> 'ly_do' = 'mới' AND r ->> 'nguon' = 'tu-khoa', r::text;
  FOREACH bad IN ARRAY ARRAY[
    '{"ma":"qc-test","ref":"a","loai":"x","quy_trinh":"p","dich":"d","trang_thai":"dong-y","nguon":"nguoi","nguoi":"n"}'::jsonb,
    '{"ma":"qc-test","ref":"a","loai":"luat","quy_trinh":"p","dich":"d","trang_thai":"x","nguon":"nguoi","nguoi":"n"}',
    '{"ma":"qc-test","ref":"a","loai":"luat","quy_trinh":"p","dich":"d","trang_thai":"dong-y","nguon":"x","nguoi":"n"}',
    '{"ma":"qc-test","ref":"a","loai":"luat","quy_trinh":"p","trang_thai":"dong-y","nguon":"nguoi","nguoi":"n"}',
    '{"ma":"qc-test","loai":"luat","quy_trinh":"p","dich":"d","trang_thai":"dong-y","nguon":"nguoi","nguoi":"n"}',
    '{"ma":"qc-test","ref":"a","loai":"luat","quy_trinh":"p","dich":"d","trang_thai":"dong-y","nguon":"nguoi"}',
    '{"ma":"khong-co","ref":"a","loai":"luat","quy_trinh":"p","dich":"d","trang_thai":"dong-y","nguon":"nguoi","nguoi":"n"}'
  ] LOOP
    BEGIN PERFORM api.quy_che_lien_ket_luu(bad); ASSERT false, bad::text;
    EXCEPTION WHEN SQLSTATE '22023' THEN NULL; END;
  END LOOP;
  ASSERT (SELECT count(*) FROM api.quy_che) = 1 AND (SELECT count(*) FROM api.quy_che_dieu) = 4 AND (SELECT count(*) FROM api.quy_che_lien_ket) = 2, 'readable by the service';
END $$;

RESET ROLE;
SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM api.quy_che_luu('{}'); ASSERT false, 'a user cannot write a regulation';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.quy_che_lien_ket_luu('{}'); ASSERT false, 'a user cannot write a link';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.quy_che; ASSERT false, 'a user cannot read';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.quy_che_dieu; ASSERT false, 'a user cannot read clauses';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.quy_che_lien_ket; ASSERT false, 'a user cannot read links';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM api.quy_che_luu('{}'); ASSERT false, 'anon cannot call it';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
