// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { kindOf, sortFiles, sizeLabel } from '../file-kind.ts'

test('kindOf maps names to kinds, case-insensitively', () => {
  assert.equal(kindOf('a.bpmn20.xml'), 'bpmn')
  assert.equal(kindOf('A.BPMN'), 'bpmn')
  assert.equal(kindOf('b.dmn'), 'dmn')
  assert.equal(kindOf('c.zip'), 'zip')
  assert.equal(kindOf('d.txt'), 'other')
  assert.equal(kindOf('e.xml'), 'other')
})
test('sortFiles puts BPMN first, then DMN by name, unsupported last', () => {
  const names = sortFiles([{ name: 'z.txt' }, { name: 'b.dmn' }, { name: 'x.bpmn20.xml' }, { name: 'a.dmn' }]).map((f) => f.name)
  assert.equal(names.join('|'), 'x.bpmn20.xml|a.dmn|b.dmn|z.txt')
})
test('sizeLabel', () => {
  assert.equal(sizeLabel(10), '10 B')
  assert.equal(sizeLabel(12 * 1024), '12 KB')
  assert.equal(sizeLabel(3 * 1048576), '3.0 MB')
})
