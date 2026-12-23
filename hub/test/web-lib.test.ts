// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { validBase, BASE_KEY } from '../src/web/lib/deeplink.ts'
import { firstSentence, groupChips, narrow, queryOf, readFilter, readyLabel, tagChips } from '../src/web/lib/browse.ts'
import { canInstall, packUse, pluginUse } from '../src/web/lib/use.ts'
import { mstText } from './helpers.ts'
import type { ItemSummary } from '../src/worker/types.ts'
import type { PluginManifest } from '../../app/server/plugins/types.ts'

test('validBase keeps https hosts and trims trailing slash', () => {
  assert.equal(validBase('https://placetflow.example.vn/'), 'https://placetflow.example.vn')
  assert.equal(validBase('  https://a.vn/app/ '), 'https://a.vn/app')
})
test('validBase allows http only for local and private hosts', () => {
  assert.equal(validBase('http://localhost:8080/'), 'http://localhost:8080')
  assert.equal(validBase('http://127.0.0.1:3000'), 'http://127.0.0.1:3000')
  assert.equal(validBase('http://192.168.1.5'), 'http://192.168.1.5')
  assert.equal(validBase('http://10.0.0.7'), 'http://10.0.0.7')
  assert.equal(validBase('http://172.16.0.1'), 'http://172.16.0.1')
  assert.equal(validBase('http://172.31.9.9'), 'http://172.31.9.9')
  assert.equal(validBase('http://may-chu.local'), 'http://may-chu.local')
  assert.equal(validBase('http://172.32.0.1'), null)
  assert.equal(validBase('http://example.com'), null)
})
test('validBase rejects other schemes and junk', () => {
  for (const t of ['javascript:alert(1)', 'ftp://a.vn', 'a.vn', '', null, undefined, 'https://']) assert.equal(validBase(t), null)
  assert.equal(validBase('https://user:pw@a.vn'), null)
})
test('the address of the visitor stays under its old key', () => assert.equal(BASE_KEY, 'placetflow-hub:base'))

const row = (over: Partial<ItemSummary>): ItemSummary => ({ resource: 'node', kind: 'plugin', slug: 's', version: '1.0.0', title: 't', description: '', tags: [], author: '', ready: true, ...over })
const ALL = [row({ slug: 'a', resource: 'application', kind: 'pack', tags: ['mua-sam'] }), row({ slug: 'b', resource: 'workflow', kind: 'pack', tags: ['nhan-su'] }), row({ slug: 'c', tags: ['nhan-su'] })]

test('one row of kinds: only those the hub has, a pack of several processes beside a single one', () => {
  assert.deepEqual(groupChips(ALL, ALL, '').map((c) => [c.label, c.count]), [['Tất cả', 3], ['Quy trình và ứng dụng', 2], ['Tiện ích mở rộng', 1]])
  assert.deepEqual(narrow(ALL, { group: 'quy-trinh', tag: '' }).map((r) => r.slug), ['a', 'b'])
})
test('a count is what pressing the chip would leave, after the search and the other row', () => {
  const found = ALL.slice(1)
  assert.deepEqual(groupChips(ALL, found, 'nhan-su').map((c) => c.count), [2, 1, 1])
  assert.deepEqual(tagChips(ALL, found, 'tien-ich', [{ id: 'mua-sam', label: 'Mua sắm' }, { id: 'nhan-su', label: 'Nhân sự' }, { id: 'khac', label: 'Khác' }]).map((c) => [c.id, c.count]), [['', 1], ['mua-sam', 0], ['nhan-su', 1]])
})
test('the address keeps the filters, and older links still open the right list', () => {
  const f = { q: 'nghỉ phép', group: 'quy-trinh', tag: 'nhan-su' }
  assert.deepEqual(readFilter(queryOf(f)), f)
  assert.deepEqual(queryOf({ q: '  ', group: '', tag: '' }), {})
  assert.equal(readFilter({ kind: 'plugin' }).group, 'tien-ich')
  assert.equal(readFilter({ kind: 'pack' }).group, '')
  assert.equal(readFilter({ resource: 'automation' }).group, 'so')
  assert.deepEqual(readFilter({ kind: ['x'], resource: 'toString' }), { q: '', group: '', tag: '' })
})
test('a card shows one sentence, not cut inside a number', () => {
  assert.equal(firstSentence('Đổi 1.200.000 thành chữ. Chọn đọc "linh" hay "lẻ".'), 'Đổi 1.200.000 thành chữ.')
  assert.equal(firstSentence('Kiểm mã số thuế'), 'Kiểm mã số thuế')
  assert.deepEqual([row({}), row({ ready: false }), row({ kind: 'pack' }), row({ ready: false, kind: 'pack' })].map(readyLabel), ['Cài được', 'Chưa cài được', 'Dùng được ngay', 'Cần thêm tiện ích'])
})

const mst = JSON.parse(mstText) as PluginManifest
test('a plugin with nothing to run cannot be installed; an image or the source is enough', () => {
  assert.equal(canInstall(mst), false)
  assert.equal(canInstall({ ...mst, runtime: { image: 'x@sha256:1' } }), true)
  const source = { ...mst, repository: 'https://example.org/ma' }
  assert.equal(canInstall(source), true)
  assert.match(pluginUse(source).steps.at(-1)!.text, /mã nguồn/)
  assert.equal(pluginUse(source).path, '/#/plugin?tab=catalog&plugin=mst-check')
})
test('every kind of template leads to the page of PlacetFlow that takes it, download first', () => {
  const pack = { resource: 'application' as const, oldFormat: false }
  assert.equal(packUse({ ...pack, files: ['goi.json'] }).path, '/#/cai-dat?tab=pack')
  assert.equal(packUse({ ...pack, files: ['application.json'] }).path, '/#/khung-ve')
  assert.equal(packUse({ files: ['resource.json'], resource: 'register', oldFormat: false }).path, '/#/so-du-lieu')
  for (const resource of ['register', 'automation', 'page', 'component', 'theme'] as const) assert.deepEqual(packUse({ files: ['resource.json'], resource, oldFormat: false }).steps.slice(0, 2).map((s) => s.action), ['download', 'open'], resource)
  // The app opens the same places: these addresses exist in its router.
  const router = readFileSync(new URL('../../app/web/src/core/router.ts', import.meta.url), 'utf8')
  for (const path of ['cai-dat', 'khung-ve', 'so-du-lieu', 'plugin']) assert.ok(router.includes(`: '${path}'`), path)
})
