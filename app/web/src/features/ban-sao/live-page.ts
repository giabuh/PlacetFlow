// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure parts of the live screen (spec 10, C4 and Decision 12): which nodes pulse, the ticker line, the counters and the
// skeleton reload throttle.
import { t } from '../../core/terms.ts'

export const PULSE_MS = 4000
export const TICKER_LINES = 8
export const RELOAD_GAP_MS = 2000

const RESULT = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const COUNTER = { gui: 'gui', duyet: 'duyet', 'tu-choi': 'tuChoi', 'bo-sung': 'boSung' }
export const newCounters = () => ({ gui: 0, duyet: 0, tuChoi: 0, boSung: 0 })

// Process:<quyTrinh> and Step:<quyTrinh>:<buoc> of an event; keys the skeleton does not draw are ignored.
export function pulseKeys(e, known) {
  const keys = e?.loai === 'gui' ? [`Process:${e.quyTrinh}`] : e?.loai === 'quyet-dinh' ? [`Process:${e.quyTrinh}`, `Step:${e.quyTrinh}:${e.buoc}`] : []
  return keys.filter((k) => known.has(k))
}

export function count(counters, e) {
  const field = e?.loai === 'gui' ? 'gui' : e?.loai === 'quyet-dinh' ? COUNTER[e.ketQua] : undefined
  return field ? { ...counters, [field]: counters[field] + 1 } : counters
}

// `labels` maps node key to label. A raw key is never shown: an unknown step drops its part, an unknown process gives the
// generic line. null = the event has no line (chao, unknown).
export function tickerText(e, labels) {
  const process = labels.get(`Process:${e?.quyTrinh}`)
  if (e?.loai === 'gui') return process ? `Có ${t('deNghi')} mới: ${process}` : `Có ${t('deNghi')} mới`
  if (e?.loai === 'quyet-dinh') {
    const result = RESULT[e.ketQua] ?? 'Đã xử lý'
    const step = labels.get(`Step:${e.quyTrinh}:${e.buoc}`)
    return process ? `${process}${step ? ` · ${step}` : ''}: ${result}` : `Một quyết định: ${result}`
  }
  return e?.loai === 'dong-bo' ? 'Đồ thị vừa cập nhật' : null
}

// Newest first, at most `max` lines.
export const pushLine = (lines, line, max = TICKER_LINES) => [line, ...lines].slice(0, max)

// Runs fn at once, or once more at the end of the gap when asked again inside it. now and later are injectable for tests.
export function throttle(fn, gap = RELOAD_GAP_MS, now = Date.now, later = setTimeout) {
  let last = -Infinity
  let waiting = false
  let timer = null
  let off = false
  const run = () => { timer = null; if (off) return; last = now(); waiting = false; fn() }
  const call = () => {
    if (waiting) return
    const left = last + gap - now()
    if (left <= 0) return run()
    waiting = true
    timer = later(run, left)
  }
  call.cancel = () => { off = true; clearTimeout(timer) }
  return call
}
