// SPDX-License-Identifier: Apache-2.0
// Test copy of api.nguon_du_lieu (app/sql/004_lien_thong.sql), keyed by view. Keep both in sync.
const t = 'text', n = 'number', b = 'boolean'
// [column, label, kind] in registered order; thu_tu is the position, from 1.
const cot = (spec) => Object.fromEntries(spec.map(([k, nhan, kieu], i) => [k, { nhan, kieu, thu_tu: i + 1 }]))
const source = (view, nhan, phong_ban, spec) => ({ view, nhan, phong_ban, cot: cot(spec) })
export const SOURCES = {
  students: source('students', 'Hồ sơ sinh viên', 'Phòng Đào tạo + Phòng CTSV', [['student_id', 'Mã số sinh viên', t], ['full_name', 'Họ tên', t],
    ['class_name', 'Lớp', t], ['faculty', 'Khoa', t], ['status', 'Tình trạng học tập', t], ['disciplined', 'Đang bị kỷ luật', b]]),
  han_muc_giay: source('han_muc_giay', 'Giấy xác nhận còn hiệu lực trong học kỳ', 'Sổ văn bản', [['student_id', 'Mã số sinh viên', t],
    ['so_giay_vay_von', 'Số giấy vay vốn', n], ['so_giay_nvqs', 'Số giấy hoãn NVQS', n]]),
  can_bo: source('can_bo', 'Hồ sơ cán bộ', 'Phòng Tổ chức - Nhân sự', [['ma_cb', 'Mã cán bộ', t], ['ho_ten', 'Họ tên', t], ['don_vi', 'Đơn vị', t],
    ['bo_mon', 'Bộ môn', t], ['chuc_vu', 'Chức vụ', t], ['nhom_truong_don_vi', 'Nhóm duyệt của đơn vị', t]]),
  hoc_phan: source('hoc_phan', 'Danh mục học phần', 'Phòng Đào tạo', [['ma_hp', 'Mã học phần', t], ['ten_hp', 'Tên học phần', t],
    ['so_tin_chi', 'Số tín chỉ', n], ['bo_mon', 'Bộ môn phụ trách', t], ['so_clo', 'Số chuẩn đầu ra', n], ['nhom_truong_bo_mon', 'Nhóm duyệt của bộ môn', t]]),
  dinh_muc_con_lai: source('dinh_muc_con_lai', 'Định mức ngân sách còn lại', 'Phòng Kế hoạch - Tài chính', [['don_vi', 'Đơn vị', t], ['han_muc', 'Hạn mức năm', n],
    ['nguong_truong_phong', 'Ngưỡng Trưởng phòng duyệt', n], ['da_duyet', 'Đã duyệt', n], ['con_lai', 'Còn lại', n]]),
}
