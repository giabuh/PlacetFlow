// SPDX-License-Identifier: Apache-2.0
// Groups a pack is about to create, sent by the browser to the assistant and the canvas check only (never deploy), so a draft can name them.
import { HttpError } from '../errors.ts'
import { CODE } from '../org/model.ts'
import type { RoleRow } from '../org/types.ts'

const MAX_ROLES = 200
const BAD = 'Danh sách nhóm sắp tạo không hợp lệ'
const text = (v: unknown, min: number, max: number): v is string => typeof v === 'string' && [...v].length >= min && [...v].length <= max && !/\p{Cc}/u.test(v)

export function readPendingRoles(raw: unknown): RoleRow[] {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw) || raw.length > MAX_ROLES) throw new HttpError(400, BAD)
  const seen = new Map<string, RoleRow>()
  for (const r of raw as Array<Record<string, unknown> | null>) {
    if (!r || typeof r !== 'object' || typeof r.ma !== 'string' || !CODE.test(r.ma) || r.ma === 'admin' || !text(r.ten, 1, 100)
      || (r.phong_ban !== undefined && !text(r.phong_ban, 0, 80))) throw new HttpError(400, BAD)
    if (!seen.has(r.ma)) seen.set(r.ma, { ma: r.ma, ten: r.ten, ...(r.phong_ban !== undefined && { phong_ban: r.phong_ban }) })
  }
  return [...seen.values()]
}
