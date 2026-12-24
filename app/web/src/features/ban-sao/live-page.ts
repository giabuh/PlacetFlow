// SPDX-License-Identifier: Apache-2.0
// Pure parts of the live screens: what an event reads like on the wall, which applications find room, and the reload throttle.
import type { BanSaoHomNayResponse, BanSaoHomNaySuKien } from '../../../../server/ekg/types.ts'
import { T, t } from '../../core/terms.ts'

export const PULSE_MS = 4000
export const RELOAD_GAP_MS = 2000
export const TILES = 9

const RESULT: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
export const eventText = (e: Pick<BanSaoHomNaySuKien, 'buoc' | 'ketQua'>): string => (e.ketQua === null ? `${T('deNghi')} mới` : `${RESULT[e.ketQua] ?? 'Đã xử lý'}${e.buoc ? ` · ${e.buoc}` : ''}`)

// The busiest first; the rest are a number, because smaller tiles could not be read across a room.
export function tilesOf(apps: BanSaoHomNayResponse['ungDung']): { shown: BanSaoHomNayResponse['ungDung']; more: number } {
  const sorted = [...apps].sort((a, b) => b.dangChay - a.dangChay || b.xong - a.xong || a.name.localeCompare(b.name, 'vi'))
  return { shown: sorted.slice(0, TILES), more: Math.max(0, sorted.length - TILES) }
}
export const moreText = (n: number): string => `và ${n} ứng dụng khác, ít ${t('hoSo')} hơn`

// Runs fn at once, or once more at the end of the gap when asked again inside it. now and later are injectable for tests.
export function throttle(fn: () => unknown, gap = RELOAD_GAP_MS, now: () => number = Date.now, later: (cb: () => void, ms: number) => ReturnType<typeof setTimeout> | number = setTimeout): (() => void) & { cancel: () => void } {
  let last = -Infinity
  let waiting = false
  let timer: ReturnType<typeof setTimeout> | number | null = null
  let off = false
  const run = () => { timer = null; if (off) return; last = now(); waiting = false; fn() }
  const call = () => {
    if (waiting) return
    const left = last + gap - now()
    if (left <= 0) return run()
    waiting = true
    timer = later(run, left)
  }
  call.cancel = () => { off = true; clearTimeout(timer as ReturnType<typeof setTimeout>) }
  return call
}
