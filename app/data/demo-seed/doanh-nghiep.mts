// SPDX-License-Identifier: Apache-2.0
// Sample approval requests for the enterprise package: who submits what, who decides, where each one ends.
// The runner replays this table in order (submit as `owner`, then each step acts on the request's open task).
// Budget notes (2026): Marketing never ends approved (its approved slips would eat the planted 92% figure);
// approved totals per unit stay small so the e2e routing scripts keep their headroom. Heads that own a request
// cannot approve it themselves, so their small approved ones are decided by `admin` (holds every role) and
// the rest go to the Board (amount above the head's threshold).

import { today } from '../../server/workflow/day.ts'

export const ORG = 'doanh-nghiep'

export type DoanhNghiepStep = {
  by: string
  decision?: 'duyet' | 'tu-choi' | 'bo-sung'
  comment?: string
  resubmit?: { note: string }
}

export type DoanhNghiepValues = {
  title: string
  loaiChi?: string
  soTien?: number
  mstNcc?: string
  soHoaDon?: string
  hanHoanUng?: string
  maSoThue?: string
  soTaiKhoan?: string
  nganHang?: string
  note?: string
}

export type DoanhNghiepScenario = {
  owner: string
  process: string
  values: DoanhNghiepValues
  steps: DoanhNghiepStep[]
  end: string
  needs?: string
}

const duyet = (by: string, comment: string): DoanhNghiepStep => ({ by, decision: 'duyet', comment })
const tuChoi = (by: string, comment: string): DoanhNghiepStep => ({ by, decision: 'tu-choi', comment })
const boSung = (by: string, comment: string): DoanhNghiepStep => ({ by, decision: 'bo-sung', comment })
const guiLai = (by: string, note: string): DoanhNghiepStep => ({ by, resubmit: { note } })

const ms = (owner: string, title: string, loaiChi: string, soTien: number, mstNcc: string, steps: DoanhNghiepStep[], end: string, note?: string): DoanhNghiepScenario =>
  ({ owner, process: 'mua-sam', values: { title, loaiChi, soTien, mstNcc, ...(note && { note }) }, steps, end })
// The day the money comes back counts from the day the samples are made: the form refuses a past one.
const sauNgay = (days: number): string => today(Date.now() + days * 86_400_000)
const tu = (owner: string, title: string, soTien: number, days: number, steps: DoanhNghiepStep[], end: string, note?: string): DoanhNghiepScenario =>
  ({ owner, process: 'tam-ung', values: { title, soTien, hanHoanUng: sauNgay(days), ...(note && { note }) }, steps, end })
const tt = (owner: string, title: string, loaiChi: string, soTien: number, mstNcc: string, soHoaDon: string, steps: DoanhNghiepStep[], end: string): DoanhNghiepScenario =>
  ({ owner, process: 'thanh-toan', values: { title, loaiChi, soTien, mstNcc, soHoaDon }, steps, end })
const dk = (owner: string, title: string, maSoThue: string, soTaiKhoan: string, nganHang: string, steps: DoanhNghiepStep[], end: string): DoanhNghiepScenario =>
  ({ owner, process: 'dang-ky-nha-cung-cap', values: { title, maSoThue, soTaiKhoan, nganHang }, steps, end, needs: 'node-red' })

