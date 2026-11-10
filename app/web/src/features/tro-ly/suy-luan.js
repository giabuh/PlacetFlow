// SPDX-License-Identifier: Apache-2.0
// The assistant's live reading on the web (GET /api/tro-ly/suy-luan): the stream read event by event, the steps kept in
// order, and the small graph each finished step lights. Pure but for the read; the box (HoiDap.vue) shows them.
import { parseSse } from '../ban-sao/stream.js'

export const NO_ANSWER = 'Trợ lý chưa trả lời được, hãy thử lại'

// Reads the stream until the answer: each `buoc` to onBuoc, `ket-qua` resolves, `loi` rejects with its message.
export async function docSuyLuan({ open, onBuoc, signal }) {
  const reader = (await open(signal)).getReader()
  const decoder = new TextDecoder()
  let rest = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    const parsed = parseSse(rest + decoder.decode(value, { stream: true }))
    rest = parsed.rest
    for (const { event, data } of parsed.events) {
      if (event === 'buoc') onBuoc(data)
      else if (event === 'ket-qua') { reader.cancel().catch(() => {}); return data }
      else if (event === 'loi') { reader.cancel().catch(() => {}); throw new Error(data?.message || NO_ANSWER) }
    }
  }
  throw new Error(NO_ANSWER)
}

// A step event replaces the earlier event of the same step, else it joins the end.
export function apBuoc(list, e) {
  if (!e?.ma) return list
  const i = list.findIndex((s) => s.ma === e.ma)
  return i < 0 ? [...list, e] : list.map((s, k) => (k === i ? { ...s, ...e } : s))
}

// The graph's columns, in the order the steps came: the nodes a finished step read (at most 3), or one waiting dot for a
// step still running. A node already shown in an earlier column is not drawn twice.
export function cotDoThi(list) {
  const seen = new Set()
  const cols = []
  for (const s of list) {
    if (s.trangThai === 'dang') { cols.push({ ma: s.ma, cho: true, nut: [] }); continue }
    const nut = (s.nut ?? []).filter((n) => n?.key && !seen.has(n.key)).slice(0, 3)
    nut.forEach((n) => seen.add(n.key))
    if (nut.length) cols.push({ ma: s.ma, cho: false, nut })
  }
  return cols
}

// Positions in a 640 × 170 box: columns spread from left to right, the nodes of a column stacked around the middle.
export function viTri(cols, { w = 640, h = 170, pad = 48 } = {}) {
  const n = cols.length
  return cols.map((c, i) => {
    const x = n === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (n - 1)
    const m = Math.max(c.nut.length, 1)
    return { ...c, x, nut: c.nut.map((nd, j) => ({ ...nd, x, y: h / 2 + (j - (m - 1) / 2) * 46 })), y: h / 2 }
  })
}
