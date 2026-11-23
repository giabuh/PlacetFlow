// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseIndex } from '../catalog-index.js'

const T = '2026-11-24T00:00:00Z'
const entry = (o = {}) => ({ id: 'mst-check', version: '1.0.0', title: 'MST', author: { name: 'A' }, license: 'Apache-2.0', trust: 'chinh-thuc', manifest: 'plugins/mst-check/1.0.0/plugin.json', sha256: 'a'.repeat(64), publishedAt: T, ...o })
const idx = (o = {}) => ({ schema: 1, name: 'N', generatedAt: T, expires: T, plugins: [entry()], revoked: [{ id: 'x', versions: ['1.0.0'], reason: 'r', at: T }], ...o })
const parse = (o) => parseIndex(Buffer.from(JSON.stringify(o)))

test('valid index', () => assert.deepEqual(parse(idx()).problems, []))
test('bad shapes', () => {
  assert.match(parseIndex(Buffer.from('nope')).problems[0], /JSON/)
  assert.match(parseIndex(Buffer.from('[]')).problems[0], /đối tượng/)
  assert.match(parseIndex(Buffer.alloc(1024 * 1024 + 1)).problems[0], /1 MB/)
  assert.ok(parse(idx({ schema: 2 })).problems.length)
  assert.ok(parse(idx({ plugins: [entry({ trust: 'x' })] })).problems.some((p) => /trust/.test(p)))
  assert.ok(parse(idx({ plugins: [entry({ sha256: 'A'.repeat(64) })] })).problems.some((p) => /sha256/.test(p)))
  assert.ok(parse(idx({ plugins: [entry({ version: '1.0' })] })).problems.some((p) => /SemVer/.test(p)))
  assert.ok(parse(idx({ plugins: [entry({ id: 'Bad_Id' })] })).problems.some((p) => /id/.test(p)))
  assert.ok(parse(idx({ plugins: [entry(), entry()] })).problems.some((p) => /trùng/.test(p)))
})
test('manifest path rules', () => {
  for (const m of ['../x/plugin.json', 'a/../b', '/etc/passwd', 'http://h/p.json', 'file:///x', 'javascript:1', 'a\\b']) {
    assert.ok(parse(idx({ plugins: [entry({ manifest: m })] })).problems.some((p) => /manifest/.test(p)), m)
  }
  assert.deepEqual(parse(idx({ plugins: [entry({ manifest: 'https://h.example/p.json' })] })).problems, [])
})
test('limits', () => {
  assert.ok(parse(idx({ plugins: Array.from({ length: 501 }, (_, i) => entry({ version: `1.0.${i}` })) })).problems.some((p) => /500/.test(p)))
  assert.ok(parse(idx({ revoked: Array.from({ length: 501 }, () => ({ id: 'x', versions: ['1.0.0'], reason: 'r', at: T })) })).problems.some((p) => /500/.test(p)))
})
