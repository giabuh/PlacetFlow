// SPDX-License-Identifier: Apache-2.0
// Which definition of a released application new cases start on. The engine cannot tell: its latest version of a key may
// belong to a publication that never finished, or to one that was rolled back.
import { HttpError } from '../errors.ts'
import type { TermKey } from '../org/types.ts'
import { isStudioKey, keyOf } from '../workflow/system.ts'
import type { GwCall } from '../workflow/types.ts'

type Active = { app: string; revision: number; key: string; definition: string; deployment?: string; deployments?: string[] }
const releases = (name: string) => (gw: GwCall, svc: string, keys: string[]) =>
  gw(svc, '/data/rpc/' + name, { method: 'POST', body: { p_keys: keys } }) as Promise<Active[]>
// The first names the applications that start from the ordinary catalog, the second those of every kind.
const activeReleases = releases('studio_active')
const releasesInUse = releases('studio_in_use')

// The release new cases of one application start on; none for an enrollment and for one never put into use.
export const releaseOf = async (gw: GwCall, svc: string, key: string): Promise<Active | undefined> => (await activeReleases(gw, svc, [key]))[0]

type Log = { warn: (o: object, m: string) => void }
type Def = { id: string; key: string; suspended?: boolean; managedBy?: string }
// A release may hold a second process, which the first one calls. The store names only the first; their deployment is the same.
const callerOf = (key: string) => key.replace(/^pfsub-/, 'pfapp-')
// active: the definition in use of a released application, null when the engine lost it, undefined when the store names none.
async function resolved<D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log, find = activeReleases): Promise<{ newest: D; active?: D | null }[]> {
  const keys = [...new Set(latest.map((d) => d.key).filter(isStudioKey).map(callerOf))]
  const active = new Map(keys.length ? (await find(gw, svc, keys)).map((r) => [r.key, r]) : [])
  return Promise.all(latest.map(async (newest) => {
    const release = isStudioKey(newest.key) ? active.get(callerOf(newest.key)) : undefined
    if (!release) return { newest }
    if (release.key !== newest.key) {
      const read = async (query: string) => (await gw(svc, '/workflow/repository/process-definitions?' + query) as { data: (D & { deploymentId?: string })[] }).data
      const data = await read('deploymentId=' + encodeURIComponent(release.deployment ?? '')), held = data.find((d) => d.key === newest.key)
      if (held || !data.some((d) => d.id === release.definition)) return { newest, active: held ?? null }
      // The release in use calls it no more. Its cases go on, and belong to whoever manages that release now.
      const last = (await read('key=' + encodeURIComponent(newest.key) + '&size=100&sort=version&order=desc')).find((d) => release.deployments?.includes(d.deploymentId!))
      return { newest, active: last ? { ...last, managedBy: release.definition } : null }
    }
    const id = release.definition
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
// An application the store names no release for (an enrollment, or a first publication not finished yet) is left out.
// closed: the application stays for people with cases, but takes no new one. Its active release is suspended, or the engine lost it and
// the newest version describes it instead (lost: it may never have gone live, so it gives nobody a right).
export async function currentDefinitions<D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<(D & { closed?: true; lost?: true })[]> {
  return (await resolved(gw, svc, latest, log)).flatMap(({ newest, active }): (D & { closed?: true; lost?: true })[] => {
    if (active === undefined) return isStudioKey(newest.key) ? [] : [newest]
    const shown = active ?? newest
    return [active && !active.suspended ? active : { ...shown, closed: true, ...(!active && { lost: true as const }) }]
  })
}

// Those that take new cases.
// The newest version of an ordinary process may be suspended: it was stopped.
export const startableNow = async <D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<D[]> =>
  (await currentDefinitions(gw, svc, latest, log)).filter((d) => !d.closed && !d.suspended)

// The same for reading and administering what runs, for applications of every kind. Only one never published keeps its newest version. A
// suspended release still has cases to follow. One the engine lost is left out: the newest version may name managers of a publication
// that never went live.
export const definitionsInUse = async <D extends Def>(gw: GwCall, svc: string, latest: D[], log?: Log): Promise<D[]> =>
  (await resolved(gw, svc, latest, log, releasesInUse)).map(({ newest, active }) => (active === undefined ? newest : active)).filter((d) => d !== null)

// The definition in use of one key, null when there is none: a version that no release ever put in use is nobody's to read.
export async function publishedInUse<D extends Def>(gw: GwCall, svc: string, key: string, log?: Log): Promise<D | null> {
  const { data } = await gw(svc, `/workflow/repository/process-definitions?key=${encodeURIComponent(key)}&latest=true`) as { data?: D[] }
  const [found] = await resolved(gw, svc, data ?? [], log, releasesInUse)
  if (!found) return null
  return found.active === undefined && !isStudioKey(key) ? found.newest : found.active ?? null
}

// The definition that names who manages this one.
export const managersFrom = (d: { id: string; managedBy?: string }): string => d.managedBy ?? d.id

// Refuses to start a case on anything but the active release, and on a process that was stopped (workflow/intake-stop.ts).
export async function requireActive(gw: GwCall, svc: string, definition: string, W: (key: TermKey) => Promise<string>): Promise<void> {
  if (isStudioKey(definition)) await requireRelease(gw, svc, definition, W)
  const { suspended } = await gw(svc, '/workflow/repository/process-definitions/' + encodeURIComponent(definition)) as Def
  if (suspended) throw await stopped(W)
}
export const stopped = async (W: (key: TermKey) => Promise<string>) => new HttpError(409, `${await W('quyTrinh')} này đã ngừng nhận hồ sơ mới. Hồ sơ đã gửi vẫn được xử lý tiếp.`, { code: 'ngung-nhan' })
async function requireRelease(gw: GwCall, svc: string, definition: string, W: (key: TermKey) => Promise<string>): Promise<void> {
  const [active] = await activeReleases(gw, svc, [keyOf(definition)!])
  if (!active) throw new HttpError(403, `${await W('quyTrinh')} này chưa được đưa vào sử dụng`)
  if (active.definition !== definition) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}
