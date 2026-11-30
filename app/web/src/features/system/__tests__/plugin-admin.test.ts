// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { permissionLines, installState, installOutcome, deepLinkOf } from '../plugin-admin.ts'

const mst = JSON.parse(readFileSync(new URL('../../../../../server/plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))

test('permissionLines names what the plugin reads, writes, branches to, sends out and its license', () => {
  const text = permissionLines(mst).join('\n')
  for (const s of ['Mã số thuế', 'Mã số thuế đã chuẩn hoá', 'Hợp lệ', 'Không hợp lệ', 'Không gửi dữ liệu ra ngoài', 'Apache-2.0']) assert.ok(text.includes(s), s)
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

test('deepLinkOf opens the catalog tab and names a valid plugin id', () => {
  assert.deepEqual(deepLinkOf({ tab: 'catalog', plugin: 'mst-check' }, ['mst-check']), { tab: 'catalog', plugin: 'mst-check', missing: false })
  assert.deepEqual(deepLinkOf({ tab: 'catalog', plugin: 'khong-co' }, ['mst-check']), { tab: 'catalog', plugin: 'khong-co', missing: true })
})
test('deepLinkOf ignores unknown tabs and unsafe ids', () => {
  assert.deepEqual(deepLinkOf({ tab: 'x', plugin: '<b>' }, []), { tab: null, plugin: null, missing: false })
  assert.deepEqual(deepLinkOf({}, []), { tab: null, plugin: null, missing: false })
})
