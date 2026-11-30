// SPDX-License-Identifier: Apache-2.0
// Pure parts of the live screen (spec 10, C4 and Decision 12): which nodes pulse, the ticker line, the counters and the
// skeleton reload throttle.
import type { LiveEventInput } from '../../../../server/ekg/types.ts'
import { t } from '../../core/terms.ts'

export type LiveCounters = { gui: number; duyet: number; tuChoi: number; boSung: number }
export type CounterKey = keyof LiveCounters

export const PULSE_MS = 4000
export const TICKER_LINES = 8
export const RELOAD_GAP_MS = 2000

const RESULT: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
const COUNTER: Record<string, CounterKey> = { gui: 'gui', duyet: 'duyet', 'tu-choi': 'tuChoi', 'bo-sung': 'boSung' }
export const newCounters = (): LiveCounters => ({ gui: 0, duyet: 0, tuChoi: 0, boSung: 0 })

// Process:<quyTrinh> and Step:<quyTrinh>:<buoc> of an event; keys the skeleton does not draw are ignored.
export function pulseKeys(e: LiveEventInput | null | undefined, known: Set<string>): string[] {
  const keys = e?.loai === 'gui' ? [`Process:${e.quyTrinh}`] : e?.loai === 'quyet-dinh' ? [`Process:${e.quyTrinh}`, `Step:${e.quyTrinh}:${e.buoc}`] : []
  return keys.filter((k) => known.has(k))
}

export function count(counters: LiveCounters, e: LiveEventInput | null | undefined): LiveCounters {
  const field = e?.loai === 'gui' ? 'gui' : e?.loai === 'quyet-dinh' ? COUNTER[e.ketQua as string] : undefined
  return field ? { ...counters, [field]: counters[field] + 1 } : counters
}

// `labels` maps node key to label. A raw key is never shown: an unknown step drops its part, an unknown process gives the
// generic line. null = the event has no line (chao, unknown).
export function tickerText(e: LiveEventInput | null | undefined, labels: Map<string, string>): string | null {
  const process = labels.get(`Process:${e?.quyTrinh}`)
  if (e?.loai === 'gui') return process ? `Có ${t('deNghi')} mới: ${process}` : `Có ${t('deNghi')} mới`
  if (e?.loai === 'quyet-dinh') {
    const result = RESULT[e.ketQua as string] ?? 'Đã xử lý'
    const step = labels.get(`Step:${e.quyTrinh}:${e.buoc}`)
    return process ? `${process}${step ? ` · ${step}` : ''}: ${result}` : `Một quyết định: ${result}`
  }
  return e?.loai === 'dong-bo' ? 'Đồ thị vừa cập nhật' : null
}

// Newest first, at most `max` lines.
export const pushLine = <T>(lines: T[], line: T, max = TICKER_LINES): T[] => [line, ...lines].slice(0, max)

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
