// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the confirmation card page (#/xac-nhan/:id): what the card's lines, its results and its expiry read as.

// before → after when the card knows the old value, else just the value; full values, never cut.
export function linesOf(card) {
  return (card?.lines ?? []).map((l) => ({ label: l.label, text: l.before == null || l.before === '' ? String(l.after ?? '') : `${l.before} → ${l.after ?? ''}` }))
}

// One row per call: status null means the call never ran (an earlier one failed).
export function resultRows(results) {
  return (results ?? []).map((r) => {
    const call = `${r.method} ${r.path}`
    if (r.status == null) return { call, tone: 'neutral', text: 'chưa chạy' }
    if (r.status >= 200 && r.status < 300) return { call, tone: 'good', text: 'xong' }
    return { call, tone: 'bad', text: r.message || `lỗi ${r.status}` }
  })
}

// "Hết hạn sau 12 phút" (rounded up), or that it has expired; now is in ms like expiresAt.
export function expiresText(expiresAt, now = Date.now()) {
  const left = expiresAt - now
  if (!(left > 0)) return 'Thẻ đã hết hạn'
  return `Hết hạn sau ${Math.ceil(left / 60000)} phút`
}
