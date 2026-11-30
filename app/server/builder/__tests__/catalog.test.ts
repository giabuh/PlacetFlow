// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadCatalog } from '../catalog.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const manifest = {
  schema: 1, id: 'mst-check', version: '1.0.0', title: 'Kiểm tra mã số thuế', description: 'Tra MST', license: 'MIT',
  config: [], reads: [{ id: 'mst', label: 'Mã số thuế', type: 'string' }], writes: [], ports: [{ id: 'ok', label: 'Hợp lệ' }],
  tryResult: { port: 'ok', writes: {} }, egress: ['tracuu.gdt.gov.vn'],
}
const gwWith = (plugins: () => unknown) => async (_t: string, path: string): Promise<unknown> => {
  if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
  if (path.startsWith('/data/vai_tro')) return []
  if (path.startsWith('/data/plugin')) return plugins()
  throw new Error(`unexpected ${path}`)
}

test('catalog lists the enabled plugins with what the designer needs', async () => {
  const c = await loadCatalog(gwWith(() => [{ id: 'mst-check', version: '1.0.0', enabled: true, manifest }]), 'svc')
  assert.deepEqual(c.plugins.map((p) => [p.id, p.version, p.title, p.egress, p.ports]), [['mst-check', '1.0.0', 'Kiểm tra mã số thuế', ['tracuu.gdt.gov.vn'], [{ id: 'ok', label: 'Hợp lệ' }]]])
  assert.equal('license' in c.plugins[0], false)
})

test('an unreadable plugin list leaves the catalog without plugins', async () => {
  const c = await loadCatalog(gwWith(() => { throw new Error('down') }), 'svc')
  assert.deepEqual(c.plugins, [])
  assert.ok(c.sources.length)
})