export const SCENARIOS: DoanhNghiepScenario[] = [
  // ---- Marketing owners: every request ends rejected. Pending requests count against Marketing's 2026 budget in
  // server/ekg/impact.ts, which would push it past 100% and break the planted 92% story; approved ones would too. ----
  ms('nv.mkt', 'Thuê in banner quảng cáo chiến dịch cuối năm', 'quang-cao', 12_500_000, '9900100004',
    [tuChoi('tp.mkt', 'Chiến dịch cuối năm đã đủ ấn phẩm, không cần in thêm banner.')], 'tu-choi', 'Bản in 6 banner khổ lớn đặt tại cửa hàng.'),
  ms('nv.mkt', 'Thuê địa điểm tổ chức hội nghị khách hàng', 'su-kien', 8_200_000, '9900100006',
    [tuChoi('tp.mkt', 'Hội nghị dời sang quý sau, chưa cần giữ chỗ.')], 'tu-choi'),
  tu('nv.mkt', 'Tạm ứng chi phí chụp ảnh sản phẩm tháng 12', 5_000_000, 37,
    [tuChoi('tp.mkt', 'Studio nội bộ đã chụp được, không tạm ứng thêm.')], 'tu-choi'),
  ms('nv.mkt', 'Mua giấy in và bút cho phòng Marketing', 'van-phong-pham', 3_400_000, '9900100002',
    [boSung('tp.mkt', 'Chưa có báo giá, em đính kèm báo giá giúp chị.'), guiLai('nv.mkt', 'Đã đính kèm báo giá của Bình Minh.'),
      tuChoi('tp.mkt', 'Văn phòng phẩm còn đủ dùng đến hết quý.')], 'tu-choi'),
  tt('nv.mkt', 'Thanh toán chi phí chạy quảng cáo tháng 10', 'quang-cao', 18_000_000, '9900100004', 'HD-0004127',
    [tuChoi('tp.mkt', 'Hóa đơn đã được thanh toán trong đợt trước, em kiểm tra lại với kế toán.')], 'tu-choi'),
  ms('nv.mkt', 'Gia hạn bản quyền phần mềm dựng video', 'phan-mem', 35_000_000, '9900100007',
    [tuChoi('tp.mkt', 'Quý này ngân sách phần mềm đã dành cho gói thiết kế, hẹn quý sau.')], 'tu-choi'),
  ms('nv.mkt', 'Mua tài liệu hướng dẫn thương hiệu in màu', 'van-phong-pham', 6_800_000, '9900100002',
    [boSung('tp.mkt', 'Cần so sánh thêm ít nhất hai báo giá khác.'), guiLai('nv.mkt', 'Đã có thêm hai báo giá in ấn.'),
      tuChoi('tp.mkt', 'Báo giá vẫn cao hơn mức in nội bộ.')], 'tu-choi'),
  tt('nv.mkt', 'Thanh toán gian hàng triển lãm tháng 10', 'su-kien', 22_000_000, '9900100006', 'HD-0000931',
    [tuChoi('tp.mkt', 'Thiếu biên bản nghiệm thu gian hàng, không thể thanh toán.')], 'tu-choi'),
  dk('nv.mkt', 'Studio Ảnh Sắc Màu (mẫu)', '9900100201', '1903 5555 0201', 'Ngân hàng mẫu A',
    [tuChoi('tp.mh', 'Danh sách đã có studio ảnh tương đương.')], 'tu-choi'),
  dk('nv.mkt', 'In ấn Nhanh Việt (mẫu)', '9900100202', '1903 5555 0202', 'Ngân hàng mẫu B',
    [tuChoi('tp.mh', 'Đã có nhà in tương đương trong danh sách, chưa cần thêm.')], 'tu-choi'),

  // tp.mkt is above her own threshold on every request, so the Board rejects them.
  ms('tp.mkt', 'Mua bộ trang thiết bị phát sóng trực tuyến', 'su-kien', 68_000_000, '9900100006',
    [tuChoi('giamdoc', 'Chưa có kế hoạch livestream cụ thể, hoãn sang quý sau.')], 'tu-choi', 'Phục vụ chuỗi livestream bán hàng quý 1.'),
  ms('tp.mkt', 'Đặt gói quảng cáo ngoài trời quý 1', 'quang-cao', 95_000_000, '9900100004',
    [tuChoi('giamdoc', 'Vượt kế hoạch quý của Marketing, chia nhỏ theo từng tháng rồi gửi lại.')], 'tu-choi'),
  tt('tp.mkt', 'Thanh toán nhà tổ chức sự kiện tri ân khách hàng', 'su-kien', 76_000_000, '9900100006', 'HD-0000955',
    [tuChoi('giamdoc', 'Chi phí cao hơn hợp đồng ban đầu, chưa có phụ lục.')], 'tu-choi'),
  tu('tp.mkt', 'Tạm ứng chi phí đoàn công tác hội chợ', 64_000_000, 63,
    [tuChoi('giamdoc', 'Số người tham dự chưa rõ, giảm quy mô đoàn.')], 'tu-choi'),
  ms('tp.mkt', 'Mua giải pháp quản lý mạng xã hội', 'phan-mem', 82_000_000, '9900100007',
    [boSung('giamdoc', 'Bổ sung đánh giá hiệu quả của gói đang dùng.'), guiLai('tp.mkt', 'Đã đính kèm báo cáo hiệu quả gói hiện tại.'),
      tuChoi('giamdoc', 'Gói hiện tại vẫn đáp ứng, chưa cần nâng cấp.')], 'tu-choi'),
  tt('tp.mkt', 'Thanh toán gói quảng cáo tìm kiếm quý 4', 'quang-cao', 58_000_000, '9900100004', 'HD-0004170',
    [tuChoi('giamdoc', 'Báo cáo chuyển đổi của chiến dịch chưa đạt chỉ tiêu.')], 'tu-choi'),
  tu('tp.mkt', 'Tạm ứng tổ chức hội thảo đối tác', 52_000_000, 45,
    [tuChoi('giamdoc', 'Danh sách khách mời chưa chốt, gửi lại khi có.')], 'tu-choi'),
  dk('tp.mkt', 'Truyền thông Đại Dương Xanh (mẫu)', '9900100203', '1903 5555 0203', 'Ngân hàng mẫu A',
    [tuChoi('tp.mh', 'Thiếu thông tin tài khoản, thủ tục chưa đủ.')], 'tu-choi'),

  // ---- nv.kho: reviewed by tp.kho (Kho head role), above 30M the Board ----
  ms('nv.kho', 'Mua băng keo đóng gói tháng 11', 'van-phong-pham', 1_800_000, '9900100002', [duyet('tp.kho', 'Đồng ý, đúng định mức đóng gói.')], 'da-duyet'),
  tt('nv.kho', 'Thanh toán cước vận chuyển hàng tháng 10', 'van-chuyen', 6_500_000, '9900100005', 'HD-0007712', [duyet('tp.kho', 'Khớp phiếu giao nhận.')], 'da-duyet'),
  tu('nv.kho', 'Tạm ứng chi phí bốc xếp đợt hàng cuối năm', 4_000_000, 27, [duyet('tp.kho', 'Hoàn ứng đúng hạn nhé.')], 'da-duyet'),
  ms('nv.kho', 'Mua xe nâng tay thay thế xe hỏng', 'van-chuyen', 7_200_000, '9900100003',
    [boSung('tp.kho', 'Đính kèm biên bản hỏng của xe cũ.'), guiLai('nv.kho', 'Đã đính kèm biên bản hỏng ngày 05/11.'), duyet('tp.kho', 'Đủ hồ sơ, đồng ý.')], 'da-duyet'),
  tt('nv.kho', 'Thanh toán vật tư đóng gói đợt 2', 'van-phong-pham', 2_400_000, '9900100002', 'HD-0001288', [duyet('tp.kho', 'Đồng ý.')], 'da-duyet'),
  ms('nv.kho', 'Thuê xe tải chuyển hàng về kho phụ', 'van-chuyen', 14_000_000, '9900100005', [], 'cho-duyet'),
  tu('nv.kho', 'Tạm ứng chi phí kiểm kê cuối năm', 6_000_000, 56, [], 'cho-duyet'),
  ms('nv.kho', 'Mua thêm kệ chứa hàng cho khu C', 'van-phong-pham', 9_600_000, '9900100003',
    [boSung('tp.kho', 'Cần sơ đồ bố trí khu C để duyệt.'), guiLai('nv.kho', 'Đã gửi sơ đồ bố trí kệ.')], 'cho-duyet', 'Kệ 5 tầng, tải trọng 500 kg mỗi tầng.'),
  ms('nv.kho', 'Mua hệ thống kệ tự động hóa kho lạnh', 'van-chuyen', 48_000_000, '9900100003',
    [tuChoi('giamdoc', 'Chưa nằm trong kế hoạch đầu tư năm nay.')], 'tu-choi'),
  tt('nv.kho', 'Thanh toán phí lưu kho ngoài', 'van-chuyen', 12_000_000, '9900100005', 'HD-0007790',
    [tuChoi('tp.kho', 'Hóa đơn ghi sai số tiền so với hợp đồng.')], 'tu-choi'),
  ms('nv.kho', 'Mua máy quét mã vạch cầm tay', 'van-phong-pham', 9_000_000, '9900100003',
    [boSung('tp.kho', 'Nêu rõ số lượng và nơi sử dụng.')], 'cho-bo-sung'),
  tu('nv.kho', 'Tạm ứng chi phí vận chuyển hàng đi tỉnh', 8_000_000, 22,
    [boSung('tp.kho', 'Bổ sung lịch trình chuyến hàng.')], 'cho-bo-sung'),

  // ---- tp.kho: staffed in Mua hàng, so tp.mh decides; the largest goes to the Board ----
  tt('tp.kho', 'Thanh toán phí thuê xe nâng tháng 10', 'van-chuyen', 4_500_000, '9900100005', 'HD-0007801', [duyet('tp.mh', 'Đồng ý thanh toán.')], 'da-duyet'),
  ms('tp.kho', 'Mua găng tay và khẩu trang cho kho', 'van-phong-pham', 2_200_000, '9900100002', [duyet('tp.mh', 'Duyệt.')], 'da-duyet'),
  tu('tp.kho', 'Tạm ứng chi phí khảo sát kho mới', 5_000_000, 35, [duyet('tp.mh', 'Duyệt, hoàn ứng sau chuyến khảo sát.')], 'da-duyet'),
  ms('tp.kho', 'Mua thiết bị cân điện tử cho kho', 'van-phong-pham', 16_000_000, '9900100003', [], 'cho-duyet'),
  ms('tp.kho', 'Đặt hệ thống camera giám sát kho', 'van-phong-pham', 28_000_000, '9900100003',
    [tuChoi('tp.mh', 'Chưa có phương án lắp đặt, báo giá chưa rõ phần công.')], 'tu-choi'),
  tt('tp.kho', 'Thanh toán dịch vụ vận chuyển liên tỉnh', 'van-chuyen', 11_000_000, '9900100005', 'HD-0007822',
    [tuChoi('tp.mh', 'Đã thanh toán trong kỳ trước.')], 'tu-choi'),
  ms('tp.kho', 'Đầu tư dây chuyền phân loại hàng tự động', 'van-chuyen', 55_000_000, '9900100003',
    [tuChoi('giamdoc', 'Hoãn sang năm sau theo kế hoạch đầu tư.')], 'tu-choi'),
  ms('tp.kho', 'Mua pallet nhựa thay pallet gỗ', 'van-chuyen', 6_000_000, '9900100003',
    [boSung('tp.mh', 'Cần so sánh giá với phương án thuê.')], 'cho-bo-sung'),
  tu('tp.kho', 'Tạm ứng chi phí đào tạo an toàn lao động', 9_000_000, 60,
    [boSung('tp.mh', 'Đính kèm chương trình đào tạo.')], 'cho-bo-sung'),
  dk('tp.kho', 'Pallet Việt Nam (mẫu)', '9900100204', '1903 5555 0204', 'Ngân hàng mẫu B',
    [tuChoi('tp.mh', 'Chưa có giấy phép kinh doanh kèm theo.')], 'tu-choi'),

  // ---- nv.mh: reviewed by tp.mh ----
  ms('nv.mh', 'Mua văn phòng phẩm quý 4 cho Phòng Mua hàng', 'van-phong-pham', 3_200_000, '9900100002', [duyet('tp.mh', 'Đồng ý.')], 'da-duyet'),
  tt('nv.mh', 'Thanh toán cước vận chuyển hàng nhập', 'van-chuyen', 5_800_000, '9900100005', 'HD-0007851', [duyet('tp.mh', 'Khớp hợp đồng, duyệt.')], 'da-duyet'),
  tu('nv.mh', 'Tạm ứng chi phí gặp nhà cung cấp tại Đà Nẵng', 2_000_000, 29,
    [boSung('tp.mh', 'Ghi rõ lịch làm việc với các nhà cung cấp.'), guiLai('nv.mh', 'Lịch làm việc ngày 8 và 9/12 với hai nhà cung cấp.'), duyet('tp.mh', 'Đồng ý.')], 'da-duyet'),
  dk('nv.mh', 'Điện máy Phú Quý (mẫu)', '9900100205', '1903 5555 0205', 'Ngân hàng mẫu A', [duyet('tp.mh', 'Đủ thông tin, thêm vào danh sách.')], 'da-duyet'),
  ms('nv.mh', 'Mua máy tính xách tay cho nhân viên mới', 'phan-mem', 21_000_000, '9900100003', [], 'cho-duyet'),
  tu('nv.mh', 'Tạm ứng chi phí khảo sát giá thị trường', 4_000_000, 39, [], 'cho-duyet'),
  tt('nv.mh', 'Thanh toán phần mềm quản lý đơn hàng', 'phan-mem', 24_000_000, '9900100007', 'HD-0002040',
    [tuChoi('tp.mh', 'Hợp đồng chưa có chữ ký hai bên, kiểm tra lại.')], 'tu-choi'),
  ms('nv.mh', 'Mua máy in nhãn cho kho nhập', 'van-phong-pham', 8_500_000, '9900100003',
    [tuChoi('tp.mh', 'Kho nhập đã có máy in nhãn dùng chung.')], 'tu-choi'),
  ms('nv.mh', 'Mua ghế công thái học cho phòng', 'van-phong-pham', 15_000_000, '9900100003',
    [boSung('tp.mh', 'Bổ sung danh sách người dùng và báo giá thứ hai.')], 'cho-bo-sung'),
  tu('nv.mh', 'Tạm ứng chi phí công tác phía Nam', 10_000_000, 58,
    [boSung('tp.mh', 'Cần quyết định cử đi công tác.')], 'cho-bo-sung'),

  // ---- tp.mh: Board decides above her threshold; small approved ones need admin (holder of tp-mh) ----
  ms('tp.mh', 'Mua văn phòng phẩm dùng chung', 'van-phong-pham', 1_600_000, '9900100002', [duyet('admin', 'Duyệt thay trưởng phòng, khoản nhỏ.')], 'da-duyet'),
  tu('tp.mh', 'Tạm ứng chi phí tiếp đối tác', 3_000_000, 32, [duyet('admin', 'Khoản nhỏ, đồng ý.')], 'da-duyet'),
  ms('tp.mh', 'Đặt lô hàng thiết bị cho dự án mở rộng', 'van-chuyen', 58_000_000, '9900100003', [], 'cho-duyet'),
  tt('tp.mh', 'Thanh toán lô hàng thiết bị đợt 1', 'thiet-bi', 47_000_000, '9900100003', 'HD-0001301',
    [tuChoi('giamdoc', 'Chưa có biên bản nghiệm thu lô hàng.')], 'tu-choi'),
  ms('tp.mh', 'Ký hợp đồng khung dịch vụ vận chuyển năm 2027', 'van-chuyen', 66_000_000, '9900100005',
    [tuChoi('giamdoc', 'Hợp đồng khung cần Pháp chế rà soát trước.')], 'tu-choi'),
  tt('tp.mh', 'Thanh toán gói bản quyền phần mềm quản lý kho', 'phan-mem', 90_000_000, '9900100007', 'HD-0002077',
    [tuChoi('giamdoc', 'Vượt ngân sách còn lại của Phòng Mua hàng.')], 'tu-choi'),
  tu('tp.mh', 'Tạm ứng chi phí đoàn khảo sát nhà cung cấp', 44_000_000, 68,
    [boSung('giamdoc', 'Thiếu danh sách thành viên đoàn.')], 'cho-bo-sung'),
  ms('tp.mh', 'Mua thiết bị cho phòng họp trực tuyến', 'phan-mem', 51_000_000, '9900100003',
    [boSung('giamdoc', 'Bổ sung báo giá từ hai nhà cung cấp khác.')], 'cho-bo-sung'),

  // ---- ketoan: head of Kế toán, so the Board decides; small approved ones need admin ----
  ms('ketoan', 'Mua giấy in hóa đơn quý 4', 'van-phong-pham', 1_200_000, '9900100002', [duyet('admin', 'Duyệt thay kế toán trưởng, khoản nhỏ.')], 'da-duyet'),
  tu('ketoan', 'Tạm ứng phí nộp hồ sơ thuế', 1_000_000, 22, [duyet('admin', 'Đồng ý.')], 'da-duyet'),
  tt('ketoan', 'Thanh toán phí kiểm toán giữa năm', 'phan-mem', 36_000_000, '9900100007', 'HD-0002101', [], 'cho-duyet'),
  ms('ketoan', 'Mua phần mềm đối chiếu sổ phụ ngân hàng', 'phan-mem', 42_000_000, '9900100007',
    [tuChoi('giamdoc', 'Phần mềm kế toán hiện tại đã có chức năng này.')], 'tu-choi'),
  tt('ketoan', 'Thanh toán phí tư vấn thuế quý 3', 'phan-mem', 28_000_000, '9900100007', 'HD-0002115',
    [tuChoi('giamdoc', 'Chưa có báo cáo kết quả tư vấn đính kèm.')], 'tu-choi'),
  dk('ketoan', 'Tư vấn Thuế Minh Tâm (mẫu)', '9900100206', '1903 5555 0206', 'Ngân hàng mẫu A',
    [tuChoi('tp.mh', 'Danh sách nhà cung cấp đã có đơn vị tư vấn thuế.')], 'tu-choi'),
  tu('ketoan', 'Tạm ứng chi phí tham dự hội thảo kế toán', 25_000_000, 66,
    [boSung('giamdoc', 'Cần giấy mời của ban tổ chức.')], 'cho-bo-sung'),
  ms('ketoan', 'Nâng cấp máy chủ lưu trữ chứng từ', 'phan-mem', 33_000_000, '9900100003',
    [boSung('giamdoc', 'Bổ sung ý kiến của Quản trị hệ thống.')], 'cho-bo-sung'),

  // ---- qt.quytrinh: staffed in Kế toán, so ketoan (tp-ktoan) decides ----
  tu('qt.quytrinh', 'Tạm ứng chi phí in tài liệu quy trình', 1_500_000, 25, [duyet('ketoan', 'Đồng ý.')], 'da-duyet'),
  ms('qt.quytrinh', 'Mua sổ tay và bút cho buổi tập huấn quy trình', 'van-phong-pham', 2_400_000, '9900100002',
    [boSung('ketoan', 'Ghi rõ số người dự tập huấn.'), guiLai('qt.quytrinh', '24 người dự tập huấn ngày 02/12.'), duyet('ketoan', 'Đủ thông tin, duyệt.')], 'da-duyet'),
  tt('qt.quytrinh', 'Thanh toán in ấn tài liệu quy chế', 'van-phong-pham', 1_900_000, '9900100002', 'HD-0001340', [duyet('ketoan', 'Khớp hóa đơn.')], 'da-duyet'),
  ms('qt.quytrinh', 'Mua màn hình bổ sung cho bàn làm việc quy trình', 'van-phong-pham', 8_000_000, '9900100003', [], 'cho-duyet'),
  tu('qt.quytrinh', 'Tạm ứng chi phí khảo sát quy trình tại chi nhánh', 3_500_000, 43, [], 'cho-duyet'),
  tt('qt.quytrinh', 'Thanh toán phí bản quyền công cụ vẽ quy trình', 'phan-mem', 12_000_000, '9900100007', 'HD-0002133',
    [boSung('ketoan', 'Chưa có hợp đồng bản quyền đính kèm.'), ], 'cho-bo-sung'),
  ms('qt.quytrinh', 'Mua tài liệu chuẩn hóa quy trình nội bộ', 'van-phong-pham', 4_500_000, '9900100002',
    [boSung('ketoan', 'Cần danh mục tài liệu cụ thể.'), guiLai('qt.quytrinh', 'Danh mục 12 đầu tài liệu, đính kèm trong thuyết minh.')], 'cho-duyet'),
  ms('qt.quytrinh', 'Mua bộ bàn ghế cho phòng đào tạo', 'van-phong-pham', 15_000_000, '9900100003',
    [tuChoi('ketoan', 'Phòng đào tạo chưa nằm trong kế hoạch mua sắm năm nay.')], 'tu-choi'),
  tt('qt.quytrinh', 'Thanh toán chi phí tư vấn rà soát quy trình', 'phan-mem', 7_000_000, '9900100007', 'HD-0002150',
    [tuChoi('ketoan', 'Số hóa đơn không khớp với hợp đồng tư vấn.')], 'tu-choi'),
  tu('qt.quytrinh', 'Tạm ứng chi phí hội thảo chuyển đổi số', 6_000_000, 62,
    [boSung('ketoan', 'Đính kèm chương trình hội thảo.')], 'cho-bo-sung'),

  // ---- admin: no unit budget, so the Board decides; 2 per process ----
  ms('admin', 'Mua máy chủ lưu trữ cho hệ thống nội bộ', 'phan-mem', 28_000_000, '9900100003', [duyet('giamdoc', 'Đồng ý, cần cho hạ tầng nội bộ.')], 'da-duyet'),
  ms('admin', 'Gia hạn bản quyền công cụ giám sát hệ thống', 'phan-mem', 19_000_000, '9900100007', [], 'cho-duyet'),
  tu('admin', 'Tạm ứng chi phí tập huấn quản trị hệ thống', 7_500_000, 47,
    [tuChoi('giamdoc', 'Hoãn đến quý sau, đào tạo nội bộ trước.')], 'tu-choi'),
  tu('admin', 'Tạm ứng chi phí mua thiết bị mạng khẩn cấp', 11_000_000, 31,
    [boSung('giamdoc', 'Mô tả sự cố mạng cần thay thiết bị.')], 'cho-bo-sung'),
  tt('admin', 'Thanh toán phí thuê hạ tầng đám mây tháng 10', 'phan-mem', 14_000_000, '9900100007', 'HD-0002188', [duyet('giamdoc', 'Khớp hợp đồng.')], 'da-duyet'),
  tt('admin', 'Thanh toán phí hỗ trợ kỹ thuật ngoài giờ', 'phan-mem', 9_500_000, '9900100007', 'HD-0002190',
    [tuChoi('giamdoc', 'Hợp đồng đã bao gồm hỗ trợ ngoài giờ.')], 'tu-choi'),
  dk('admin', 'Hạ tầng Mạng Việt (mẫu)', '9900100207', '1903 5555 0207', 'Ngân hàng mẫu A', [duyet('tp.mh', 'Thông tin đầy đủ, duyệt.')], 'da-duyet'),
  dk('admin', 'Cáp quang Nam Á (mẫu)', '9900100208', '1903 5555 0208', 'Ngân hàng mẫu B',
    [tuChoi('tp.mh', 'Số tài khoản không khớp mã số thuế.')], 'tu-choi'),
]
