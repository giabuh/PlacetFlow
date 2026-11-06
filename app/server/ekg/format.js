// SPDX-License-Identifier: Apache-2.0
// How impact numbers read on screen and in the summary. The summary's number guard compares these exact strings, so every
// factor text is built with them.
export const LEVELS = ['thap', 'trung-binh', 'cao', 'nghiem-trong']
export const LEVEL_LABEL = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }
export const highest = (levels) => levels.reduce((top, l) => (l && (top === null || LEVELS.indexOf(l) > LEVELS.indexOf(top)) ? l : top), null)

export function vnd(n) {
  const r = Math.round(n)
  return `${r < 0 ? '-' : ''}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`
}
// Floored, so "92%" never claims more than was used; the epsilon keeps 1.2 from reading 119%.
export const pct = (x) => `${Math.floor(x * 100 + 1e-9)}%`
export const day = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
export const month = (d) => `${d.slice(5, 7)}/${d.slice(0, 4)}`
