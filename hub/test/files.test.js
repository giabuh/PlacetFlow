// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPicked, statusLabel } from '../src/web/lib/files.js'

test('statusLabel covers the four statuses', () => {
  assert.deepEqual(statusLabel('pending'), { text: 'Chờ duyệt', tone: 'amber' })
  assert.deepEqual(statusLabel('approved'), { text: 'Đã duyệt', tone: 'green' })
  assert.deepEqual(statusLabel('rejected'), { text: 'Bị từ chối', tone: 'red' })
  assert.deepEqual(statusLabel('revoked'), { text: 'Đã thu hồi', tone: 'red' })
})

test('readPicked returns names and contents in order', async () => {
  const out = await readPicked([new File(['{"ten":"a"}'], 'goi.json'), new File(['ma,ten\n'], 'don-vi.csv')])
  assert.deepEqual(out, [{ name: 'goi.json', content: '{"ten":"a"}' }, { name: 'don-vi.csv', content: 'ma,ten\n' }])
})

test('readPicked refuses more than 40 files', async () => {
  const many = Array.from({ length: 41 }, (_, i) => new File(['x'], `f${i}.json`))
  await assert.rejects(readPicked(many), { message: 'Gói tối đa 40 tệp' })
  assert.equal((await readPicked(many.slice(0, 40))).length, 40)
})

test('readPicked refuses more than 1 MB in total', async () => {
  const half = 'a'.repeat(600 * 1024)
  await assert.rejects(readPicked([new File([half], 'a.csv'), new File([half], 'b.csv')]), { message: 'Gói vượt quá 1 MB' })
})
