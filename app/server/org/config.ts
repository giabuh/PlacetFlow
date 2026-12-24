// SPDX-License-Identifier: Apache-2.0
// Reading the settings row. Cached 30 seconds for the words on screens; a paper reads it fresh, because the name it prints
// is sealed and could not be corrected.
import { DEMO_DATA } from '../workflow/templates.ts'
import type { gw as platformGw } from '../infra/platform.ts'
import type { HttpError } from '../errors.ts'
import { configFrom } from './terms.ts'
import { DEMO_ORG, ENTERPRISE_NAME } from './demo.ts'
import type { OrgConfig, OrgConfigRow, WarnLogger } from './types.ts'
// The name printed on papers when api.cau_hinh holds none.
export const ORG_NAME = process.env.ORG_NAME || process.env.SCHOOL_NAME || (DEMO_DATA ? (DEMO_ORG === 'doanh-nghiep' ? ENTERPRISE_NAME : 'TRƯỜNG ĐẠI HỌC PLACETFLOW (BẢN DEMO)') : '')
// A company's internal approval slip does not carry the national header; a public body's papers do.
export const NATIONAL_HEADER = !(DEMO_DATA && DEMO_ORG === 'doanh-nghiep')
const TTL = 30_000
const ROW = '/data/cau_hinh?select=ten_to_chuc,thuat_ngu,in_quoc_hieu,dien_thoai&limit=1'

// Who may change the name and the words (D64): the directors, and the system administrator, who gives out every role anyway.
export const CONFIG_ROLES = ['ban-giam-doc', 'quan-tri-he-thong']
export const mayConfigure = (roles: readonly string[]): boolean => CONFIG_ROLES.some((r) => roles.includes(r))

let cached: { value: OrgConfig; at: number } | null = null // { value, at }

// value: what a PUT just stored. It stays as the last known value, but the next read goes to the database.
export function clearConfigCache(value: OrgConfig | null = null): void {
  cached = value ? { value, at: 0 } : null
}

export async function readConfig(gw: typeof platformGw, svc: string): Promise<OrgConfig> {
  const [row] = await gw<OrgConfigRow[]>(svc, ROW)
  return configFrom(row, ORG_NAME, NATIONAL_HEADER)
}

export async function loadConfig(gw: typeof platformGw, svc: string | null, log: WarnLogger = console): Promise<OrgConfig> {
  if (cached && Date.now() - cached.at < TTL) return cached.value
  try {
    const value = await readConfig(gw, svc as string)
    cached = { value, at: Date.now() }
    return value
  } catch (err) {
    log.warn({ err: (err as Error).message, detail: (err as HttpError).detail }, 'settings unavailable: using the last known values or the defaults')
    return cached?.value ?? configFrom(null, ORG_NAME, NATIONAL_HEADER)
  }
}
