#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// The sample enterprise of the EKG demo (DEMO_ORG=doanh-nghiep): every row of its silos and twelve months of the old
// spending ledger. Everything is fictional; vendor names end in "(mẫu)", tax codes start with 99001 (no province uses 99).
// Deterministic, so the committed SQL and CSV are checked against it (app/test/doanh-nghiep-seed.test.ts) and the demo guard
// can compute the staged request's impact with no database.
// Usage: node app/data/doanh-nghiep/seed.mts   rewrites app/sql/demo/doanh-nghiep/002_du_lieu.sql, 003_ekg.sql, 004_quy_che.sql, 005_tro_ly.sql and so-chi-cu.csv here.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { splitClauses, candidatesOf } from '../../server/ekg/quy-che.ts'
import { processOf } from '../../server/ekg/sources.ts'
import type { ProcessDef, RegistryEntry } from '../../server/ekg/types.ts'

export const NOW = '2026-11-01'
export const ORG_NAME = 'CÔNG TY CỔ PHẦN PLACETFLOW (BẢN DEMO)'

export const UNITS = [
  { ma_dv: 'bgd', ten: 'Ban Giám đốc', nhom_truong: null },
  { ma_dv: 'mkt', ten: 'Phòng Marketing', nhom_truong: 'tp-mkt' },
  { ma_dv: 'kd', ten: 'Phòng Kinh doanh', nhom_truong: 'tp-kd' },
  { ma_dv: 'kho', ten: 'Kho vận', nhom_truong: 'tp-kho' },
  { ma_dv: 'ktoan', ten: 'Phòng Kế toán', nhom_truong: 'tp-ktoan' },
  { ma_dv: 'ns', ten: 'Phòng Nhân sự', nhom_truong: 'tp-ns' },
  { ma_dv: 'mh', ten: 'Phòng Mua hàng', nhom_truong: 'tp-mh' },
]

// Usernames of the realm are staff ids. tp.kho is under Mua hàng here but holds the Kho head role in Keycloak (planted).
export const STAFF = [
  { ma_cb: 'admin', ho_ten: 'Quản trị viên', don_vi: 'bgd', chuc_vu: 'Quản trị nền tảng' },
  { ma_cb: 'qt.hethong', ho_ten: 'Lý Minh Tuấn', don_vi: 'bgd', chuc_vu: 'Quản trị hệ thống' },
  { ma_cb: 'qt.quytrinh', ho_ten: 'Phan Văn Khoa', don_vi: 'ktoan', chuc_vu: 'Chuyên viên quy trình' },
  { ma_cb: 'giamdoc', ho_ten: 'Đỗ Minh Quân', don_vi: 'bgd', chuc_vu: 'Giám đốc' },
  { ma_cb: 'tp.mkt', ho_ten: 'Hoàng Thu Hà', don_vi: 'mkt', chuc_vu: 'Trưởng phòng' },
  { ma_cb: 'nv.mkt', ho_ten: 'Vũ Đức Long', don_vi: 'mkt', chuc_vu: 'Nhân viên' },
  { ma_cb: 'NV-MKT-02', ho_ten: 'Lê Văn Minh', don_vi: 'mkt', chuc_vu: 'Nhân viên' },
  { ma_cb: 'NV-KD-01', ho_ten: 'Trịnh Quốc Việt', don_vi: 'kd', chuc_vu: 'Nhân viên kinh doanh' },
  { ma_cb: 'NV-KD-02', ho_ten: 'Mai Anh Thư', don_vi: 'kd', chuc_vu: 'Nhân viên kinh doanh' },
  { ma_cb: 'NV-KD-03', ho_ten: 'Trần Thị Thu', don_vi: 'kd', chuc_vu: 'Nhân viên kinh doanh' },
  { ma_cb: 'nv.kho', ho_ten: 'Bùi Văn Tài', don_vi: 'kho', chuc_vu: 'Nhân viên kho' },
  { ma_cb: 'tp.kho', ho_ten: 'Ngô Thị Lan', don_vi: 'mh', chuc_vu: 'Trưởng phòng' },
  { ma_cb: 'ketoan', ho_ten: 'Đặng Thị Mai', don_vi: 'ktoan', chuc_vu: 'Kế toán trưởng' },
  { ma_cb: 'NV-NS-01', ho_ten: 'Cao Thị Hằng', don_vi: 'ns', chuc_vu: 'Chuyên viên nhân sự' },
  { ma_cb: 'NV-MH-01', ho_ten: 'Đinh Văn Phúc', don_vi: 'mh', chuc_vu: 'Nhân viên mua hàng' },
  { ma_cb: 'tp.mh', ho_ten: 'Lương Thị Hồng', don_vi: 'mh', chuc_vu: 'Trưởng phòng' },
  { ma_cb: 'nv.mh', ho_ten: 'Tạ Quang Huy', don_vi: 'mh', chuc_vu: 'Nhân viên mua hàng' },
  // Staff without an account (the realm and ACCOUNTS stay as they are); they fill the department lists and the old ledger.
  { ma_cb: 'NV-KD-04', ho_ten: 'Phạm Gia Hưng', don_vi: 'kd', chuc_vu: 'Nhân viên kinh doanh' },
  { ma_cb: 'NV-KD-05', ho_ten: 'Nguyễn Thanh Hương', don_vi: 'kd', chuc_vu: 'Nhân viên kinh doanh' },
  { ma_cb: 'NV-KD-06', ho_ten: 'Lâm Hoài Nam', don_vi: 'kd', chuc_vu: 'Chuyên viên chăm sóc khách hàng' },
  { ma_cb: 'NV-KHO-01', ho_ten: 'Võ Thành Đạt', don_vi: 'kho', chuc_vu: 'Thủ kho' },
  { ma_cb: 'NV-KHO-02', ho_ten: 'Châu Minh Khang', don_vi: 'kho', chuc_vu: 'Nhân viên kho' },
  { ma_cb: 'NV-KHO-03', ho_ten: 'Huỳnh Thị Ngọc', don_vi: 'kho', chuc_vu: 'Nhân viên điều phối vận chuyển' },
  { ma_cb: 'NV-MH-02', ho_ten: 'Dương Quốc Bảo', don_vi: 'mh', chuc_vu: 'Nhân viên mua hàng' },
  { ma_cb: 'NV-MH-03', ho_ten: 'Kiều Thị Yến', don_vi: 'mh', chuc_vu: 'Nhân viên mua hàng' },
  { ma_cb: 'NV-KT-01', ho_ten: 'Tống Thị Lệ', don_vi: 'ktoan', chuc_vu: 'Kế toán thanh toán' },
  { ma_cb: 'NV-KT-02', ho_ten: 'Hồ Văn Sơn', don_vi: 'ktoan', chuc_vu: 'Kế toán kho' },
  { ma_cb: 'NV-NS-02', ho_ten: 'Quách Mỹ Linh', don_vi: 'ns', chuc_vu: 'Chuyên viên tuyển dụng' },
  { ma_cb: 'NV-NS-03', ho_ten: 'Đào Văn Thịnh', don_vi: 'ns', chuc_vu: 'Chuyên viên lương và phúc lợi' },
  { ma_cb: 'NV-MKT-03', ho_ten: 'Tô Bích Ngân', don_vi: 'mkt', chuc_vu: 'Nhân viên nội dung' },
  { ma_cb: 'NV-MKT-04', ho_ten: 'La Đình Khôi', don_vi: 'mkt', chuc_vu: 'Nhân viên thiết kế' },
  { ma_cb: 'NV-MKT-05', ho_ten: 'Âu Thu Trang', don_vi: 'mkt', chuc_vu: 'Nhân viên truyền thông' },
]

