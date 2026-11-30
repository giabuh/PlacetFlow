// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The roles a process can be managed by, and the default manager of a new one. Shared by the form and the canvas.
import { words } from '../../../core/terms.ts'
import { roleLabel } from './labels.ts'
const ADMIN = 'quan-tri-quy-trinh'
const SUPER_ADMIN = 'admin'
export const roleChoices = (catalogRoles) => catalogRoles.filter((r) => r.ma !== ADMIN && r.ma !== SUPER_ADMIN)
// §9.2 step 1. Only roles the catalog lists count, which leaves out Keycloak's built-in roles.
export function defaultManager(userRoles, catalogRoles) {
  const held = roleChoices(catalogRoles).filter((r) => userRoles.includes(r.ma))
  return (held.find((r) => String(r.phong_ban ?? '').trim()) ?? held.find((r) => r.ma !== 'nhan-vien'))?.ma ?? null
}
// A role code reads as the role's name (model/labels.js roleLabel); a code the org lacks reads as a missing group, never the code.
export const roleNamer = (roles = [], w = words) => (code) => roleLabel({ roles, words: w }, code)
