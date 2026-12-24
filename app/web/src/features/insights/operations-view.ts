// SPDX-License-Identifier: Apache-2.0
// Pure helpers of "Theo dõi tiến độ" (#/van-hanh): what a row says and where it leads. The state of the page is its address:
// ?quy-trinh=<key>&buoc=<step>&loc=qua-han|nguoi-gui&trang=<n>&xem=cot.
import type { ProgressRow } from '../../../../server/insights/types.ts'
import type { RouteQuery } from '../../core/router.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import { roleName, type RoleCatalogItem } from '../../layout/nav.ts'

export type ProgressFilter = '' | 'qua-han' | 'nguoi-gui'
export type ProgressView = { process: string; step: string; only: ProgressFilter; page: number }
export const readView = (q: RouteQuery): ProgressView => ({ process: q['quy-trinh'] ?? '', step: q.buoc ?? '', page: Math.max(1, Math.floor(Number(q.trang)) || 1),
  only: q.loc === 'qua-han' || q.loc === 'nguoi-gui' ? q.loc : '' })
export const viewQuery = (v: Partial<ProgressView>): RouteQuery => ({ ...(v.process && { 'quy-trinh': v.process }), ...(v.step && { buoc: v.step }), ...(v.only && { loc: v.only }), ...(v.page && v.page > 1 && { trang: String(v.page) }) })
export function progressPath(v: ProgressView): string {
  const q = new URLSearchParams({ ...(v.process && { quyTrinh: v.process }), ...(v.step && { buoc: v.step }), ...(v.only && { loc: v.only }), ...(v.page > 1 && { trang: String(v.page) }) }).toString()
  return `/progress${q && '?' + q}`
}

// The case, with the way back here: the step itself when it waits for the reader, else the page of the case when they may read it.
export const backHere = (href: string): string => `${href}?${href.startsWith('#/de-nghi/') ? 'tu' : 've'}=operations`
export const hrefOf = (r: Pick<ProgressRow, 'taskId' | 'href'>): string | undefined => (r.taskId ? routeOf('task', { id: r.taskId }, { tu: 'operations' }) : r.href ? backHere(r.href) : undefined)

// Where it stands and who has it. A group the server could not tell is left out: the step says enough.
export function standing(r: Pick<ProgressRow, 'step' | 'waitsFor' | 'holders'>, roles: RoleCatalogItem[] | null): string {
  if (r.waitsFor === 'system') return 'Hệ thống đang tự xử lý'
  if (r.waitsFor === 'sender') return `Chờ ${t('nguoiGui')} làm bước “${r.step}”`
  const who = roles ? r.holders.map((g) => roleName(g, roles)).join(', ') : ''
  return `Đang ở bước “${r.step}”${who ? ` · ${who} đang giữ` : ''}`
}
