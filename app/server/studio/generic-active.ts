// SPDX-License-Identifier: Apache-2.0
// Which definition of a released application new cases start on. The engine cannot tell: its latest version of a key may
// belong to a publication that never finished, or to one that was rolled back.
import { HttpError } from '../errors.ts'
import type { TermKey } from '../org/types.ts'
import { isStudioKey, keyOf } from '../workflow/system.ts'
import type { GwCall } from '../workflow/types.ts'

type Active = { app: string; revision: number; key: string; definition: string }
const activeReleases = (gw: GwCall, svc: string, keys: string[]) =>
  gw(svc, '/data/rpc/studio_active', { method: 'POST', body: { p_keys: keys } }) as Promise<Active[]>

// The engine's latest definitions with those of released applications replaced by the active ones. Enrollment and
// unfinished releases drop out. log: told about an active definition the engine no longer has.
export async function startableNow<D extends { id: string; key: string }>(gw: GwCall, svc: string, latest: D[], log?: { warn: (o: object, m: string) => void }): Promise<D[]> {
  const keys = [...new Set(latest.map((d) => d.key).filter(isStudioKey))]
  if (!keys.length) return latest
  const byId = new Map(latest.map((d) => [d.id, d]))
  const active = await Promise.all((await activeReleases(gw, svc, keys)).map(async ({ definition }) => byId.get(definition) ??
    await (gw(svc, '/workflow/repository/process-definitions/' + encodeURIComponent(definition)) as Promise<D & { suspended?: boolean }>).catch((err) => {
      // Only a missing definition is skipped. An outage must not look like an application nobody published.
      if ((err as { status?: number }).status !== 404) throw err
      log?.warn({ err, definition }, 'active release missing from the engine')
      return null
    })))
  return [...latest.filter((d) => !isStudioKey(d.key)), ...active.filter((d) => d !== null && !(d as { suspended?: boolean }).suspended) as D[]]
}

// Refuses to start a case on anything but the active release. Ordinary processes pass.
export async function requireActive(gw: GwCall, svc: string, definition: string, W: (key: TermKey) => Promise<string>): Promise<void> {
  if (!isStudioKey(definition)) return
  const [active] = await activeReleases(gw, svc, [keyOf(definition)!])
  if (!active) throw new HttpError(403, `${await W('quyTrinh')} này chưa được đưa vào sử dụng`)
  if (active.definition !== definition) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}
