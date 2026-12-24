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

test('a site that the internet cannot reach says so before the steps, with who can change it', async () => {
  for (const [origin, reached] of [['http://localhost:9080', false], ['https://192.168.1.5', false], ['http://placet.example', false], ['https://may-chu', false], ['https://placet.example', true]] as const) {
    globalThis.location = { origin } as Location
    const page = await mountSfc('features/integrations/KetNoiAI.vue', {})
    assert.equal(!page.el('not-reachable'), reached, origin)
    if (!reached) assert.match(page.text, /Chưa nối được: http[\s\S]*nhờ quản trị hệ thống[\s\S]*Connectors[\s\S]*Địa chỉ này chưa dùng được/)
    page.unmount()
  }
})
