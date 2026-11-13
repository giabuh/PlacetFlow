// SPDX-License-Identifier: Apache-2.0
// The "Mô hình AI" block of the system screen, as a system administrator sees it (server-rendered), and the mock's own answers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../../dev/render-sfc.mjs'
import * as F from '../../../../dev/fixtures.js'

const block = (config) => renderSfc('features/system/AiConfig.vue', { config })

test('default: local mode checked, no warning, key field is write-only', async () => {
  const html = await block(F.aiConfig())
  assert.match(tagWith(html, 'id="ai-mode-local"'), /checked/)
  assert.doesNotMatch(tagWith(html, 'id="ai-mode-external"'), /checked/)
  assert.match(html, /Chỉ AI trên máy chủ \(Ollama\)/)
  assert.doesNotMatch(html, /sẽ được gửi tới Anthropic/)
  assert.match(tagWith(html, 'id="ai-key"'), /type="password"/)
  assert.match(html, /Đang theo \.env/)
  assert.doesNotMatch(html, /Xóa khóa đã lưu/)
  assert.match(html, /qwen3:4b-instruct/)
})

test('external mode warns about data leaving the server; a saved key shows only its tail', async () => {
  const html = await block(F.aiConfig({ cheDo: 'external', coKhoa: true, khoaDuoi: 'abcd', nguonKhoa: 'giao-dien', daLuu: true }))
  assert.match(html, /sẽ được gửi tới Anthropic/)
  assert.match(tagWith(html, 'id="ai-mode-external"'), /checked/)
  assert.match(tagWith(html, 'id="ai-key"'), /placeholder="Đã lưu khóa …abcd"/)
  assert.match(html, /Xóa khóa đã lưu/)
  assert.doesNotMatch(html, /Cần khóa API/)
  // Deleting the only key while Claude is in use is refused by the server: the button waits for local mode and says so.
  assert.match(html, /<button[^>]*\sdisabled[^>]*>Xóa khóa đã lưu</)
  assert.match(html, /Muốn xóa khóa: chọn/)
  const local = await block(F.aiConfig({ cheDo: 'local', coKhoa: true, khoaDuoi: 'abcd', nguonKhoa: 'giao-dien', daLuu: true }))
  assert.doesNotMatch(local, /Muốn xóa khóa: chọn/)
})

test('a key from .env cannot be deleted here; external without any key is flagged', async () => {
  const env = await block(F.aiConfig({ coKhoa: true, khoaDuoi: 'wxyz', nguonKhoa: 'env' }))
  assert.match(tagWith(env, 'id="ai-key"'), /Đang dùng khóa trong \.env …wxyz/)
  assert.doesNotMatch(env, /Xóa khóa đã lưu/)
  const none = await block(F.aiConfig({ cheDo: 'fallback' }))
  assert.match(none, /Cần khóa API của Anthropic để dùng AI ngoài/)
})

test('the mock saves as the BFF does and never returns the key', () => {
  const key = 'sk-ant-' + 'x'.repeat(30) + 'abcd'
  const saved = F.aiConfigSave(F.aiConfig(), { cheDo: 'fallback', claudeModel: 'claude-sonnet-5-5', claudeEffort: 'medium', khoaApi: key }, 'admin')
  assert.deepEqual([saved.cheDo, saved.coKhoa, saved.khoaDuoi, saved.nguonKhoa, saved.daLuu, saved.capNhatBoi], ['fallback', true, 'abcd', 'giao-dien', true, 'admin'])
  assert.doesNotMatch(JSON.stringify(saved), /sk-ant/)
  const cleared = F.aiConfigSave(saved, { cheDo: 'local', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low', xoaKhoa: true }, 'admin')
  assert.equal(cleared.coKhoa, false)
  assert.throws(() => F.aiConfigSave(F.aiConfig(), { cheDo: 'external', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low' }, 'admin'), { status: 400, body: { message: 'Cần khóa API của Anthropic để dùng AI ngoài' } })
  assert.throws(() => F.aiConfigSave(F.aiConfig(), { cheDo: 'x', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low' }, 'admin'), { status: 400 })
  assert.equal(F.aiConfigProbe(saved, {}).note, 'Gọi thử thành công')
  assert.equal(F.aiConfigProbe(saved, { khoaApi: 'k'.repeat(24) + '0000' }).ok, false)
})
