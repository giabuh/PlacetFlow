// SPDX-License-Identifier: Apache-2.0
// Uploaded CSV files as sources (Liên thông mức 1 "Tải tệp"): what an upload would change and what refuses it. Pure: rows
// in, counts and sentences out. A row is an array of text in the file's column order.
import { parseConcept } from './concepts.js'

const clean = (v) => String(v ?? '').trim()
// A Vietnamese tax code: 10 digits, or 13 for a branch (0101234567-001).
const taxCodeOk = (v) => [10, 13].includes(clean(v).replace(/\D/g, '').length)

// key: the index of the registered key column, or -1 before registration (rows are then compared whole).
export function khacBiet(oldRows, newRows, key = -1) {
  const id = (r) => (key >= 0 ? clean(r[key]) : JSON.stringify(r))
  const before = new Map(oldRows.map((r) => [id(r), JSON.stringify(r)]))
  const after = new Map(newRows.map((r) => [id(r), JSON.stringify(r)]))
  let them = 0
  let sua = 0
  for (const [k, v] of after) {
    if (!before.has(k)) them++
    else if (before.get(k) !== v) sua++
  }
  return { them, bot: [...before.keys()].filter((k) => !after.has(k)).length, sua }
}

export const cotDoi = (oldNames, newNames) => ({
  them: newNames.filter((n) => !oldNames.includes(n)), thieu: oldNames.filter((n) => !newNames.includes(n)) })

// registration: { khoa, khai_niem } of the source, or null before it is registered. Lines count the header as line 1.
export function kiemTep({ columns, rows }, registration) {
  if (!registration) return []
  const names = columns.map((c) => c.name)
  const k = names.indexOf(registration.khoa)
  if (k < 0) return [`Thiếu cột khóa "${registration.khoa}" của nguồn đã đăng ký`]
  const problems = []
  const seen = new Map()
  rows.forEach((r, i) => {
    const v = clean(r[k])
    if (!v) problems.push([i, `Dòng ${i + 2}: cột khóa trống`])
    else if (seen.has(v)) problems.push([i, `Dòng ${i + 2}: khóa "${v}" trùng dòng ${seen.get(v)}`])
    else seen.set(v, i + 2)
  })
  for (const [column, concept] of Object.entries(registration.khai_niem ?? {})) {
    const c = names.indexOf(column)
    if (c < 0 || parseConcept(concept)?.concept !== 'taxCode') continue
    rows.forEach((r, i) => {
      const v = clean(r[c])
      if (v && !taxCodeOk(v)) problems.push([i, `Dòng ${i + 2}: mã số thuế "${v}" phải có 10 hoặc 13 chữ số`])
    })
  }
  return problems.sort((a, b) => a[0] - b[0]).map(([, text]) => text)
}
