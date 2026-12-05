// SPDX-License-Identifier: Apache-2.0
// The ticket rows (app/sql/034_phieu.sql) as the BFF uses them. A new row comes from the SQL function alone; everything
// else is a read or a narrow update through the service role.
import type { GwCall } from '../workflow/types.ts'

export type PhieuSo = { id: number; ma: string; ngay: string; so: number; tien_to: string; dinh_danh_bam: string | null; nguon: 'tu-xa' | 'tai-cho'; process_instance_id: string | null; ma_xem: string | null; ket_qua: 'xong' | 'vang' | 'huy' | 'het-gio' | 'tu-choi' | null; tao_luc: string; dong_luc: string | null }
export type KetCap = { ket: 'moi' | 'trung'; id: number; so: number; tien_to: string; ma_xem: string; ngay: string } | { ket: 'het-so' }
export const soHienThi = (r: { tien_to: string; so: number }): string => `${r.tien_to}-${String(r.so).padStart(3, '0')}`
export type SoThuTu = {
  cap(p: { ma: string; tien_to: string; dinh_danh_bam: string; nguon: 'tu-xa' | 'tai-cho'; tran: number; ma_xem: string }): Promise<KetCap>
  tuXa(ma: string): Promise<number>
  theoMaXem(maXem: string): Promise<PhieuSo | null>
  theoPid(pid: string): Promise<PhieuSo | null>
  ganHoSo(id: number, pid: string): Promise<void>
  xoa(id: number): Promise<void>
  dong(id: number, ketQua: NonNullable<PhieuSo['ket_qua']>): Promise<void>     // only while the ticket is still active
  dangMoTruoc(ngay: string): Promise<PhieuSo[]>                                // active tickets of earlier days
}
const enc = encodeURIComponent

export function createSoThuTu({ gw, bffToken }: { gw: GwCall; bffToken: () => Promise<string> }): SoThuTu {
  const rpc = async <T>(name: string, p: unknown): Promise<T> => (await gw(await bffToken(), `/data/rpc/${name}`, { method: 'POST', body: { p } })) as T
  const one = async (filter: string): Promise<PhieuSo | null> => ((await gw(await bffToken(), `/data/phieu_so?${filter}&limit=1`)) as PhieuSo[])[0] ?? null
  return {
    cap: (p) => rpc<KetCap>('cap_phieu', p),
    tuXa: (ma) => rpc<number>('phieu_tu_xa', { ma }),
    theoMaXem: (maXem) => one(`ma_xem=eq.${enc(maXem)}`),
    theoPid: (pid) => one(`process_instance_id=eq.${enc(pid)}`),
    ganHoSo: async (id, pid) => { await gw(await bffToken(), `/data/phieu_so?id=eq.${id}`, { method: 'PATCH', body: { process_instance_id: pid } }) },
    xoa: async (id) => { await gw(await bffToken(), `/data/phieu_so?id=eq.${id}`, { method: 'DELETE' }) },
    // The filter on ket_qua makes closing idempotent: a ticket closed as 'huy' is never rewritten as 'xong'.
    dong: async (id, ketQua) => { await gw(await bffToken(), `/data/phieu_so?id=eq.${id}&ket_qua=is.null`, { method: 'PATCH', body: { ket_qua: ketQua, dong_luc: new Date().toISOString() } }) },
    dangMoTruoc: async (ngay) => (await gw(await bffToken(), `/data/phieu_so?ngay=lt.${enc(ngay)}&ket_qua=is.null&order=id&limit=1000`)) as PhieuSo[],
  }
}
