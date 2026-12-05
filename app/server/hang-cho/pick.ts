// SPDX-License-Identifier: Apache-2.0
// Who is called next (spec section 7). Two classes, priority (task priority 60 and above) and normal, each in arrival
// order. After one priority call, up to xenKe normal calls go first while normal people wait; an empty class never
// blocks the other. Pure functions: the dispatcher and the "people ahead" figure run the same code.
import { UU_TIEN_UU_TIEN } from '../workflow/cong-khai.ts'

export type Cho = { taskId: string; uuTien: number; xenKe: number }
export const BAT_DAU = Number.MAX_SAFE_INTEGER
const uuTien = (c: Cho): boolean => c.uuTien >= UU_TIEN_UU_TIEN

// cho is in create-time order. sauUuTien: normal calls made since the last priority call of this group.
export function chon<T extends Cho>(cho: readonly T[], sauUuTien: number): T | null {
  const u = cho.find(uuTien), n = cho.find((c) => !uuTien(c))
  if (!u) return n ?? null
  if (!n) return u
  return sauUuTien >= u.xenKe ? u : n
}
export const sauKhiGoi = (sauUuTien: number, picked: Cho): number => (uuTien(picked) ? 0 : Math.min(sauUuTien + 1, BAT_DAU))

export function thuTu<T extends Cho>(cho: readonly T[], sauUuTien: number): T[] {
  const rest = [...cho], out: T[] = []
  let s = sauUuTien
  for (let c = chon(rest, s); c; c = chon(rest, s)) { out.push(c); rest.splice(rest.indexOf(c), 1); s = sauKhiGoi(s, c) }
  return out
}

export type Dem = { cua(nhom: string): number; goi(nhom: string, picked: Cho): void }
// shortcut: the counters live in this process, so they restart with the BFF and assume one replica; move to SQL when it runs more than one.
export function createDem(): Dem {
  const m = new Map<string, number>()
  return { cua: (nhom) => m.get(nhom) ?? BAT_DAU, goi: (nhom, picked) => { m.set(nhom, sauKhiGoi(m.get(nhom) ?? BAT_DAU, picked)) } }
}
