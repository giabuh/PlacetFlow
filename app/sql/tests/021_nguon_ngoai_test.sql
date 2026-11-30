-- SPDX-License-Identifier: Apache-2.0
-- CSV sources: a load makes the table, the view and the catalog row; a reload replaces the rows; new columns make a new
-- table; bad names are refused; end users read neither the links, the tokens nor the data.
BEGIN;

SET LOCAL ROLE app_service;
INSERT INTO api.nguon_ngoai (slug, ten, phong_ban, url, token) VALUES ('doi_xe', 'Danh sách xe', 'Đội xe', 'https://a.example/xe.csv', 'bi-mat');
DO $$ BEGIN
  ASSERT api.nguon_ngoai_nap('{"slug": "doi_xe", "ten": "Danh sách xe", "phong_ban": "Đội xe", "cot": ["bien_so", "hang_xe"],
    "nhan_cot": ["Biển số", "Hãng xe"], "dong": [["51A-1", "Hino"], ["51A-2"]]}') = 2, 'two rows loaded';
  ASSERT (SELECT count(*) FROM api.ngoai_doi_xe) = 2, 'the view reads them';
  ASSERT (SELECT hang_xe FROM api.ngoai_doi_xe WHERE bien_so = '51A-2') = '', 'a short line is filled with empty text';
  ASSERT (SELECT ngoai AND ca_nhan AND cot -> 'bien_so' ->> 'nhan' = 'Biển số' FROM api.nguon_du_lieu WHERE view = 'ngoai_doi_xe'), 'in the catalog';
  ASSERT api.nguon_ngoai_nap('{"slug": "doi_xe", "ten": "Danh sách xe", "phong_ban": "Đội xe", "cot": ["bien_so", "hang_xe"],
    "nhan_cot": ["Biển số", "Hãng xe"], "dong": [["51A-3", "Isuzu"]]}') = 1, 'a reload';
  ASSERT (SELECT array_agg(bien_so) FROM api.ngoai_doi_xe) = '{51A-3}', 'a reload replaces every row';
  PERFORM api.nguon_ngoai_nap('{"slug": "doi_xe", "ten": "Danh sách xe", "phong_ban": "Đội xe", "cot": ["bien_so", "hang_xe"], "dong": [], "ca_nhan": false}');
  PERFORM api.nguon_ngoai_nap('{"slug": "doi_xe", "ten": "Danh sách xe", "phong_ban": "Đội xe", "cot": ["bien_so", "hang_xe"], "dong": [["51A-3", "Isuzu"]]}');
  ASSERT NOT (SELECT ca_nhan FROM api.nguon_du_lieu WHERE view = 'ngoai_doi_xe'), 'not personal when added so, and a reload keeps it';
  PERFORM api.nguon_ngoai_nap('{"slug": "doi_xe", "ten": "Danh sách xe", "phong_ban": "Đội xe", "cot": ["bien_so", "tai_xe"], "dong": [["51A-4", "An"]]}');
  ASSERT (SELECT tai_xe FROM api.ngoai_doi_xe) = 'An', 'other columns: a new table and view';
  BEGIN PERFORM api.nguon_ngoai_nap('{"slug": "x; drop table y", "cot": ["a"], "dong": []}'); ASSERT false, 'bad slug';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.nguon_ngoai_nap('{"slug": "ok", "cot": ["a\"b"], "dong": []}'); ASSERT false, 'bad column';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN PERFORM api.nguon_ngoai_nap('{"slug": "ok", "cot": ["a", "a"], "dong": []}'); ASSERT false, 'twice the same column';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  BEGIN INSERT INTO api.nguon_ngoai (slug, ten, phong_ban, url) VALUES ('http_x', 'X', 'Y', 'http://a.example/x.csv'); ASSERT false, 'HTTPS only';
  EXCEPTION WHEN check_violation THEN NULL; END;
END $$;

SET LOCAL ROLE app_user;
DO $$ BEGIN
  BEGIN PERFORM 1 FROM api.nguon_ngoai; ASSERT false, 'links and tokens are service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM api.ngoai_doi_xe; ASSERT false, 'the data is service-only';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM api.nguon_ngoai_nap('{"slug": "y", "cot": ["a"], "dong": []}'); ASSERT false, 'only the service loads';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

ROLLBACK;
