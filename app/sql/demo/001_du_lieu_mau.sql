-- SPDX-License-Identifier: Apache-2.0
-- Sample data of the demo deployment, applied only when DEMO_DATA is not false.

-- Sample data (each silo seeds only rows it does not have yet).
INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
SELECT '22806000' || lpad(n::text, 2, '0'),
       CASE n WHEN 1 THEN 'Nguyễn Văn An' WHEN 2 THEN 'Trần Thị Bình' WHEN 3 THEN 'Lê Minh Châu' ELSE 'Sinh viên mẫu ' || n END,
       date '2004-01-01' + n * 17,
       '22DTH' || (1 + n % 3),
       CASE WHEN n % 2 = 0 THEN 'Công nghệ thông tin' ELSE 'Quản trị kinh doanh' END,
       'sv' || (2280600000 + n) || '@example.edu.vn',
       CASE WHEN n = 2 THEN 'bao-luu' WHEN n IN (28, 29) THEN 'thoi-hoc' WHEN n = 30 THEN 'tot-nghiep' ELSE 'dang-hoc' END
FROM generate_series(1, 30) n
ON CONFLICT (mssv) DO NOTHING;
INSERT INTO ctsv.ho_so (mssv, bi_ky_luat, diem_ren_luyen)
SELECT '22806000' || lpad(n::text, 2, '0'), n = 27, 70 + n % 25 FROM generate_series(2, 30) n
ON CONFLICT (mssv) DO NOTHING;

-- Students 31-120: varied names and statuses. Their ids start with 2280602, clear of the 2280600101+ rows that
-- the CSV import of the e2e script adds.
INSERT INTO dao_tao.sinh_vien (mssv, ho_ten, ngay_sinh, lop, khoa, email, tinh_trang)
SELECT '2280602' || lpad(n::text, 3, '0'),
       (ARRAY['Nguyễn','Trần','Lê','Phạm','Hoàng','Phan','Vũ','Đặng','Bùi','Đỗ'])[1 + n % 10] || ' ' ||
       (ARRAY['Văn','Thị','Minh','Quốc','Thanh','Hoài'])[1 + n % 6] || ' ' ||
       (ARRAY['Anh','Dũng','Hà','Khánh','Linh','Nam','Phúc','Quân','Thảo','Uyên','Vy'])[1 + n % 11],
       date '2004-01-01' + n * 7,
       '22DTH' || (1 + n % 3),
       CASE WHEN n % 2 = 0 THEN 'Công nghệ thông tin' ELSE 'Quản trị kinh doanh' END,
       'sv' || (2280602000 + n) || '@example.edu.vn',
       CASE WHEN n % 17 = 0 THEN 'bao-luu' WHEN n % 23 = 0 THEN 'tot-nghiep' WHEN n % 29 = 0 THEN 'thoi-hoc' ELSE 'dang-hoc' END
FROM generate_series(31, 120) n
ON CONFLICT (mssv) DO NOTHING;
INSERT INTO ctsv.ho_so (mssv, bi_ky_luat, diem_ren_luyen)
SELECT '2280602' || lpad(n::text, 3, '0'), n % 19 = 0, 60 + n % 36 FROM generate_series(31, 120) n
ON CONFLICT (mssv) DO NOTHING;

-- nhom_truong is the Keycloak group of the head; NULL means no head (views fall back to the level above).
INSERT INTO dao_tao.bo_mon VALUES
  ('cntt', 'Bộ môn Công nghệ phần mềm', 'tbm-cntt'),
  ('qtkd', 'Bộ môn Quản trị kinh doanh', 'tbm-qtkd'),
  ('kt', 'Bộ môn Kế toán', NULL)
ON CONFLICT (ma_bm) DO NOTHING;
INSERT INTO dao_tao.hoc_phan VALUES
  ('INT3306', 'Phát triển ứng dụng web', 3, 'cntt'),
  ('INT2208', 'Công nghệ phần mềm', 3, 'cntt'),
  ('INT3110', 'Phân tích và thiết kế hướng đối tượng', 3, 'cntt'),
  ('INT3401', 'Trí tuệ nhân tạo', 3, 'cntt'),
  ('INT2211', 'Cơ sở dữ liệu', 4, 'cntt'),
  ('INT3507', 'Chuyên đề phần mềm nguồn mở', 2, 'cntt'),
  ('BSA2002', 'Nguyên lý marketing', 3, 'qtkd'),
  ('BSA2103', 'Quản trị học', 3, 'qtkd'),
  ('BSA3001', 'Quản trị chiến lược', 3, 'qtkd'),
  ('ACC2001', 'Nguyên lý kế toán', 3, 'kt'),
  ('INT2204', 'Lập trình hướng đối tượng', 3, 'cntt'),
  ('INT3303', 'Mạng máy tính', 3, 'cntt'),
  ('INT3404', 'Xử lý ảnh', 3, 'cntt'),
  ('INT3209', 'Khai phá dữ liệu', 3, 'cntt'),
  ('INT2212', 'Kiến trúc máy tính', 3, 'cntt'),
  ('BSA2104', 'Hành vi tổ chức', 3, 'qtkd'),
  ('BSA3002', 'Quản trị nhân lực', 3, 'qtkd'),
  ('BSA3105', 'Thương mại điện tử', 3, 'qtkd'),
  ('ACC2002', 'Kế toán tài chính', 3, 'kt'),
  ('ACC3001', 'Kiểm toán căn bản', 3, 'kt')
