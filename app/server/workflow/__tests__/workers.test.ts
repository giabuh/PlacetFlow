// SPDX-License-Identifier: Apache-2.0
// The retry of a failing job against a fake Keycloak and gateway: a retry worker spends one retry per failure, and one that
// must finish (its handler is idempotent) never spends the last one.
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { startWorker } from '../workers.ts'

const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200 })

async function failOnce(options: { retry?: boolean; untilDone?: boolean }): Promise<{ url: string; body: { retries: number } }> {
  const real = globalThis.fetch
  let reported!: (v: { url: string; body: { retries: number } }) => void
  const done = new Promise<{ url: string; body: { retries: number } }>((resolve) => { reported = resolve })
  globalThis.fetch = async (url, opts) => {
    const u = String(url)
    if (u.includes('/openid-connect/token')) return json({ access_token: 'svc', expires_in: 300 })
    if (u.endsWith('/workflow-jobs/acquire/jobs')) return json([{ id: 'j1', processInstanceId: 'pi-1', retries: 1 }])
    if (u.endsWith('/variables')) return json([])
    if (u.endsWith('/fail') || u.endsWith('/complete')) { reported({ url: u, body: JSON.parse(opts!.body as string) }); return json(null) }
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

test('after a job the worker asks again at once; idle, it waits 3 seconds', async () => {
  const real = globalThis.fetch
  const acquired: number[] = []
  let next: (() => void) | undefined
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.includes('/openid-connect/token')) return json({ access_token: 'svc', expires_in: 300 })
    if (u.endsWith('/workflow-jobs/acquire/jobs')) { acquired.push(Date.now()); next?.(); return json(acquired.length === 1 ? [{ id: 'j1', processInstanceId: 'pi-1' }] : []) }
    if (u.endsWith('/variables')) return json([])
    if (u.endsWith('/complete')) return json(null)
    throw new Error(`Unexpected request: ${u}`)
  }
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)) }
  try {
    startWorker('t', async () => [], { error() {} })
    await settle()
    mock.timers.tick(0)
    await settle()
    assert.equal(acquired.length, 2, 'the second ask comes without the 3-second sleep')
    mock.timers.tick(2999)
    await settle()
    assert.equal(acquired.length, 2, 'an empty answer sleeps')
    mock.timers.tick(1)
    await settle()
    assert.equal(acquired.length, 3)
  } finally {
    mock.timers.reset()
    globalThis.fetch = real
  }
})

test('a retry worker spends one retry per failure; one that must finish keeps at least one', async () => {
  const spent = await failOnce({ retry: true })
  assert.ok(spent.url.endsWith('/j1/fail'))
  assert.equal(spent.body.retries, 0, 'then Flowable parks it')
  const kept = await failOnce({ retry: true, untilDone: true })
  assert.ok(kept.url.endsWith('/j1/fail'))
  assert.equal(kept.body.retries, 1)
})
