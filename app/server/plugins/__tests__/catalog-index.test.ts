// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseIndex, resolveManifestUrl } from '../catalog-index.ts'

const T = '2026-11-24T00:00:00Z'
const entry = (o: Record<string, unknown> = {}) => ({ id: 'mst-check', version: '1.0.0', title: 'MST', author: { name: 'A' }, license: 'Apache-2.0', trust: 'chinh-thuc', manifest: 'plugins/mst-check/1.0.0/plugin.json', sha256: 'a'.repeat(64), publishedAt: T, ...o })
const idx = (o: Record<string, unknown> = {}) => ({ schema: 1, name: 'N', generatedAt: T, expires: '2027-11-24T00:00:00Z', plugins: [entry()], revoked: [{ id: 'x', versions: ['1.0.0'], reason: 'r', at: T }], ...o })
const parse = (o: unknown) => parseIndex(Buffer.from(JSON.stringify(o)))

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
  for (const m of ['../x/plugin.json', 'a/../b', '/etc/passwd', 'http://h/p.json', 'file:///x', 'javascript:1', 'a\\b', '%2e%2e/%2e%2e/evil.json', '.\t./x.json', ' /abs.json', '\t/\t/evil.example/x.json', '\n/\n/169.254.169.254/latest', '//host/x', 'a//b', 'https://u:p@h.example/x', 'https://h.example/a b']) {
    assert.ok(parse(idx({ plugins: [entry({ manifest: m })] })).problems.some((p) => /manifest/.test(p)), m)
  }
  assert.deepEqual(parse(idx({ plugins: [entry({ manifest: 'https://h.example/p.json' })] })).problems, [])
})
test('limits', () => {
  assert.ok(parse(idx({ plugins: Array.from({ length: 501 }, (_, i) => entry({ version: `1.0.${i}` })) })).problems.some((p) => /500/.test(p)))
  assert.ok(parse(idx({ revoked: Array.from({ length: 501 }, () => ({ id: 'x', versions: ['1.0.0'], reason: 'r', at: T })) })).problems.some((p) => /500/.test(p)))
})
test('resolveManifestUrl stays on the index origin and directory', () => {
  const base = 'https://cat.example/c/index.json'
  assert.equal(resolveManifestUrl('plugins/a/1.0.0/plugin.json', base)!.href, 'https://cat.example/c/plugins/a/1.0.0/plugin.json')
  assert.equal(resolveManifestUrl('https://cat.example/c/x.json', base)!.origin, 'https://cat.example')
  for (const r of ['https://evil.example/x.json', '../x.json', '%2e%2e/x.json', '\t/\t/evil.example/x.json', 'https://cat.example:444/x']) assert.equal(resolveManifestUrl(r, base), null, r)
  assert.equal(resolveManifestUrl('x.json', 'nonsense'), null)
})
test('whitelisted copy, unknown keys, revoked overlap, dates, versions cap', () => {
  assert.equal((parse(idx()).index!.plugins[0] as Record<string, unknown>).extra, undefined)
  assert.ok(parse(idx({ plugins: [entry({ extra: 1 })] })).problems.some((p) => /extra/.test(p)))
  assert.ok(parse(idx({ extra: 1 })).problems.some((p) => /extra/.test(p)))
  const rv = (o?: Record<string, unknown>) => ({ id: 'mst-check', versions: ['1.0.0'], reason: 'r', at: T, ...o })
  assert.ok(parse(idx({ revoked: [rv()] })).problems.some((p) => /thu hồi/.test(p)))
  assert.ok(parse(idx({ revoked: [rv({ id: 'x' }), rv({ id: 'x' })] })).problems.some((p) => /trùng/.test(p)))
  assert.ok(parse(idx({ revoked: [rv({ id: 'x', versions: Array.from({ length: 51 }, (_, i) => `1.0.${i}`) })] })).problems.some((p) => /versions/.test(p)))
  assert.ok(parse(idx({ generatedAt: '2026-11-24' })).problems.some((p) => /generatedAt/.test(p)))
  assert.ok(parse(idx({ generatedAt: '2026-11-24T00:00:00+07:00' })).problems.some((p) => /generatedAt/.test(p)))
  assert.ok(parse(idx({ expires: '2026-11-23T00:00:00Z' })).problems.some((p) => /sau generatedAt/.test(p)))
  assert.deepEqual(parse(idx({ generatedAt: '2026-11-24T00:00:00.123Z', expires: '2027-01-01T00:00:00Z' })).problems, [])
})
