// SPDX-License-Identifier: Apache-2.0
import type { GwOptions, bffToken } from '../infra/platform.ts'

export type SourceGw = (token: string, path: string, opts?: GwOptions) => Promise<unknown>

export type SourceColumnKind = 'text' | 'number' | 'boolean'

export type SourceColumn = {
  nhan?: string
  kieu: SourceColumnKind | string
  thu_tu?: number | null | unknown
  gia_tri?: Record<string, string | unknown>
}

export type SourceDef = {
  view?: string
  nhan?: string
  phong_ban?: string
  cot?: Record<string, SourceColumn>
  ca_nhan?: boolean
  cot_nhom_duyet?: string[] | null
}

export type SourceRegistry = Record<string, SourceDef>

export type LinkedField = {
  label: string | undefined
  value: string
}

export type LinkedBlock = {
  name: string
  source: string | undefined
  department: string | undefined
  found: boolean
  fields: LinkedField[]
}

export type RuleResult = {
  ok: boolean
  reasons: string[]
}

export type StaffField = {
  id: string | null
  name: string | null
  value: unknown
}

export type StaffStep = {
  step: string | null
  fields: StaffField[]
}

export type TypedVariable =
  | { name: string; type: 'boolean'; value: boolean }
  | { name: string; type: 'long' | 'double'; value: number }
  | { name: string; type: 'string'; value: string }

export type LookupSpec = {
  order?: number
  name: string
  view: string
  column: string
  from: string
}

export type LookupDeps = {
  gw: SourceGw
  bffToken: typeof bffToken
}

export type LookupLog = {
  info: (obj: Record<string, unknown>, msg: string) => void
}

export type OrgUnitRow = {
  ma_dv: string
  ten: string
}

export type OrgRoleRow = {
  ma: string
  ten: string
}
