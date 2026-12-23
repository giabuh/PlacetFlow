// SPDX-License-Identifier: Apache-2.0
// The answers of the signed-out routes (/public/*) for `vite --mode mock`. The pages have real paths and no query of their own, so what is
// asked for chooses the case: the paper or number in the address, or the query of the page (read from Referer).
//   /?khach            the page of a demo installation (?khach=truong the school sample)
//   /?khach=sach       a clean installation; &dv=khong without a public service; &loi=1 the server does not answer
//   /v/<PAPERS id>     each state of a paper; an id ending in 9 answers 500
//   /dich-vu, /dich-vu/<SERVICES ma>, /phieu/<TICKETS id>, /man-hinh?dv=ho-tich
import type { DichVuTomTat, ManHinh, PhieuTrangThai } from '../../server/dich-vu/types.ts'
import type { PublicOrgResponse } from '../../server/org/types.ts'
import * as F from './fixtures.ts'

const paper = (n: number): string => `1b4e28ba-2fa1-11d2-883f-0016d3cca42${n}`
export const PAPERS: Record<string, () => unknown> = {
  [paper(0)]: () => F.verify('hop-le', { moc: true, nho: true }),
  [paper(1)]: () => F.verify('het-han'),
  [paper(2)]: () => ({ ...F.verify('da-thu-hoi'), revoke_kind: 'Thông tin trên văn bản sai', replaced_by: paper(0) }),
  [paper(3)]: () => F.verify('khong-xac-minh', { khongKhop: ['nho'] }),
  [paper(4)]: () => F.verify('khong-xac-minh'),
  [paper(5)]: () => F.verify('hop-le', { student: false }),
}
const open = { moCua: true, gioMo: '00:00', gioDong: '23:59', conTuXa: 20 }
export const SERVICES: DichVuTomTat[] = [
  { ma: 'chung-thuc', ten: 'Chứng thực bản sao', moCua: false, gioMo: '07:30', gioDong: '07:31', conTuXa: 20 },
  { ma: 'dat-dai', ten: 'Đất đai', ...open, conTuXa: 0 },
  { ma: F.DICH_VU_MA, ten: 'Hộ tịch', ...open },
]
const at = (): string => new Date().toISOString()
const ticket = (over: Partial<PhieuTrangThai>): PhieuTrangThai => ({ so: 'A-014', ma: F.DICH_VU_MA, dichVu: 'Hộ tịch', trangThai: 'cho', uuTien: false, capNhat: at(), ...over })
export const TICKETS: Record<string, () => PhieuTrangThai> = {
  'phieu-dang-cho-0': () => ticket({ truoc: 3, uocTinhPhut: 12 }),
  'phieu-duoc-goi-0': () => ticket({ trangThai: 'duoc-goi', quay: 'Quầy 3' }),
  'phieu-xu-ly-0000': () => ticket({ trangThai: 'dang-xu-ly' }),
  'phieu-bi-lo-0000': () => ticket({ trangThai: 'vang' }),
}

export function publicAnswer(path: string, page: URLSearchParams): { status: number; body: unknown } {
  const ok = (body: unknown) => ({ status: 200, body }), missing = { status: 404, body: { message: 'Không tìm thấy' } }
  if (page.has('loi')) return { status: 503, body: null }
  const [, , route, id, tail] = path.split('/')
  if (route === 'to-chuc') {
    const { orgName, phone, terms } = F.config(page.has('long'))
    const khach = page.get('khach')
    return ok({ orgName, phone, terms, mau: khach === null || khach === 'sach' ? null : khach === 'truong' ? 'truong' : 'doanh-nghiep' } satisfies PublicOrgResponse)
  }
  if (route === 'verify') return id.endsWith('9') ? { status: 500, body: null } : ok(PAPERS[id]?.() ?? F.verify('khong-ton-tai'))
  if (route === 'dich-vu' && !id) return ok({ dichVu: page.get('dv') === 'khong' ? [] : SERVICES })
  if (route === 'dich-vu') {
    const service = SERVICES.find((s) => s.ma === id)
    if (!service) return missing
    return ok(tail === 'phieu' ? { so: 'A-018', maXem: 'phieu-dang-cho-0', uuTien: false } : { ...F.dichVuChiTiet(), ...service, thu: { challenge: 'mock', bits: 4 } })
  }
  if (route === 'phieu') return tail === 'huy' ? ok({ ok: true }) : TICKETS[id] ? ok(TICKETS[id]()) : missing
  if (route === 'man-hinh') return ok({ capNhat: at(), goi: ['A-014', 'A-013', 'A-012', 'A-011'].map((so, i) => ({ so, quay: `Quầy ${(i % 3) + 1}`, luc: at() })) } satisfies ManHinh)
  return missing
}
