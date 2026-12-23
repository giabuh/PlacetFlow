// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPicked, mergePicked, namedIn, statusLabel } from '../src/web/lib/files.ts'

test('statusLabel covers the four statuses', () => {
  assert.deepEqual(statusLabel('pending'), { text: 'Chờ duyệt', tone: 'wait' })
  assert.deepEqual(statusLabel('approved'), { text: 'Đã duyệt', tone: 'good' })
  assert.deepEqual(statusLabel('rejected'), { text: 'Bị từ chối', tone: 'bad' })
  assert.deepEqual(statusLabel('revoked'), { text: 'Đã thu hồi', tone: 'bad' })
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

test('mergePicked appends new files, replaces same-name files, and enforces combined limits', async () => {
  const existing = [{ name: 'goi.json', content: '{"ten":"cu"}' }, { name: 'don-vi.csv', content: 'ma,ten\n' }]
  const merged = await mergePicked(existing, [new File(['{"ten":"moi"}'], 'goi.json'), new File(['<xml/>'], 'p.bpmn20.xml')])
  assert.deepEqual(merged, [
    { name: 'goi.json', content: '{"ten":"moi"}' },
    { name: 'don-vi.csv', content: 'ma,ten\n' },
    { name: 'p.bpmn20.xml', content: '<xml/>' },
  ])
  const thirtyNine = Array.from({ length: 39 }, (_, i) => ({ name: `f${i}.txt`, content: 'x' }))
  await assert.rejects(mergePicked(thirtyNine, [new File(['a'], 'a.txt'), new File(['b'], 'b.txt')]), { message: 'Gói tối đa 40 tệp' })
  await assert.rejects(mergePicked([{ name: 'big.csv', content: 'a'.repeat(600 * 1024) }], [new File(['b'.repeat(600 * 1024)], 'b.csv')]), { message: 'Gói vượt quá 1 MB' })
})

test('namedIn reads the id and version a package gives itself', () => {
  assert.deepEqual(namedIn([{ name: 'application.json', content: '{"id":"xin-nghi","version":"1.2.0"}' }]), { slug: 'xin-nghi', version: '1.2.0' })
  for (const files of [[], [{ name: 'goi.json', content: '{"id":"a","version":"1.0.0"}' }], [{ name: 'resource.json', content: '{' }], [{ name: 'resource.json', content: 'null' }]]) assert.equal(namedIn(files), null)
})
