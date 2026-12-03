// SPDX-License-Identifier: Apache-2.0
// Who may manage a process: an administrator who belongs to one of the groups the BPMN names in `quanLyNhom`.
// Pure functions; the routes in index.ts decide which roles and managers to pass in.
export const ADMIN_ROLE = 'quan-tri-quy-trinh'
// The one refusal for anyone without ADMIN_ROLE, on every administration route.
export const NOT_ADMIN = 'Chỉ quản trị quy trình được dùng chức năng này'

// A process that declares no managers (older BPMN) can be managed by any administrator.
export function manages(roles: readonly string[], managers: readonly string[]): boolean {
  if (!roles.includes(ADMIN_ROLE)) return false
  return managers.length === 0 || managers.some((g) => roles.includes(g))
}

// Why an upload must be refused, in the words shown to the uploader, or null when it is allowed.
//   deployedManagers: managers of the version now deployed under this key, or null when the key is new.
//   uploadedManagers: managers the uploaded BPMN declares.
export function uploadRefusal({ roles, key, deployedManagers, uploadedManagers, label = (g) => g }: {
  roles: readonly string[]
  key: string
  deployedManagers: readonly string[] | null
  uploadedManagers: readonly string[]
  label?: (group: string) => string
}): string | null {
  if (!roles.includes(ADMIN_ROLE)) return NOT_ADMIN
  if (deployedManagers) {
    // The current owner decides; the new version may name other managers (handing the process over).
    if (manages(roles, deployedManagers)) return null
    return `Quy trình ${key} do nhóm ${deployedManagers.map(label).join(', ')} quản lý`
  }
  // A new key: nobody may create a process and assign it to a department they are not in.
  if (uploadedManagers.length === 0 || uploadedManagers.some((g) => roles.includes(g))) return null
  return `Quy trình mới chỉ được giao cho nhóm bạn thuộc về (${uploadedManagers.map(label).join(', ')})`
}
