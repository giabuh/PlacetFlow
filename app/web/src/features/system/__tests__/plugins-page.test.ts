// SPDX-License-Identifier: Apache-2.0
// The extensions page: rights before adding, the command with the key, and what may not be removed.
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { readFileSync } from 'node:fs'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, RELOAD, ROUTE, RUN } from '../../../core/run.ts'
import { runSnippet } from '../../../../../server/plugins/run-snippet.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('../../../../../server/plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))
const kho = { url: 'https://k', name: 'Kho', keyId: '1' }
const MST = { id: 'mst-check', version: '1.0.0', manifest, enabled: true, connected: true, usedBy: [] as { key: string; name: string }[], runs: [], revokedRuns: null }
const ENTRY = { id: 'ty-gia', version: '1.0.0', title: 'Tỷ giá', trust: 'chinh-thuc', state: 'chua-cai', catalog: kho, reason: null, installedVersion: null, installedSource: null }
const run = runSnippet({ manifest: { runtime: { image: 'x/ty-gia:1' } }, clientId: 'plugin-ty-gia', gatewayUrl: 'https://a', tokenUrl: 'https://a/t' })
type Call = { path: string; method: string; body?: Record<string, unknown> }

async function open(t: TestContext, { installed = [MST] as unknown[], entries = [ENTRY] as unknown[], catalogs = [{ ...kho, fetchedAt: null, error: null }] as unknown[], query = {}, answer = (_: Call): unknown => undefined } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls: Call[] = []
  const state = { installed }
  ;(globalThis as unknown as { __api: unknown }).__api = async (path: string, o: { method?: string; body?: Record<string, unknown> } = {}) => {
    const call = { path, method: o.method ?? 'GET', body: o.body }
    calls.push(call)
    return answer(call) ?? (path === '/admin/plugins' && call.method === 'GET' ? state.installed : path === '/admin/plugins/catalog' ? { catalogs, entries } : {})
  }
  const route = ref<{ name: string; params: object; query: Record<string, unknown> }>({ name: 'plugins', params: {}, query })
  const page = await mountSfc('features/system/Plugins.vue', { busy: '', provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0), [ROUTE]: route, [NAVIGATE]: (name: string, params = {}, q = {}) => { route.value = { name, params, query: q } } } })
  const settle = async () => { for (let i = 0; i < 6; i++) await page.settle() }
  await settle()
  t.after(() => page.unmount())
  return { page, route, settle, state, sent: () => calls.filter((c) => c.method !== 'GET').map((c) => c.path) }
}

test('adding: the rights are read first, then the command already carries the key and the page waits for the service', async (t) => {
  const { page, settle, state, sent } = await open(t, { answer: (c) => c.path.endsWith('/preview') ? { manifest: { ...manifest, title: 'Tỷ giá', egress: ['bank.vn'] }, problems: [], warnings: [], upgrade: null }
    : c.path.endsWith('/install') ? { plugin: { ...MST, id: 'ty-gia', manifest: { ...manifest, title: 'Tỷ giá' } }, clientId: 'plugin-ty-gia', secret: 'khoa-1', run } : undefined })
  await page.click('add-ty-gia')
  await settle()
  assert.match(page.text, /Gửi dữ liệu ra ngoài tới: bank\.vn/)
  assert.deepEqual(sent(), ['/admin/plugins/catalog/preview'])
  state.installed = [MST, { ...MST, id: 'ty-gia', connected: false }]
  ;(page.find((p) => p.role === 'dialog')!.props.onSubmit as (e: unknown) => void)({ preventDefault() {} })
  await settle()
  assert.match(page.need('plugin-command').text, /PLUGIN_CLIENT_SECRET='khoa-1'/)
  assert.match(page.text, /Đang chờ dịch vụ kết nối/)
  state.installed = [MST, { ...MST, id: 'ty-gia', connected: true }]
  t.mock.timers.tick(5000)
  await settle()
  assert.match(page.text, /Đã kết nối/)
  await page.click('plugin-run-done')
  assert.doesNotMatch(page.text, /khoa-1/)
})

test('a new key: once its service runs again the list says so without a reload', async (t) => {
  const { page, settle, state } = await open(t, { installed: [{ ...MST, connected: false }], query: { plugin: 'mst-check' }, answer: (c) => c.path.endsWith('/secret') ? { clientId: 'plugin-mst-check', secret: 'khoa-2', run } : undefined })
  await page.click('plugin-newkey')
  await page.press('Cấp lại khóa')
  await settle()
  assert.match(page.text, /khoa-2/)
  state.installed = [MST]
  t.mock.timers.tick(5000)
  await settle()
  await page.click('plugin-run-done')
  await settle()
  assert.doesNotMatch(page.text, /Chưa kết nối/)
  assert.match(page.text, /Đang chạy/)
})

test('a link from the hub opens the rights and adds nothing; one that no catalog has says so with the way to connect', async (t) => {
  const { page, sent } = await open(t, { query: { tab: 'catalog', plugin: 'ty-gia' }, answer: (c) => c.path.endsWith('/preview') ? { manifest, problems: [], warnings: [], upgrade: null } : undefined })
  assert.deepEqual(sent(), ['/admin/plugins/catalog/preview'])
  assert.match(page.text, /Tiện ích này được phép/)
  t.mock.timers.reset()
  const none = await open(t, { query: { plugin: 'khong-co' } })
  assert.match(none.page.text, /Chưa thấy tiện ích “khong-co”/)
  assert.equal(none.page.need('plugin-connect').props.open, true)
})

test('one in use is not removed and says by what; one not in use is switched off and removed in one press', async (t) => {
  const used = await open(t, { installed: [{ ...MST, usedBy: [{ key: 'k', name: 'Kiểm tra doanh nghiệp' }] }], query: { plugin: 'mst-check' } })
  await used.page.click('plugin-remove')
  assert.match(used.page.text, /Chưa gỡ được/)
  assert.deepEqual(used.sent(), [])
  t.mock.timers.reset()
  const free = await open(t, { query: { plugin: 'mst-check' } })
  await free.page.click('plugin-remove')
  await free.page.press('Tắt và gỡ')
  await free.settle()
  assert.deepEqual(free.sent(), ['/admin/plugins/mst-check/disable', '/admin/plugins/mst-check'])
  assert.deepEqual(free.route.value.query, {})
})

test('a removal that stops half way says that it is switched off and still there', async (t) => {
  const { page, settle } = await open(t, { query: { plugin: 'mst-check' }, answer: (c) => { if (c.method === 'DELETE') throw new Error('Keycloak không trả lời') } })
  await page.click('plugin-remove')
  await page.press('Tắt và gỡ')
  await settle()
  assert.match(page.text, /Đã tắt nhưng chưa gỡ được: Keycloak không trả lời/)
})

test('a server with no catalog shows how to connect one; a catalog that failed does not hide what is installed', async (t) => {
  const none = await open(t, { catalogs: [], entries: [] })
  assert.match(none.page.text, /Máy chủ chưa nối với kho tiện ích nào/)
  t.mock.timers.reset()
  const down = await open(t, { answer: (c) => { if (c.path.endsWith('/catalog')) throw new Error('hỏng') } })
  assert.ok(down.page.el('plugin-mst-check'))
  assert.match(down.page.text, /Chưa tải được kho: hỏng/)
})
