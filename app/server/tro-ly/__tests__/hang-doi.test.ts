// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createQueue, Busy } from '../hang-doi.ts'

// A job that ends when told to.
const gate = () => { let open!: () => void; const p = new Promise<void>((r) => { open = r }); return { p, open } }
const tick = () => new Promise((r) => setImmediate(r))

test('at most `running` jobs at once; the rest wait in order', async () => {
  const q = createQueue({ limits: { running: 2, waiting: 20, perMinute: 99 } })
  const gates = [gate(), gate(), gate()]
  const late = gate()
  const started: Array<number | string> = []
  let active = 0
  let most = 0
  const job = (name: number | string, p: Promise<void>) => async () => { started.push(name); most = Math.max(most, ++active); await p; active--; return name }
  const jobs = gates.map((g, i) => q.run(`u${i}`, job(i, g.p)))
  await tick()
  assert.deepEqual(started, [0, 1])
  assert.deepEqual(q.size(), { running: 2, waiting: 1 })
  gates[0].open()
  // A newcomer on each of the next microtask turns, so one lands between job 0 freeing its slot and job 2 starting (awaiting
  // jobs[0] first is too late: job 2 has started by then). The slot already belongs to job 2, so every newcomer must wait.
  const newcomers: Array<Promise<number | string>> = []
  let turn = Promise.resolve()
  for (let i = 0; i < 8; i++) turn = turn.then(() => { newcomers.push(q.run(`late${i}`, job(`late${i}`, late.p))) })
  assert.equal(await jobs[0], 0)
  await turn
  await tick()
  assert.deepEqual(started, [0, 1, 2], 'the freed slot goes to the waiting job, not a newcomer')
  assert.deepEqual(q.size(), { running: 2, waiting: 8 })
  late.open(); gates[1].open(); gates[2].open()
  assert.deepEqual(await Promise.all(jobs.slice(1)), [1, 2])
  assert.equal((await Promise.all(newcomers)).length, 8)
  assert.equal(most, 2, 'never three at once')
  assert.deepEqual(q.size(), { running: 0, waiting: 0 })
})

test('a full queue says busy at once', async () => {
  const q = createQueue({ limits: { running: 1, waiting: 1, perMinute: 99 } })
  const g = gate()
  const a = q.run('a', () => g.p)
  const b = q.run('b', () => 'b')
  await assert.rejects(q.run('c', () => 'c'), (e: unknown) => e instanceof Busy && e.code === 'ban')
  g.open(); await a
  assert.equal(await b, 'b')
})

test('a failing job frees its slot', async () => {
  const q = createQueue({ limits: { running: 1, waiting: 1, perMinute: 99 } })
  await assert.rejects(q.run('a', async () => { throw new Error('x') }), /x/)
  assert.equal(await q.run('a', () => 'ok'), 'ok')
  assert.deepEqual(q.size(), { running: 0, waiting: 0 })
})

test('each person gets perMinute questions a minute, counted apart', async () => {
  let t = 1_000_000
  const q = createQueue({ limits: { running: 9, waiting: 9, perMinute: 2 }, now: () => t })
  await q.run('a', () => 1)
  t += 10_000
  await q.run('a', () => 2)
  await assert.rejects(q.run('a', () => 3), (e: unknown) => e instanceof Busy && e.code === 'gioi-han' && e.retrySec === 50)
  assert.equal(await q.run('b', () => 'b'), 'b', 'another person is not slowed')
  t += 50_000
  assert.equal(await q.run('a', () => 4), 4, 'the first question left the minute')
})

test('a busy refusal does not use up the minute', async () => {
  let t = 0
  const q = createQueue({ limits: { running: 1, waiting: 0, perMinute: 1 }, now: () => t })
  const g = gate()
  const a = q.run('x', () => g.p)
  await assert.rejects(q.run('y', () => 1), (e: unknown) => (e as Busy).code === 'ban')
  g.open(); await a
  assert.equal(await q.run('y', () => 'y'), 'y')
})
