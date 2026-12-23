// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { labelCtx, labelsFor } from '../model/label-ctx.ts'
import { applyConfig } from '../../../core/terms.ts'

test('model/labels.ts is a byte-identical copy of server/canvas/labels.ts', () => {
  const web = readFileSync(new URL('../model/labels.ts', import.meta.url), 'utf8')
  const server = readFileSync(new URL('../../../../../server/canvas/labels.ts', import.meta.url), 'utf8')
  assert.equal(web, server)
})

test('labelCtx maps the catalog list and reads the current org words', () => {
  const catalog = { sources: [{ view: 'v', nhan: 'Nguồn V', cot: { c: { nhan: 'Cột C' } } }], roles: [{ ma: 'r', ten: 'R' }] }
  const c = labelCtx(catalog)
  assert.equal((c.sources.v as { nhan?: string }).nhan, 'Nguồn V')
  assert.deepEqual(c.roles, catalog.roles)
  assert.equal(labelCtx(undefined).roles, null)
  const g = { nodes: [], lookups: [{ order: 1, name: 'l', view: 'v' }], tables: [] } as unknown as Parameters<typeof labelsFor>[0]
  assert.equal(labelsFor(g, catalog)('l_c'), 'Nguồn V · Cột C')
  applyConfig({ terms: { nguoiGui: 'phụ huynh', vanBan: 'quyết định' } })
  try {
    assert.equal(labelsFor(g, catalog)('initiator'), 'Phụ huynh')
    assert.equal(labelsFor(g, catalog)('documentTemplate'), 'Mẫu quyết định')
  } finally {
    applyConfig({})
  }
})

test('kindWord names the device kinds', async () => {
  const { kindWord } = await import('../model/labels.ts')
  assert.deepEqual(['date', 'photo', 'signature', 'location', 'scan'].map(kindWord), ['Ngày', 'Ảnh chụp', 'Chữ ký tay', 'Vị trí', 'Quét mã'])
})
