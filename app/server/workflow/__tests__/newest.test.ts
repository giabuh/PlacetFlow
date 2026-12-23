// SPDX-License-Identifier: Apache-2.0
// A list of processes is read in full: whoever is left out cannot be started, watched or administered, and nothing says so.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { newestDefinitions } from '../newest.ts'
import type { GwCall } from '../types.ts'

function engine(count: () => number) {
  const asked: string[] = []
  const gw: GwCall = async (_svc, path) => {
    asked.push(path)
    const all = Array.from({ length: count() }, (_, i) => ({ id: `viec-${i}:1:9`, key: `viec-${i}` }))
    return { total: all.length, data: all.slice(0, Number(new URLSearchParams(path.split('?')[1]).get('size'))) }
  }
  return { gw, asked }
}

test('every process is read, in one answer, also beyond the first thousand', async () => {
  for (const n of [0, 101, 1000, 1001, 2500]) {
    const { gw, asked } = engine(() => n)
    assert.equal((await newestDefinitions(gw, 'svc')).length, n)
    assert.equal(asked.length, n > 1000 ? 2 : 1, 'one call for up to a thousand: public services and webhooks ask often')
    assert.ok(asked.every((p) => !p.includes('start=')), 'no pages: names can be equal, and equal rows have no fixed order')
  }
})
test('a process deployed between the two reads is there too', async () => {
  let n = 1000
  assert.equal((await newestDefinitions(engine(() => ++n).gw, 'svc')).length, 1002)
})
test('suspended ones are left out only when asked', async () => {
  const { gw, asked } = engine(() => 1)
  await newestDefinitions(gw, 'svc')
  await newestDefinitions(gw, 'svc', { open: true })
  assert.deepEqual(asked.map((p) => p.includes('suspended=false')), [false, true])
})

test('nobody else asks the engine for a limited list of the newest definitions', () => {
  const root = new URL('../../', import.meta.url)
  const found = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.includes('__tests__'))
    .filter((f) => /latest=true[^'"`\n]*size=/.test(readFileSync(new URL(f, root), 'utf8')))
  assert.deepEqual(found.sort(), [], 'use newestDefinitions')
})