export const ACCOUNTS = [
  { username: 'admin', roles: ['admin'] },
  { username: 'qt.hethong', roles: ['quan-tri-he-thong'] },
  { username: 'qt.quytrinh', roles: ['quan-tri-quy-trinh', 'nhan-vien', 'qt-tai-chinh'] },
  { username: 'giamdoc', roles: ['ban-giam-doc', 'nhan-vien'] },
  { username: 'tp.mkt', roles: ['nhan-vien', 'tp-mkt'] },
  { username: 'nv.mkt', roles: ['nhan-vien'] },
  { username: 'nv.kho', roles: ['nhan-vien'] },
  { username: 'tp.kho', roles: ['nhan-vien', 'tp-kho'] },
  { username: 'tp.mh', roles: ['nhan-vien', 'tp-mh'] },
  { username: 'nv.mh', roles: ['nhan-vien'] },
  // ketoan is also the head of Kế toán (tp-ktoan), so a conflict in Kế toán's data has someone to go to (spec 2, C10).
  { username: 'ketoan', roles: ['nhan-vien', 'ke-toan', 'tp-ktoan'] },
]

export const ROLES = [
  // Manages the enterprise processes (their `managers`), and holds no data grant.
  { ma: 'qt-tai-chinh', ten: 'Quản trị quy trình tài chính', phong_ban: 'Phòng Kế toán' },
  { ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'Phòng Kế toán' },
  { ma: 'tp-mkt', ten: 'Trưởng phòng Marketing', phong_ban: 'Phòng Marketing' },
  { ma: 'tp-kd', ten: 'Trưởng phòng Kinh doanh', phong_ban: 'Phòng Kinh doanh' },
  { ma: 'tp-kho', ten: 'Trưởng Kho vận', phong_ban: 'Kho vận' },
  { ma: 'tp-ktoan', ten: 'Kế toán trưởng', phong_ban: 'Phòng Kế toán' },
  { ma: 'tp-ns', ten: 'Trưởng phòng Nhân sự', phong_ban: 'Phòng Nhân sự' },
  { ma: 'tp-mh', ten: 'Trưởng phòng Mua hàng', phong_ban: 'Phòng Mua hàng' },
]

// Nhân sự's personal contact records. NV-KD-03's phone is the staged vendor's contact phone, written another way (planted).
export const CONTACTS = [
  { ma_cb: 'nv.mkt', sdt: '0912 000 101', email: 'long.vu@placetflow-demo.example', stk: '0711 0000 1001' },
  { ma_cb: 'tp.mkt', sdt: '0912 000 102', email: 'ha.hoang@placetflow-demo.example', stk: '0711 0000 1002' },
  { ma_cb: 'NV-KD-03', sdt: '0908 123 456', email: 'thu.tran@placetflow-demo.example', stk: '0711 0000 1003' },
  { ma_cb: 'nv.kho', sdt: '0912 000 104', email: 'tai.bui@placetflow-demo.example', stk: '0711 0000 1004' },
  { ma_cb: 'tp.kho', sdt: '0912 000 105', email: 'lan.ngo@placetflow-demo.example', stk: '0711 0000 1005' },
  { ma_cb: 'ketoan', sdt: '0912 000 106', email: 'mai.dang@placetflow-demo.example', stk: '0711 0000 1006' },
  { ma_cb: 'tp.mh', sdt: '0912 000 107', email: 'hong.luong@placetflow-demo.example', stk: '0711 0000 1007' },
  { ma_cb: 'nv.mh', sdt: '0912 000 108', email: 'huy.ta@placetflow-demo.example', stk: '0711 0000 1008' },
  { ma_cb: 'NV-KD-04', sdt: '0912 000 201', email: 'hung.pham@placetflow-demo.example', stk: '0711 0000 1009' },
  { ma_cb: 'NV-KD-05', sdt: '0912 000 202', email: 'huong.nguyen@placetflow-demo.example', stk: '0711 0000 1010' },
  { ma_cb: 'NV-KHO-01', sdt: '0912 000 203', email: 'dat.vo@placetflow-demo.example', stk: '0711 0000 1011' },
  { ma_cb: 'NV-KHO-02', sdt: '0912 000 204', email: 'khang.chau@placetflow-demo.example', stk: '0711 0000 1012' },
  { ma_cb: 'NV-MH-02', sdt: '0912 000 205', email: 'bao.duong@placetflow-demo.example', stk: '0711 0000 1013' },
  { ma_cb: 'NV-KT-01', sdt: '0912 000 206', email: 'le.tong@placetflow-demo.example', stk: '0711 0000 1014' },
  { ma_cb: 'NV-NS-02', sdt: '0912 000 207', email: 'linh.quach@placetflow-demo.example', stk: '0711 0000 1015' },
  { ma_cb: 'NV-MKT-03', sdt: '0912 000 208', email: 'ngan.to@placetflow-demo.example', stk: '0711 0000 1016' },
]

export const VENDORS = [
  { ma_ncc: 'NCC-01', mst: '9900100001', ten: 'Công ty TNHH Phần mềm Vân Khê (mẫu)', sdt: '+84 908 123 456', email: 'lienhe@vankhe.example', stk: '1903 5555 0001' },
  { ma_ncc: 'NCC-02', mst: '9900100002', ten: 'Công ty TNHH Văn phòng phẩm Bình Minh (mẫu)', sdt: '028 3900 0002', email: 'banhang@binhminh.example', stk: '1903 5555 0002' },
  { ma_ncc: 'NCC-03', mst: '9900100003', ten: 'Công ty CP Thiết bị An Phát (mẫu)', sdt: '028 3900 0003', email: 'kinhdoanh@anphat.example', stk: '1903 5555 0003' },
  { ma_ncc: 'NCC-04', mst: '9900100004', ten: 'Công ty TNHH Quảng cáo Ánh Dương (mẫu)', sdt: '028 3900 0004', email: 'hello@anhduong.example', stk: '1903 5555 0004' },
  { ma_ncc: 'NCC-05', mst: '9900100005', ten: 'Công ty TNHH Vận tải Hòa Bình (mẫu)', sdt: '028 3900 0005', email: 'dieuvan@hoabinh.example', stk: '1903 5555 0005' },
  { ma_ncc: 'NCC-06', mst: '9900100006', ten: 'Công ty CP Sự kiện Mặt Trời (mẫu)', sdt: '028 3900 0006', email: 'sukien@mattroi.example', stk: '1903 5555 0006' },
  { ma_ncc: 'NCC-07', mst: '9900100007', ten: 'Công ty TNHH Giải pháp Kế toán Lam Sơn (mẫu)', sdt: '028 3900 0007', email: 'hotro@lamson.example', stk: '1903 5555 0007' },
  { ma_ncc: 'NCC-08', mst: '9900100008', ten: 'Công ty TNHH Văn phòng phẩm Đại Phát (mẫu)', sdt: '028 3900 0008', email: 'lienhe@vpp-daiphat.example', stk: '1903 5555 0008' },
  { ma_ncc: 'NCC-09', mst: '9900100009', ten: 'Công ty CP In ấn Hoàng Long (mẫu)', sdt: '028 3900 0009', email: 'lienhe@inan-hoanglong.example', stk: '1903 5555 0009' },
  { ma_ncc: 'NCC-10', mst: '9900100010', ten: 'Công ty TNHH Giấy Tân Tiến (mẫu)', sdt: '028 3900 0010', email: 'lienhe@giay-tantien.example', stk: '1903 5555 0010' },
  { ma_ncc: 'NCC-11', mst: '9900100011', ten: 'Công ty TNHH Giao nhận Nhanh Việt (mẫu)', sdt: '028 3900 0011', email: 'lienhe@nhanhviet.example', stk: '1903 5555 0011' },
  { ma_ncc: 'NCC-12', mst: '9900100012', ten: 'Công ty TNHH Tổ chức Sự kiện Hợp Nhất (mẫu)', sdt: '028 3900 0012', email: 'lienhe@hopnhat.example', stk: '1903 5555 0012' },
  { ma_ncc: 'NCC-13', mst: '9900100013', ten: 'Công ty CP Du lịch Lữ hành Biển Xanh (mẫu)', sdt: '028 3900 0013', email: 'lienhe@bienxanh.example', stk: '1903 5555 0013' },
  { ma_ncc: 'NCC-14', mst: '9900100014', ten: 'Công ty TNHH Phần mềm Kế toán Thành Công (mẫu)', sdt: '028 3900 0014', email: 'lienhe@thanhcong.example', stk: '1903 5555 0014' },
  { ma_ncc: 'NCC-15', mst: '9900100015', ten: 'Công ty TNHH Dịch vụ Vệ sinh Sạch Xanh (mẫu)', sdt: '028 3900 0015', email: 'lienhe@sachxanh.example', stk: '1903 5555 0015' },
  { ma_ncc: 'NCC-16', mst: '9900100016', ten: 'Công ty CP Bao bì Đông Nam (mẫu)', sdt: '028 3900 0016', email: 'lienhe@bbdongnam.example', stk: '1903 5555 0016' },
  { ma_ncc: 'NCC-17', mst: '9900100017', ten: 'Công ty TNHH Thiết bị Văn phòng Hải Âu (mẫu)', sdt: '028 3900 0017', email: 'lienhe@haiau.example', stk: '1903 5555 0017' },
]

