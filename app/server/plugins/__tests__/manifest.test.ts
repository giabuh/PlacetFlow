// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { checkCoreVersion, checkManifest, topicOf, majorOf, MAX_MANIFEST } from '../manifest.ts'

const dir = new URL('./fixtures/', import.meta.url)
const schemaUrl = new URL('../../../../docs/schema/plugin.schema.json', import.meta.url)
// The image build copies only app/, so docs/ is not there (as test/governance.test.ts does).
const noDocs = existsSync(schemaUrl) ? false : 'repo root is outside the Docker build context'
const load = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))

test('the sample manifest is valid', () => {
  const r = checkManifest(load('mst-check.json'))
  assert.deepEqual(r.problems, [])
  assert.equal(r.manifest!.id, 'mst-check')
  assert.equal(topicOf(r.manifest!), 'plugin.mst-check.v1')
})

for (const f of readdirSync(dir).filter((f) => f.startsWith('bad-'))) {
  test(`${f} is refused with a Vietnamese problem`, () => {
    const r = checkManifest(load(f))
    assert.equal(r.manifest, null)
    assert.ok(r.problems.length > 0)
    assert.match(r.problems.join(' '), /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i)
  })
}

test('limits and helpers', () => {
  assert.equal(majorOf('2.3.4'), 2)
  assert.deepEqual(checkManifest(null).problems.length > 0, true)
  const m = load('mst-check.json')
  m.description = 'x'.repeat(MAX_MANIFEST)
  assert.ok(checkManifest(m).problems.some((p) => p.includes('64 KB')))
  const many = load('mst-check.json')
  many.reads = Array.from({ length: 21 }, (_, i) => ({ id: `r${i}`, label: 'x', type: 'string' }))
  assert.equal(checkManifest(many).manifest, null)
  const dup = load('mst-check.json')
  dup.ports = [{ id: 'valid', label: 'A' }, { id: 'valid', label: 'B' }]
  assert.equal(checkManifest(dup).manifest, null)
  const tw = load('mst-check.json')
  tw.tryResult.writes = { normalized: 5 }
  assert.equal(checkManifest(tw).manifest, null)
})

test('a plugin id has at most 29 characters (plugin-<id> must fit Keycloak client.id varchar(36))', () => {
  const ok = load('mst-check.json')
  ok.id = 'a'.repeat(29)
  assert.deepEqual(checkManifest(ok).problems, [])
  const long = load('mst-check.json')
  long.id = 'a'.repeat(30)
  assert.equal(checkManifest(long).manifest, null)
  assert.ok(checkManifest(long).problems.some((p) => p.includes('tối đa 29 ký tự')))
  if (!noDocs) assert.equal(JSON.parse(readFileSync(schemaUrl, 'utf8')).properties.id.maxLength, 29)
})

test('the JSON Schema file mirrors the top-level contract', { skip: noDocs }, () => {
  const s = JSON.parse(readFileSync(schemaUrl, 'utf8'))
  assert.equal(s.additionalProperties, false)
  assert.deepEqual(s.required, ['schema', 'id', 'version', 'license', 'title', 'config', 'reads', 'writes', 'ports', 'tryResult', 'egress'])
})

const SHA = 'a'.repeat(64)
const extra = (o: Record<string, unknown>) => checkManifest({ ...load('mst-check.json'), ...o })
test('the optional catalog keys are accepted when well formed', () => {
  const r = extra({ author: { name: 'Nam', url: 'https://nam.example' }, homepage: 'https://h.example/x', repository: 'https://git.example/r',
    runtime: { image: `ghcr.io/nam/mst@sha256:${SHA}` }, minCore: '0.1.0' })
  assert.deepEqual(r.problems, [])
})
test('bad catalog keys are named', () => {
  const bad = (o: Record<string, unknown>, text: string) => assert.ok(extra(o).problems.some((p) => p.includes(text)), text)
  bad({ runtime: { image: 'ghcr.io/nam/mst:1.0' } }, 'Ảnh container phải ghim theo mã sha256')
  bad({ runtime: { image: `x@sha256:${SHA.toUpperCase()}` } }, 'sha256')
  bad({ runtime: { image: `ghcr.io/nam/mst@sha256:${SHA}`, extra: 1 } }, 'runtime')
  bad({ homepage: 'http://h.example' }, 'homepage')
  bad({ repository: 'https://' + 'a'.repeat(300) }, 'repository')
  bad({ author: { name: 'x'.repeat(81) } }, 'author.name')
  bad({ author: { name: 'x', url: 'http://u' } }, 'author.url')
  bad({ author: { name: 'x', email: 'e' } }, 'author')
  bad({ minCore: '1.2' }, 'minCore')
})
test('checkCoreVersion refuses a manifest that needs a newer core', () => {
  assert.equal(checkCoreVersion({ minCore: '1.2.0' }, '1.10.0'), null)
  assert.equal(checkCoreVersion({}, '0.0.1'), null)
  assert.equal(checkCoreVersion({ minCore: '0.2.0' }, '0.1.9'), 'Tiện ích cần PlacetFlow từ 0.2.0')
  assert.equal(checkCoreVersion({ minCore: '1.0.0' }, '1.0.0'), null)
})
test('the JSON Schema file has the catalog keys', { skip: noDocs }, () => {
  const p = JSON.parse(readFileSync(schemaUrl, 'utf8')).properties
  for (const k of ['author', 'homepage', 'repository', 'runtime', 'minCore']) assert.ok(p[k], k)
  assert.match(`x@sha256:${SHA}`, new RegExp(p.runtime.properties.image.pattern))
})

test('schema 2 validates each contract independently and rejects partial or ambiguous operations', () => {
  const m = load('training-tools.json')
  assert.deepEqual(checkManifest(m).problems, [])
  const first = m.operations[0]
  for (const invalid of [
    { operations: [] }, { operations: [first, first] }, { reads: [] }, { operations: [{ ...first, kind: 'script' }] },
    { operations: [{ ...first, tryResult: m.operations[1].tryResult }] }, { operations: [{ ...first, config: null }] },
    { operations: [{ ...first, script: 'unexpected' }] }, { operations: [null] }, { version: '0.0.1' },
  ]) assert.equal(checkManifest({ ...m, ...invalid }).manifest, null)
})
