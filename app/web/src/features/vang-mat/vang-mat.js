// SPDX-License-Identifier: Apache-2.0
// What the "thử vắng mặt" page shows, as plain functions of the BFF answers (GET /api/vang-mat, /api/vang-mat/thu).
import { t } from '../../core/terms.js'

export const MAX_PEOPLE = 5
export const MAX_DAYS = 30

const MUC = { 'khong-ai': { tone: 'bad', text: 'Không ai giữ' }, 'mot-nguoi': { tone: 'wait', text: 'Một người' }, du: { tone: 'good', text: 'Đủ người' } }
export const mucBadge = (muc) => MUC[muc] ?? { tone: 'neutral', text: String(muc ?? '') }

// A role held by nobody or by one person needs a second holder before a leave.
export const needsHolder = (muc) => muc === 'khong-ai' || muc === 'mot-nguoi'

// The error text for the form, or null when it can be sent.
export function validInput({ nguoi, soNgay }) {
  if (!Array.isArray(nguoi) || nguoi.length < 1 || nguoi.length > MAX_PEOPLE) return `Chọn từ 1 đến ${MAX_PEOPLE} người`
  const n = typeof soNgay === 'string' && soNgay.trim() === '' ? NaN : Number(soNgay)
  if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) return `Số ngày từ 1 đến ${MAX_DAYS}`
  return null
}

// The one sentence under the result: who is away, how long, what stalls and what waits.
export function summary(result) {
  const { tac = 0, duKien = 0 } = result.tong ?? {}
  const who = (result.nguoi ?? []).map((p) => p.name || p.username).join(', ')
  const head = `Nếu ${who} vắng ${result.soNgay} ngày: `
  const waiting = `khoảng ${duKien} ${t('hoSo')} mới phải chờ thêm`
  if (tac && duKien) return `${head}${tac} ${t('hoSo')} đang chờ sẽ tắc, ${waiting}.`
  if (tac) return `${head}${tac} ${t('hoSo')} đang chờ sẽ tắc.`
  if (duKien) return `${head}không ${t('hoSo')} nào đang chờ bị tắc, ${waiting}.`
  return `${head}không ${t('hoSo')} nào bị tắc: việc chuyển sang người khác.`
}