// Kế toán's payees: DT-001 is NCC-01 without a tax code, linked only by the bank account (planted); DT-004 has another bank account than Mua hàng's NCC-04 (planted conflict, spec 2).
export const PAYEES = [
  { ma_dt: 'DT-001', ten: 'CTY PM VAN KHE', mst: '', stk: '190355550001' },
  { ma_dt: 'DT-002', ten: 'VPP Bình Minh (mẫu)', mst: '9900100002', stk: '190355550002' },
  { ma_dt: 'DT-003', ten: 'An Phát (mẫu)', mst: '9900100003', stk: '190355550003' },
  { ma_dt: 'DT-004', ten: 'Quảng cáo Ánh Dương (mẫu)', mst: '9900100004', stk: '190355550040' },
  { ma_dt: 'DT-005', ten: 'Vận tải Hòa Bình (mẫu)', mst: '9900100005', stk: '190355550005' },
  { ma_dt: 'DT-006', ten: 'Đại Phát (mẫu)', mst: '9900100008', stk: '190355550008' },
  { ma_dt: 'DT-007', ten: 'In ấn Hoàng Long (mẫu)', mst: '9900100009', stk: '190355550009' },
  { ma_dt: 'DT-008', ten: 'Giao nhận Nhanh Việt (mẫu)', mst: '9900100011', stk: '190355550011' },
  { ma_dt: 'DT-009', ten: 'Sự kiện Hợp Nhất (mẫu)', mst: '9900100012', stk: '190355550012' },
  { ma_dt: 'DT-010', ten: 'Phần mềm Kế toán Thành Công (mẫu)', mst: '9900100014', stk: '190355550014' },
]

export const CATEGORIES = [
  { ma: 'phan-mem', ten: 'Phần mềm, bản quyền' },
  { ma: 'thiet-bi', ten: 'Thiết bị' },
  { ma: 'quang-cao', ten: 'Quảng cáo' },
  { ma: 'su-kien', ten: 'Sự kiện' },
  { ma: 'van-phong-pham', ten: 'Văn phòng phẩm' },
  { ma: 'van-chuyen', ten: 'Vận chuyển' },
  { ma: 'cong-tac-phi', ten: 'Công tác phí' },
]

// Kho records the vendor only as typed on the delivery note (TS-003: the staged vendor, no key at all).
export const ASSETS = [
  { ma_ts: 'TS-001', ten: 'Máy in màu A3', ncc_ghi_tay: 'An Phat', ngay_mua: '2026-06-02', het_bao_hanh: '2028-06-02' },
  { ma_ts: 'TS-002', ten: 'Kệ kho 5 tầng', ncc_ghi_tay: 'Thiet bi An Phat', ngay_mua: '2026-06-09', het_bao_hanh: '2027-06-09' },
  { ma_ts: 'TS-003', ten: 'Bản quyền phần mềm thiết kế (12 tháng)', ncc_ghi_tay: 'Phan mem Van Khe', ngay_mua: '2025-11-25', het_bao_hanh: '2026-11-25' },
  { ma_ts: 'TS-004', ten: 'Xe nâng tay 2,5 tấn', ncc_ghi_tay: 'Cua hang Minh Chau', ngay_mua: '2026-01-14', het_bao_hanh: '2027-01-14' },
  { ma_ts: 'TS-005', ten: 'Máy quét mã vạch cầm tay', ncc_ghi_tay: 'Dien may Thanh Xuan', ngay_mua: '2026-02-03', het_bao_hanh: '2026-11-18' },
  { ma_ts: 'TS-006', ten: 'Máy tính để bàn bộ phận kho', ncc_ghi_tay: 'Dien may Thanh Xuan', ngay_mua: '2025-12-20', het_bao_hanh: '2026-12-08' },
  { ma_ts: 'TS-007', ten: 'Cân điện tử 300 kg', ncc_ghi_tay: 'Cua hang Minh Chau', ngay_mua: '2026-03-11', het_bao_hanh: '2028-03-11' },
  { ma_ts: 'TS-008', ten: 'Máy đóng đai thùng', ncc_ghi_tay: 'Co so Tan Loc', ngay_mua: '2026-04-08', het_bao_hanh: '2027-04-08' },
  { ma_ts: 'TS-009', ten: 'Bộ lưu điện UPS 3 kVA', ncc_ghi_tay: 'Dien may Thanh Xuan', ngay_mua: '2025-12-30', het_bao_hanh: '2026-12-28' },
  { ma_ts: 'TS-010', ten: 'Xe đẩy hàng 4 bánh', ncc_ghi_tay: 'Cua hang Minh Chau', ngay_mua: '2026-05-19', het_bao_hanh: '2027-05-19' },
  { ma_ts: 'TS-011', ten: 'Máy hút bụi công nghiệp', ncc_ghi_tay: 'Cua hang Gia Huy', ngay_mua: '2025-11-10', het_bao_hanh: '2026-11-10' },
  { ma_ts: 'TS-012', ten: 'Kệ pallet tải nặng', ncc_ghi_tay: 'Co so Tan Loc', ngay_mua: '2026-07-21', het_bao_hanh: '2029-07-21' },
  { ma_ts: 'TS-013', ten: 'Máy in nhãn nhiệt', ncc_ghi_tay: 'Dien may Thanh Xuan', ngay_mua: '2026-08-05', het_bao_hanh: '2027-08-05' },
  { ma_ts: 'TS-014', ten: 'Camera giám sát kho', ncc_ghi_tay: 'Dien may Thanh Xuan', ngay_mua: '2026-09-02', het_bao_hanh: '2028-09-02' },
  { ma_ts: 'TS-015', ten: 'Máy photocopy đa năng', ncc_ghi_tay: 'Tap hoa Hong Phuc', ngay_mua: '2026-09-28', het_bao_hanh: '2027-09-28' },
]

// cskh has a budget but no unit in Nhân sự (planted).
export const BUDGETS = [
  ...([['mkt', 600, 50], ['kd', 800, 60], ['kho', 400, 30], ['ktoan', 150, 20], ['ns', 200, 20], ['mh', 300, 40], ['cskh', 100, 20]] as Array<[string, number, number]>)
    .map(([don_vi, limit, head]) => ({ don_vi, nam: 2026, han_muc: limit * 1e6, nguong_truong_phong: head * 1e6 })),
  ...([['mkt', 650, 50], ['kd', 840, 60], ['kho', 420, 30], ['ktoan', 160, 20], ['ns', 210, 20], ['mh', 315, 40]] as Array<[string, number, number]>)
    .map(([don_vi, limit, head]) => ({ don_vi, nam: 2027, han_muc: limit * 1e6, nguong_truong_phong: head * 1e6 })),
]

// The request a Marketing employee sends during the demo; the head of Marketing reviews it.
export const STAGED = { title: 'Mua bản quyền phần mềm thiết kế', amount: 45_000_000, unit: 'mkt', submitter: 'nv.mkt', reviewer: 'tp.mkt',
  process: 'mua-sam', category: 'phan-mem', vendorTaxCode: '9900100001' }

// The department views the knowledge graph links (api.ekg_nguon, 003_ekg.sql): which entity a row is and what its columns
// mean. Kho's assets are left out: registering them, with the AI's proposal and the head of Kho's approval, is the demo (KHO_REGISTRATION).
export type SeedEkgSource = RegistryEntry & {
  khai_niem: Record<string, string>
  don_vi: string
  ca_nhan: boolean
  goc: string[]
}

