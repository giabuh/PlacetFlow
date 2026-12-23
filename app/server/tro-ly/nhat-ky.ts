// SPDX-License-Identifier: Apache-2.0
// The assistant's log (sql/024_tro_ly.sql). Rows are written with the service token through api.tro_ly_ghi, which works out
// the asker's units; they are read through api.tro_ly_nhat_ky_xem with the reader's own token, so the view decides which
// rows and columns a reader sees. A failed write is only logged: the person still gets their answer.
import type { AuthUser } from '../infra/platform.ts'
import type { RecordName } from '../org/record-name.ts'
import type { GwCall, Kenh, KetQua, NhatKyFilter, NhatKyRow, NhatKyService, NhatKyThongKe, NhatKyTuanRow, NhatKyWriteRow, SimpleLog } from './types.ts'

export const KEEP_DAYS = 180
const DAY = 86_400_000
const WEEK_ROWS = 2000
export const KENH: readonly Kenh[] = ['web', 'rieng', 'kenh', 'lenh', 'mcp']
export const KET_QUA: readonly KetQua[] = ['tra-loi', 'khong-du', 'gioi-han', 'ban', 'loi', 'chua-lien-ket']

export function createNhatKy({ gw, bffToken, log, now = Date.now, recordName }: { gw: GwCall; bffToken: () => Promise<string>; log?: SimpleLog; now?: () => number; recordName?: RecordName }): NhatKyService {
  let prunedAt = -Infinity

  async function ghi(row: NhatKyWriteRow): Promise<void> {
    let svc: string
    try {
      svc = await bffToken()
      const p = recordName && row.ho_ten ? { ...row, ho_ten: await recordName(row.username) } : row
      await gw(svc, '/data/rpc/tro_ly_ghi', { method: 'POST', body: { p } })
    } catch (err) {
      log?.warn({ err, detail: (err as { detail?: unknown }).detail }, 'tro ly: log row not written')
      return
    }
    if (now() - prunedAt <= DAY) return
    prunedAt = now()
    try {
      await gw(svc, `/data/tro_ly_nhat_ky?at=lt.${new Date(now() - KEEP_DAYS * DAY).toISOString()}`, { method: 'DELETE' })
    } catch (err) {
      log?.warn({ err, detail: (err as { detail?: unknown }).detail }, 'tro ly: old log rows not deleted')
    }
  }

  // Filters are checked by the route (codes and fixed lists only).
  function doc(user: Pick<AuthUser, 'token'>, { donVi, kenh, ketQua, limit = 100 }: NhatKyFilter = {}): Promise<NhatKyRow[]> {
    const q = new URLSearchParams({ select: '*', order: 'at.desc,id.desc', limit: String(limit) })
    if (donVi) q.set('don_vi', `cs.{${donVi}}`)
    if (kenh) q.set('kenh', `eq.${kenh}`)
    if (ketQua) q.set('ket_qua', `eq.${ketQua}`)
    return gw(user.token, `/data/tro_ly_nhat_ky_xem?${q}`) as Promise<NhatKyRow[]>
  }

  // shortcut: the week's figures come from at most WEEK_ROWS rows; compute them in SQL if an organization asks more than that.
  function tuan(user: Pick<AuthUser, 'token'>): Promise<NhatKyTuanRow[]> {
    const q = new URLSearchParams({ select: 'lenh,cach,ket_qua,ms', kenh: 'neq.mcp', at: `gte.${new Date(now() - 7 * DAY).toISOString()}`, limit: String(WEEK_ROWS) })
    return gw(user.token, `/data/tro_ly_nhat_ky_xem?${q}`) as Promise<NhatKyTuanRow[]>
  }

  const xemDuoc = async (user: Pick<AuthUser, 'token'>): Promise<boolean> =>
    (await gw(user.token, '/data/rpc/tro_ly_xem_duoc', { method: 'POST', body: {} })) === true

  return { ghi, doc, tuan, xemDuoc }
}

const nth = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]

// The figures at the top of the log page: questions this week, share answered by a rule, answer time, unanswered questions.
// A help request (/tro-giup) counts in the total but is not an answered question: it would inflate the rule share.
export function thongKe(rows: NhatKyTuanRow[]): NhatKyThongKe {
  const answered = rows.filter((r) => r.lenh !== 'tro-giup' && (r.ket_qua === 'tra-loi' || r.ket_qua === 'khong-du'))
  const ms = answered.map((r) => r.ms).sort((a, b) => a - b)
  const mid = ms.length % 2 ? ms[(ms.length - 1) / 2] : (ms[ms.length / 2 - 1] + ms[ms.length / 2]) / 2
  return {
    tong: rows.length,
    theoLuat: answered.length ? Math.round((answered.filter((r) => r.cach === 'luat').length / answered.length) * 100) : null,
    trungViMs: ms.length ? mid : null,
    p95Ms: ms.length ? nth(ms, 0.95) : null,
    chuaTraLoi: rows.filter((r) => r.ket_qua === 'khong-du').length,
  }
}
