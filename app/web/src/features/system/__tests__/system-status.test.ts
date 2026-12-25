// SPDX-License-Identifier: Apache-2.0
// The status page as the administrator reads it: what runs, what stands still, what to do.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { ref } from 'vue'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { RELOAD, RUN } from '../../../core/run.ts'

register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)
const { kc } = await import('../../../core/api.ts') as unknown as { kc: { tokenParsed?: unknown } }
kc.tokenParsed = { sub: 'me' }
type Service = { id: string; label: string; ok: boolean; ms: number; note?: string; off?: true }
const FINE: Service[] = [['identity', 'Định danh (Keycloak)'], ['workflow', 'Quy trình (Flowable)'], ['ai', 'AI']].map(([id, label]) => ({ id: id!, label: label!, ok: true, ms: 12 }))
const but = (id: string, change: Partial<Service>) => FINE.map((s) => (s.id === id ? { ...s, ok: false, ...change } : s))
const LOG = { pending: 0, reconciling: 0, total: 0, oldestAt: null, oldestAgeMs: null, lastRecoveredAt: null }
async function open(answer: () => unknown) {
  ;(globalThis as unknown as { __api: unknown }).__api = async () => answer()
  const page = await mountSfc('features/system/SystemStatus.vue', { busy: '', provide: { [RUN]: (_: string, fn: () => unknown) => fn(), [RELOAD]: ref(0) } })
  await page.settle()
  return page
}
const status = (services: Service[], more = {}) => ({ checkedAt: '2026-12-24T04:40:00Z', services, webhook: { on: false }, hopDen: LOG, ...more })

test('all well is one sentence with the time, and nothing to look at', async () => {
  const page = await open(() => status(FINE))
  assert.match(page.text, /Mọi dịch vụ đang chạy bình thường/)
  assert.match(page.text, /Đã kiểm tra lúc 11:40:00/)
  assert.doesNotMatch(page.text, /Cần xem/)
  // Somebody complained all the same: what to try, and what to pass on.
  assert.match(page.text, /vẫn thấy trang chạy lạ\?.*tải lại trang.*gửi cho người đã cài hệ thống/)
  let copied = ''
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async (t: string) => { copied = t } } } })
  ;(globalThis as unknown as { location: unknown }).location = { origin: 'https://pf.congty.vn' }
  await page.click('status-copy')
  assert.match(copied, /^PlacetFlow https:\/\/pf\.congty\.vn, .*\nĐịnh danh \(Keycloak\): Hoạt động, 12 ms\n/)
  page.unmount()
})

test('a service that is down is told by what nobody can do, with the command to run; one switched off is no trouble', async () => {
  const page = await open(() => status(but('workflow', { note: 'Không phản hồi trong 3 giây' })))
  assert.match(page.text, /Phần xử lý quy trình đang ngừng/)
  assert.equal(page.el('status-copy'), null, 'the trouble says itself what to do')
  assert.match(page.text, /Chưa gửi và chưa duyệt được hồ sơ/)
  assert.match(page.text, /docker compose logs --tail 50 flowable/)
  page.unmount()
  const off = await open(() => status(but('ai', { ok: true, off: true })))
  assert.match(off.text, /Mọi dịch vụ đang chạy bình thường/)
  assert.match(off.text, /Chưa bật/)
  off.unmount()
})

test('a model still being fetched is starting, not down, and stops nobody', async () => {
  const page = await open(() => status(but('ai', { note: 'Đang tải model qwen3:4b' })))
  assert.match(page.text, /AI: đang khởi động/)
  assert.match(page.text, /Hồ sơ vẫn gửi và duyệt bình thường/)
  assert.doesNotMatch(page.text, /Đang ngừng/)
  page.unmount()
})

test('messages that were given up do not turn the sentence, and are listed', async () => {
  const page = await open(() => status(FINE, { webhook: { on: true, failed: 1, pending: 0, lastSent: null } }))
  assert.match(page.text, /Mọi dịch vụ đang chạy bình thường/)
  assert.match(page.text, /1 tin không gửi được/)
  page.unmount()
})

test('a check that did not come through says so and is tried again', async () => {
  let down = true
  const page = await open(() => { if (down) throw new Error('mất mạng'); return status(FINE) })
  assert.match(page.text, /Chưa kiểm tra được: mất mạng/)
  assert.doesNotMatch(page.text, /Đang kiểm tra|bình thường/)
  down = false
  await page.press('Thử lại')
  await page.settle()
  assert.match(page.text, /bình thường/)
  page.unmount()
})

test('what can be joined to other software is in one place; without a model the assistant still answers', async () => {
  const page = await open(() => status(but('ai', { ok: true, off: true })))
  assert.match(page.text, /Kết nối với phần mềm khác[\s\S]*Claude hoặc ChatGPT[\s\S]*ngay trong Claude hoặc ChatGPT[\s\S]*Chưa bật: người đã cài hệ thống bật trên máy chủ[\s\S]*mọi trang vẫn dùng như thường[\s\S]*Cấu hình dữ liệu[\s\S]*phần mềm của từng phòng[\s\S]*Báo tin sang phần mềm khác[\s\S]*Chưa bật[\s\S]*Tiện ích mở rộng/)
  assert.ok(page.find((p) => p.href === '#/lien-thong/cau-hinh') && page.find((p) => String(p.href).startsWith('#/tien-ich') || String(p.href).startsWith('#/plugin')))
  assert.match(page.text, /Trợ lý vẫn trả lời, theo quy tắc có sẵn/)
  assert.match(page.text, /người đã cài hệ thống bật trên máy chủ\.Chi tiết kỹ thuật[^]*WEBHOOK_URL/)
  assert.equal(page.text.match(/WEBHOOK_URL/g)!.length, 1, 'the names of settings stand behind Chi tiết kỹ thuật only')
  page.unmount()
})