export const EKG_SOURCES: SeedEkgSource[] = [
  { view: 'kt_doi_tuong', khoa: 'ma_dt', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name', stk: 'Vendor.bankAccount' },
    nhan: 'Đối tượng thanh toán', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan', ca_nhan: false, goc: [] },
  { view: 'kt_loai_chi', khoa: 'ma', thuc_the: 'Category', khai_niem: { ma: 'Category.code', ten: 'Category.name' },
    nhan: 'Loại chi', phong_ban: 'Phòng Kế toán', don_vi: 'ktoan', ca_nhan: false, goc: [] },
  { view: 'mh_ncc', khoa: 'ma_ncc', thuc_the: 'Vendor', khai_niem: { mst: 'Vendor.taxCode', ten: 'Vendor.name', sdt: 'Vendor.phone', email: 'Vendor.email', stk: 'Vendor.bankAccount' },
    nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', don_vi: 'mh', ca_nhan: false, goc: ['Vendor.taxCode', 'Vendor.bankAccount'] },
  { view: 'ns_lien_he', khoa: 'ma_cb', thuc_the: 'Person', khai_niem: { ma_cb: 'Person.id', sdt: 'Person.phone', email: 'Person.email', stk: 'Person.bankAccount' },
    nhan: 'Liên hệ cá nhân', phong_ban: 'Phòng Nhân sự', don_vi: 'ns', ca_nhan: true, goc: [] },
]

// What the demo registers for Kho vận (spec 2, C10): the mapping the AI and the column-name rules both propose.
export const KHO_REGISTRATION: SeedEkgSource = { view: 'kho_tai_san', khoa: 'ma_ts', thuc_the: 'Asset',
  khai_niem: { ten: 'Asset.name', ncc_ghi_tay: 'Asset.vendorName', ngay_mua: 'Asset.purchasedAt', het_bao_hanh: 'Asset.expiresAt' },
  nhan: 'Tài sản', phong_ban: 'Kho vận', don_vi: 'kho', ca_nhan: false, goc: [] }

// The department views in api.nguon_du_lieu, the organization's catalog of department data: a registration picks from it,
// and the process designer may read them as lookup sources. Labels follow the departments' own words.
const col = (nhan: string, thu_tu: number) => ({ nhan, kieu: 'text', thu_tu })
export const CATALOG = [
  { view: 'mh_ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot: { ma_ncc: col('Mã nhà cung cấp', 1), mst: col('Mã số thuế', 2),
    ten: col('Tên nhà cung cấp', 3), sdt: col('Số điện thoại', 4), email: col('Email', 5), stk: col('Số tài khoản', 6) } },
  // The same list keyed by tax code, which Mua sắm looks a request's vendor up in.
  { view: 'mh_ncc_mst', nhan: 'Nhà cung cấp theo mã số thuế', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot: { mst: col('Mã số thuế', 1),
    ma_ncc: col('Mã nhà cung cấp', 2), ten: col('Tên nhà cung cấp', 3) } },
  { view: 'kt_doi_tuong', nhan: 'Đối tượng thanh toán', phong_ban: 'Phòng Kế toán', ca_nhan: false, cot: { ma_dt: col('Mã đối tượng', 1),
    ten: col('Tên đối tượng', 2), mst: col('Mã số thuế', 3), stk: col('Số tài khoản', 4) } },
  { view: 'kt_loai_chi', nhan: 'Loại chi', phong_ban: 'Phòng Kế toán', ca_nhan: false, cot: { ma: col('Mã loại chi', 1), ten: col('Tên loại chi', 2) } },
  { view: 'ns_lien_he', nhan: 'Liên hệ cá nhân', phong_ban: 'Phòng Nhân sự', ca_nhan: true, cot: { ma_cb: col('Mã nhân viên', 1),
    sdt: col('Số điện thoại', 2), email: col('Email', 3), stk: col('Số tài khoản', 4) } },
  { view: 'kho_tai_san', nhan: 'Tài sản', phong_ban: 'Kho vận', ca_nhan: false, cot: { ma_ts: col('Mã tài sản', 1), ten: col('Tên tài sản', 2),
    ncc_ghi_tay: col('Nhà cung cấp (ghi tay)', 3), ngay_mua: col('Ngày mua', 4), het_bao_hanh: col('Hết bảo hành', 5) } },
]

export type HistoryEntry = {
  ngay: string
  don_vi: string
  nguoi_gui: string
  quy_trinh: string
  loai_chi: string
  nha_cung_cap: string
  so_tien: number
  ket_qua: string
  ly_do: string
  nguoi_duyet: string
}

export type HistoryRow = HistoryEntry & { ma: string }

const row = (ngay: string, don_vi: string, nguoi_gui: string, loai_chi: string, nha_cung_cap: string, so_tien: number, ket_qua = 'duyet', ly_do = '', nguoi_duyet = REVIEWER[don_vi], quy_trinh = 'mua-sam'): HistoryEntry =>
  ({ ngay, don_vi, nguoi_gui, quy_trinh, loai_chi, nha_cung_cap, so_tien, ket_qua, ly_do, nguoi_duyet })
const REVIEWER: Record<string, string> = { mkt: 'tp.mkt', kd: 'giamdoc', kho: 'tp.kho', ktoan: 'giamdoc', ns: 'giamdoc', mh: 'giamdoc' }

const PLANTED = [
  // Yearly design-software renewals with one vendor, each about 20% higher 9-10 months later (knock-on: recurring cost).
  row('2025-11-25', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 40_000_000),
  row('2025-12-15', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 12_000_000),
  row('2026-01-12', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 8_000_000),
  row('2026-09-14', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 48_000_000),
  row('2026-10-03', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 14_400_000),
  // More than 14 days before NOW: closer, it would read as a split purchase together with the staged request.
  row('2026-10-12', 'mkt', 'nv.mkt', 'phan-mem', '9900100001', 9_600_000),
  // One purchase split under Kho's 30M head threshold: three 18M orders to one vendor within a week.
  row('2026-06-02', 'kho', 'nv.kho', 'thiet-bi', '9900100003', 18_000_000),
  row('2026-06-05', 'kho', 'nv.kho', 'thiet-bi', '9900100003', 18_000_000),
  row('2026-06-09', 'kho', 'nv.kho', 'thiet-bi', '9900100003', 18_000_000),
]

// The lessons demo (EKG spec 5): ten mua-sam thiet-bi requests sent back above 21M, in three paraphrases of one reason, so a
// rule "thiet-bi from 21M" can be proposed. Mua hàng only: the other units with a thiet-bi vendor are Kho (staged demo) and none else.
// Appended after the coded history with no random draws, so no existing row or code changes.
const QUOTE = ['Thiết bị từ 20 triệu cần báo giá của hai nhà cung cấp', 'Thiết bị trên 20 triệu cần có báo giá của hai nhà cung cấp', 'Thiết bị từ 20 triệu cần hai nhà cung cấp báo giá']
const LESSON = ([
  ['2025-12-09', 'NV-MH-01', 24_000_000, 'tu-choi', 0], ['2026-01-20', 'tp.kho', 33_500_000, 'bo-sung', 1], ['2026-02-17', 'NV-MH-01', 21_000_000, 'tu-choi', 2],
  ['2026-03-24', 'NV-MH-01', 42_000_000, 'tu-choi', 0], ['2026-04-14', 'tp.kho', 27_000_000, 'bo-sung', 2], ['2026-05-26', 'NV-MH-01', 38_500_000, 'tu-choi', 1],
  ['2026-07-07', 'tp.kho', 45_000_000, 'tu-choi', 0], ['2026-08-11', 'NV-MH-01', 29_000_000, 'bo-sung', 1], ['2026-09-22', 'tp.kho', 36_000_000, 'tu-choi', 2],
  ['2026-10-20', 'NV-MH-01', 22_500_000, 'tu-choi', 1],
] as Array<[string, string, number, string, number]>).map(([ngay, who, amount, result, reason]) => row(ngay, 'mh', who, 'thiet-bi', '9900100003', amount, result, QUOTE[reason]))

// The assistant demo (AI làm giúp, K3+K4): Marketing bought laptops three times at the end of 2025, so "Mua 5 laptop khoảng 80 triệu"
// has prices to be compared with. 2025 only (Marketing's 2026 budget story stays as it is); above its 50M threshold, so the
// director approved them. Appended after the lessons with no random draws, so no existing row or code changes.
const LAPTOP = ([['2025-11-06', 66_000_000], ['2025-11-20', 70_000_000], ['2025-12-16', 72_000_000]] as Array<[string, number]>)
  .map(([ngay, amount]) => row(ngay, 'mkt', 'tp.mkt', 'thiet-bi', '9900100003', amount, 'duyet', '', 'giamdoc'))

// Marketing's approved spending per month of 2026 (millions), faster each month: 510 of its 600 by the end of October.
const MKT_2026: Record<string, number> = { '01': 25, '02': 28, '03': 31, '04': 35, '05': 40, '06': 45, '07': 52, '08': 60, '09': 86, '10': 108 }
const POOL: Record<string, { people: string[]; cats: Array<[string, string]> }> = {
  mkt: { people: ['nv.mkt', 'NV-MKT-02'], cats: [['quang-cao', '9900100004'], ['su-kien', '9900100006'], ['van-phong-pham', '9900100002']] },
  kd: { people: ['NV-KD-01', 'NV-KD-02', 'NV-KD-03'], cats: [['cong-tac-phi', ''], ['su-kien', '9900100006'], ['van-phong-pham', '9900100002']] },
  kho: { people: ['nv.kho'], cats: [['thiet-bi', '9900100003'], ['van-chuyen', '9900100005']] },
  ktoan: { people: ['ketoan'], cats: [['van-phong-pham', '9900100002'], ['phan-mem', '9900100007']] },
  ns: { people: ['NV-NS-01'], cats: [['su-kien', '9900100006'], ['van-phong-pham', '9900100002'], ['cong-tac-phi', '']] },
  mh: { people: ['NV-MH-01', 'tp.kho'], cats: [['thiet-bi', '9900100003'], ['van-phong-pham', '9900100002'], ['van-chuyen', '9900100005']] },
}
const REJECT = ['Thiếu báo giá', 'Thiếu báo giá', 'Thiếu báo giá', 'Vượt định mức của hạng mục', 'Nội dung chưa rõ']
const RETURN = ['Bổ sung hợp đồng', 'Bổ sung hóa đơn']
const MONTHS = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10']

// mulberry32: a small seeded generator, so the history is the same on every machine.
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Fuller sample ledger (appended after SC-0583, so no earlier row or code changes): 60 approved rows in Nov-Dec 2025, a few
// small approved ones in autumn 2026 (the e2e scripts keep their routing headroom; none for Marketing, whose story is planted),
// and rejections and returns across 2026. Own seeded generator, so the draws of history() stay as they were.
const MORE: Record<string, { people: string[]; cats: Array<[string, string]> }> = {
  kd: { people: ['NV-KD-01', 'NV-KD-02', 'NV-KD-04', 'NV-KD-05', 'NV-KD-06'], cats: [['cong-tac-phi', ''], ['su-kien', '9900100006'], ['su-kien', '9900100012'], ['van-phong-pham', '9900100008'], ['van-phong-pham', '9900100010']] },
  kho: { people: ['nv.kho', 'NV-KHO-01', 'NV-KHO-02', 'NV-KHO-03'], cats: [['van-chuyen', '9900100005'], ['van-chuyen', '9900100011'], ['van-phong-pham', '9900100002'], ['van-phong-pham', '9900100016']] },
  ktoan: { people: ['ketoan', 'NV-KT-01', 'NV-KT-02'], cats: [['van-phong-pham', '9900100002'], ['van-phong-pham', '9900100009'], ['phan-mem', '9900100007'], ['phan-mem', '9900100014']] },
  ns: { people: ['NV-NS-01', 'NV-NS-02', 'NV-NS-03'], cats: [['su-kien', '9900100012'], ['van-phong-pham', '9900100008'], ['cong-tac-phi', ''], ['cong-tac-phi', '']] },
  mh: { people: ['NV-MH-01', 'NV-MH-02', 'NV-MH-03'], cats: [['van-phong-pham', '9900100002'], ['van-phong-pham', '9900100010'], ['van-chuyen', '9900100011'], ['van-chuyen', '9900100005']] },
}
// Approved 2026 rows, in millions: per unit well under 30% of what its 2026 budget has left.
const MORE_2026: Record<string, number[]> = { kd: [8, 10], kho: [2, 2.5], ktoan: [1.5, 1.5], ns: [2.5, 2.5], mh: [4, 5] }
function fuller(): HistoryEntry[] {
  const r = random(4)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)]
  const date = (from: number, count: number): string => { const m = from + Math.floor(r() * count); return `${2025 + Math.floor((m - 1) / 12)}-${String((m - 1) % 12 + 1).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}` }
  const out: HistoryEntry[] = []
  const add = (unit: string, ngay: string, amount: number, result = 'duyet', reason = ''): void => { const [cat, vendor] = pick(MORE[unit].cats); out.push(row(ngay, unit, pick(MORE[unit].people), cat, vendor, amount, result, reason)) }
  for (const unit of Object.keys(MORE)) {
    for (let i = 0; i < 12; i++) add(unit, date(11, 2), Math.round((0.5 + r() * 7.5) * 10) * 100_000)
    MORE_2026[unit].forEach((m, i) => add(unit, `2026-${i ? '10' : '09'}-${String(3 + Math.floor(r() * 20)).padStart(2, '0')}`, m * 1e6))
    const head = BUDGETS.find((b) => b.don_vi === unit && b.nam === 2026)!.nguong_truong_phong / 1e6
    for (let i = 0; i < 6; i++) add(unit, date(13, 10), Math.round((2 + r() * (head * 0.9 - 2)) * 10) * 100_000, 'tu-choi', pick(REJECT))
    for (let i = 0; i < 4; i++) add(unit, date(13, 10), Math.round((2 + r() * (head * 0.9 - 2)) * 10) * 100_000, 'bo-sung', pick(RETURN))
  }
  return out.sort((a, b) => a.ngay.localeCompare(b.ngay) || a.don_vi.localeCompare(b.don_vi) || a.so_tien - b.so_tien)
}

