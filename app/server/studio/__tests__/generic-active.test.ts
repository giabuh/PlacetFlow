// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { HttpError } from '../../errors.ts'
import type { GwCall } from '../../workflow/types.ts'
import { currentDefinitions, definitionsInUse, startableNow } from '../generic-active.ts'

type Def = { id: string; key: string; suspended?: boolean }
const [app, legacy] = ['pfapp-1111111111111111', 'pfapp-2222222222222222']
const latest: Def[] = [{ id: app + ':3:c', key: app }, { id: 'nghi-phep:1:a', key: 'nghi-phep' }, { id: legacy + ':1:l', key: legacy }]
// The store knows app only: legacy is an enrollment, or a first publication that never finished.
function platform(active: Def | null, { status = 404, released = true } = {}) {
  const warned: string[] = []
  const gw = (async (_: string, path: string) => {
    if (/^\/data\/rpc\/studio_(active|in_use)$/.test(path)) return released ? [{ app: 'a', revision: 1, key: app, definition: app + ':1:a' }] : []
    if (path !== '/workflow/repository/process-definitions/' + encodeURIComponent(app + ':1:a')) throw new Error(path)
    if (!active) throw new HttpError(status, 'no')
    return active
  }) as unknown as GwCall
  return { gw, warned, log: { warn: (_: object, m: string) => { warned.push(m) } } }
}
const one: Def = { id: app + ':1:a', key: app, suspended: false }

test('the active release stands for its application, in the order given, and unreleased keys drop out', async () => {
  const p = platform(one)
  assert.deepEqual(await currentDefinitions(p.gw, 'svc', latest), [one, latest[1]])
  assert.deepEqual(await startableNow(p.gw, 'svc', latest), [one, latest[1]])
  assert.deepEqual(await currentDefinitions(platform(null, { released: false }).gw, 'svc', latest), [latest[1]])
})

test('a reader that asks for unreleased keys keeps them, enrollment applications included', async () => {
  assert.deepEqual(await currentDefinitions(platform(one).gw, 'svc', latest, { unreleased: true }), [one, ...latest.slice(1)])
})

test('a suspended active release is closed: people with cases keep it, nobody starts', async () => {
  const p = platform({ ...one, suspended: true })
  assert.deepEqual(await currentDefinitions(p.gw, 'svc', latest), [{ ...one, suspended: true, closed: true }, latest[1]])
  assert.deepEqual(await startableNow(p.gw, 'svc', latest), [latest[1]])
  assert.deepEqual((await definitionsInUse(p.gw, 'svc', latest)).map((d) => d.id), [one.id, 'nghi-phep:1:a', legacy + ':1:l'])
})

test('a release the engine lost is closed and described by the newest version, never started or administered from it', async () => {
  const p = platform(null)
  assert.deepEqual(await currentDefinitions(p.gw, 'svc', latest, { log: p.log }), [{ ...latest[0], closed: true, lost: true }, latest[1]])
  assert.deepEqual(p.warned, ['active release missing from the engine'])
  assert.deepEqual(await startableNow(p.gw, 'svc', latest), [latest[1]])
  // Its managers may come from a publication that never went live, so it gives nobody rights.
  assert.deepEqual(await definitionsInUse(p.gw, 'svc', latest), latest.slice(1))
})

test('a process called by a release follows the deployment in use, and is left out when that one holds none', async () => {
  const child = app.replace('pfapp-', 'pfsub-'), at = (n: number): Def => ({ id: child + ':' + n + ':c', key: child })
  const gw = (held: Def[], ever = false) => (async (_: string, path: string) => {
    if (path === '/data/rpc/studio_in_use') return [{ app: 'a', revision: 1, key: app, definition: app + ':1:a', deployment: 'd 1', ...(ever && { deployments: ['d 0', 'd 1'] }) }]
    if (path === '/workflow/repository/process-definitions?key=' + child + '&size=100&sort=version&order=desc') return { data: [at(3), { ...at(2), deploymentId: 'd 0' }] }
    assert.equal(path, '/workflow/repository/process-definitions?deploymentId=d%201')
    return { data: [one, ...held] }
  }) as unknown as GwCall
  assert.deepEqual(await definitionsInUse(gw([at(1)]), 'svc', [at(2)]), [at(1)])
  assert.deepEqual(await definitionsInUse(gw([]), 'svc', [at(2)]), [])
  // Unless an earlier release held it: its cases go on, under whoever manages the release in use.
  assert.deepEqual(await definitionsInUse(gw([], true), 'svc', [at(3)]), [{ ...at(2), deploymentId: 'd 0', managedBy: one.id }])
})

test('an engine that does not answer is an error, not a closed application', async () => {
  await assert.rejects(currentDefinitions(platform(null, { status: 502 }).gw, 'svc', latest), { status: 502 })
})
