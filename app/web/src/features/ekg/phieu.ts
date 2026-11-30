// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Data change tickets (Liên thông, luồng ghi) on the page: the words and badge tone of each state, each change as one line,
// and the connection levels in words. A late ticket is one the BFF marks quaHan (open past T.phieuQuaHanDays).
import { KEY } from './ban-do.ts'

export const STATE = {
  'cho-xac-nhan': { label: 'Chờ xác nhận', tone: 'wait' }, 'dang-ap-dung': { label: 'Đang áp dụng', tone: 'current' },
  'da-gui': { label: 'Đã gửi', tone: 'current' }, 'da-khop': { label: 'Đã khớp', tone: 'good' }, 'tu-choi': { label: 'Bị từ chối', tone: 'neutral' },
  'gui-loi': { label: 'Gửi lỗi', tone: 'bad' },
}
const LATE = { label: 'Quá hạn', tone: 'bad' }
export const stateOf = (p) => (p.quaHan ? LATE : STATE[p.trangThai] ?? { label: p.trangThai, tone: 'neutral' })
export const changeLines = (p) => p.truong.map((f) => (p.thaoTac === 'sua' && f.cu != null ? `${f.nhan}: ${f.cu} → ${f.moi}` : `${f.nhan}: ${f.moi}`))
// The row a ticket finds, "label = value" (or column name when no label); KEY spells the API's key field apart (ban-do.ts).
export const rowOf = (p) => `${p[KEY].nhan || p[KEY].cot} = ${p[KEY].giaTri}`
const SYSTEM_ACTORS = new Set(['he-thong', 'system', 'placetflow-bff', 'service-account-placetflow-bff'])
export const actorOf = (boi) => (!boi || SYSTEM_ACTORS.has(boi) ? 'Hệ thống' : boi)
export const levelCount = (sources, muc) => sources.filter((s) => s.muc === muc).length
// Mức 2's count: each read source once, without those that also take writes, since a source sits at its highest level.
export const readCount = (views, sources) => {
  const ghi = new Set(sources.filter((s) => s.muc === 'ghi').map((s) => s.view))
  return new Set(views.filter((v) => !ghi.has(v))).size
}
export const LEVEL = { tep: 'Mức 1 · Tải tệp', 'tu-doc': 'Mức 2 · Tự đọc', ghi: 'Mức 3 · Tự đọc và ghi' }