export function history(seed = 2026): HistoryRow[] {
  const r = random(seed)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(r() * list.length)]
  const day = (month: string): string => `${month}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`
  const million = (lo: number, hi: number): number => Math.round((lo + r() * (hi - lo)) * 10) * 100_000
  const out = [...PLANTED]
  for (const month of MONTHS) {
    for (const [unit, pool] of Object.entries(POOL)) {
      const budget = BUDGETS.find((b) => b.don_vi === unit && b.nam === 2026)!
      const head = budget.nguong_truong_phong / 1e6
      const limit = budget.han_muc / 1e6
      // Approved rows: Marketing fills its planned total for 2026; the others spend about 60% of their budget in small amounts.
      if (unit === 'mkt' && month >= '2026-01') {
        let left = MKT_2026[month.slice(5)] * 1e6 - PLANTED.filter((p) => p.don_vi === 'mkt' && p.ngay.startsWith(month)).reduce((s, p) => s + p.so_tien, 0)
        while (left > 0) {
          let amount = Math.min(left, million(3, head * 0.8))
          if (left - amount < 2_000_000) amount = left
          const [cat, vendor] = pick(pool.cats)
          out.push(row(day(month), unit, pick(pool.people), cat, vendor, amount))
          left -= amount
        }
      } else {
        for (let i = 6 + Math.floor(r() * 4); i > 0; i--) {
          const [cat, vendor] = pick(pool.cats)
          out.push(row(day(month), unit, pick(pool.people), cat, vendor, million(0.5, limit * 0.015)))
        }
      }
      // A rejection most months, a request sent back now and then.
      if (r() < 0.8) { const [cat, vendor] = pick(pool.cats); out.push(row(day(month), unit, pick(pool.people), cat, vendor, million(2, head * 0.9), 'tu-choi', pick(REJECT))) }
      if (r() < 0.35) { const [cat, vendor] = pick(pool.cats); out.push(row(day(month), unit, pick(pool.people), cat, vendor, million(2, head * 0.9), 'bo-sung', pick(RETURN))) }
    }
  }
  // Keep the split purchase the only Kho order to that vendor in early June, whatever the random part drew.
  for (let i = out.length - 1; i >= 0; i--) if (!PLANTED.includes(out[i]) && out[i].don_vi === 'kho' && out[i].nha_cung_cap === '9900100003' && out[i].ngay >= '2026-06-01' && out[i].ngay <= '2026-06-14') out.splice(i, 1)
  out.sort((a, b) => a.ngay.localeCompare(b.ngay) || a.don_vi.localeCompare(b.don_vi) || a.so_tien - b.so_tien)
  return [...out, ...LESSON, ...LAPTOP, ...fuller()].map((x, i) => ({ ma: `SC-${String(i + 1).padStart(4, '0')}`, ...x }))
}

