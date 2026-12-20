// SPDX-License-Identifier: Apache-2.0
// The page the floating assistant is asked from (spec trợ lý theo trang): a review task or Tổng quan sets it while it is open.
// Only which page goes to the server; the server reads the figures again as the asker.
import { ref } from 'vue'

export type PageContextRef =
  | { loai: 'hop-viec'; id?: undefined; ky?: undefined; ten?: undefined; kenhKhach?: undefined }
  | { loai: 'ho-so'; id: string; ten?: string; ky?: undefined; kenhKhach?: boolean }
  | { loai: 'tong-quan'; ky: number; id?: undefined; ten?: undefined; kenhKhach?: undefined }

export const trang = ref<PageContextRef | null>(null) // { loai: 'ho-so', id, ten } | { loai: 'tong-quan', ky }
export const datTrang = (t: PageContextRef): void => { trang.value = t }
// A page leaving clears its own context only: the next page may have set its own already.
export const roiTrang = (t: PageContextRef): void => { if (cungTrang(trang.value, t)) trang.value = null }
export const cungTrang = (a: PageContextRef | null | undefined, b: PageContextRef | null | undefined): boolean => Boolean(a && b && a.loai === b.loai && (a.id ?? a.ky) === (b.id ?? b.ky))
export const thamSo = (t: PageContextRef | null | undefined): string => (!t ? '' : t.loai === 'hop-viec' ? '&trang=hop-viec' : t.loai === 'ho-so' ? `&trang=ho-so&id=${encodeURIComponent(t.id)}` : `&trang=tong-quan&ky=${t.ky}`)
// ↗ on a source: it names an element and the person is still on the page the answer was given for.
export const chiDuoc = (m: { trang?: PageContextRef | null } | null | undefined, c: { cho?: string } | null | undefined, hienTai: PageContextRef | null | undefined): boolean => Boolean(c?.cho) && cungTrang(m?.trang, hienTai)
export const moTaTrang = (t: PageContextRef | null | undefined): string => (t?.loai === 'hop-viec' ? 'Hộp việc' : t?.loai === 'ho-so' ? `Hồ sơ “${t.ten}”` : t?.loai === 'tong-quan' ? `Tổng quan ${t.ky} ngày` : '')
export const GOI_Y_TRANG: Record<PageContextRef['loai'], string[]> = {
  'ho-so': ['Hồ sơ này có vượt ngân sách không?', 'Hồ sơ này giống những hồ sơ nào đã duyệt?', 'Các con số trên trang này tính thế nào?'],
  'hop-viec': ['Việc nào nên duyệt trước?', 'Có việc nào làm vượt ngân sách không?', 'Việc nào duyệt nhanh được?'],
  'tong-quan': ['Vì sao hồ sơ hay bị từ chối?', 'Con số Hồ sơ kết thúc tính thế nào?', 'Phòng nào sắp hết định mức?'],
}
