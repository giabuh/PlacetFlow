// SPDX-License-Identifier: Apache-2.0
// The page the assistant panel is asked from (spec trợ lý theo trang): a review task or Tổng quan sets it while it is open.
// Only which page goes to the server; the server reads the figures again as the asker.
import { ref } from 'vue'
import type { KhaNangNut } from '../../../../server/tro-ly/types.ts'
import { t as word, T } from '../../core/terms.ts'

export type PageContextRef =
  | { loai: 'hop-viec'; id?: undefined; ky?: undefined; ten?: undefined }
  | { loai: 'ho-so'; id: string; ten?: string; ky?: undefined }
  | { loai: 'tong-quan'; ky: number; nhac?: boolean; id?: undefined; ten?: undefined }

export const trang = ref<PageContextRef | null>(null) // { loai: 'ho-so', id, ten } | { loai: 'tong-quan', ky, nhac }
export const datTrang = (t: PageContextRef): void => { trang.value = t }
// A page leaving clears its own context only: the next page may have set its own already.
export const roiTrang = (t: PageContextRef): void => { if (cungTrang(trang.value, t)) trang.value = null }
export const cungTrang = (a: PageContextRef | null | undefined, b: PageContextRef | null | undefined): boolean => Boolean(a && b && a.loai === b.loai && (a.id ?? a.ky) === (b.id ?? b.ky))
// The page as part of the question's body.
export const thamSo = (t: PageContextRef | null | undefined): { trang?: string; id?: string; ky?: number } => (!t ? {} : t.loai === 'hop-viec' ? { trang: t.loai } : t.loai === 'ho-so' ? { trang: t.loai, id: t.id } : { trang: t.loai, ky: t.ky })
// ↗ on a source: it names an element and the person is still on the page the answer was given for.
export const chiDuoc = (m: { trang?: PageContextRef | null } | null | undefined, c: { cho?: string } | null | undefined, hienTai: PageContextRef | null | undefined): boolean => Boolean(c?.cho) && cungTrang(m?.trang, hienTai)
export const moTaTrang = (t: PageContextRef | null | undefined): string => (t?.loai === 'hop-viec' ? 'Việc cần làm' : t?.loai === 'ho-so' ? `Hồ sơ “${t.ten}”` : t?.loai === 'tong-quan' ? `Tổng quan ${t.ky} ngày` : '')
// Three things to begin with on this page, two of them something to do. Each is answered by rules, so they also hold where no model is
// installed (__tests__/ngu-canh.test.ts asks the server's own readers). nganSach: the person may read a budget; nobody else is offered one.
export function goiYTrang(t: PageContextRef | null | undefined, nganSach: boolean): KhaNangNut[] {
  if (t?.loai === 'hop-viec') return [
    { nhan: `Lọc ${word('hoSo')} duyệt nhanh được`, loai: 'gui', cau: 'duyệt giúp các hồ sơ hợp lệ' },
    { nhan: 'Sắp việc theo thứ tự nên xem', loai: 'gui', cau: 'hôm nay tôi nên duyệt gì trước?' },
    { nhan: 'Có việc nào làm vượt ngân sách không?', loai: 'gui', cau: 'Có việc nào làm vượt ngân sách không?' },
  ]
  if (t?.loai === 'ho-so') return [
    { nhan: 'Soạn yêu cầu bổ sung', loai: 'dien-o', cau: 'Trả lại, thiếu ' },
    { nhan: 'Soạn lời từ chối', loai: 'dien-o', cau: 'Từ chối vì ' },
    { nhan: `${T('hoSo')} này có vượt ngân sách không?`, loai: 'gui', cau: 'Hồ sơ này có vượt ngân sách không?' },
  ]
  if (t?.loai === 'tong-quan') return [
    // Only while there is somebody this reader can remind.
    ...(t.nhac ? [{ nhan: `Nhắc người đang giữ ${word('hoSo')} quá hạn`, loai: 'gui' as const, cau: 'nhắc người duyệt các hồ sơ kẹt' }] : []),
    nganSach ? { nhan: 'Phòng nào sắp hết ngân sách?', loai: 'gui', cau: 'Phòng nào sắp hết ngân sách?' } : { nhan: 'Nhà cung cấp nào được mua nhiều nhất?', loai: 'gui', cau: 'Nhà cung cấp nào được mua nhiều nhất?' },
    { nhan: 'Các con số trên trang này tính thế nào?', loai: 'gui', cau: 'Các con số trên trang này tính thế nào?' },
    ...(t.nhac ? [] : [{ nhan: 'Bạn làm được gì?', loai: 'gui' as const, cau: 'Bạn làm được gì?' }]),
  ]
  return [
    { nhan: `Soạn ${word('deNghi')}`, loai: 'soan', loiHoi: 'Bạn cần gì? Hãy nêu món cần mua hoặc dịch vụ, và số tiền dự kiến nếu biết.', goiY: 'Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu' },
    nganSach ? { nhan: 'Ngân sách phòng mình còn bao nhiêu?', loai: 'gui', cau: 'Ngân sách phòng mình còn bao nhiêu?' } : { nhan: 'Đề nghị của tôi đến đâu rồi?', loai: 'gui', cau: 'Đề nghị của tôi đến đâu rồi?' },
    { nhan: 'Bạn làm được gì?', loai: 'gui', cau: 'Bạn làm được gì?' },
  ]
}
