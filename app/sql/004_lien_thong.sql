-- SPDX-License-Identifier: Apache-2.0
-- Cross-department views: the only way the orchestration layer reads the silos. Each view registered in
-- api.nguon_du_lieu can be named in a BPMN lookup; columns never return NULL (Flowable has no null variable type).
-- Safe to run many times.

CREATE OR REPLACE VIEW api.can_bo AS
SELECT c.ma_cb, c.ho_ten, c.don_vi, coalesce(c.bo_mon, '') AS bo_mon, c.chuc_vu,
       coalesce(nullif(dv.nhom_truong, ''), 'ban-giam-doc') AS nhom_truong_don_vi
FROM nhan_su.can_bo c JOIN nhan_su.don_vi dv ON dv.ma_dv = c.don_vi;
COMMENT ON VIEW api.can_bo IS 'Cán bộ (Phòng Tổ chức - Nhân sự); đơn vị không có trưởng thì Ban Giám đốc duyệt';

CREATE OR REPLACE VIEW api.hoc_phan AS
SELECT h.ma_hp, h.ten_hp, h.so_tin_chi, h.bo_mon,
       (SELECT count(*) FROM dao_tao.chuan_dau_ra c WHERE c.ma_hp = h.ma_hp)::int AS so_clo,
       coalesce(bm.nhom_truong, 'phong-dao-tao') AS nhom_truong_bo_mon,
       coalesce(left((SELECT string_agg(c.ma_clo || ': ' || c.noi_dung, '; ' ORDER BY c.ma_clo)
                      FROM dao_tao.chuan_dau_ra c WHERE c.ma_hp = h.ma_hp), 3000), '') AS chuan_dau_ra
FROM dao_tao.hoc_phan h JOIN dao_tao.bo_mon bm ON bm.ma_bm = h.bo_mon;
COMMENT ON VIEW api.hoc_phan IS 'Danh mục học phần (Phòng Đào tạo); bộ môn không có trưởng thì Phòng Đào tạo duyệt';

-- Unrevoked student letters this semester, per type (the "one letter per semester" rule reads this).
CREATE OR REPLACE VIEW api.han_muc_giay AS
SELECT s.mssv AS student_id,
       count(d.id) FILTER (WHERE d.doc_type = 'vay-von')::int AS so_giay_vay_von,
       count(d.id) FILTER (WHERE d.doc_type = 'nvqs')::int AS so_giay_nvqs
FROM dao_tao.sinh_vien s
CROSS JOIN api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) sem
LEFT JOIN api.documents d ON d.holder_id = s.mssv AND coalesce(d.template, 'giay-xac-nhan') = 'giay-xac-nhan'
  AND d.issued_at >= sem.starts::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
  AND d.issued_at < (sem.ends + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh'
  AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')
GROUP BY s.mssv;

-- Live budget: spent = amounts of this year's unrevoked approval slips in the ledger. No second spending table.
-- The recent-request columns read api.requests, not the ledger: requests sent in a row are all pending, and the
-- ledger would show none of them. Pending requests have no amount in SQL, so the list holds titles only.
-- Whitespace collapses so a title cannot forge a new line in the list the AI reads as reference data.
CREATE OR REPLACE VIEW api.dinh_muc_con_lai AS
SELECT m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong,
       coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0)::bigint AS da_duyet,
       (m.han_muc - coalesce(sum((d.metadata ->> 'so_tien')::bigint), 0))::bigint AS con_lai,
       (SELECT count(*) FROM api.requests r JOIN nhan_su.can_bo c ON c.ma_cb = r.owner
        WHERE c.don_vi = m.don_vi AND r.process_key = 'duyet-to-trinh' AND r.created_at >= now() - interval '7 days')::int AS so_to_trinh_7_ngay,
       coalesce(left((SELECT string_agg(regexp_replace(g.title, '\s+', ' ', 'g'), '; ' ORDER BY g.created_at DESC)
                      FROM (SELECT r.title, r.created_at FROM api.requests r JOIN nhan_su.can_bo c ON c.ma_cb = r.owner
                            WHERE c.don_vi = m.don_vi AND r.process_key = 'duyet-to-trinh' AND r.created_at >= now() - interval '7 days'
                            ORDER BY r.created_at DESC LIMIT 10) g), 1000), '') AS to_trinh_7_ngay
