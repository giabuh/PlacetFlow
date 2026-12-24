// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { permissionGroups, installState, installOutcome, installedState, linkedPlugin, replacing, twoLists, withKey } from '../plugin-admin.ts'
import { runSnippet } from '../../../../../server/plugins/run-snippet.ts'
import type { CatalogListedEntry, PluginListItem, PluginManifest } from '../../../../../server/plugins/types.ts'

const permissionLines = (m: PluginManifest) => permissionGroups(m).flatMap((g) => [g.title, ...g.lines])
const mst = JSON.parse(readFileSync(new URL('../../../../../server/plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))

test('permissionLines names what the plugin reads, writes, answers and sends out', () => {
  const text = permissionLines(mst).join('\n')
  for (const s of ['Mã số thuế', 'Mã số thuế đã chuẩn hoá', 'Hợp lệ', 'Không hợp lệ', 'Không gửi dữ liệu ra ngoài']) assert.ok(text.includes(s), s)
})

test('permissionLines lists egress hosts and skips empty reads or writes', () => {
  const lines = permissionLines({ ...mst, reads: [], writes: [], egress: ['api.example.com', 'b.example.org'] })
  assert.ok(lines.some((l) => l.includes('api.example.com') && l.includes('b.example.org')))
  assert.ok(!lines.join('\n').includes('Không gửi dữ liệu ra ngoài'))
  assert.ok(lines.some((l) => l.startsWith('Không đọc')))
  assert.ok(lines.some((l) => l.startsWith('Không ghi')))
})

test('installState tells invalid, new, upgrade and major-blocked previews apart', () => {
  assert.equal(installState({ manifest: null, problems: ['x'], upgrade: null }), 'invalid')
  assert.equal(installState({ manifest: mst, problems: ['x'], upgrade: null }), 'invalid')
  assert.equal(installState({ manifest: mst, problems: [], upgrade: null }), 'new')
  assert.equal(installState({ manifest: mst, problems: [], upgrade: { from: '1.0.0', major: false } }), 'upgrade')
  assert.equal(installState({ manifest: mst, problems: [], upgrade: { from: '1.0.0', major: true } }), 'major-blocked')
  assert.equal(installState(null), 'invalid')
})

test('installOutcome: only a message marks a new install without a secret; an upgrade never offers one', () => {
  assert.equal(installOutcome({ secret: 's3', clientId: 'plugin-x' }), 'secret')
  assert.equal(installOutcome({ secret: null, message: 'Hãy tạo mật khẩu mới' }), 'no-secret')
  assert.equal(installOutcome({ secret: null }), 'upgrade')
})

test('a link from the hub names a plugin only by a safe id', () => {
  assert.equal(linkedPlugin({ tab: 'catalog', plugin: 'mst-check' }), 'mst-check')
  assert.equal(linkedPlugin({ plugin: '<b>' }), null)
  assert.equal(linkedPlugin({}), null)
})

test('what can be added is there once in its newest version; what is installed carries its update', () => {
  const kho = { url: 'k', name: 'Kho', keyId: '1' }
  const e = (id: string, version: string, state: string) => ({ id, version, state, title: id, catalog: kho }) as CatalogListedEntry
  const { installed, addable } = twoLists([{ id: 'a', version: '1.0.0' } as PluginListItem, { id: 'z', version: '1.0.0' } as PluginListItem],
    [e('a', '1.10.0', 'co-ban-moi'), e('a', '1.9.0', 'co-ban-moi'), e('b', '2.0.0', 'chua-cai'), e('b', '1.0.0', 'chua-cai'), e('c', '1.0.0', 'bi-thu-hoi'), e('z', '1.0.0', 'nguon-khac')])
  assert.deepEqual(installed.map((p) => [p.id, p.update?.version, p.elsewhere?.version]), [['a', '1.10.0', undefined], ['z', undefined, '1.0.0']])
  assert.deepEqual(addable.map((x) => [x.id, x.version]), [['b', '2.0.0']])
})

test('the state of an installed one: running only when its service has called back', () => {
  assert.equal(installedState({ enabled: true, connected: true })[1], 'Đang chạy')
  assert.equal(installedState({ enabled: true, connected: false })[1], 'Chưa kết nối')
  assert.equal(installedState({ enabled: false, connected: false })[1], 'Đang tắt')
  assert.deepEqual(installedState({ enabled: false, connected: false, disabled_reason: 'Bị thu hồi: lỗi' }), ['bad', 'Đã bị thu hồi'])
})

test('the key goes into the command the server wrote, whatever is in it; replacing a service removes the old one first', () => {
  const { docker, compose } = runSnippet({ manifest: { runtime: { image: 'x/y:1' } }, clientId: 'plugin-y', gatewayUrl: 'https://a', tokenUrl: 'https://a/t' })
  assert.match(withKey(docker, 'a$&b'), /PLUGIN_CLIENT_SECRET='a\$&b'/)
  assert.match(withKey(compose, 'k1'), /PLUGIN_CLIENT_SECRET: "k1"/)
  assert.match(withKey(docker, null), /dán khóa bí mật/)
  assert.match(replacing(docker, 'plugin-y'), /^docker rm -f plugin-y\ndocker run/)
})
