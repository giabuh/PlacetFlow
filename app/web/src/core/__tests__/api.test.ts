// SPDX-License-Identifier: Apache-2.0
// The real core/api.ts with a stand-in for the sign-in client: what a screen is told when no answer comes.
import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { isNoAnswer } from '../api-error.ts'

const hook = `import { readFile } from 'node:fs/promises'
export const resolve = (s, c, next) => s === 'keycloak-js' ? { url: 'data:text/javascript,export default class { token = "t"; updateToken = async () => true }', shortCircuit: true } : next(s, c)
export const load = async (url, c, next) => url.endsWith('/web/src/core/api.ts')
  ? { format: 'module-typescript', shortCircuit: true, source: (await readFile(new URL(url), 'utf8')).replaceAll('import.meta.env', '({})') } : next(url, c)`
register('data:text/javascript,' + encodeURIComponent(hook))
globalThis.location ??= { origin: 'http://x' } as Location
const { api, stream } = await import('../api.ts')
const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })
const answer = (reply: () => unknown) => { globalThis.fetch = (async () => reply()) as typeof fetch }
const broken = (words: string) => () => { throw new TypeError(words) }
const refusal = (work: Promise<unknown>) => work.then(() => assert.fail('no refusal'), (e: Error & { status?: number }) => e)

test('a request without an answer is told in Vietnamese, whatever the browser calls it', async () => {
  for (const words of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
    answer(broken(words))
    const read = await refusal(api('/x')), sent = await refusal(api('/x', { method: 'POST', body: {} })), asked = await refusal(stream('/x', { body: {} }))
    assert.match(read.message, /^Không kết nối được máy chủ/)
    assert.match(sent.message, /chưa rõ hệ thống đã nhận/)
    assert.equal(asked.message, read.message, 'a question to the assistant changes nothing')
    assert.ok([read, sent, asked].every(isNoAnswer))
  }
})
test('an answer that breaks off, or a gateway that answers for the server, is no answer either', async () => {
  answer(() => ({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => broken('network error')() }))
  assert.ok(isNoAnswer(await refusal(api('/x', { method: 'POST' }))))
  answer(() => new Response('<html>', { status: 504 }))
  const gateway = await refusal(api('/x', { method: 'POST' }))
  assert.deepEqual([isNoAnswer(gateway), gateway.status], [true, 504])
})
test('the words of the server stay, and an aborted request keeps its name', async () => {
  answer(() => Response.json({ message: 'Đã đổi', code: 'x' }, { status: 409 }))
  const refused = await refusal(api('/x', { method: 'POST' }))
  assert.deepEqual([refused.message, refused.status, isNoAnswer(refused)], ['Đã đổi', 409, false])
  answer(() => { throw new DOMException('stop', 'AbortError') })
  const stopped = await refusal(stream('/x', { signal: AbortSignal.abort() }))
  assert.deepEqual([stopped.name, isNoAnswer(stopped)], ['AbortError', false])
})