FROM tai_chinh.dinh_muc m
LEFT JOIN api.documents d ON d.template = 'phieu-phe-duyet' AND d.metadata ->> 'don_vi' = m.don_vi
  AND extract(year FROM d.issued_at AT TIME ZONE 'Asia/Ho_Chi_Minh') = m.nam
  AND NOT EXISTS (SELECT 1 FROM api.document_events e WHERE e.document_id = d.id AND e.kind = 'thu-hoi')
WHERE m.nam = extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')
GROUP BY m.don_vi, m.nam, m.han_muc, m.nguong_truong_phong;
COMMENT ON VIEW api.dinh_muc_con_lai IS 'Định mức năm nay (Phòng Tài chính) trừ các phiếu phê duyệt còn hiệu lực trong sổ ghi';

CREATE TABLE IF NOT EXISTS api.nguon_du_lieu (
  view text PRIMARY KEY,
  nhan text NOT NULL,
  phong_ban text NOT NULL,
  cot jsonb NOT NULL
);
COMMENT ON TABLE api.nguon_du_lieu IS 'Nguồn dữ liệu BPMN được phép tra (bước lookup); cot = {tên cột: {nhan, kieu, thu_tu, gia_tri?}}; gia_tri = {mã: nhãn} của cột chứa mã';
-- gia_tri: what a reviewer reads instead of a code the column holds (student status, unit, department, approving group).
-- The labels follow the department tables (002_silos.sql) and api.vai_tro (005); tests/004_lien_thong_test.sql checks
-- that every code the views hold has one.
INSERT INTO api.nguon_du_lieu VALUES
  ('students', 'Hồ sơ sinh viên', 'Phòng Đào tạo + Phòng CTSV', '{
    "student_id": {"nhan": "Mã số sinh viên", "kieu": "text", "thu_tu": 1}, "full_name": {"nhan": "Họ tên", "kieu": "text", "thu_tu": 2},
    "class_name": {"nhan": "Lớp", "kieu": "text", "thu_tu": 3}, "faculty": {"nhan": "Khoa", "kieu": "text", "thu_tu": 4},
    "status": {"nhan": "Tình trạng học tập", "kieu": "text", "thu_tu": 5, "gia_tri": {
      "dang-hoc": "Đang học", "bao-luu": "Bảo lưu", "thoi-hoc": "Thôi học", "tot-nghiep": "Đã tốt nghiệp"}},
    "disciplined": {"nhan": "Đang bị kỷ luật", "kieu": "boolean", "thu_tu": 6}}'),
  ('han_muc_giay', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', '{
    "student_id": {"nhan": "Mã số sinh viên", "kieu": "text", "thu_tu": 1},
    "so_giay_vay_von": {"nhan": "Số giấy vay vốn", "kieu": "number", "thu_tu": 2}, "so_giay_nvqs": {"nhan": "Số giấy hoãn NVQS", "kieu": "number", "thu_tu": 3}}'),
  ('can_bo', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', '{
    "ma_cb": {"nhan": "Mã cán bộ", "kieu": "text", "thu_tu": 1}, "ho_ten": {"nhan": "Họ tên", "kieu": "text", "thu_tu": 2},
    "don_vi": {"nhan": "Đơn vị", "kieu": "text", "thu_tu": 3, "gia_tri": {
      "hcth": "Phòng Hành chính - Tổng hợp", "qtvt": "Phòng Quản trị - Vật tư", "khoa-cntt": "Khoa Công nghệ thông tin",
      "pdt": "Phòng Đào tạo", "ctsv": "Phòng Công tác sinh viên", "bgd": "Ban Giám đốc"}},
    "bo_mon": {"nhan": "Bộ môn", "kieu": "text", "thu_tu": 4, "gia_tri": {
      "cntt": "Bộ môn Công nghệ phần mềm", "qtkd": "Bộ môn Quản trị kinh doanh", "kt": "Bộ môn Kế toán"}},
    "chuc_vu": {"nhan": "Chức vụ", "kieu": "text", "thu_tu": 5},
    "nhom_truong_don_vi": {"nhan": "Nhóm duyệt của đơn vị", "kieu": "text", "thu_tu": 6, "gia_tri": {
      "tp-hcth": "Trưởng phòng Hành chính - Tổng hợp", "tp-qtvt": "Trưởng phòng Quản trị - Vật tư", "ban-giam-doc": "Ban Giám đốc",
      "tbm-cntt": "Trưởng bộ môn Công nghệ phần mềm", "tbm-qtkd": "Trưởng bộ môn Quản trị kinh doanh", "phong-dao-tao": "Phòng Đào tạo"}}}'),
  ('hoc_phan', 'Danh mục học phần', 'Phòng Đào tạo', '{
    "ma_hp": {"nhan": "Mã học phần", "kieu": "text", "thu_tu": 1}, "ten_hp": {"nhan": "Tên học phần", "kieu": "text", "thu_tu": 2},
    "so_tin_chi": {"nhan": "Số tín chỉ", "kieu": "number", "thu_tu": 3},
    "bo_mon": {"nhan": "Bộ môn phụ trách", "kieu": "text", "thu_tu": 4, "gia_tri": {
      "cntt": "Bộ môn Công nghệ phần mềm", "qtkd": "Bộ môn Quản trị kinh doanh", "kt": "Bộ môn Kế toán"}},
    "so_clo": {"nhan": "Số chuẩn đầu ra", "kieu": "number", "thu_tu": 5},
    "nhom_truong_bo_mon": {"nhan": "Nhóm duyệt của bộ môn", "kieu": "text", "thu_tu": 6, "gia_tri": {
      "tp-hcth": "Trưởng phòng Hành chính - Tổng hợp", "tp-qtvt": "Trưởng phòng Quản trị - Vật tư", "ban-giam-doc": "Ban Giám đốc",
      "tbm-cntt": "Trưởng bộ môn Công nghệ phần mềm", "tbm-qtkd": "Trưởng bộ môn Quản trị kinh doanh", "phong-dao-tao": "Phòng Đào tạo"}},
    "chuan_dau_ra": {"nhan": "Chuẩn đầu ra", "kieu": "text", "thu_tu": 7}}'),
  ('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', '{
    "don_vi": {"nhan": "Đơn vị", "kieu": "text", "thu_tu": 1, "gia_tri": {
      "hcth": "Phòng Hành chính - Tổng hợp", "qtvt": "Phòng Quản trị - Vật tư", "khoa-cntt": "Khoa Công nghệ thông tin",
      "pdt": "Phòng Đào tạo", "ctsv": "Phòng Công tác sinh viên", "bgd": "Ban Giám đốc"}},
    "han_muc": {"nhan": "Hạn mức năm", "kieu": "number", "thu_tu": 2},
    "nguong_truong_phong": {"nhan": "Ngưỡng Trưởng phòng duyệt", "kieu": "number", "thu_tu": 3},
    "da_duyet": {"nhan": "Đã duyệt", "kieu": "number", "thu_tu": 4}, "con_lai": {"nhan": "Còn lại", "kieu": "number", "thu_tu": 5},
    "so_to_trinh_7_ngay": {"nhan": "Số tờ trình của đơn vị trong 7 ngày", "kieu": "number", "thu_tu": 6},
    "to_trinh_7_ngay": {"nhan": "Tờ trình của đơn vị trong 7 ngày", "kieu": "text", "thu_tu": 7}}')
ON CONFLICT (view) DO UPDATE SET nhan = excluded.nhan, phong_ban = excluded.phong_ban, cot = excluded.cot;

REVOKE ALL ON api.can_bo, api.hoc_phan, api.han_muc_giay, api.dinh_muc_con_lai, api.nguon_du_lieu FROM app_user, app_service;
GRANT SELECT ON api.can_bo, api.hoc_phan, api.han_muc_giay, api.dinh_muc_con_lai, api.nguon_du_lieu TO app_service;

NOTIFY pgrst, 'reload schema';
