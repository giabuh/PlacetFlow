// SPDX-License-Identifier: Apache-2.0
// Test copies of api.nguon_du_lieu, keyed by view: SOURCES is a demo database (app/sql/demo/003_nguon_truong.sql), BASE_SOURCES a clean one (app/sql/004_lien_thong.sql). Keep them in sync.
import type { SourceColumn, SourceDef } from '../../server/builder/types.ts'

const t = 'text', n = 'number', b = 'boolean'
// Value labels of the columns that hold codes (cot.<column>.gia_tri), as 004 registers them.
const STATUS = { 'dang-hoc': 'Đang học', 'bao-luu': 'Bảo lưu', 'thoi-hoc': 'Thôi học', 'tot-nghiep': 'Đã tốt nghiệp' }
const UNITS = { hcth: 'Phòng Hành chính - Tổng hợp', qtvt: 'Phòng Quản trị - Vật tư', 'khoa-cntt': 'Khoa Công nghệ thông tin',
  pdt: 'Phòng Đào tạo', ctsv: 'Phòng Công tác sinh viên', bgd: 'Ban Giám đốc' }
const DEPARTMENTS = { cntt: 'Bộ môn Công nghệ phần mềm', qtkd: 'Bộ môn Quản trị kinh doanh', kt: 'Bộ môn Kế toán' }
const HEADS = { 'tp-hcth': 'Trưởng phòng Hành chính - Tổng hợp', 'tp-qtvt': 'Trưởng phòng Quản trị - Vật tư', 'ban-giam-doc': 'Ban Giám đốc',
  'tbm-cntt': 'Trưởng bộ môn Công nghệ phần mềm', 'tbm-qtkd': 'Trưởng bộ môn Quản trị kinh doanh', 'phong-dao-tao': 'Phòng Đào tạo' }
type ColSpec = [string, string, string, Record<string, string>?]
// [column, label, kind, value labels?] in registered order; thu_tu is the position, from 1.
const cot = (spec: ColSpec[]): Record<string, SourceColumn> => Object.fromEntries(spec.map(([k, nhan, kieu, gia_tri], i) => [k, { nhan, kieu, thu_tu: i + 1, ...(gia_tri && { gia_tri }) }]))
// ca_nhan: holds a person's data; cot_nhom_duyet: columns naming an approving group (app/sql/007_nguon_co.sql, demo/003).
const source = (view: string, nhan: string, phong_ban: string, spec: ColSpec[], ca_nhan = true, cot_nhom_duyet: string[] = []): SourceDef => ({ view, nhan, phong_ban, cot: cot(spec), ca_nhan, cot_nhom_duyet })
export const SOURCES = {
  students: source('students', 'Hồ sơ sinh viên', 'Phòng Đào tạo + Phòng CTSV', [['student_id', 'Mã số sinh viên', t], ['full_name', 'Họ tên', t],
    ['class_name', 'Lớp', t], ['faculty', 'Khoa', t], ['status', 'Tình trạng học tập', t, STATUS], ['disciplined', 'Đang bị kỷ luật', b]]),
  han_muc_giay: source('han_muc_giay', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', [['student_id', 'Mã số sinh viên', t],
    ['so_giay_vay_von', 'Số giấy vay vốn', n], ['so_giay_nvqs', 'Số giấy hoãn NVQS', n]]),
  can_bo: source('can_bo', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', [['ma_cb', 'Mã cán bộ', t], ['ho_ten', 'Họ tên', t], ['don_vi', 'Đơn vị', t, UNITS],
    ['bo_mon', 'Bộ môn', t, DEPARTMENTS], ['chuc_vu', 'Chức vụ', t], ['nhom_truong_don_vi', 'Nhóm duyệt của đơn vị', t, HEADS]], true, ['nhom_truong_don_vi']),
  hoc_phan: source('hoc_phan', 'Danh mục học phần', 'Phòng Đào tạo', [['ma_hp', 'Mã học phần', t], ['ten_hp', 'Tên học phần', t],
    ['so_tin_chi', 'Số tín chỉ', n], ['bo_mon', 'Bộ môn phụ trách', t, DEPARTMENTS], ['so_clo', 'Số chuẩn đầu ra', n], ['nhom_truong_bo_mon', 'Nhóm duyệt của bộ môn', t, HEADS],
    ['chuan_dau_ra', 'Chuẩn đầu ra', t]], false, ['nhom_truong_bo_mon']),
  dinh_muc_con_lai: source('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', [['don_vi', 'Đơn vị', t, UNITS], ['han_muc', 'Hạn mức năm', n],
    ['nguong_truong_phong', 'Ngưỡng Trưởng phòng duyệt', n], ['da_duyet', 'Đã duyệt', n], ['con_lai', 'Còn lại', n],
    ['so_to_trinh_7_ngay', 'Số tờ trình của đơn vị trong 7 ngày', n], ['to_trinh_7_ngay', 'Tờ trình của đơn vị trong 7 ngày', t]], false),
}

// Enterprise demo registry: extends SOURCES with the vendor-by-tax-code view (app/sql/demo/doanh-nghiep/003_ekg.sql) while keeping
// SOURCES identical to the frozen AI proposal catalog (app/eval/proposal-catalogs.json).
export const ENTERPRISE_SOURCES = {
  ...SOURCES,
  mh_ncc_mst: source('mh_ncc_mst', 'Nhà cung cấp theo mã số thuế', 'Phòng Mua hàng', [['mst', 'Mã số thuế', t], ['ma_ncc', 'Mã nhà cung cấp', t],
    ['ten', 'Tên nhà cung cấp', t]], false),
}

export const BASE_SOURCES = {
  can_bo: source('can_bo', 'Hồ sơ nhân viên', 'Nhân sự', [['ma_cb', 'Mã nhân viên', t], ['ho_ten', 'Họ tên', t], ['don_vi', 'Đơn vị', t],
    ['bo_mon', 'Bộ phận', t], ['chuc_vu', 'Chức vụ', t], ['nhom_truong_don_vi', 'Nhóm duyệt của đơn vị', t, { 'ban-giam-doc': 'Ban Giám đốc' }]], true, ['nhom_truong_don_vi']),
  dinh_muc_con_lai: source('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Tài chính', [['don_vi', 'Đơn vị', t], ['han_muc', 'Hạn mức năm', n],
    ['nguong_truong_phong', 'Ngưỡng trưởng đơn vị duyệt', n], ['da_duyet', 'Đã duyệt', n], ['con_lai', 'Còn lại', n]], false),
}
