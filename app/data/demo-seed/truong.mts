// SPDX-License-Identifier: Apache-2.0
// Sample requests of the school package, replayed in this order by the demo seeder: submit as `owner`, then every step acts on the
// request's open task. Amounts follow the school budgets of app/sql/demo/001_du_lieu_mau.sql (year 2026): hcth 50M / head threshold 20M,
// qtvt 30M / 10M. The seeded approved total stays under 30% of each budget so the e2e scripts keep their routing headroom.
//
// Notes on who acts:
// - Students file 5-8 requests each (not 8-12): a term has few letter types, and vay-von / nvqs are limited to one per term.
// - No account holds tbm-qtkd, and a head's own request would wait on the head, so `admin` (a composite of every role) stands in
//   at those steps. tbm.cntt acts on at most three of his own requests.
// - `admin` has no student, lecturer or budget record, so its requests can never pass the rule check: none of them ends approved.

export const ORG = 'truong'

const SV = 'xac-nhan-sinh-vien'
const DC = 'duyet-de-cuong'
const TT = 'duyet-to-trinh'

export type TruongStep = {
  by: string
  decision?: 'duyet' | 'tu-choi' | 'bo-sung'
  comment?: string
  resubmit?: Record<string, string | number>
}

export type TruongValues = {
  title: string
  note: string
  docType?: string
  maHocPhan?: string
  namHoc?: string
  soTinChi?: number
  hangMuc?: string
  soTien?: number
  [key: string]: string | number | undefined
}

export type TruongScenario = {
  owner: string
  process: string
  values: TruongValues
  attachment?: string
  needs?: string
  steps: TruongStep[]
  end: string
}

const ok = (by: string, comment = 'Đồng ý'): TruongStep => ({ by, decision: 'duyet', comment })
const no = (by: string, comment: string): TruongStep => ({ by, decision: 'tu-choi', comment })
const more = (by: string, comment: string): TruongStep => ({ by, decision: 'bo-sung', comment })
const again = (by: string, resubmit: Record<string, string | number>): TruongStep => ({ by, resubmit })

const letter = (owner: string, docType: string, title: string, note: string, steps: TruongStep[], end: string): TruongScenario => ({ owner, process: SV, values: { docType, title, note }, steps, end })
const syllabus = (owner: string, maHocPhan: string, namHoc: string, soTinChi: number, title: string, note: string, steps: TruongStep[], end: string): TruongScenario =>
  ({ owner, process: DC, values: { maHocPhan, namHoc, soTinChi, title, note }, attachment: 'de-cuong', steps, end })
const proposal = (owner: string, hangMuc: string, soTien: number, title: string, note: string, steps: TruongStep[], end: string): TruongScenario => ({ owner, process: TT, values: { title, hangMuc, soTien, note }, steps, end })

const CTSV = 'canbo.ctsv'
const TBM = 'tbm.cntt'
const PDT = 'pdt.lan'
const BGD = 'bgd.hieutruong'

