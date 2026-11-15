// SPDX-License-Identifier: Apache-2.0
// The page that explains how to connect an AI assistant (Claude, ChatGPT) to the MCP door.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../../dev/render-sfc.mjs'

test('the page shows the address, the client id and how to disconnect', async () => {
  globalThis.location = { origin: 'https://placet.example' }
  const html = await renderSfc('features/integrations/KetNoiAI.vue', {})
  for (const s of ['https://placet.example/mcp', 'placetflow-mcp', 'Tài khoản của tôi', 'Làm được', 'Phải làm trên web', 'Cần biết', 'chưa thử']) assert.ok(html.includes(s), s)
})
