-- SPDX-License-Identifier: Apache-2.0
-- Cross-department views: the only way the orchestration layer reads the silos. Each view registered in
-- api.nguon_du_lieu can be named in a BPMN lookup; columns never return NULL (Flowable has no null variable type).
-- This file registers only what any organization can use (staff, budgets). The school's views and sources are in
-- demo/003_nguon_truong.sql. Safe to run many times.

CREATE OR REPLACE VIEW api.can_bo AS
SELECT c.ma_cb, c.ho_ten, c.don_vi, coalesce(c.bo_mon, '') AS bo_mon, c.chuc_vu,
       coalesce(nullif(dv.nhom_truong, ''), 'ban-giam-doc') AS nhom_truong_don_vi
FROM nhan_su.can_bo c JOIN nhan_su.don_vi dv ON dv.ma_dv = c.don_vi;
COMMENT ON VIEW api.can_bo IS 'Nhân sự; đơn vị không có trưởng thì Ban Giám đốc duyệt';

-- Live budget: spent = amounts of this year's unrevoked approval slips in the ledger plus approved rows of the old spending ledger for the year.
-- The recent-request columns read api.requests, not the ledger: requests sent in a row are all pending, and the
-- ledger would show none of them. Pending requests have no amount in SQL, so the list holds titles only.
-- Whitespace collapses so a title cannot forge a new line in the list the AI reads as reference data.
CREATE OR REPLACE VIEW api.dinh_muc_con_lai AS
SELECT m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong,
       (coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0) + cu.da_duyet)::bigint AS da_duyet,
       (m.han_muc - coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0) - cu.da_duyet)::bigint AS con_lai,
       (SELECT count(*) FROM api.requests r JOIN nhan_su.can_bo c ON c.ma_cb = r.owner
        WHERE c.don_vi = m.don_vi AND r.process_key = 'duyet-to-trinh' AND r.created_at >= now() - interval '7 days')::int AS so_to_trinh_7_ngay,
       coalesce(left((SELECT string_agg(regexp_replace(g.title, '\s+', ' ', 'g'), '; ' ORDER BY g.created_at DESC)
                      FROM (SELECT r.title, r.created_at FROM api.requests r JOIN nhan_su.can_bo c ON c.ma_cb = r.owner
                            WHERE c.don_vi = m.don_vi AND r.process_key = 'duyet-to-trinh' AND r.created_at >= now() - interval '7 days'
                            ORDER BY r.created_at DESC LIMIT 10) g), 1000), '') AS to_trinh_7_ngay
FROM tai_chinh.dinh_muc m
-- Approved rows of the old ledger for the same year: spending from before this system still used the budget.
CROSS JOIN LATERAL (SELECT coalesce(sum(s.so_tien), 0) AS da_duyet FROM tai_chinh.so_chi_cu s
                    WHERE s.don_vi = m.don_vi AND s.ket_qua = 'duyet' AND extract(year FROM s.ngay) = m.nam) cu
LEFT JOIN api.documents d ON d.template = 'phieu-phe-duyet' AND d.metadata ->> 'don_vi' = m.don_vi
  AND extract(year FROM d.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = m.nam
  AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')
WHERE m.nam = extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
GROUP BY m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong, cu.da_duyet;
COMMENT ON VIEW api.dinh_muc_con_lai IS 'Định mức năm nay (Phòng Tài chính) trừ các phiếu phê duyệt còn hiệu lực trong sổ ghi và các dòng đã duyệt của sổ chi cũ trong năm';

CREATE TABLE IF NOT EXISTS api.nguon_du_lieu (
  view text PRIMARY KEY,
  nhan text NOT NULL,
  phong_ban text NOT NULL,
  cot jsonb NOT NULL
);
COMMENT ON TABLE api.nguon_du_lieu IS 'Nguồn dữ liệu BPMN được phép tra (bước lookup); cot = {tên cột: {nhan, kieu, thu_tu, gia_tri?}}; gia_tri = {mã: nhãn} của cột chứa mã';
-- nhan_mau / phong_ban_mau: the text this file last wrote. A label that differs from it was changed by someone else and is
-- kept; one that equals it follows the next release. Rows from before these columns existed had no way to be edited
-- (app_service has SELECT only), so they count as untouched. cot is owned by the code: it must follow the views.
ALTER TABLE api.nguon_du_lieu ADD COLUMN IF NOT EXISTS nhan_mau text, ADD COLUMN IF NOT EXISTS phong_ban_mau text;
UPDATE api.nguon_du_lieu SET nhan_mau = nhan, phong_ban_mau = phong_ban WHERE nhan_mau IS NULL AND phong_ban_mau IS NULL;

INSERT INTO api.nguon_du_lieu (view, nhan, phong_ban, cot, nhan_mau, phong_ban_mau)
SELECT s.view, s.nhan, s.phong_ban, s.cot::jsonb, s.nhan, s.phong_ban FROM (VALUES
  ('can_bo', 'Hồ sơ nhân viên', 'Nhân sự', '{
    "ma_cb": {"nhan": "Mã nhân viên", "kieu": "text", "thu_tu": 1}, "ho_ten": {"nhan": "Họ tên", "kieu": "text", "thu_tu": 2},
    "don_vi": {"nhan": "Đơn vị", "kieu": "text", "thu_tu": 3},
    "bo_mon": {"nhan": "Bộ phận", "kieu": "text", "thu_tu": 4},
    "chuc_vu": {"nhan": "Chức vụ", "kieu": "text", "thu_tu": 5},
    "nhom_truong_don_vi": {"nhan": "Nhóm duyệt của đơn vị", "kieu": "text", "thu_tu": 6, "gia_tri": {"ban-giam-doc": "Ban Giám đốc"}}}'),
  ('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Tài chính', '{
    "don_vi": {"nhan": "Đơn vị", "kieu": "text", "thu_tu": 1},
    "han_muc": {"nhan": "Hạn mức năm", "kieu": "number", "thu_tu": 2},
    "nguong_truong_phong": {"nhan": "Ngưỡng trưởng đơn vị duyệt", "kieu": "number", "thu_tu": 3},
    "da_duyet": {"nhan": "Đã duyệt", "kieu": "number", "thu_tu": 4}, "con_lai": {"nhan": "Còn lại", "kieu": "number", "thu_tu": 5}}')
) s(view, nhan, phong_ban, cot)
ON CONFLICT (view) DO UPDATE SET
  nhan = CASE WHEN api.nguon_du_lieu.nhan = api.nguon_du_lieu.nhan_mau THEN excluded.nhan ELSE api.nguon_du_lieu.nhan END,
  phong_ban = CASE WHEN api.nguon_du_lieu.phong_ban = api.nguon_du_lieu.phong_ban_mau THEN excluded.phong_ban ELSE api.nguon_du_lieu.phong_ban END,
  cot = excluded.cot, nhan_mau = excluded.nhan_mau, phong_ban_mau = excluded.phong_ban_mau;

REVOKE ALL ON api.can_bo, api.dinh_muc_con_lai, api.nguon_du_lieu FROM app_user, app_service;
GRANT SELECT ON api.can_bo, api.dinh_muc_con_lai, api.nguon_du_lieu TO app_service;

NOTIFY pgrst, 'reload schema';
