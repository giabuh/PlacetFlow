// SPDX-License-Identifier: Apache-2.0
// What the hall screen announces (spec section 18.3). The server sends the latest five calls, latest first.
import type { ManHinh } from '../../../../server/dich-vu/types.ts'

type Goi = ManHinh['goi'][number]
const dauVet = (g: Goi): string => `${g.so}|${g.luc}`

// Calls in `sau` that `truoc` did not have, oldest first. A repeat call renews its time, so it is announced again.
// The first answer announces nothing: a screen switched on at noon must not read out the morning.
export function goiMoi(truoc: Goi[] | null, sau: Goi[]): Goi[] {
  if (!truoc) return []
  const cu = new Set(truoc.map(dauVet))
  return sau.filter((g) => !cu.has(dauVet(g))).reverse()
}

// ?dv=a,b: the service codes this screen shows.
export const dvTuDiaChi = (search: string): string[] =>
  (new URLSearchParams(search).get('dv') ?? '').split(',').map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,40}$/.test(s)).slice(0, 10)
