// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diVaoSo } from '../cong-khai.ts'
import { routeOf } from '../../../core/router.ts'

test('a public service is sent to its number page by replacing the address, each time it is asked', () => {
  const dich: string[] = []
  const thay = (h: string): void => { dich.push(h) }
  assert.equal(diVaoSo({ congKhai: 'ho-tich' }, thay), true)
  assert.equal(diVaoSo({ congKhai: 'ho-tich' }, thay), true) // reactivated from KeepAlive: same service, asked again
  assert.deepEqual(dich, ['#/lay-so/ho-tich', '#/lay-so/ho-tich'])
  assert.equal(dich[0], routeOf('laySo', { ma: 'ho-tich' }))
})

test('an ordinary process and no process stay on the request form', () => {
  const dich: string[] = []
  assert.equal(diVaoSo({ congKhai: null }, (h) => dich.push(h)), false)
  assert.equal(diVaoSo(null, (h) => dich.push(h)), false)
  assert.equal(dich.length, 0)
})
