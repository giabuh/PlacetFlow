-- SPDX-License-Identifier: Apache-2.0
-- Sample rows of the assistant's log (api.tro_ly_nhat_ky, app/sql/024_tro_ly.sql) for the school demo accounts, spread over
-- the last two weeks. Same unit rule as api.tro_ly_ghi: the asker's unit plus every unit whose head role they hold.
-- Each row is added only if that user has not asked that question yet, so reruns add nothing.
INSERT INTO api.tro_ly_nhat_ky (at, username, ho_ten, don_vi, kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms)
SELECT now() - make_interval(days => v.ngay, hours => v.ngay % 7), v.username, v.ho_ten,
       ARRAY(SELECT d FROM (SELECT c.don_vi AS d FROM nhan_su.can_bo c WHERE c.ma_cb = v.username
                            UNION
                            SELECT u.ma_dv FROM nhan_su.don_vi u WHERE u.nhom_truong = ANY (v.vai_tro)) x ORDER BY d),
       v.kenh, v.kenh_ten, v.lenh, v.cau_hoi, v.tra_loi, v.cach, v.ket_qua, v.so_can_cu, v.ms
FROM (VALUES
  ('2280600001', 'Nguyễn Văn An', '{}'::text[], 'web', '', NULL, 'Tôi còn được cấp giấy vay vốn học kỳ này không?', 'Bạn chưa dùng hạn mức giấy vay vốn của học kỳ này, có thể nộp yêu cầu mới.', 'ai', 'tra-loi', 2, 1450, 1),
  ('2280600001', 'Nguyễn Văn An', '{}'::text[], 'web', '', NULL, 'Bao giờ tôi nhận được giấy xác nhận sinh viên?', 'Giấy xác nhận thường được xử lý trong 2 ngày làm việc kể từ khi yêu cầu được duyệt.', 'ai', 'tra-loi', 1, 1180, 4),
  ('2280600001', 'Nguyễn Văn An', '{}'::text[], 'web', '', NULL, 'Cho tôi xem hồ sơ sinh viên của mình.', 'Hồ sơ của bạn gồm lớp 22DTH2, khoa Quản trị kinh doanh, tình trạng đang học.', 'luat', 'tra-loi', 1, 240, 7),
  ('2280600002', 'Trần Thị Bình', '{}'::text[], 'web', '', NULL, 'Tôi đang bảo lưu thì có nộp đơn xin giấy vay vốn được không?', 'Sinh viên đang bảo lưu không thuộc diện cấp giấy vay vốn; cần quay lại học trước.', 'ai', 'tra-loi', 2, 1620, 4),
  ('2280600002', 'Trần Thị Bình', '{}'::text[], 'web', '', NULL, 'Thủ tục quay lại học sau bảo lưu gồm những bước nào?', 'Chưa đủ căn cứ trong quy chế hiện có để trả lời đầy đủ; hãy liên hệ Phòng Đào tạo.', 'ai', 'khong-du', 0, 980, 7),
  ('2280600002', 'Trần Thị Bình', '{}'::text[], 'web', '', NULL, 'Điểm rèn luyện của tôi học kỳ này là bao nhiêu?', 'Điểm rèn luyện của bạn hiện là 72.', 'luat', 'tra-loi', 1, 230, 5),
  ('2280600003', 'Lê Minh Châu', '{}'::text[], 'web', '', NULL, 'Tôi đã xin giấy vay vốn rồi, bao giờ được xin lần nữa?', 'Mỗi học kỳ chỉ được cấp một giấy vay vốn; bạn có thể xin lại từ học kỳ sau.', 'ai', 'tra-loi', 2, 1390, 2),
  ('2280600003', 'Lê Minh Châu', '{}'::text[], 'web', '', NULL, 'Tôi có bị kỷ luật không?', 'Hồ sơ của bạn hiện không có kỷ luật.', 'luat', 'tra-loi', 1, 210, 5),
  ('2280600003', 'Lê Minh Châu', '{}'::text[], 'web', '', NULL, 'Quy chế xét học bổng năm nay thế nào?', 'Chưa đủ căn cứ trong quy chế hiện có để trả lời.', 'ai', 'khong-du', 0, 870, 8),
  ('gv.an', 'Nguyễn Văn An', '{giang-vien}'::text[], 'web', '', NULL, 'Đề cương học phần INT3306 cần bao nhiêu chuẩn đầu ra?', 'Mỗi học phần cần tối thiểu 3 chuẩn đầu ra; INT3306 hiện có đủ 3.', 'ai', 'tra-loi', 2, 1510, 5),
  ('gv.an', 'Nguyễn Văn An', '{giang-vien}'::text[], 'web', '', NULL, 'Học phần Phát triển ứng dụng web có mấy tín chỉ?', 'INT3306 có 3 tín chỉ, thuộc bộ môn Công nghệ phần mềm.', 'luat', 'tra-loi', 1, 260, 3),
  ('gv.an', 'Nguyễn Văn An', '{giang-vien}'::text[], 'web', '', NULL, 'Tôi nộp đề cương rồi, ai là người duyệt tiếp theo?', 'Đề cương được trưởng bộ môn duyệt, sau đó đến Phòng Đào tạo.', 'ai', 'tra-loi', 2, 1340, 6),
  ('gv.an', 'Nguyễn Văn An', '{giang-vien}'::text[], 'lenh', '', 'tro-giup', '/tro-giup', 'Danh sách việc trợ lý có thể giúp: tra cứu quy chế, hạn mức, tiến độ yêu cầu.', 'luat', 'tra-loi', 0, 90, 9),
  ('gv.binh', 'Lê Thị Bình', '{giang-vien}'::text[], 'web', '', NULL, 'Vì sao đề cương của tôi bị báo sai bộ môn?', 'Học phần bạn chọn thuộc bộ môn khác với bộ môn của bạn nên chưa đủ điều kiện.', 'ai', 'tra-loi', 2, 1720, 4),
  ('gv.binh', 'Lê Thị Bình', '{giang-vien}'::text[], 'web', '', NULL, 'Quy định về số tín chỉ của học phần là gì?', 'Số tín chỉ trong đề cương phải khớp danh mục học phần của Phòng Đào tạo.', 'ai', 'tra-loi', 3, 1460, 7),
  ('gv.binh', 'Lê Thị Bình', '{giang-vien}'::text[], 'web', '', NULL, 'Tôi muốn biết lịch bảo vệ đề tài năm nay.', 'Chưa đủ căn cứ trong dữ liệu hiện có để trả lời.', 'ai', 'khong-du', 0, 900, 5),
  ('tbm.cntt', 'Trần Quốc Cường', '{giang-vien,tbm-cntt}'::text[], 'web', '', NULL, 'Có bao nhiêu đề cương đang chờ tôi duyệt?', 'Hiện có các đề cương của bộ môn Công nghệ phần mềm đang chờ bạn; xem mục Việc của tôi.', 'ai', 'tra-loi', 2, 1280, 2),
  ('tbm.cntt', 'Trần Quốc Cường', '{giang-vien,tbm-cntt}'::text[], 'web', '', NULL, 'Học phần nào của bộ môn chưa có chuẩn đầu ra?', 'INT3507 Chuyên đề phần mềm nguồn mở chưa có chuẩn đầu ra nào.', 'luat', 'tra-loi', 1, 300, 5),
  ('tbm.cntt', 'Trần Quốc Cường', '{giang-vien,tbm-cntt}'::text[], 'web', '', NULL, 'Tóm tắt các học phần của bộ môn theo số tín chỉ.', 'Bộ môn có 11 học phần: 1 học phần 4 tín chỉ, 1 học phần 2 tín chỉ, còn lại 3 tín chỉ.', 'ai', 'tra-loi', 3, 1650, 8),
  ('pdt.lan', 'Phạm Thị Lan', '{phong-dao-tao}'::text[], 'web', '', NULL, 'Danh sách học phần của bộ môn Kế toán gồm những gì?', 'Bộ môn Kế toán có ACC2001, ACC2002 và ACC3001.', 'luat', 'tra-loi', 1, 270, 5),
  ('pdt.lan', 'Phạm Thị Lan', '{phong-dao-tao}'::text[], 'web', '', NULL, 'Quy chế nào quy định số chuẩn đầu ra tối thiểu?', 'Căn cứ quy chế đào tạo hiện hành: mỗi học phần có từ 3 chuẩn đầu ra.', 'ai', 'tra-loi', 2, 1410, 3),
  ('pdt.lan', 'Phạm Thị Lan', '{phong-dao-tao}'::text[], 'web', '', NULL, 'Bộ môn nào chưa có trưởng bộ môn?', 'Bộ môn Kế toán chưa có trưởng bộ môn, yêu cầu được chuyển lên cấp trên.', 'luat', 'tra-loi', 1, 250, 6),
  ('nv.hcth', 'Đỗ Minh Hải', '{nhan-vien}'::text[], 'web', '', NULL, 'Hạn mức chi của Phòng Hành chính - Tổng hợp còn bao nhiêu?', 'Hạn mức năm nay là 50.000.000 đ; phần còn lại xem tại trang Hạn mức.', 'ai', 'tra-loi', 2, 1370, 3),
  ('nv.hcth', 'Đỗ Minh Hải', '{nhan-vien}'::text[], 'web', '', NULL, 'Mua văn phòng phẩm 15 triệu có cần trưởng phòng duyệt không?', 'Khoản dưới ngưỡng 20.000.000 đ do trưởng phòng duyệt, không cần lên Ban Giám đốc.', 'ai', 'tra-loi', 2, 1530, 6),
  ('nv.hcth', 'Đỗ Minh Hải', '{nhan-vien}'::text[], 'web', '', NULL, 'Yêu cầu mua mực in của tôi đang ở bước nào?', 'Yêu cầu đang chờ trưởng phòng Hành chính - Tổng hợp duyệt.', 'ai', 'tra-loi', 1, 1120, 9),
  ('nv.qtvt', 'Vũ Thu Trang', '{nhan-vien}'::text[], 'web', '', NULL, 'Hạn mức của Phòng Quản trị - Vật tư năm nay là bao nhiêu?', 'Hạn mức năm nay là 30.000.000 đ, ngưỡng trưởng phòng là 10.000.000 đ.', 'luat', 'tra-loi', 1, 280, 1),
  ('nv.qtvt', 'Vũ Thu Trang', '{nhan-vien}'::text[], 'web', '', NULL, 'Khoản 12 triệu sửa máy chiếu cần ai duyệt?', 'Vượt ngưỡng 10.000.000 đ của trưởng phòng nên cần Ban Giám đốc duyệt.', 'ai', 'tra-loi', 2, 1480, 4),
  ('nv.qtvt', 'Vũ Thu Trang', '{nhan-vien}'::text[], 'web', '', NULL, 'Tôi muốn so sánh chi phí sửa chữa với năm trước.', 'Chưa đủ căn cứ trong sổ chi hiện có để so sánh.', 'ai', 'khong-du', 0, 940, 7),
  ('tp.hcth', 'Hoàng Văn Dũng', '{nhan-vien,tp-hcth}'::text[], 'web', '', NULL, 'Phòng tôi đã chi bao nhiêu trong hạn mức năm nay?', 'Phòng Hành chính - Tổng hợp đã chi một phần nhỏ trong hạn mức 50.000.000 đ.', 'ai', 'tra-loi', 2, 1390, 4),
  ('tp.hcth', 'Hoàng Văn Dũng', '{nhan-vien,tp-hcth}'::text[], 'web', '', NULL, 'Có yêu cầu nào đang chờ tôi duyệt không?', 'Xem mục Việc của tôi để thấy các yêu cầu đang chờ bạn.', 'ai', 'tra-loi', 1, 1010, 7),
  ('tp.hcth', 'Hoàng Văn Dũng', '{nhan-vien,tp-hcth}'::text[], 'web', '', NULL, 'Nhân viên nào của phòng đã hỏi trợ lý tuần này?', 'Các câu hỏi thuộc phòng của bạn nằm trong nhật ký trợ lý, không kèm câu trả lời.', 'luat', 'tra-loi', 1, 260, 5),
  ('tp.qtvt', 'Ngô Thị Mai', '{nhan-vien,tp-qtvt}'::text[], 'web', '', NULL, 'Hạn mức còn lại của phòng Quản trị - Vật tư?', 'Phần còn lại tính từ hạn mức 30.000.000 đ trừ các khoản đã duyệt trong năm.', 'luat', 'tra-loi', 1, 310, 2),
  ('tp.qtvt', 'Ngô Thị Mai', '{nhan-vien,tp-qtvt}'::text[], 'web', '', NULL, 'Tóm tắt các yêu cầu mua sắm đã duyệt tháng này.', 'Chưa đủ căn cứ trong dữ liệu hiện có để tóm tắt.', 'ai', 'khong-du', 0, 880, 5),
  ('tp.qtvt', 'Ngô Thị Mai', '{nhan-vien,tp-qtvt}'::text[], 'web', '', NULL, 'Khoản nào vượt ngưỡng của trưởng phòng?', 'Mọi khoản trên 10.000.000 đ phải lên Ban Giám đốc duyệt.', 'ai', 'tra-loi', 2, 1440, 8),
  ('bgd.hieutruong', 'Bùi Đức Thắng', '{ban-giam-doc}'::text[], 'web', '', NULL, 'Tổng hợp hạn mức hai phòng Hành chính và Quản trị - Vật tư.', 'Hành chính: 50.000.000 đ, Quản trị - Vật tư: 30.000.000 đ; xem chi tiết tại trang Hạn mức.', 'ai', 'tra-loi', 3, 1780, 5),
  ('bgd.hieutruong', 'Bùi Đức Thắng', '{ban-giam-doc}'::text[], 'web', '', NULL, 'Có bao nhiêu yêu cầu chờ Ban Giám đốc duyệt?', 'Các yêu cầu vượt ngưỡng trưởng phòng đang chờ bạn trong mục Việc của tôi.', 'ai', 'tra-loi', 2, 1230, 3),
  ('bgd.hieutruong', 'Bùi Đức Thắng', '{ban-giam-doc}'::text[], 'web', '', NULL, 'Học phần nào thiếu chuẩn đầu ra?', 'INT3507 chưa có chuẩn đầu ra.', 'luat', 'tra-loi', 1, 240, 6),
  ('qt.quytrinh', 'Đặng Thanh Tùng', '{quan-tri-quy-trinh,ctsv}'::text[], 'web', '', NULL, 'Quy trình xin giấy vay vốn có mấy bước duyệt?', 'Quy trình có một bước duyệt của chuyên viên Công tác sinh viên.', 'ai', 'tra-loi', 2, 1350, 3),
  ('qt.quytrinh', 'Đặng Thanh Tùng', '{quan-tri-quy-trinh,ctsv}'::text[], 'web', '', NULL, 'Làm sao thêm nguồn dữ liệu cho một quy trình mới?', 'Chưa đủ căn cứ trong tài liệu hiện có để trả lời.', 'ai', 'khong-du', 0, 920, 6),
  ('qt.quytrinh', 'Đặng Thanh Tùng', '{quan-tri-quy-trinh,ctsv}'::text[], 'lenh', '', 'tro-giup', '/tro-giup', 'Danh sách việc trợ lý có thể giúp: tra cứu quy chế, hạn mức, tiến độ yêu cầu.', 'luat', 'tra-loi', 0, 85, 9),
  ('canbo.ctsv', 'Phạm Hoa', '{ctsv}'::text[], 'web', '', NULL, 'Sinh viên 2280600003 đã dùng giấy vay vốn học kỳ này chưa?', 'Sinh viên này đã nhận một giấy vay vốn trong học kỳ hiện tại.', 'luat', 'tra-loi', 1, 290, 1),
  ('canbo.ctsv', 'Phạm Hoa', '{ctsv}'::text[], 'web', '', NULL, 'Sinh viên nào đang bị kỷ luật?', 'Có sinh viên đang bị kỷ luật trong hồ sơ; danh sách xem tại trang Sinh viên.', 'ai', 'tra-loi', 2, 1260, 4),
  ('canbo.ctsv', 'Phạm Hoa', '{ctsv}'::text[], 'web', '', NULL, 'Sinh viên đã thôi học có được xin giấy xác nhận không?', 'Chưa đủ căn cứ trong quy chế hiện có để trả lời.', 'ai', 'khong-du', 0, 960, 7),
  ('admin', 'Quản trị Toàn quyền', '{admin,ban-giam-doc,quan-tri-he-thong}'::text[], 'web', '', NULL, 'Hệ thống hiện có bao nhiêu sinh viên đang học?', 'Hệ thống có 120 sinh viên, đa số đang học.', 'ai', 'tra-loi', 2, 1310, 4),
  ('admin', 'Quản trị Toàn quyền', '{admin,ban-giam-doc,quan-tri-he-thong}'::text[], 'web', '', NULL, 'Ai đã hỏi trợ lý nhiều nhất tuần này?', 'Nhật ký trợ lý cho thấy giảng viên và nhân viên hỏi nhiều nhất.', 'ai', 'tra-loi', 2, 1210, 7),
  ('admin', 'Quản trị Toàn quyền', '{admin,ban-giam-doc,quan-tri-he-thong}'::text[], 'lenh', '', 'tro-giup', '/tro-giup', 'Danh sách việc trợ lý có thể giúp: tra cứu quy chế, hạn mức, tiến độ yêu cầu.', 'luat', 'tra-loi', 0, 80, 5)
) v(username, ho_ten, vai_tro, kenh, kenh_ten, lenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms, ngay)
WHERE NOT EXISTS (SELECT 1 FROM api.tro_ly_nhat_ky n WHERE n.username = v.username AND n.cau_hoi = v.cau_hoi);
