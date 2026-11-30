// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The page the floating assistant is asked from (spec trợ lý theo trang): a review task or Tổng quan sets it while it is open.
// Only which page goes to the server; the server reads the figures again as the asker.
import { ref } from 'vue'

export const trang = ref(null) // { loai: 'ho-so', id, ten } | { loai: 'tong-quan', ky }
export const datTrang = (t) => { trang.value = t }
// A page leaving clears its own context only: the next page may have set its own already.
export const roiTrang = (t) => { if (cungTrang(trang.value, t)) trang.value = null }
export const cungTrang = (a, b) => Boolean(a && b && a.loai === b.loai && (a.id ?? a.ky) === (b.id ?? b.ky))
export const thamSo = (t) => (!t ? '' : t.loai === 'hop-viec' ? '&trang=hop-viec' : t.loai === 'ho-so' ? `&trang=ho-so&id=${encodeURIComponent(t.id)}` : `&trang=tong-quan&ky=${t.ky}`)
// ↗ on a source: it names an element and the person is still on the page the answer was given for.
export const chiDuoc = (m, c, hienTai) => Boolean(c?.cho) && cungTrang(m?.trang, hienTai)
export const moTaTrang = (t) => (t?.loai === 'hop-viec' ? 'Hộp việc' : t?.loai === 'ho-so' ? `Hồ sơ “${t.ten}”` : t?.loai === 'tong-quan' ? `Tổng quan ${t.ky} ngày` : '')
export const GOI_Y_TRANG = {
  'ho-so': ['Hồ sơ này có vượt ngân sách không?', 'Hồ sơ này giống những hồ sơ nào đã duyệt?', 'Các con số trên trang này tính thế nào?'],
  'hop-viec': ['Việc nào nên duyệt trước?', 'Có việc nào làm vượt ngân sách không?', 'Việc nào duyệt nhanh được?'],
  'tong-quan': ['Vì sao hồ sơ hay bị từ chối?', 'Con số Hồ sơ kết thúc tính thế nào?', 'Phòng nào sắp hết định mức?'],
}
