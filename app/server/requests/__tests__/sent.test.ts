// SPDX-License-Identifier: Apache-2.0
// What became of a submission whose answer was lost, asked without sending anything (POST /api/requests/sent).
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'

type Json = any // any: JSON bodies that the assertions read field by field
const REQUEST = '33333333-3333-4333-8333-333333333333'
const KINDS = [['request', 'request_start', 'person'], ['register', 'register_case', 'actor']] as const

async function fixture(t: TestContext, [kind, table, who]: typeof KINDS[number]) {
  const state = { user: 'lan', line: { id: 'held-1', run: null, process_key: 'qt' } as Json, known: [] as Json[], lookup: null as Error | null, old: false as boolean | string, listed: true, wrote: [] as string[],
    release: true, started: 0, read: null as Error | null, other: null as Json }
  const [other] = KINDS.filter((k) => k[1] !== table)
  const app = await buildApp({ logger: false,
    verifyUser: async () => ({ id: 'u-' + state.user, username: state.user, name: state.user, roles: ['nv'], token: 'user' }) as AuthUser,
    bffToken: async () => 'service',
    gw: async <T = unknown>(token: string, path: string, opts: GwOptions = {}): Promise<T> => {
      const body = opts.body as Json
      const answer = (): unknown => {
        if (state.read && /^\/data\/(request_start|register_case)\?/.test(path)) throw state.read
        if (path.startsWith('/data/' + other![1] + '?')) return state.other ? [state.other] : []
        if (path.startsWith('/data/' + table + '?')) { const q = new URL(path, 'http://x').searchParams; assert.equal(token, 'service'); return state.line && q.get(who) === 'eq.lan' && q.get('request') === 'eq.' + REQUEST ? [state.line] : [] }
        if (path === '/workflow/query/historic-process-instances') { if (state.lookup) throw state.lookup; return { data: state.known.filter((h) => h.businessKey === body.processBusinessKey) } }
        if (path === '/workflow/runtime/process-instances') { state.started++; return { id: 'p9' } }
        if (path.startsWith('/data/rpc/')) {
          const did = path.split('/').at(-1)!
          state.wrote.push(did)
          if (body.p_id === state.other?.id) {
            if (did.endsWith('_attach')) return { process_instance_id: body.p_run, title: body.p_title }
            return did === 'request_retry' ? false : 'wait'
          }
          if (did === kind + '_attach') { state.line.run = body.p_run; return state.listed ? { process_instance_id: body.p_run, title: body.p_title } : null }
          if (did === kind + '_retry') return kind === 'request' ? state.old === true : state.old === true ? 'retry' : state.old || 'wait'
          if (did === kind + '_release') { if (state.release) state.line = null; return state.release }
        }
        if (path.startsWith('/data/')) return []
        throw new Error('unexpected ' + path)
      }
      return answer() as T
    } })
  t.after(() => app.close())
  const ask = async (requestId: unknown = REQUEST) => {
    const r = await app.inject({ method: 'POST', url: '/api/requests/sent', headers: { authorization: 'Bearer x' }, payload: { requestId } })
    return { status: r.statusCode, body: r.json() as Json }
  }
  return { state, ask }
}

for (const kind of KINDS) {
  test(kind[1] + ': a case the engine knows is put in the list of its sender and named', async (t) => {
    const { state, ask } = await fixture(t, kind)
    assert.deepEqual((await ask()).body, { state: 'waiting' })
    state.known = [{ id: 'p1', businessKey: 'held-1', variables: [{ name: 'title', value: '10 triệu' }] }]
    assert.deepEqual((await ask()).body, { state: 'received', process_instance_id: 'p1' })
    assert.deepEqual(state.wrote.filter((x) => !x.endsWith('_retry')), [kind[0] + '_attach'])
    state.listed = false
    assert.deepEqual((await ask()).body, { state: 'gone' })
  })
  test(kind[1] + ': a try that never arrived is let go and starts nothing', async (t) => {
    const { state, ask } = await fixture(t, kind)
    state.old = true
    assert.deepEqual((await ask()).body, { state: 'none' })
    assert.deepEqual(state.wrote, [kind[0] + '_retry', kind[0] + '_release'])
    assert.deepEqual((await ask()).body, { state: 'none' })
    assert.equal(state.started, 0)
  })
  test(kind[1] + ': a line another press completed meanwhile is not called lost', async (t) => {
    const { state, ask } = await fixture(t, kind)
    state.old = true
    state.release = false
    assert.deepEqual([(await ask()).body, state.started], [{ state: 'waiting' }, 0])
  })
  test(kind[1] + ': an id with a line in both stores is lost only when neither has a case or may still get one', async (t) => {
    const { state, ask } = await fixture(t, kind)
    state.old = true
    state.other = { id: 'held-2', run: null, process_key: 'qt' }
    assert.deepEqual((await ask()).body, { state: 'waiting' })
    state.line = { id: 'held-1', run: null, process_key: 'qt' }
    state.known = [{ id: 'p2', businessKey: 'held-2', variables: [] }]
    assert.deepEqual([(await ask()).body, state.started], [{ state: 'received', process_instance_id: 'p2' }, 0])
  })
  test(kind[1] + ': lines that cannot be read leave the question open', async (t) => {
    const { state, ask } = await fixture(t, kind)
    state.read = new HttpError(502, 'x')
    const r = await ask()
    assert.deepEqual([r.status, r.body.code], [502, 'start-uncertain'])
  })
  test(kind[1] + ': while the engine cannot be asked nothing is let go, and nobody asks about the send of another person', async (t) => {
    const { state, ask } = await fixture(t, kind)
    state.old = true
    state.lookup = new HttpError(502, 'x')
    const r = await ask()
    assert.deepEqual([r.status, r.body.code, state.wrote], [502, 'start-uncertain', []])
    state.user = 'minh'
    assert.deepEqual([(await ask()).body, state.wrote], [{ state: 'none' }, []])
    assert.equal((await ask('la')).status, 400)
  })
}
test('a register that no longer takes the case has let the try go by itself', async (t) => {
  for (const word of ['retired', 'not-allowed']) {
    const { state, ask } = await fixture(t, KINDS[1])
    state.old = word
    assert.deepEqual([(await ask()).body, state.wrote, state.started], [{ state: 'none' }, ['register_retry'], 0])
  }
})
