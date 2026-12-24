// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newRows, otherRows, sharedList, untilSettled, whileSeen } from '../shared-list.ts'

test('a list says whether it arrived, keeps its last answer through a failure, and forgets the failure when it loads again', async () => {
  let next: () => Promise<string[]> = async () => { throw new Error('mất kết nối') }
  const list = sharedList(() => next(), [] as string[])
  assert.deepEqual([list.loaded, list.failed], [false, ''], 'not asked yet: neither empty nor failed')
  await list.load()
  assert.deepEqual([list.value, list.loaded, list.failed], [[], false, 'mất kết nối'])
  next = async () => ['a']
  await list.load()
  assert.deepEqual([list.value, list.loaded, list.failed], [['a'], true, ''])
  next = async () => { throw new Error('502') }
  await list.load()
  assert.deepEqual([list.value, list.loaded, list.failed], [['a'], true, '502'])
})

test('one list that fails leaves the others alone, and a slow old answer never replaces a newer one', async () => {
  const good = sharedList(async () => 1, 0), bad = sharedList(async (): Promise<number> => { throw new Error('x') }, 0)
  await Promise.all([good, bad].map((l) => l.load()))
  assert.deepEqual([good.value, good.failed, bad.failed], [1, '', 'x'])
  const waiting: ((n: number) => void)[] = []
  const slow = sharedList(() => new Promise<number>((done) => { waiting.push(done) }), 0)
  const both = [slow.load(), slow.load()]
  waiting[1]!(2); waiting[0]!(1)
  await Promise.all(both)
  assert.equal(slow.value, 2)
})

test('a quiet read never says that it failed, waits while rows would move, and gives way to a read somebody asked for', async () => {
  const rows = (...ids: string[]) => ids.map((id) => ({ id }))
  let next: () => Promise<{ id: string }[]> = async () => rows('a')
  const list = sharedList(() => next(), [] as { id: string }[])
  await list.peek(otherRows)
  assert.deepEqual([list.value, list.loaded], [rows('a'), true], 'nothing was on screen yet')
  next = async () => { throw new Error('502') }
  await list.peek(otherRows)
  assert.deepEqual([list.value, list.failed], [rows('a'), ''])
  next = async () => rows('b', 'a', 'c')
  await list.peek(otherRows)
  assert.deepEqual([list.value, newRows(list.value, list.news!)], [rows('a'), 2], 'held, and counted')
  list.showNews()
  assert.deepEqual([list.value, list.news], [rows('b', 'a', 'c'), null])
  next = async () => rows('b')
  await list.peek(() => false)
  assert.deepEqual([list.value, list.news], [rows('b'), null], 'nobody is reading it')

  const waiting: ((r: { id: string }[]) => void)[] = []
  next = () => new Promise((done) => { waiting.push(done) })
  const quiet = list.peek(otherRows), asked = list.load(), second = list.peek(otherRows)
  assert.equal(waiting.length, 2, 'no quiet read beside one that is on its way')
  waiting[1]!(rows('new')); waiting[0]!(rows('old'))
  await Promise.all([quiet, asked, second])
  assert.deepEqual([list.value, list.news], [rows('new'), null])
})

test('the page asks again when the person comes back to it and once a minute, only while it is seen', (t) => {
  const on: Record<string, () => void> = {}
  const real = { document: globalThis.document, add: globalThis.addEventListener, remove: globalThis.removeEventListener }
  const page = { visibilityState: 'visible', addEventListener: (n: string, f: () => void) => { on[n] = f }, removeEventListener: (n: string) => { delete on[n] } }
  Object.assign(globalThis, { document: page, addEventListener: page.addEventListener, removeEventListener: page.removeEventListener })
  t.after(() => Object.assign(globalThis, { document: real.document, addEventListener: real.add, removeEventListener: real.remove }))
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] })
  let asked = 0
  const stop = whileSeen(() => { asked++ })
  t.mock.timers.tick(60_000)
  assert.equal(asked, 1)
  on.focus!(); on.visibilitychange!()
  assert.equal(asked, 1, 'just asked')
  t.mock.timers.tick(10_000)
  on.focus!(); on.visibilitychange!()
  assert.equal(asked, 2, 'both events are one return')
  page.visibilityState = 'hidden'
  t.mock.timers.tick(120_000)
  assert.equal(asked, 2)
  stop()
  assert.deepEqual(Object.keys(on), [])
})

test('what is still on its way is asked again every few seconds until it arrives, a minute at most', (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  let asked = 0, moving = true
  untilSettled(() => { asked++ }, () => moving)
  assert.equal(asked, 1, 'at once')
  t.mock.timers.tick(10_000)
  assert.equal(asked, 3)
  moving = false
  t.mock.timers.tick(60_000)
  assert.equal(asked, 3)
  moving = true
  const stop = untilSettled(() => { asked++ }, () => moving)
  t.mock.timers.tick(300_000)
  assert.equal(asked, 16)
  stop()
})
