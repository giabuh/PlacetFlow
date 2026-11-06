// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SYSTEM_PROCESSES, LIEN_THONG, isSystemProcess } from '../system.js'

test('the platform\'s own processes are known by key, and a definition id counts by its key', () => {
  assert.deepEqual([...SYSTEM_PROCESSES], ['xac-nhan-lien-thong'])
  assert.equal(LIEN_THONG, 'xac-nhan-lien-thong')
  assert.equal(isSystemProcess('xac-nhan-lien-thong'), true)
  assert.equal(isSystemProcess('xac-nhan-lien-thong:3:4711'), true)
  for (const other of ['mua-sam', 'mua-sam:1:2', 'xac-nhan-lien-thong-2', '', null, undefined]) assert.equal(isSystemProcess(other), false, String(other))
})
