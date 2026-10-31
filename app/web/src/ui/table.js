// SPDX-License-Identifier: Apache-2.0
// Search and paging over rows already loaded; the API is not asked again.

export const plain = (text) => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase()

export function filterRows(rows, query, fields) {
  const q = plain(query).trim()
  if (!q) return rows
  return rows.filter((row) => fields(row).some((f) => plain(f).includes(q)))
}

export function pageOf(rows, page, size) {
  const total = rows.length
  const pages = Math.max(1, Math.ceil(total / size))
  const at = Math.min(Math.max(1, page), pages)
  const start = (at - 1) * size
  const slice = rows.slice(start, start + size)
  return { rows: slice, page: at, pages, from: total ? start + 1 : 0, to: start + slice.length, total }
}
