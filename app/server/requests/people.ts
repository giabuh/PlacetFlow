// SPDX-License-Identifier: Apache-2.0
// The name of the person who sent a case, for whoever works on it: the staff list first, then the record of the sender that the case itself
// looked up (a student has no staff record), when the step may read it. Null: the login stands.
import type { gw as platformGw } from '../infra/platform.ts'
import type { SourceRegistry } from '../sources/types.ts'
import { parseLookups } from '../workflow/bpmn.ts'

const FULL_NAME = /^họ (và )?tên$/i
const quote = (v: string): string => `"${v.replace(/[\\"]/g, '\\$&')}"` // PostgREST in.(…) quoting

export async function staffNames(gw: typeof platformGw, svc: string, logins: readonly unknown[]): Promise<Map<string, string>> {
  const want = [...new Set(logins.filter((x): x is string => typeof x === 'string' && !!x))]
  if (!want.length) return new Map()
  // A list that cannot be read only costs the names.
  const rows = await gw<{ ma_cb: string; ho_ten?: string | null }[]>(svc, `/data/ns_can_bo?select=ma_cb,ho_ten&ma_cb=in.(${encodeURIComponent(want.map(quote).join(','))})`).catch(() => [])
  return new Map((Array.isArray(rows) ? rows : []).filter((r) => r.ho_ten?.trim()).map((r) => [r.ma_cb, r.ho_ten!.trim()]))
}

export function recordedName(objects: Record<string, unknown>, vars: Record<string, unknown>, sources: SourceRegistry, canRead: (id: string) => boolean): string | null {
  let lookups: ReturnType<typeof parseLookups>
  try { lookups = parseLookups(objects) } catch { return null }
  for (const l of lookups) {
    if (l.from !== 'initiator' || !Object.hasOwn(sources, l.view)) continue
    const column = Object.entries(sources[l.view]!.cot ?? {}).find(([, c]) => FULL_NAME.test(c.nhan?.trim() ?? ''))?.[0]
    const name = column && canRead(`${l.name}_${column}`) ? vars[`${l.name}_${column}`] : null
    if (typeof name === 'string' && name.trim()) return name.trim()
  }
  return null
}
