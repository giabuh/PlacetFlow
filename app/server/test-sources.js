// SPDX-License-Identifier: Apache-2.0
// Test copy of api.nguon_du_lieu (app/sql/004_lien_thong.sql), keyed by view. Keep both in sync.
const t = 'text', n = 'number', b = 'boolean'
const cot = (spec) => Object.fromEntries(Object.entries(spec).map(([k, kieu]) => [k, { nhan: k, kieu }]))
export const SOURCES = {
  students: { view: 'students', cot: cot({ student_id: t, full_name: t, class_name: t, faculty: t, status: t, disciplined: b }) },
  han_muc_giay: { view: 'han_muc_giay', cot: cot({ student_id: t, so_giay_vay_von: n, so_giay_nvqs: n }) },
  can_bo: { view: 'can_bo', cot: cot({ ma_cb: t, ho_ten: t, don_vi: t, bo_mon: t, chuc_vu: t, nhom_truong_don_vi: t }) },
  hoc_phan: { view: 'hoc_phan', cot: cot({ ma_hp: t, ten_hp: t, so_tin_chi: n, bo_mon: t, so_clo: n, nhom_truong_bo_mon: t }) },
  dinh_muc_con_lai: { view: 'dinh_muc_con_lai', cot: cot({ don_vi: t, han_muc: n, nguong_truong_phong: n, da_duyet: n, con_lai: n }) },
}
