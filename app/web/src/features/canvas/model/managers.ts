// SPDX-License-Identifier: Apache-2.0
// The roles a process can be managed by, and the default manager of a new one. Shared by the form and the canvas.
import { words } from '../../../core/terms.ts'
import { roleLabel } from './labels.ts'
import type { CanvasCatalogRole, WordsLike } from './types.ts'

const ADMIN = 'quan-tri-quy-trinh'
const SUPER_ADMIN = 'admin'
export const roleChoices = <T extends CanvasCatalogRole>(catalogRoles: T[]): T[] => catalogRoles.filter((r) => r.ma !== ADMIN && r.ma !== SUPER_ADMIN)
// §9.2 step 1. Only roles the catalog lists count, which leaves out Keycloak's built-in roles.
export function defaultManager(userRoles: string[], catalogRoles: CanvasCatalogRole[]): string | null {
  const held = roleChoices(catalogRoles).filter((r) => userRoles.includes(r.ma))
  return (held.find((r) => String(r.phong_ban ?? '').trim()) ?? held.find((r) => r.ma !== 'nhan-vien'))?.ma ?? null
}
// A role code reads as the role's name (model/labels.ts roleLabel); a code the org lacks reads as a missing group, never the code.
export const roleNamer = (roles: CanvasCatalogRole[] | null | undefined = [], w: WordsLike = words): ((code: string) => string) => (code) => roleLabel({ roles, words: w }, code)