type SqlValue = string | number | boolean | null | { raw: string }
const sql = (v: SqlValue): string => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : (v as { raw?: string })?.raw ?? `'${String(v).replace(/'/g, "''")}'`)
// The licence Kho is about to renew: its dates follow the day the demo is installed, at their distance from NOW, so it
// is still "expiring soon" on any install (on NOW itself they are the dates of ASSETS).
const RENEWAL = 'TS-003'
const fromInstall = (date: string): { raw: string } => {
  const days = Math.round((Date.parse(date) - Date.parse(NOW)) / 86_400_000)
  return { raw: `current_date ${days < 0 ? '-' : '+'} ${Math.abs(days)}` }
}
const insert = (table: string, rows: Array<Record<string, SqlValue>>, conflict = 'DO NOTHING'): string => rows.length
  ? `INSERT INTO ${table} (${Object.keys(rows[0]).join(', ')}) VALUES\n${rows.map((x) => `  (${Object.values(x).map(sql).join(', ')})`).join(',\n')}\nON CONFLICT ${conflict};\n`
  : ''
const HISTORY_COLUMNS = ['ma', 'ngay', 'don_vi', 'nguoi_gui', 'quy_trinh', 'loai_chi', 'nha_cung_cap', 'so_tien', 'ket_qua', 'ly_do', 'nguoi_duyet'] as const

export function seedSql() {
  return [
    // REUSE-IgnoreStart
    '-- SPDX-License-Identifier: Apache-2.0',
    // REUSE-IgnoreEnd
    '-- Generated by app/data/doanh-nghiep/seed.mts: do not edit, run `node app/data/doanh-nghiep/seed.mts`. Rows of the sample',
    '-- enterprise (DEMO_ORG=doanh-nghiep). Re-run safe: existing rows are kept, role labels follow the rule of demo/002.',
    '',
    insert('nhan_su.don_vi', UNITS),
    insert('nhan_su.can_bo', STAFF.map((s) => ({ ma_cb: s.ma_cb, ho_ten: s.ho_ten, don_vi: s.don_vi, chuc_vu: s.chuc_vu }))),
    insert('nhan_su.lien_he', CONTACTS),
    insert('mua_hang.ncc', VENDORS),
    insert('ke_toan.doi_tuong', PAYEES),
    insert('ke_toan.loai_chi', CATEGORIES),
    insert('kho.tai_san', ASSETS.map((a) => (a.ma_ts === RENEWAL ? { ...a, ngay_mua: fromInstall(a.ngay_mua), het_bao_hanh: fromInstall(a.het_bao_hanh) } : a))),
    insert('tai_chinh.dinh_muc', BUDGETS),
    insert('tai_chinh.so_chi_cu', history().map((h) => Object.fromEntries(HISTORY_COLUMNS.map((c) => [c, h[c]])))),
    insert('api.vai_tro', ROLES.map((x) => ({ ...x, ten_mau: x.ten, phong_ban_mau: x.phong_ban })),
      "(ma) DO UPDATE SET\n  ten = CASE WHEN api.vai_tro.ten = api.vai_tro.ten_mau THEN excluded.ten ELSE api.vai_tro.ten END,\n  phong_ban = CASE WHEN api.vai_tro.phong_ban = api.vai_tro.phong_ban_mau THEN excluded.phong_ban ELSE api.vai_tro.phong_ban END,\n  ten_mau = excluded.ten_mau, phong_ban_mau = excluded.phong_ban_mau"),
    "NOTIFY pgrst, 'reload schema';",
    '',
  ].join('\n')
}

// Base 009_ekg.sql creates api.ekg_nguon; this registers the sample enterprise's views in it.
export function ekgSql() {
  return [
    // REUSE-IgnoreStart
    '-- SPDX-License-Identifier: Apache-2.0',
    // REUSE-IgnoreEnd
    '-- Generated by app/data/doanh-nghiep/seed.mts: do not edit, run `node app/data/doanh-nghiep/seed.mts`. The department views',
    '-- in the catalog (CATALOG), and the ones the knowledge graph links (EKG_SOURCES): which entity a row is, what its columns',
    '-- mean, which values it is the master for. Re-run safe; a label someone changed in the catalog is kept.',
    '',
    insert('api.nguon_du_lieu', CATALOG.map((c) => ({ view: c.view, nhan: c.nhan, phong_ban: c.phong_ban, cot: JSON.stringify(c.cot),
      nhan_mau: c.nhan, phong_ban_mau: c.phong_ban, ca_nhan: c.ca_nhan })),
      '(view) DO UPDATE SET\n  nhan = CASE WHEN api.nguon_du_lieu.nhan = api.nguon_du_lieu.nhan_mau THEN excluded.nhan ELSE api.nguon_du_lieu.nhan END,\n'
      + '  phong_ban = CASE WHEN api.nguon_du_lieu.phong_ban = api.nguon_du_lieu.phong_ban_mau THEN excluded.phong_ban ELSE api.nguon_du_lieu.phong_ban END,\n'
      + '  cot = excluded.cot, nhan_mau = excluded.nhan_mau, phong_ban_mau = excluded.phong_ban_mau, ca_nhan = excluded.ca_nhan'),
    insert('api.ekg_nguon', EKG_SOURCES.map((s) => ({ ...s, khai_niem: JSON.stringify(s.khai_niem), goc: `{${s.goc.join(',')}}` })),
      // Never over a mapping an administrator re-registered or a head approved, nor a master changed since.
      '(view) DO NOTHING'),
    "NOTIFY pgrst, 'reload schema';",
    '',
  ].join('\n')
}

// The sample regulation (spec 4, C6): v1 of the text file, with the confirmed links the demo starts from. Điều 1 (phạm vi) and
// Điều 5 (hồ sơ chứng từ) stay unenforced. Link hashes come from the bundled processes, so they start as "ok".
export const QUY_CHE = { ma: 'quy-che-chi-tieu', ten: 'Quy chế chi tiêu nội bộ', nguoi: 'qt.quytrinh', file: 'quy-che-chi-tieu.txt' }
const CD = (key: 'mua-sam' | 'tam-ung' | 'thanh-toan'): string => `${{ 'mua-sam': 'muaSam', 'tam-ung': 'tamUng', 'thanh-toan': 'thanhToan' }[key]}_capDuyet`
export const QUY_CHE_LINKS = [
  ['Điều 2', 'mua-sam', `luat:mua-sam:${CD('mua-sam')}#r2`], ['Điều 2', 'mua-sam', `luat:mua-sam:${CD('mua-sam')}#r3`],
  ['Điều 3', 'mua-sam', `luat:mua-sam:${CD('mua-sam')}#r4`],
  ['Điều 4', 'mua-sam', `luat:mua-sam:${CD('mua-sam')}#r4`], ['Điều 4', 'mua-sam', 'buoc:mua-sam:tpReview'],
  ['Điều 4', 'tam-ung', `luat:tam-ung:${CD('tam-ung')}#r4`], ['Điều 4', 'thanh-toan', `luat:thanh-toan:${CD('thanh-toan')}#r4`],
  ['Điều 6', 'tam-ung', 'buoc:tam-ung:tpReview'],
]
const bundled = (name: string): string => readFileSync(new URL(`../../processes/doanh-nghiep/${name}`, import.meta.url), 'utf8')
export const quyCheText = (file = QUY_CHE.file): string => readFileSync(new URL(file, import.meta.url), 'utf8')

