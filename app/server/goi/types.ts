// SPDX-License-Identifier: Apache-2.0
import type { RoleRow, TermKey } from '../org/types.ts'

export type PackFile = {
  name: string
  content: string
}

export type CsvRow<K extends string = string> = { line: number } & Record<K, string>

export type PackOrg = {
  orgName: string
  terms: Partial<Record<TermKey, string>>
  printNationalHeader: boolean
}

export type PackUnit = {
  line: number
  ma: string
  ten: string
  truong: string
}

export type PackPerson = {
  line: number
  ma: string
  hoTen: string
  firstName: string
  lastName: string
  donVi: string
  chucVu: string
  email: string
  roles: string[]
}

export type PackBudget = {
  line: number
  donVi: string
  hanMuc: number
  nguong: number
}

export type PackSource = {
  tep: string
  ten: string
  donVi: string
  soDong: number
  csv: string
}

export type PackPlugin = {
  id: string
  minVersion: string
}

export type PackRole = {
  ma: string
  ten: string
}

export type PackProcess = {
  key: string
  files: PackFile[]
}

export type PackTruyenThong = {
  cheDo?: 'sandbox' | 'facebook'
  pageName?: string
  nguonSlug?: string
  quyCheMa?: string
  quyTrinhDuyet?: string
  quyTrinhKhach?: string
  nhomTiepKhach?: string
  batKenhKhach?: boolean
  nguoiNhanMacDinh?: string
  giongVan?: string
  tuCam?: string[]
  mauTraLoiCongKhai?: string
  mauDuPhong?: string
  briefMau?: string[]
}

export type ParsedPack = {
  org: PackOrg | null
  units: PackUnit[]
  people: PackPerson[]
  budgets: PackBudget[]
  sources: PackSource[]
  plugins: PackPlugin[]
  roles: PackRole[]
  description: string
  truyenThong?: PackTruyenThong | null
  quyCheTruyenThong?: string
  packages: PackProcess[]
  problems: string[]
  warnings: string[]
}

export type SuggestedProcess = {
  ten: string
  lyDo: string
  nguoiDuyet: string
  moTaVe: string
}

export type GoiDeXuatResponse = {
  processes: SuggestedProcess[]
  notes: string[]
}

export type InstalledAccount = {
  ma: string
  hoTen: string
  matKhau: string
}

export type GoiInstallResponse =
  | { ok: true; done: string[]; accounts: InstalledAccount[] }
  | { ok: false; message: string; done: string[]; accounts: InstalledAccount[] }

export type GoiPreviewResponse = {
  ok: boolean
  problems: string[]
  warnings: string[]
  org: { orgName: string; current: string } | null
  units: Array<{ ma: string; ten: string; truong: string; status: 'new' | 'update' }>
  people: Array<{ ma: string; hoTen: string; donVi: string; chucVu: string; roles: string[]; status: 'new' | 'update' }>
  budgets: Array<{ donVi: string; hanMuc: number; nguong: number }>
  sources: Array<{ ten: string; donVi: string; soDong: number }>
  processes: Array<{ key: string; name: string; status: 'new' | 'update' }>
  hasDescription: boolean
  roles: RoleRow[] // groups the pack will create that do not exist yet
}

export type RouteCallResult = {
  status: number
  body: Record<string, unknown> | null
}

export type RouteCall = (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, body?: unknown) => Promise<RouteCallResult>
