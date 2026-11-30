// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// A neutral catalog (GET /api/admin/builder/catalog) for the canvas tests. Not imported by any screen.
export const CATALOG = {
  roles: [{ ma: 'nhan-vien', ten: 'Nhân viên', phong_ban: '' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị', phong_ban: '' }, { ma: 'hanh-chinh', ten: 'Hành chính', phong_ban: 'Hành chính' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }],
  sources: [
    { view: 'ho_so', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot_nhom_duyet: ['nhom_truong'], cot: { ten: { nhan: 'Họ tên', kieu: 'text', thu_tu: 2 }, ma: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, nhom_truong: { nhan: 'Nhóm duyệt', kieu: 'text', thu_tu: 3, gia_tri: { 'ban-giam-doc': 'Ban Giám đốc' } } } },
    { view: 'dinh_muc', nhan: 'Định mức', ca_nhan: false, cot_nhom_duyet: [], cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
  ],
  templates: [{ code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt', title: 'PHIẾU PHÊ DUYỆT' }],
}
