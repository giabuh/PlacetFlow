// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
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

// Page buttons: all of them up to 7 pages, else first, last and the current page's neighbours; null marks a gap.
export function pageWindow(page, pages) {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const keep = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  return keep.flatMap((n, i) => (i && n - keep[i - 1] > 1 ? [null, n] : [n]))
}
