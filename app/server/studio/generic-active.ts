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

type Log = { warn: (o: object, m: string) => void }
type Def = { id: string; key: string; suspended?: boolean }
// active: the definition in use of a released application, null when the engine lost it, undefined when the store names none.
async function resolved<D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<{ newest: D; active?: D | null }[]> {
  const keys = [...new Set(latest.map((d) => d.key).filter(isStudioKey))]
  const active = new Map(keys.length ? (await activeReleases(gw, svc, keys)).map((r) => [r.key, r.definition]) : [])
  return Promise.all(latest.map(async (newest) => {
    const id = active.get(newest.key)
    if (id === undefined) return { newest }
    if (id === newest.id) return { newest, active: newest }
    return { newest, active: await (gw(svc, '/workflow/repository/process-definitions/' + encodeURIComponent(id)) as Promise<D>).catch((err) => {
      // Only a missing definition is told apart. An outage must not look like an application nobody published.
      if ((err as { status?: number }).status !== 404) throw err
      log?.warn({ err, definition: id }, 'active release missing from the engine')
      return null
    }) }
  }))
}

// The engine's newest definitions, one per key, with those of released applications replaced by the active ones, in the order given.
// closed: the application stays for people with cases, but takes no new one. Its active release is suspended, or the engine lost it and
// the newest version describes it instead (lost: it may never have gone live, so it gives nobody a right). unreleased: also keep the keys the store names no release for, an enrollment application or
// a first publication not finished yet.
export async function currentDefinitions<D extends Def>(gw: GwCall, svc: string, latest: D[], { unreleased = false, log }: { unreleased?: boolean; log?: Log } = {}): Promise<(D & { closed?: true; lost?: true })[]> {
  return (await resolved(gw, svc, latest, log)).flatMap(({ newest, active }): (D & { closed?: true; lost?: true })[] => {
    if (active === undefined) return !isStudioKey(newest.key) || unreleased ? [newest] : []
    const shown = active ?? newest
    return [active && !active.suspended ? active : { ...shown, closed: true, ...(!active && { lost: true as const }) }]
  })
}

// Those that take new cases.
export const startableNow = async <D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<D[]> =>
  (await currentDefinitions(gw, svc, latest, { log })).filter((d) => !d.closed)

// The same for reading and administering what runs. A suspended release still has cases to follow. One the engine lost is left out: the
// newest version may name managers of a publication that never went live.
export const definitionsInUse = async <D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<D[]> =>
  (await resolved(gw, svc, latest, log)).map(({ newest, active }) => (active === undefined ? newest : active)).filter((d) => d !== null)

// Refuses to start a case on anything but the active release. Ordinary processes pass.
export async function requireActive(gw: GwCall, svc: string, definition: string, W: (key: TermKey) => Promise<string>): Promise<void> {
  if (!isStudioKey(definition)) return
  const [active] = await activeReleases(gw, svc, [keyOf(definition)!])
  if (!active) throw new HttpError(403, `${await W('quyTrinh')} này chưa được đưa vào sử dụng`)
  if (active.definition !== definition) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}