export function quyCheSql(): string {
  const dieu = splitClauses(quyCheText())
  const candidates = new Map(candidatesOf(['mua-sam', 'tam-ung', 'thanh-toan'].map((key) => {
    const xml = bundled(`${key}.bpmn20.xml`)
    const { steps } = processOf({ key, name: /<process [^>]*\bname="([^"]*)"/.exec(xml)![1] } as ProcessDef, xml)
    return { key, name: /<process [^>]*\bname="([^"]*)"/.exec(xml)![1], steps, dmns: ['cap-duyet', 'dieu-kien'].map((d) => ({ xml: bundled(`${key}.${d}.dmn`) })) }
  })).map((c) => [c.id, c]))
  const links = QUY_CHE_LINKS.map(([ref, quy_trinh, id]) => {
    const c = candidates.get(id)
    if (!c) throw new Error(`quy che seed: no candidate ${id}`)
    return { ma: QUY_CHE.ma, ref, loai: c.loai, quy_trinh, dich: c.dich, trang_thai: 'dong-y', nguon: 'nguoi', bam_dieu: dieu.find((d) => d.ref === ref)!.bam, bam_dich: c.bam, nguoi: QUY_CHE.nguoi }
  })
  return [
    // REUSE-IgnoreStart
    '-- SPDX-License-Identifier: Apache-2.0',
    // REUSE-IgnoreEnd
    '-- Generated by app/data/doanh-nghiep/seed.mts: do not edit, run `node app/data/doanh-nghiep/seed.mts`. The sample regulation',
    '-- (v1) with its confirmed links. Written once: when the regulation exists (a v2 registered, a link changed) a restart leaves it.',
    '',
    'DO $seed$ BEGIN',
    `  IF NOT EXISTS (SELECT 1 FROM api.quy_che WHERE ma = ${sql(QUY_CHE.ma)}) THEN`,
    `    PERFORM api.quy_che_luu(${sql(JSON.stringify({ ma: QUY_CHE.ma, ten: QUY_CHE.ten, nguoi: QUY_CHE.nguoi, dieu }))}::jsonb);`,
    ...links.map((l) => `    PERFORM api.quy_che_lien_ket_luu(${sql(JSON.stringify(l))}::jsonb);`),
    '  END IF;',
    'END $seed$;',
    '',
  ].join('\n')
}

// The assistant's log (api.tro_ly_nhat_ky, app/sql/024_tro_ly.sql): a few questions per account in October 2026, so the log page
// and the unit heads' view are not empty. [account, day, channel, question, answer, how, result, sources, ms].
const ASSISTANT_LOG: Array<[string, string, string, string, string, string, string, number, number]> = [
  ['giamdoc', '05', 'web', 'Phòng nào đang chi nhanh nhất năm nay?', 'Phòng Marketing đã chi 510 triệu trên hạn mức 600 triệu (85%), tăng đều từ tháng 1.', 'ai', 'tra-loi', 4, 2100],
  ['giamdoc', '12', 'web', 'Còn bao nhiêu phiếu đang chờ tôi duyệt?', 'Hiện bạn có các phiếu chờ duyệt ở cấp Ban Giám đốc; mở mục Việc cần làm để xem từng phiếu.', 'luat', 'tra-loi', 1, 340],
  ['giamdoc', '19', 'web', 'So sánh chi phí văn phòng phẩm của Kinh doanh và Mua hàng năm nay', 'Cả hai phòng chi văn phòng phẩm ở mức nhỏ so với hạn mức; Kinh doanh nhiều hơn nhờ các đợt sự kiện.', 'ai', 'tra-loi', 6, 2650],
  ['giamdoc', '27', 'web', 'Nhà cung cấp nào bị từ chối nhiều lần vì thiếu báo giá?', 'Các phiếu bị từ chối vì thiếu báo giá rải đều ở nhiều phòng, không tập trung vào một nhà cung cấp.', 'ai', 'khong-du', 2, 1900],
  ['tp.mkt', '03', 'web', 'Phòng Marketing còn bao nhiêu hạn mức năm nay?', 'Hạn mức 2026 của Marketing là 600 triệu, đã dùng 510 triệu, còn 90 triệu.', 'luat', 'tra-loi', 2, 410],
  ['tp.mkt', '10', 'web', 'Mua phần mềm thiết kế 45 triệu có cần giám đốc duyệt không?', 'Từ 50 triệu trở lên mới lên giám đốc; 45 triệu do trưởng phòng duyệt, nhưng hạn mức còn lại rất ít.', 'luat', 'tra-loi', 3, 520],
  ['tp.mkt', '21', 'rieng', 'Liệt kê các khoản chi phần mềm của phòng tôi từ cuối năm ngoái', 'Có 6 khoản chi phần mềm với một nhà cung cấp, các lần gia hạn sau cao hơn khoảng 20%.', 'ai', 'tra-loi', 6, 2380],
  ['nv.mkt', '07', 'web', 'Phiếu mua băng rôn của tôi đang ở bước nào?', 'Phiếu đang chờ trưởng phòng Marketing duyệt.', 'luat', 'tra-loi', 1, 300],
  ['nv.mkt', '16', 'web', 'Tôi cần nộp những giấy tờ gì để thanh toán tiền in ấn?', 'Quy chế chi tiêu yêu cầu hóa đơn và hợp đồng hoặc báo giá được duyệt đi kèm phiếu thanh toán.', 'ai', 'tra-loi', 2, 1750],
  ['nv.mkt', '24', 'web', 'Nhà cung cấp quảng cáo nào chúng ta đã làm việc?', 'Marketing đã dùng Công ty TNHH Quảng cáo Ánh Dương (mẫu) cho các đợt quảng cáo.', 'dung-san', 'tra-loi', 1, 220],
  ['nv.kho', '04', 'web', 'Mua băng keo đóng gói thì chọn loại chi nào?', 'Chọn loại chi Văn phòng phẩm; nhà cung cấp quen là Bình Minh.', 'luat', 'tra-loi', 1, 280],
  ['nv.kho', '14', 'web', 'Kho đã chi vận chuyển bao nhiêu trong năm nay?', 'Kho vận đã chi vận chuyển bằng các khoản nhỏ rải đều qua các tháng, chủ yếu với Vận tải Hòa Bình.', 'ai', 'tra-loi', 5, 2240],
  ['nv.kho', '23', 'rieng', 'Tôi muốn xem lương của đồng nghiệp trong kho', 'Thông tin này thuộc bộ phận Nhân sự và bạn không có quyền xem.', 'luat', 'gioi-han', 0, 190],
  ['tp.kho', '02', 'web', 'Kho vận còn bao nhiêu hạn mức?', 'Hạn mức 2026 của Kho vận là 400 triệu, đã dùng khoảng 295 triệu.', 'luat', 'tra-loi', 2, 430],
  ['tp.kho', '09', 'web', 'Phiếu nào của Kho đang chờ tôi duyệt?', 'Các phiếu chờ cấp trưởng phòng Kho hiện hiển thị trong mục Việc cần làm.', 'luat', 'tra-loi', 1, 310],
  ['tp.kho', '18', 'kenh', 'Ba đơn hàng 18 triệu cùng một nhà cung cấp trong một tuần có phải chia nhỏ để né ngưỡng không?', 'Ba đơn 18 triệu trong sáu ngày vượt ngưỡng 30 triệu nếu gộp; nên xem xét như một lần mua.', 'ai', 'tra-loi', 3, 2870],
  ['tp.kho', '26', 'web', 'Tài sản nào của kho sắp hết bảo hành?', 'Một số tài sản sẽ hết bảo hành trong 60 ngày tới, gồm máy quét mã vạch và bộ máy tính của kho.', 'ai', 'tra-loi', 4, 1980],
  ['tp.mh', '06', 'web', 'Quy trình đăng ký nhà cung cấp mới gồm những bước nào?', 'Nhân viên mua hàng gửi hồ sơ, trưởng phòng Mua hàng duyệt, sau đó kế toán kiểm tra mã số thuế và tài khoản.', 'ai', 'tra-loi', 3, 1620],
  ['tp.mh', '13', 'web', 'Những phiếu mua thiết bị nào bị yêu cầu bổ sung báo giá?', 'Các phiếu thiết bị từ 20 triệu thường bị trả lại để bổ sung báo giá của hai nhà cung cấp.', 'ai', 'tra-loi', 5, 2430],
  ['tp.mh', '22', 'web', 'Mua hàng còn bao nhiêu hạn mức năm 2026?', 'Hạn mức 2026 của Mua hàng là 300 triệu, còn khoảng 117 triệu.', 'luat', 'tra-loi', 2, 400],
  ['nv.mh', '08', 'web', 'Tôi cần báo giá của mấy nhà cung cấp khi mua máy in 25 triệu?', 'Thiết bị từ 20 triệu cần báo giá của hai nhà cung cấp.', 'luat', 'tra-loi', 2, 360],
  ['nv.mh', '17', 'web', 'Mã số thuế của Công ty Thiết bị An Phát là gì?', 'Mã số thuế của Công ty CP Thiết bị An Phát (mẫu) là 9900100003.', 'dung-san', 'tra-loi', 1, 210],
  ['nv.mh', '28', 'rieng', 'Gợi ý nhà cung cấp văn phòng phẩm giá tốt', 'Chưa đủ dữ liệu so sánh giá để đưa ra gợi ý.', 'ai', 'khong-du', 1, 1540],
  ['ketoan', '01', 'web', 'Đối tượng thanh toán nào chưa có mã số thuế?', 'Đối tượng CTY PM VAN KHE chưa có mã số thuế, chỉ khớp theo số tài khoản.', 'ai', 'tra-loi', 3, 2050],
  ['ketoan', '11', 'web', 'Tổng chi tháng 9 của toàn công ty là bao nhiêu?', 'Đã tổng hợp các khoản đã duyệt tháng 9; Marketing chiếm phần lớn.', 'ai', 'tra-loi', 8, 2790],
  ['ketoan', '20', 'web', 'Phiếu thanh toán trên 20 triệu cần những cấp duyệt nào?', 'Trên 20 triệu cần trưởng phòng duyệt và kế toán trưởng xác nhận; trên ngưỡng của phòng cần giám đốc.', 'luat', 'tra-loi', 3, 470],
  ['ketoan', '29', 'kenh', 'Hạn mức Kế toán còn lại bao nhiêu?', 'Hạn mức 2026 của Phòng Kế toán là 150 triệu, còn khoảng 47 triệu.', 'luat', 'tra-loi', 2, 390],
  ['qt.quytrinh', '04', 'web', 'Quy chế chi tiêu hiện có mấy điều đã liên kết với quy trình?', 'Điều 2, 3, 4 và 6 đã liên kết; Điều 1 và Điều 5 chưa được thực thi trong quy trình.', 'luat', 'tra-loi', 2, 450],
  ['qt.quytrinh', '15', 'web', 'Quy trình tạm ứng đang dùng ngưỡng duyệt nào?', 'Tạm ứng dùng bảng cấp duyệt theo số tiền; xem chi tiết trong bảng quyết định của quy trình.', 'luat', 'tra-loi', 2, 380],
  ['qt.quytrinh', '25', 'web', 'Có phiếu nào bị kẹt quá 5 ngày không?', 'Chưa đủ căn cứ để kết luận, vì dữ liệu thời hạn xử lý chưa đầy đủ.', 'ai', 'khong-du', 0, 1330],
  ['qt.hethong', '08', 'web', 'Nhật ký trợ lý có lưu bao lâu?', 'Nhật ký được xóa sau 180 ngày.', 'dung-san', 'tra-loi', 1, 200],
  ['qt.hethong', '19', 'web', 'Các nguồn dữ liệu nào đã được liên kết vào đồ thị tri thức?', 'Bốn nguồn: nhà cung cấp, đối tượng thanh toán, loại chi và liên hệ cá nhân.', 'luat', 'tra-loi', 4, 520],
  ['qt.hethong', '27', 'web', 'Dịch vụ trợ lý có đang bận không?', 'Dịch vụ đang rảnh và sẵn sàng trả lời.', 'dung-san', 'tra-loi', 0, 180],
  ['admin', '06', 'web', 'Ai là trưởng các phòng ban trong hệ thống?', 'Các vai trò trưởng phòng gồm Marketing, Kinh doanh, Kho vận, Kế toán, Nhân sự và Mua hàng.', 'luat', 'tra-loi', 2, 360],
  ['admin', '17', 'web', 'Hướng dẫn thêm một tài khoản mới', 'Tạo tài khoản trong Keycloak rồi gán vai trò nhan-vien và vai trò trưởng phòng nếu có.', 'ai', 'tra-loi', 2, 1480],
  ['admin', '26', 'lenh', 'Liệt kê quy trình đang hoạt động', 'Có các quy trình mua sắm, tạm ứng, thanh toán và đăng ký nhà cung cấp.', 'luat', 'tra-loi', 4, 330],
]