export const SCENARIOS: TruongScenario[] = [
  // --- Giấy xác nhận sinh viên: 2280600001 (7 + 1 rows)
  letter('2280600001', 'vay-von', 'Vay vốn ngân hàng chính sách xã hội học kỳ này', 'Nộp cho ngân hàng chính sách xã hội quận', [ok(CTSV)], 'da-duyet'),
  letter('2280600001', 'xe-buyt', 'Làm thẻ xe buýt sinh viên tuyến 08', '', [ok(CTSV)], 'da-duyet'),
  letter('2280600001', 'nvqs', 'Tạm hoãn nghĩa vụ quân sự năm 2026', 'Nộp cho ban chỉ huy quân sự phường', [], 'cho-duyet'),
  letter('2280600001', 'xe-buyt', 'Gia hạn thẻ xe buýt sinh viên', '', [more(CTSV, 'Ghi rõ tuyến xe buýt và thời hạn thẻ cần gia hạn')], 'cho-bo-sung'),
  letter('2280600001', 'bo-sung', 'Bổ sung hồ sơ học bổng khuyến khích học tập', 'Cần giấy xác nhận đang học kèm bảng điểm',
    [more(CTSV, 'Ghi rõ học kỳ cần xác nhận'), again('2280600001', { note: 'Học kỳ 1 năm học 2026-2027' }), ok(CTSV)], 'da-duyet'),
  letter('2280600001', 'vay-von', 'Vay vốn lần hai trong cùng học kỳ', '', [no(CTSV, 'Đã có giấy vay vốn còn hiệu lực trong học kỳ')], 'tu-choi'),
  letter('2280600001', 'xe-buyt', 'Đi xe buýt, cần giấy để vay vốn ngân hàng', 'Xin giấy xe buýt nhưng nộp cho ngân hàng', [], 'cho-duyet'),
  letter('2280600001', 'bo-sung', 'Xác nhận đang học để nộp bảo hiểm y tế', '', [ok(CTSV)], 'da-duyet'),

  // --- 2280600003 already holds a vay-von letter this term (quota used): never asks for it again
  letter('2280600003', 'nvqs', 'Tạm hoãn nghĩa vụ quân sự', 'Nộp cho ban chỉ huy quân sự quận', [ok(CTSV)], 'da-duyet'),
  letter('2280600003', 'xe-buyt', 'Làm thẻ xe buýt học kỳ 1', '', [ok(CTSV)], 'da-duyet'),
  letter('2280600003', 'xe-buyt', 'Làm thẻ xe buýt tuyến 33', '', [], 'cho-duyet'),
  letter('2280600003', 'bo-sung', 'Xác nhận để làm thủ tục tạm trú', '', [more(CTSV, 'Bổ sung địa chỉ nơi tạm trú')], 'cho-bo-sung'),
  letter('2280600003', 'nvqs', 'Tạm hoãn nghĩa vụ quân sự lần hai', '', [no(CTSV, 'Đã có giấy tạm hoãn nghĩa vụ quân sự trong học kỳ')], 'tu-choi'),
  letter('2280600003', 'bo-sung', 'Xác nhận hồ sơ học bổng doanh nghiệp', 'Hồ sơ nộp trước hạn cuối tháng',
    [more(CTSV, 'Ghi tên đơn vị cấp học bổng'), again('2280600003', { note: 'Quỹ học bổng của một doanh nghiệp đối tác' }), ok(CTSV)], 'da-duyet'),
  letter('2280600003', 'bo-sung', 'Xin xác nhận sinh viên để mở tài khoản ngân hàng', '', [], 'cho-duyet'),

  // --- 2280600002 is on leave (bao-luu): the one ineligible case
  letter('2280600002', 'xe-buyt', 'Làm thẻ xe buýt sinh viên', '', [no(CTSV, 'Sinh viên đang bảo lưu, không còn ở trạng thái đang học')], 'tu-choi'),

  // --- admin has no student record
  letter('admin', 'xe-buyt', 'Giấy xác nhận thử nghiệm của quản trị viên', 'Thử luồng giấy xác nhận', [], 'cho-duyet'),
  letter('admin', 'bo-sung', 'Quản trị kiểm tra giấy bổ sung hồ sơ', '', [no(CTSV, 'Không tìm thấy hồ sơ sinh viên của người gửi')], 'tu-choi'),
  letter('admin', 'xe-buyt', 'Quản trị thử làm thẻ xe buýt', '', [more(CTSV, 'Bổ sung mã số sinh viên')], 'cho-bo-sung'),

  // --- Duyệt đề cương: gv.an (cntt), 10 rows
  syllabus('gv.an', 'INT3306', '2026-2027', 3, 'Đề cương Phát triển ứng dụng web', 'Cập nhật theo chương trình mới', [ok(TBM), ok(PDT)], 'da-duyet'),
  syllabus('gv.an', 'INT2208', '2026-2027', 3, 'Đề cương Công nghệ phần mềm', '', [ok(TBM), ok(PDT)], 'da-duyet'),
  syllabus('gv.an', 'INT3110', '2026-2027', 3, 'Đề cương Phân tích và thiết kế hướng đối tượng', '', [ok(TBM)], 'cho-duyet'),
  syllabus('gv.an', 'INT3401', '2026-2027', 3, 'Đề cương Trí tuệ nhân tạo', 'Có thêm phần thực hành', [], 'cho-duyet'),
  syllabus('gv.an', 'INT2211', '2027-2028', 4, 'Đề cương Cơ sở dữ liệu', '', [ok(TBM), ok(PDT)], 'da-duyet'),
  syllabus('gv.an', 'INT3507', '2026-2027', 2, 'Đề cương Chuyên đề phần mềm nguồn mở', '', [more(TBM, 'Học phần chưa có chuẩn đầu ra, hãy bổ sung')], 'cho-bo-sung'),
  syllabus('gv.an', 'INT3306', '2027-2028', 3, 'Đề cương Phát triển ứng dụng web, bản năm học 2027-2028', '',
    [more(TBM, 'Bổ sung ma trận chuẩn đầu ra'), again('gv.an', { note: 'Đã bổ sung ma trận chuẩn đầu ra' }), ok(TBM), ok(PDT)], 'da-duyet'),
  syllabus('gv.an', 'INT2208', '2027-2028', 3, 'Đề cương Công nghệ phần mềm, bản năm học 2027-2028', '', [no(TBM, 'Nội dung trùng bản đã duyệt')], 'tu-choi'),
  syllabus('gv.an', 'INT3110', '2027-2028', 3, 'Đề cương Phân tích thiết kế, bản năm học 2027-2028', '', [ok(TBM), no(PDT, 'Thiếu phần đánh giá chuẩn đầu ra')], 'tu-choi'),
  syllabus('gv.an', 'INT3401', '2027-2028', 3, 'Đề cương Trí tuệ nhân tạo, bản năm học 2027-2028', '', [ok(TBM)], 'cho-duyet'),

  // --- tbm.cntt (cntt): he acts on 2 of his own requests, admin stands in on the others
  syllabus(TBM, 'INT3306', '2026-2027', 3, 'Đề cương Phát triển ứng dụng web của trưởng bộ môn', '', [ok(TBM), ok(PDT)], 'da-duyet'),
  syllabus(TBM, 'INT3401', '2027-2028', 3, 'Đề cương Trí tuệ nhân tạo của trưởng bộ môn', '', [], 'cho-duyet'),
  syllabus(TBM, 'INT2208', '2026-2027', 3, 'Đề cương Công nghệ phần mềm do trưởng bộ môn soạn', '', [ok('admin'), ok(PDT)], 'da-duyet'),
  syllabus(TBM, 'INT2211', '2026-2027', 4, 'Đề cương Cơ sở dữ liệu do trưởng bộ môn soạn', '', [ok('admin')], 'cho-duyet'),
  syllabus(TBM, 'INT3507', '2027-2028', 2, 'Đề cương Chuyên đề nguồn mở do trưởng bộ môn soạn', '', [more('admin', 'Bổ sung chuẩn đầu ra cho học phần')], 'cho-bo-sung'),
  syllabus(TBM, 'INT3110', '2027-2028', 3, 'Đề cương Phân tích thiết kế do trưởng bộ môn soạn', '',
    [more('admin', 'Bổ sung ma trận chuẩn đầu ra'), again(TBM, { note: 'Đã bổ sung ma trận chuẩn đầu ra' }), ok('admin'), ok(PDT)], 'da-duyet'),
  syllabus(TBM, 'INT3306', '2027-2028', 3, 'Đề cương Phát triển ứng dụng web, bản trưởng bộ môn 2027-2028', '', [ok('admin'), no(PDT, 'Trùng đề cương đã ban hành')], 'tu-choi'),
  syllabus(TBM, 'INT2208', '2027-2028', 3, 'Đề cương Công nghệ phần mềm, bản trưởng bộ môn 2027-2028', '', [no('admin', 'Chưa cập nhật tài liệu tham khảo')], 'tu-choi'),

  // --- gv.binh (qtkd): nobody holds tbm-qtkd, admin stands in at the department step
  syllabus('gv.binh', 'BSA2002', '2026-2027', 3, 'Đề cương Nguyên lý marketing', '', [ok('admin'), ok(PDT)], 'da-duyet'),
  syllabus('gv.binh', 'BSA2103', '2026-2027', 3, 'Đề cương Quản trị học', '', [ok('admin'), ok(PDT)], 'da-duyet'),
  syllabus('gv.binh', 'BSA3001', '2026-2027', 3, 'Đề cương Quản trị chiến lược', '', [ok('admin')], 'cho-duyet'),
  syllabus('gv.binh', 'BSA2002', '2027-2028', 3, 'Đề cương Nguyên lý marketing, bản năm học 2027-2028', '', [ok('admin')], 'cho-duyet'),
  syllabus('gv.binh', 'BSA2103', '2027-2028', 3, 'Đề cương Quản trị học, bản năm học 2027-2028', '', [more('admin', 'Bổ sung phương pháp đánh giá')], 'cho-bo-sung'),
  syllabus('gv.binh', 'BSA3001', '2027-2028', 3, 'Đề cương Quản trị chiến lược, bản năm học 2027-2028', '',
    [more('admin', 'Bổ sung tài liệu tham khảo'), again('gv.binh', { note: 'Đã bổ sung tài liệu tham khảo' }), ok('admin'), ok(PDT)], 'da-duyet'),
  syllabus('gv.binh', 'BSA2002', '2026-2027', 4, 'Đề cương Nguyên lý marketing khai báo 4 tín chỉ', 'Khai báo nhầm số tín chỉ', [ok('admin'), no(PDT, 'Số tín chỉ khai báo khác danh mục học phần')], 'tu-choi'),
  syllabus('gv.binh', 'ACC2001', '2026-2027', 3, 'Đề cương Nguyên lý kế toán', '', [no(PDT, 'Học phần thuộc Bộ môn Kế toán, không phải bộ môn của giảng viên')], 'tu-choi'),

  // --- admin has no department record
  syllabus('admin', 'INT3306', '2026-2027', 3, 'Đề cương thử nghiệm của quản trị viên', '', [], 'cho-duyet'),
  syllabus('admin', 'INT2208', '2026-2027', 3, 'Quản trị kiểm tra luồng duyệt đề cương', '', [no(TBM, 'Người gửi không phải giảng viên của bộ môn')], 'tu-choi'),
  syllabus('admin', 'INT3110', '2026-2027', 3, 'Quản trị thử gửi đề cương cần bổ sung', '', [more(TBM, 'Bổ sung thông tin giảng viên phụ trách')], 'cho-bo-sung'),

  // --- Duyệt tờ trình, Phòng Hành chính - Tổng hợp (head threshold 20M of 50M; approved total 14.05M)
  proposal('nv.hcth', 'van-phong-pham', 1_200_000, 'Mua giấy in A4 quý 4', 'Dùng cho các phòng ban', [ok('tp.hcth')], 'da-duyet'),
  proposal('nv.hcth', 'van-phong-pham', 650_000, 'Mua bút và sổ ghi chép cho phòng', '', [ok('tp.hcth')], 'da-duyet'),
  proposal('nv.hcth', 'dich-vu', 2_400_000, 'Thuê dịch vụ in ấn kỷ yếu hội nghị', '', [ok('tp.hcth')], 'da-duyet'),
  proposal('nv.hcth', 'cong-tac-phi', 3_500_000, 'Công tác phí đi Đà Nẵng dự hội nghị', 'Hai cán bộ, ba ngày', [], 'cho-duyet'),
  proposal('nv.hcth', 'thiet-bi', 17_500_000, 'Mua máy chiếu cho phòng họp A', 'Máy chiếu 5000 lumen', [], 'cho-duyet'),
  proposal('nv.hcth', 'thiet-bi', 18_000_000, 'Mua máy chiếu cho phòng họp B', 'Máy chiếu 5000 lumen', [], 'cho-duyet'),
  proposal('nv.hcth', 'thiet-bi', 26_000_000, 'Mua bộ máy chủ lưu trữ hồ sơ', 'Thay máy chủ đã hết bảo hành', [], 'cho-duyet'),
  proposal('nv.hcth', 'thiet-bi', 4_800_000, 'Mua bàn ghế phòng tiếp khách', '', [more('tp.hcth', 'Bổ sung báo giá của ít nhất hai nhà cung cấp')], 'cho-bo-sung'),
  proposal('nv.hcth', 'dich-vu', 3_200_000, 'Thuê xe đưa đón đoàn công tác', '', [no('tp.hcth', 'Trường đã có xe phục vụ đoàn công tác')], 'tu-choi'),
  proposal('nv.hcth', 'thiet-bi', 22_000_000, 'Mua thiết bị lọc nước cho tòa nhà', '',
    [more(BGD, 'Giảm cấu hình cho phù hợp định mức'), again('nv.hcth', { soTien: 6_500_000, note: 'Giảm xuống một thiết bị lọc nước' }), ok('tp.hcth')], 'da-duyet'),
  proposal('nv.hcth', 'thiet-bi', 31_000_000, 'Mua điều hòa cho phòng lưu trữ', '', [no(BGD, 'Chưa nằm trong kế hoạch mua sắm năm')], 'tu-choi'),

  proposal('tp.hcth', 'van-phong-pham', 1_500_000, 'Mua văn phòng phẩm cho phòng Hành chính', '', [ok('admin')], 'da-duyet'),
  proposal('tp.hcth', 'dich-vu', 1_800_000, 'Thuê dịch vụ vệ sinh văn phòng tháng 11', '', [ok('admin')], 'da-duyet'),
  proposal('tp.hcth', 'cong-tac-phi', 2_200_000, 'Công tác phí tập huấn văn thư lưu trữ', '', [], 'cho-duyet'),
  proposal('tp.hcth', 'thiet-bi', 25_000_000, 'Mua máy in màu cho phòng', '', [], 'cho-duyet'),
  proposal('tp.hcth', 'thiet-bi', 28_000_000, 'Mua tủ đựng hồ sơ cho kho lưu trữ', '', [no(BGD, 'Đề nghị gộp vào kế hoạch mua sắm quý sau')], 'tu-choi'),
  proposal('tp.hcth', 'dich-vu', 6_000_000, 'Thuê hội trường tổng kết năm', '', [more('admin', 'Bổ sung báo giá hội trường')], 'cho-bo-sung'),
  proposal('tp.hcth', 'thiet-bi', 30_000_000, 'Mua thiết bị họp trực tuyến', '', [more(BGD, 'Giảm cấu hình thiết bị')], 'cho-bo-sung'),
  proposal('tp.hcth', 'cong-tac-phi', 2_000_000, 'Công tác phí đoàn đi Hà Nội làm việc với Bộ', '', [no('admin', 'Đã thanh toán qua kinh phí đề tài')], 'tu-choi'),

  // --- Duyệt tờ trình, Phòng Quản trị - Vật tư (head threshold 10M of 30M; approved total 8.08M)
  proposal('nv.qtvt', 'van-phong-pham', 480_000, 'Mua băng keo và dây rút cho kho', '', [ok('tp.qtvt')], 'da-duyet'),
  proposal('nv.qtvt', 'dich-vu', 1_600_000, 'Thuê dịch vụ diệt côn trùng khuôn viên', '', [ok('tp.qtvt')], 'da-duyet'),
  proposal('nv.qtvt', 'thiet-bi', 2_300_000, 'Mua bóng đèn LED thay thế hành lang', '', [ok('tp.qtvt')], 'da-duyet'),
  proposal('nv.qtvt', 'thiet-bi', 9_000_000, 'Mua ghế xoay cho phòng Quản trị', '', [], 'cho-duyet'),
  proposal('nv.qtvt', 'thiet-bi', 9_500_000, 'Mua ghế xoay cho phòng Vật tư', '', [], 'cho-duyet'),
  proposal('nv.qtvt', 'cong-tac-phi', 2_800_000, 'Công tác phí khảo sát nhà cung cấp', '', [], 'cho-duyet'),
  proposal('nv.qtvt', 'thiet-bi', 14_000_000, 'Mua quạt công nghiệp cho nhà xe', '', [], 'cho-duyet'),
  proposal('nv.qtvt', 'thiet-bi', 3_900_000, 'Mua xe đẩy hàng cho kho', '', [more('tp.qtvt', 'Bổ sung báo giá của nhà cung cấp')], 'cho-bo-sung'),
  proposal('nv.qtvt', 'thiet-bi', 5_400_000, 'Mua máy cắt cỏ', '', [no('tp.qtvt', 'Đã có hợp đồng cắt cỏ trọn gói')], 'tu-choi'),
  proposal('nv.qtvt', 'thiet-bi', 15_000_000, 'Mua máy bơm nước cho khu ký túc',  '',
    [more(BGD, 'Giảm công suất cho phù hợp định mức'), again('nv.qtvt', { soTien: 2_900_000, note: 'Chọn máy bơm công suất nhỏ hơn' }), ok('tp.qtvt')], 'da-duyet'),

  proposal('tp.qtvt', 'van-phong-pham', 800_000, 'Mua dụng cụ vệ sinh cho phòng', '', [ok('admin')], 'da-duyet'),
  proposal('tp.qtvt', 'thiet-bi', 4_500_000, 'Mua máy khoan cho tổ sửa chữa', '', [], 'cho-duyet'),
  proposal('tp.qtvt', 'dich-vu', 6_500_000, 'Thuê dịch vụ bảo trì thang máy', '', [more('admin', 'Bổ sung hợp đồng bảo trì cũ')], 'cho-bo-sung'),
  proposal('tp.qtvt', 'thiet-bi', 12_000_000, 'Mua xe nâng tay cho kho', '', [], 'cho-duyet'),
  proposal('tp.qtvt', 'dich-vu', 2_000_000, 'Thuê xe tải vận chuyển thiết bị', '', [no('admin', 'Dùng xe của đơn vị vận tải trong trường')], 'tu-choi'),
  proposal('tp.qtvt', 'thiet-bi', 40_000_000, 'Mua máy phát điện dự phòng', '', [no(BGD, 'Vượt kế hoạch mua sắm năm')], 'tu-choi'),
  proposal('tp.qtvt', 'thiet-bi', 18_000_000, 'Mua bộ dụng cụ sửa chữa điện', '', [more(BGD, 'Tách thành các đợt mua nhỏ hơn')], 'cho-bo-sung'),
  proposal('tp.qtvt', 'thiet-bi', 3_000_000, 'Mua bình chữa cháy bổ sung', '', [no('admin', 'Phòng cháy chữa cháy đã cấp')], 'tu-choi'),

  // --- admin belongs to Ban Giám đốc, which has no budget: every tờ trình goes to the Hiệu trưởng
  proposal('admin', 'van-phong-pham', 3_000_000, 'Quản trị đề nghị mua văn phòng phẩm', '', [], 'cho-duyet'),
  proposal('admin', 'dich-vu', 5_000_000, 'Quản trị đề nghị thuê dịch vụ tư vấn', '', [no(BGD, 'Đơn vị chưa có định mức ngân sách năm nay')], 'tu-choi'),
  proposal('admin', 'thiet-bi', 8_000_000, 'Quản trị đề nghị mua thiết bị kiểm thử', '', [more(BGD, 'Bổ sung thuyết minh sử dụng')], 'cho-bo-sung'),
]
