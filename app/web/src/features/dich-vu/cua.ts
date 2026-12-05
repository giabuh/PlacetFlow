// SPDX-License-Identifier: Apache-2.0
// The two doors of a public service (spec section 6): signed out through /public with a proof-of-work, and signed in
// (kiosk, counter staff) through the app's own client. The screens take a door and do not know which one it is.
import { apiError, type ApiError } from '../../core/api-error.ts'
import { giaiThu } from './thu.ts'
import type { DichVuChiTiet, DichVuTomTat, ManHinh, PhieuMoi, PhieuTrangThai } from '../../../../server/dich-vu/types.ts'

export type Cua = { chiTiet(ma: string): Promise<DichVuChiTiet>; laySo(ma: string, values: Record<string, string>): Promise<PhieuMoi> }
// GET without a body, POST with one.
export type Goi = (path: string, body?: unknown) => Promise<unknown>
export type ToChuc = { orgName: string; terms: Record<string, string> }

const e = encodeURIComponent

export function goiCongKhai(fetchFn: typeof fetch = fetch): Goi {
  return async (path, body) => {
    const res = await fetchFn(`/public${path}`, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const data: unknown = await res.json().catch(() => null)
    if (!res.ok) throw apiError(res.status, data as Parameters<typeof apiError>[1])
    return data
  }
}

export function cuaCongKhai(goi: Goi = goiCongKhai(), giai: typeof giaiThu = giaiThu) {
  // One challenge per service, solved from the moment the form is on screen.
  const dangGiai = new Map<string, Promise<{ challenge: string; nonce: string }>>()
  // The detail being fetched again after a refusal: the next submit waits for it instead of fetching once more.
  const dangLayLai = new Map<string, Promise<unknown>>()
  const chiTiet = async (ma: string): Promise<DichVuChiTiet> => {
    const d = await goi(`/dich-vu/${e(ma)}`) as DichVuChiTiet
    if (d.thu) {
      const { challenge, bits } = d.thu
      const p = giai(challenge, bits).then((nonce) => ({ challenge, nonce }))
      p.catch(() => {})
      dangGiai.set(ma, p)
    }
    return d
  }
  const gui = async (ma: string, values: Record<string, string>): Promise<PhieuMoi> => goi(`/dich-vu/${e(ma)}/phieu`, { values, thu: await dangGiai.get(ma) }) as Promise<PhieuMoi>
  return {
    danhSach: async (): Promise<DichVuTomTat[]> => (await goi('/dich-vu') as { dichVu: DichVuTomTat[] }).dichVu,
    chiTiet,
    async laySo(ma: string, values: Record<string, string>): Promise<PhieuMoi> {
      await dangLayLai.get(ma)
      if (!dangGiai.has(ma)) await chiTiet(ma)
      try {
        return await gui(ma, values)
      } catch (loi) {
        // A submit that passed the check has spent its challenge, and a slow typist outlives one: always fetch a new one.
        dangGiai.delete(ma)
        const moi = chiTiet(ma).catch(() => {})
        dangLayLai.set(ma, moi)
        if ((loi as ApiError).body?.code !== 'thu-lai') throw loi
        await moi
        return gui(ma, values) // once: a second refusal reaches the person
      }
    },
    phieu: (maXem: string): Promise<PhieuTrangThai> => goi(`/phieu/${e(maXem)}`) as Promise<PhieuTrangThai>,
    huy: (maXem: string): Promise<unknown> => goi(`/phieu/${e(maXem)}/huy`, {}),
    toChuc: (): Promise<ToChuc> => goi('/to-chuc') as Promise<ToChuc>,
    manHinh: (dv: string[]): Promise<ManHinh> => goi(`/man-hinh?dv=${dv.map(e).join(',')}`) as Promise<ManHinh>,
  }
}

export const cuaDangNhap = (api: <T>(path: string, o?: { method?: string; body?: unknown }) => Promise<T>): Cua => ({
  chiTiet: (ma) => api<DichVuChiTiet>(`/dich-vu/${e(ma)}`),
  laySo: (ma, values) => api<PhieuMoi>(`/dich-vu/${e(ma)}/phieu`, { method: 'POST', body: { values } }),
})
