// SPDX-License-Identifier: Apache-2.0
// A public service has one way in, its number page. replace() leaves no dead entry for Back to return to.
export function diVaoSo(p: { congKhai?: string | null } | null, thay: (hash: string) => void): boolean {
  if (!p?.congKhai) return false
  thay(`#/lay-so/${encodeURIComponent(p.congKhai)}`)
  return true
}
