// SPDX-License-Identifier: Apache-2.0
// The page that explains how to connect an AI assistant (Claude, ChatGPT) to the MCP door.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

const open = (props: Record<string, unknown> = {}) => {
  globalThis.location = { origin: 'https://placet.example' } as Location
  return mountSfc('features/integrations/KetNoiAI.vue', props)
}

test('the steps of the chosen assistant carry the value each of them needs', async () => {
  const page = await open()
  assert.match(page.text, /Connectors[\s\S]*Dán địa chỉ[\s\S]*https:\/\/placet\.example\/mcp[\s\S]*Sao chép địa chỉ kết nối[\s\S]*placetflow-mcp[\s\S]*Sao chép mã kết nối/)
  assert.doesNotMatch(page.text, /Developer mode/)
  await page.press('ChatGPT')
  assert.match(page.text, /Developer mode[\s\S]*https:\/\/placet\.example\/mcp[\s\S]*placetflow-mcp/)
  assert.match(page.text, /Ngắt kết nối/)
})

test('what concerns the administrator is told to them only', async () => {
  assert.doesNotMatch((await open()).text, /HTTPS công khai/)
  assert.match((await open({ admin: true })).text, /HTTPS công khai/)
})
