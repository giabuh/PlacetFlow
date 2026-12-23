// SPDX-License-Identifier: Apache-2.0
// The page that explains how to connect an AI assistant (Claude, ChatGPT) to the MCP door.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mts'

test('the page shows the address, the client id and how to disconnect', async () => {
  globalThis.location = { origin: 'https://placet.example' } as Location
  const html = await renderSfc('features/integrations/KetNoiAI.vue', {})
  for (const s of ['https://placet.example/mcp', 'placetflow-mcp', 'Tài khoản và mật khẩu', 'Làm được', 'Phải làm trên web', 'Cần biết', 'chưa thử']) assert.ok(html.includes(s), s)
})

test('copy buttons say what they copy in their visible text, with the acronyms intact', async () => {
  globalThis.location = { origin: 'https://placet.example' } as Location
  const html = await renderSfc('features/integrations/KetNoiAI.vue', {})
  assert.ok(html.includes('Chép địa chỉ cửa MCP') && html.includes('Chép mã máy khách'))
  assert.doesNotMatch(html, /aria-label="Chép/)
})
