// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { checkManifest, topicOf, majorOf, MAX_MANIFEST } from '../manifest.js'

const dir = new URL('./fixtures/', import.meta.url)
const schemaUrl = new URL('../../../../docs/schema/plugin.schema.json', import.meta.url)
// The image build copies only app/, so docs/ is not there (as test/governance.test.js does).
const noDocs = existsSync(schemaUrl) ? false : 'repo root is outside the Docker build context'
const load = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))

test('the sample manifest is valid', () => {
  const r = checkManifest(load('mst-check.json'))
  assert.deepEqual(r.problems, [])
  assert.equal(r.manifest.id, 'mst-check')
  assert.equal(topicOf(r.manifest), 'plugin.mst-check.v1')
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
