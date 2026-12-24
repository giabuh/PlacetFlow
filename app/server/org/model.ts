// SPDX-License-Identifier: Apache-2.0
// Pure rules for units and roles, shared by units.ts and users.ts.
import type { UnitLock, UnitRow } from './types.ts'

type UnitLike = Pick<UnitRow, 'ma_dv' | 'nhom_truong'>

export const CODE = /^[a-z0-9_-]{1,60}$/
export const isProtected = (code: string): boolean => ['admin', 'nhan-vien', 'ban-giam-doc', 'quan-tri-quy-trinh', 'quan-tri-he-thong', 'offline_access', 'uma_authorization'].includes(code) || code.startsWith('default-roles-')

export const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()

export function slug(text: string, fallback: string): string {
  const s = plain(text)
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 40).replace(/-+$/, '')
  return s || fallback
}

export function uniqueCode(base: string, taken: ReadonlySet<string>, max = 60): string {
  const cut = (b: string, suffix: string) => b.slice(0, max - suffix.length).replace(/-+$/, '') + suffix
  let code = cut(base, '')
  for (let n = 2; taken.has(code); n++) code = cut(base, `-${n}`)
  return code
}

export function lockOf(unit: UnitLike, units: readonly UnitLike[]): UnitLock {
  const role = unit.nhom_truong
  if (!role) return null
  if (isProtected(role)) return 'system'
  if (units.some((u) => u.ma_dv !== unit.ma_dv && u.nhom_truong === role)) return 'shared'
  return CODE.test(role) ? null : 'unsupported'
}

export const managedRoles = (units: readonly UnitLike[]): Set<string> => new Set(units.filter((u) => u.nhom_truong && lockOf(u, units) === null).map((u) => u.nhom_truong!))
