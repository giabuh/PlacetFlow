// SPDX-License-Identifier: Apache-2.0
// The reach list: what a tool may inject, what no tool may ever reach, and the guard in the call wrapper.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allowed, match, NEVER, CONSEQUENTIAL } from '../reach.ts'
import { KINDS } from '../the-loai.ts'
import { allTools } from '../tools/index.ts'
import { harness, tool } from './helper.ts'
import type { RoutePattern } from '../types.ts'

const SHARED: readonly RoutePattern[] = [['POST', '/api/tasks/:id']]
// Two patterns overlap when some path fits both: same length, each segment equal or a parameter on either side.
const overlap = ([m1, p1]: RoutePattern, [m2, p2]: RoutePattern) => {
  const a = p1.split('/'), b = p2.split('/')
  return m1 === m2 && a.length === b.length && a.every((s, i) => s === b[i] || s.startsWith(':') || b[i].startsWith(':'))
}
const hits = (route: RoutePattern, list: readonly RoutePattern[]) => list.filter((x) => overlap(route, x))
// POST /api/tasks/batch fits the shared pattern too: it is the same approval, in bulk.

test('match: one segment per parameter, no query, no climbing', () => {
  assert.ok(match('/api/tasks/:id', '/api/tasks/abc'))
  assert.ok(match('/api/tasks/:id', '/api/tasks/a%2Fb'))
  assert.ok(!match('/api/tasks/:id', '/api/tasks/a/b'))
  assert.ok(!match('/api/tasks/:id', '/api/tasks/'))
  assert.ok(!match('/api/tasks/:id', '/api/tasks/..'))
  assert.ok(!match('/api/tasks/:id', '/api/tasks/%2e%2E'))
  assert.ok(!match('/api/tasks', '/api/tasks/abc'))
  assert.ok(allowed([['GET', '/api/tasks/:id']], 'GET', '/api/tasks/abc?gon=1'))
  assert.ok(!allowed([['GET', '/api/tasks/:id']], 'POST', '/api/tasks/abc'))
})

test('no tool route reaches NEVER or CONSEQUENTIAL, except the shared task route', () => {
  assert.ok(allTools.length >= 14)
  for (const t of allTools) {
    assert.ok(Array.isArray(t.routes), `${t.name} declares routes`)
    for (const r of t.routes) {
      assert.deepEqual(hits(r, NEVER), [], `${t.name} ${r}`)
      assert.deepEqual(hits(r, CONSEQUENTIAL).filter((x) => !SHARED.some((s) => s[0] === x[0] && s[1] === x[1])), [], `${t.name} ${r}`)
    }
  }
})

test('an undeclared call is refused, never injected, and logged without the path', async (t) => {
  const logs: string[] = []
  const stub = tool({ name: 'stub', routes: [['GET', '/api/me']], run: async (_a, c) => {
    await c.get('/api/tasks/SECRET-ID-1').catch(() => null) // swallowing the refusal does not help
    return { text: 'ok' } } })
  const { call, seen, app } = await harness(t, { tools: [stub, tool({ name: 'put', run: async (_a, c) => ({ text: String((await c.put('/api/units/x', {})).status) }) })] }) as Omit<Awaited<ReturnType<typeof harness>>, 'app'> & { app: { log: { warn: (...a: unknown[]) => void } } }
  const warn = app.log.warn.bind(app.log)
  app.log.warn = (...a) => { logs.push(JSON.stringify(a)); return warn(...a) }
  for (const name of ['stub', 'put']) {
    const res = (await call(name)).json.result
    assert.equal(res.isError, true, name)
    assert.match(res.content[0].text, /Chưa làm được/)
  }
  assert.ok(!seen.some((s) => /\/api\/(tasks|units)/.test(s[2])), 'nothing injected')
  assert.ok(logs.some((l) => l.includes('mcp: unreachable route') && l.includes('stub') && l.includes('GET')))
  assert.ok(!logs.some((l) => l.includes('SECRET-ID-1')))
})

test('allowed refuses a path that inject would rewrite (backslash, tab, #), keeps encoded ones', () => {
  const r: RoutePattern[] = [['POST', '/api/tasks/:id'], ['GET', '/api/tasks/:id/impact']]
  assert.equal(allowed(r, 'POST', '/api/tasks/a\\..\\..\\users\\x\\password'), false)
  assert.equal(allowed(r, 'POST', '/api/tasks/.\t.'), false)
  assert.equal(allowed(r, 'POST', '/api/tasks/a\nb'), false)
  assert.equal(allowed(r, 'GET', '/api/tasks/#/impact'), false)
  assert.equal(allowed(r, 'POST', '/api/tasks/a%5Cb'), true)
  assert.equal(allowed(r, 'POST', '/api/tasks/abc?x=1'), true)
})

test('every card pair is consequential and none is in NEVER', () => {
  for (const pair of Object.values(KINDS).flat()) {
    assert.ok(CONSEQUENTIAL.includes(pair), String(pair))
    assert.deepEqual(hits(pair, NEVER), [], String(pair))
  }
})
