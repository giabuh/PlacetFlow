// SPDX-License-Identifier: Apache-2.0
import type { IdpOptions, IdpResponse } from '../infra/platform.ts'

export type TermKey =
  | 'hoSo'
  | 'deNghi'
  | 'vanBan'
  | 'quyTrinh'
  | 'nguoiGui'
  | 'nguoiDuyet'
  | 'nguoiNhan'
  | 'donVi'
  | 'phongBan'
  | 'hopViec'
  | 'phieu'
  | 'quay'

export type Terms = Record<TermKey, string>

export type OrgWords = {
  t: (key: TermKey) => string
  T: (key: TermKey) => string
}

export type OrgConfig = {
  orgName: string
  phone: string // for whoever has no account; '' when none was given
  terms: Terms
  printNationalHeader: boolean
}

export type OrgConfigRow = {
  ten_to_chuc?: string | null
  thuat_ngu?: Partial<Record<TermKey, string>> | null
  in_quoc_hieu?: boolean | null
  dien_thoai?: string | null
}

export type ValidatedOrgConfigRow = {
  ten_to_chuc: string | null
  thuat_ngu: Partial<Terms>
  in_quoc_hieu: boolean
  dien_thoai?: string | null // left out: the stored one stays
}

// ai: whether a model can help now, so the web offers only what works.
export type ConfigResponse = OrgConfig & { ai: boolean }

export type DemoOrg = 'truong' | 'doanh-nghiep'

export type PublicOrgResponse = {
  orgName: string
  phone: string
  terms: Terms
  mau: DemoOrg | null
}

export type VersionResponse = {
  version: string
}

export type MeResponse = {
  username: string
  roles: string[]
}

export type RoleRow = {
  ma: string
  ten: string
  phong_ban?: string | null
}

export type UnitRow = {
  ma_dv: string
  ten: string
  nhom_truong?: string | null
}

export type UnitLock = 'system' | 'shared' | 'unsupported' | null

export type UnitApprover = {
  id: string
  username: string
  name: string
  enabled: boolean
}

export type UnitSummary = {
  ma: string
  ten: string
  role: string | null
  approvers: UnitApprover[]
  members: number
  locked: UnitLock
  roleMissing: boolean
}

export type UnitsResponse = {
  rows: UnitSummary[]
  fallback: string
}

export type RoleKind = 'unit' | 'system' | 'custom'

export type RoleStep = { process: string; step: string }

export type RoleAdminRow = {
  ma: string
  ten: string
  phong_ban: string
  kind: RoleKind
  unit?: string
  holders: number | '100+' | null
  steps: RoleStep[] | null // the steps of the processes in use that name the role; null: could not be read
}

export type RoleAdminResponse = {
  rows: RoleAdminRow[]
  unlabeled: string[]
}

export type RoleRelabelResponse = {
  ma: string
  ten: string
  phong_ban: string
}

export type KeycloakUser = {
  id: string
  username: string
  firstName?: string
  lastName?: string
  email?: string
  enabled?: boolean
  emailVerified?: boolean
}

export type KeycloakRole = {
  id: string
  name: string
  description?: string
}

export type StaffRow = {
  ma_cb: string
  ho_ten?: string
  don_vi: string
  chuc_vu: string
}

export type UserRow = {
  id: string
  username: string
  firstName: string
  lastName: string
  email: string
  enabled: boolean
  roles: string[]
}

export type UserListRow = UserRow & {
  unit: string | null
  title: string
  hasPassword: boolean | null // null: not known
  full: boolean // may do everything (realm role admin): shown, never among `roles`, because it is not given or taken here
}

// `password` only when the caller asked for one: shown once, null when it could not be set.
export type CreatedUserResponse = UserRow & { password?: string | null }

export type UsersResponse = {
  rows: UserListRow[]
  total: number
}

export type UserEnabledConflictResponse = {
  code: 'DANG_DUYET'
  message: string
  units: { id: string; name: string }[]
  openTasks: number | null
  openTasksMore: boolean
}

// `password` only when the server made it: shown once.
export type PasswordResponse = {
  ok: true
  password?: string
}

export type WarnLogger = {
  warn: (obj: unknown, msg: string) => void
}

export type KeycloakCallOptions = {
  password?: boolean
  notFound?: string
}

export type KeycloakClient = <T = unknown>(
  req: { log: WarnLogger },
  path: string,
  opts?: IdpOptions,
  options?: KeycloakCallOptions,
) => Promise<IdpResponse<T>>
