// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The waiting line of a request's tracking page: pure, so the wording is tested without a page.
import { dateTime } from '../../core/format.ts'

const DAY = 864e5

// "Đang chờ <bước> từ <ngày giờ> (n ngày)"; running (no open task yet) says the system is checking; nothing to say once done or when the time is unknown.
export function waitingLine(tl, now = Date.now()) {
  if (!tl || tl.done) return ''
  if (tl.running) return 'Hệ thống đang kiểm tra hồ sơ'
  const since = Date.parse(tl.waitingSince)
  if (!Number.isFinite(since)) return ''
  const days = Math.max(0, Math.floor((now - since) / DAY))
  return `Đang chờ ${tl.status} từ ${dateTime(tl.waitingSince)} (${days ? `${days} ngày` : 'dưới 1 ngày'})`
}
