// SPDX-License-Identifier: Apache-2.0
// Handing late cases over (BanTinPanel.vue, GET /api/ban-tin/giao-tam): who may take all the ticked cases, and one line on who may not and why.
import type { BanTinGiaoTamListResponse } from '../../../../server/ekg/types.ts'
import { t } from '../../core/terms.ts'

type People = Pick<BanTinGiaoTamListResponse, 'goiY' | 'vang'>
export type Receiver = People['goiY'][number]
export const nameOf = (p: { ten: string; toi?: true }): string => (p.toi ? `Bạn (${p.ten})` : p.ten)

const GROUPS: { nhom: Receiver['nhom']; nhan: () => string }[] = [{ nhom: 'truong', nhan: () => `Người đứng đầu ${t('donVi')}` }, { nhom: 'bgd', nhan: () => 'Ban Giám đốc' }, { nhom: 'nhan-vien', nhan: () => `Nhân viên cùng ${t('donVi')}` }]
// Those who may take every ticked case, in the server's order, under a heading for each kind.
export const receiversFor = ({ goiY }: People, chon: string[]): { nhan: string; people: Receiver[] }[] => {
  const fit = goiY.filter((p) => chon.every((id) => p.viec.includes(id)))
  return GROUPS.map((g) => ({ nhan: g.nhan(), people: fit.filter((p) => p.nhom === g.nhom) })).filter((g) => g.people.length)
}

const NAMED = 3
const names = (list: string[]) => `${list.slice(0, NAMED).join(', ')}${list.length > NAMED ? ` và ${list.length - NAMED} người khác` : ''}`
export function leftOut({ goiY, vang }: People, chon: string[]): string {
  const of = (vi: People['vang'][number]['vi']) => vang.filter((p) => p.vi === vi && p.viec.some((id) => chon.includes(id))).map(nameOf)
  const parts = ([['giu', `đang giữ ${t('hoSo')} này`], ['gui', `${t('nguoiGui')} không tự duyệt`], ['khoa', 'tài khoản không đăng nhập được']] as const)
    .flatMap(([vi, why]) => { const who = of(vi); return who.length ? [`${names(who)} (${why})`] : [] })
  const elsewhere = goiY.some((p) => p.nhom === 'nhan-vien' && chon.some((id) => !p.viec.includes(id) && !vang.some((v) => v.ten === p.ten && v.viec.includes(id))))
  if (elsewhere) parts.push(`nhân viên (chỉ nhận ${t('hoSo')} của ${t('donVi')} mình)`)
  return parts.length ? `Không có trong danh sách: ${parts.join('; ')}.` : ''
}
export const holding = (v: BanTinGiaoTamListResponse['viec'][number]): string => (v.dangGiu.length ? `Đang giữ: ${names(v.dangGiu)}` : v.daGiao ? '' : `Hiện không có ai giữ ${t('hoSo')} này`)
