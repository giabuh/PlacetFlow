// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sharedList } from '../shared-list.ts'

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
