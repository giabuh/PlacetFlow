// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// plugin_<task id> = the JSON of a plugin block: exactly plugin, major, config, inputs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parsePlugin, parsePlugins } from '../bpmn.ts'

const OK = { plugin: 'mst-check', major: 1, config: {}, inputs: { taxCode: 'mst' } }

test('parsePlugin accepts exactly the four keys', () => {
  assert.deepEqual(parsePlugin(JSON.stringify(OK)), OK)
  assert.deepEqual(parsePlugins({ plugin_plugin1: JSON.stringify(OK), moTa: 'x', ghi_w: '{}' }), [{ task: 'plugin1', ...OK }])
})

test('parsePlugin refuses an extra or missing key, a bad major, a bad id, bad values and bad JSON', () => {
  for (const bad of [{ ...OK, extra: 1 }, { plugin: 'mst-check', major: 1, config: {} }, { ...OK, major: 1.5 }, { ...OK, major: 0 },
    { ...OK, plugin: 'Mst Check' }, { ...OK, config: [] }, { ...OK, inputs: { a: { b: 1 } } }, { ...OK, config: { a: true } }, null, []]) {
    assert.throws(() => parsePlugin(JSON.stringify(bad)), { status: 400 }, JSON.stringify(bad))
  }
  assert.throws(() => parsePlugin('{nope'), { status: 400 })
  assert.throws(() => parsePlugin(undefined), { status: 400 })
  const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, 'v']))
  assert.throws(() => parsePlugin(JSON.stringify({ ...OK, config: many })), { status: 400 })
})

test('parsePlugins throws on the first bad object', () => {
  assert.throws(() => parsePlugins({ plugin_p1: '{"plugin":"x"}' }), { status: 400 })
})