ON CONFLICT (ma_hp) DO NOTHING;
-- Three learning outcomes per course, except INT3507 (no outcomes yet, a rule case).
INSERT INTO dao_tao.chuan_dau_ra (ma_hp, ma_clo, noi_dung)
SELECT h.ma_hp, 'CLO' || c, CASE c WHEN 1 THEN 'Trình bày được kiến thức nền tảng của ' WHEN 2 THEN 'Vận dụng được ' ELSE 'Đánh giá được giải pháp trong ' END || h.ten_hp
FROM dao_tao.hoc_phan h, generate_series(1, 3) c
WHERE h.ma_hp <> 'INT3507'
ON CONFLICT DO NOTHING;

INSERT INTO nhan_su.don_vi VALUES
  ('hcth', 'Phòng Hành chính - Tổng hợp', 'tp-hcth'),
  ('qtvt', 'Phòng Quản trị - Vật tư', 'tp-qtvt'),
  ('khoa-cntt', 'Khoa Công nghệ thông tin', NULL),
  ('pdt', 'Phòng Đào tạo', NULL),
  ('ctsv', 'Phòng Công tác sinh viên', NULL),
  ('bgd', 'Ban Giám đốc', NULL)
ON CONFLICT (ma_dv) DO NOTHING;
INSERT INTO nhan_su.can_bo VALUES
  ('admin', 'Quản trị Toàn quyền', 'bgd', NULL, 'Quản trị toàn quyền'),
  ('gv.an', 'Nguyễn Văn An', 'khoa-cntt', 'cntt', 'Giảng viên'),
  ('gv.binh', 'Lê Thị Bình', 'khoa-cntt', 'qtkd', 'Giảng viên'),
  ('tbm.cntt', 'Trần Quốc Cường', 'khoa-cntt', 'cntt', 'Trưởng bộ môn'),
  ('pdt.lan', 'Phạm Thị Lan', 'pdt', NULL, 'Chuyên viên'),
  ('nv.hcth', 'Đỗ Minh Hải', 'hcth', NULL, 'Chuyên viên'),
  ('nv.qtvt', 'Vũ Thu Trang', 'qtvt', NULL, 'Chuyên viên'),
  ('tp.hcth', 'Hoàng Văn Dũng', 'hcth', NULL, 'Trưởng phòng'),
  ('tp.qtvt', 'Ngô Thị Mai', 'qtvt', NULL, 'Trưởng phòng'),
  ('bgd.hieutruong', 'Bùi Đức Thắng', 'bgd', NULL, 'Hiệu trưởng'),
  ('qt.quytrinh', 'Đặng Thanh Tùng', 'khoa-cntt', NULL, 'Quản trị hệ thống'),
  ('canbo.ctsv', 'Phạm Hoa', 'ctsv', NULL, 'Chuyên viên'),
  ('gv.hung', 'Trịnh Quang Hùng', 'khoa-cntt', 'cntt', 'Giảng viên'),
  ('gv.thu', 'Lương Thị Thu', 'khoa-cntt', 'cntt', 'Giảng viên'),
  ('gv.khoa', 'Đinh Anh Khoa', 'khoa-cntt', 'cntt', 'Giảng viên chính'),
  ('gv.ngoc', 'Mai Bích Ngọc', 'khoa-cntt', 'qtkd', 'Giảng viên'),
  ('gv.phong', 'Cao Thanh Phong', 'khoa-cntt', 'kt', 'Giảng viên'),
  ('pdt.huong', 'Lâm Thị Hương', 'pdt', NULL, 'Chuyên viên'),
  ('pdt.tuan', 'Tạ Anh Tuấn', 'pdt', NULL, 'Chuyên viên'),
  ('nv.hcth2', 'Kiều Thị Yến', 'hcth', NULL, 'Văn thư'),
  ('nv.qtvt2', 'Dương Văn Sơn', 'qtvt', NULL, 'Nhân viên kho'),
  ('canbo.ctsv2', 'Hồ Thị Diệp', 'ctsv', NULL, 'Chuyên viên')
ON CONFLICT (ma_cb) DO NOTHING;

INSERT INTO tai_chinh.dinh_muc (don_vi, nam, han_muc, nguong_truong_phong)
SELECT d, extract(year FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::int, m, t
FROM (VALUES ('hcth', 50000000::bigint, 20000000::bigint), ('qtvt', 30000000, 10000000)) v(d, m, t)
ON CONFLICT (don_vi, nam) DO NOTHING;

-- Demo: 2280600003 already holds a vay-von letter this semester (quota used). Only if none live yet;
-- the per-semester process id makes issue_document return the existing one on reruns.
DO $$
BEGIN
  IF NOT api.quota_used('2280600003', 'vay-von') THEN
    PERFORM api.issue_document(jsonb_build_object(
      'process_instance_id', 'seed-vay-von-2280600003-' ||
        (SELECT starts FROM api.semester_bounds((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)),
      'holder_id', '2280600003', 'doc_type', 'vay-von',
      'pdf_sha256', encode(sha256(convert_to('seed', 'UTF8')), 'hex'),
      'approved_by', 'canbo.ctsv', 'is_exception', false));
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
