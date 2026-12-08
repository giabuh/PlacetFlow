// SPDX-License-Identifier: Apache-2.0
// The groups an install of this pack would create that are not there yet: the pack's own and the head group of each new unit.
// Names mirror org/units.ts (truong-<unit>), so the step that drafts processes can check against them before anything is written.
import { slug, uniqueCode } from '../org/model.ts'
import type { RoleRow } from '../org/types.ts'
import type { ParsedPack } from './types.ts'

export function futureRoles(pack: ParsedPack, now: { roles: string[]; units: Array<{ ma_dv: string; nhom_truong: string | null }> }): RoleRow[] {
  const taken = new Set([...now.roles, ...now.units.map((u) => u.nhom_truong).filter(Boolean) as string[]])
  // A unit that already has a head group keeps it; install makes one for any other unit given a head.
  const headed = new Set(now.units.filter((u) => u.nhom_truong).map((u) => u.ma_dv))
  const out: RoleRow[] = pack.roles.filter((r) => !taken.has(r.ma)).map((r) => ({ ma: r.ma, ten: r.ten, phong_ban: '' }))
  for (const r of out) taken.add(r.ma)
  for (const u of pack.units) {
    if (!u.truong || headed.has(u.ma)) continue
    const ma = uniqueCode(`truong-${slug(u.ma, 'don-vi')}`, taken)
    taken.add(ma)
    out.push({ ma, ten: `Trưởng ${u.ten}`, phong_ban: u.ten })
  }
  return out
}
