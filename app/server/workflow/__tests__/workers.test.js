// SPDX-License-Identifier: Apache-2.0
// The retry of a failing job against a fake Keycloak and gateway: a retry worker spends one retry per failure, and one that
// must finish (its handler is idempotent) never spends the last one.
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { startWorker } from '../workers.js'

const json = (v) => new Response(JSON.stringify(v), { status: 200 })

async function failOnce(options) {
  const real = globalThis.fetch
  let reported
  const done = new Promise((resolve) => { reported = resolve })
  globalThis.fetch = async (url, opts) => {
    const u = String(url)
    if (u.includes('/openid-connect/token')) return json({ access_token: 'svc', expires_in: 300 })
    if (u.endsWith('/workflow-jobs/acquire/jobs')) return json([{ id: 'j1', processInstanceId: 'pi-1', retries: 1 }])
    if (u.endsWith('/variables')) return json([])
    if (u.endsWith('/fail') || u.endsWith('/complete')) { reported({ url: u, body: JSON.parse(opts.body) }); return json(null) }
    throw new Error(`Unexpected request: ${u}`)
  }
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    startWorker('t', async () => { throw new Error('database down') }, { error() {} }, options)
    const out = await done
    // Let the loop reach its next (mocked) setTimeout, which the reset then drops: no tick outlives the test.
    await new Promise((resolve) => setImmediate(resolve))
    return out
  } finally {
    mock.timers.reset()
    globalThis.fetch = real
  }
}

test('a retry worker spends one retry per failure; one that must finish keeps at least one', async () => {
  const spent = await failOnce({ retry: true })
  assert.ok(spent.url.endsWith('/j1/fail'))
  assert.equal(spent.body.retries, 0, 'then Flowable parks it')
  const kept = await failOnce({ retry: true, untilDone: true })
  assert.ok(kept.url.endsWith('/j1/fail'))
  assert.equal(kept.body.retries, 1)
})