// Written with the stored `at` and the units api.tro_ly_ghi would work out: the asker's own unit and every unit whose head role they hold.
export function troLySql(): string {
  const unitsOf = (username: string): string[] => {
    const roles = ACCOUNTS.find((a) => a.username === username)!.roles
    return [...new Set([STAFF.find((x) => x.ma_cb === username)!.don_vi, ...UNITS.filter((u) => u.nhom_truong && roles.includes(u.nhom_truong)).map((u) => u.ma_dv)])].sort()
  }
  const values = ASSISTANT_LOG.map(([username, d, kenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms]) =>
    `  (${[`'2026-10-${d} 09:30:00+07'::timestamptz`, sql(username), sql(STAFF.find((x) => x.ma_cb === username)!.ho_ten), `'{${unitsOf(username).join(',')}}'::text[]`,
      sql(kenh), sql(cau_hoi), sql(tra_loi), sql(cach), sql(ket_qua), so_can_cu, ms].join(', ')})`)
  return [
    // REUSE-IgnoreStart
    '-- SPDX-License-Identifier: Apache-2.0',
    // REUSE-IgnoreEnd
    '-- Generated by app/data/doanh-nghiep/seed.mts: do not edit, run `node app/data/doanh-nghiep/seed.mts`. Sample questions in the',
    '-- assistant log, so the log page is not empty. Re-run safe: a question already logged by the same person is kept.',
    '',
    'INSERT INTO api.tro_ly_nhat_ky (at, username, ho_ten, don_vi, kenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms)',
    'SELECT v.at, v.username, v.ho_ten, v.don_vi, v.kenh, v.cau_hoi, v.tra_loi, v.cach, v.ket_qua, v.so_can_cu, v.ms',
    'FROM (VALUES',
    values.join(',\n'),
    ') AS v(at, username, ho_ten, don_vi, kenh, cau_hoi, tra_loi, cach, ket_qua, so_can_cu, ms)',
    'WHERE NOT EXISTS (SELECT 1 FROM api.tro_ly_nhat_ky n WHERE n.username = v.username AND n.cau_hoi = v.cau_hoi);',
    '',
  ].join('\n')
}

// The same history as Phòng Tài chính's CSV export, for `scripts/import-csv.sh tc_so_chi_cu app/data/doanh-nghiep/so-chi-cu.csv`.
export function historyCsv(): string {
  const cell = (v: string | number): string => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  return [HISTORY_COLUMNS.join(','), ...history().map((h) => HISTORY_COLUMNS.map((c) => cell(h[c])).join(','))].join('\n') + '\n'
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(new URL('../../sql/demo/doanh-nghiep/002_du_lieu.sql', import.meta.url), seedSql())
  writeFileSync(new URL('../../sql/demo/doanh-nghiep/003_ekg.sql', import.meta.url), ekgSql())
  writeFileSync(new URL('../../sql/demo/doanh-nghiep/004_quy_che.sql', import.meta.url), quyCheSql())
  writeFileSync(new URL('../../sql/demo/doanh-nghiep/005_tro_ly.sql', import.meta.url), troLySql())
  writeFileSync(new URL('./so-chi-cu.csv', import.meta.url), historyCsv())
}
