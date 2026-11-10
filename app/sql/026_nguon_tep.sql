-- SPDX-License-Identifier: Apache-2.0
-- Sources from an uploaded CSV file (Liên thông, mức 1 "Tải tệp"): the table and loader of the CSV links (021) with
-- kieu = 'tep', the owning unit and the person in charge of new versions. Each upload is one version in
-- api.nguon_ngoai_ban (who, when, rows, what changed); the graph keeps the history of the records itself.
-- Safe to run many times.
ALTER TABLE api.nguon_ngoai ADD COLUMN IF NOT EXISTS kieu text NOT NULL DEFAULT 'link';
ALTER TABLE api.nguon_ngoai ADD COLUMN IF NOT EXISTS don_vi text;
ALTER TABLE api.nguon_ngoai ADD COLUMN IF NOT EXISTS phu_trach text;
ALTER TABLE api.nguon_ngoai ALTER COLUMN url DROP NOT NULL;
ALTER TABLE api.nguon_ngoai DROP CONSTRAINT IF EXISTS nguon_ngoai_url_check;
ALTER TABLE api.nguon_ngoai DROP CONSTRAINT IF EXISTS nguon_ngoai_kieu_check;
-- The Node-RED demo's link (http://nodered:1880, docker compose --profile noi) is allowed here; the BFF reads it only with DEMO=1.
ALTER TABLE api.nguon_ngoai ADD CONSTRAINT nguon_ngoai_kieu_check CHECK (
  (kieu = 'link' AND (url ~ '^https://' OR url ~ '^http://nodered:1880/')) OR (kieu = 'tep' AND url IS NULL AND don_vi IS NOT NULL));

CREATE TABLE IF NOT EXISTS api.nguon_ngoai_ban (
  slug text NOT NULL REFERENCES api.nguon_ngoai (slug) ON DELETE CASCADE,
  so int NOT NULL,
  tai_boi text NOT NULL,
  tai_luc timestamptz NOT NULL DEFAULT now(),
  so_dong int NOT NULL,
  them int NOT NULL DEFAULT 0,
  bot int NOT NULL DEFAULT 0,
  sua int NOT NULL DEFAULT 0,
  PRIMARY KEY (slug, so)
);
COMMENT ON TABLE api.nguon_ngoai_ban IS 'Các lần tải tệp của một nguồn dạng tệp: ai, lúc nào, bao nhiêu dòng, thêm/bớt/sửa';
REVOKE ALL ON api.nguon_ngoai_ban FROM PUBLIC, anon, app_user, app_service;
GRANT SELECT, INSERT ON api.nguon_ngoai_ban TO app_service;

NOTIFY pgrst, 'reload schema';
