// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { DEFAULT_TERMS, applyConfig } from '../../../core/terms.ts'
import { whatToShow } from '../front.ts'

const org = { orgName: 'Công ty Hòa Bình', terms: { ...DEFAULT_TERMS }, mau: null }
const answers = (routes: Record<string, unknown>) => (async (path: string) => {
  if (!(path in routes)) return new Response('', { status: 404 })
  if (routes[path] instanceof Error) throw routes[path]
  return Response.json(routes[path])
}) as unknown as typeof fetch
const service = { ma: 'ho-tich', ten: 'Hộ tịch', moCua: true, gioMo: '07:30', gioDong: '17:00', conTuXa: 5 }

test('only a demo installation shows the page about PlacetFlow, with the sample that runs there', async () => {
  const samples = { truong: { org: 'Trường mẫu' }, 'doanh-nghiep': { org: 'Công ty mẫu' } }
  const show = (o: unknown, more = {}) => whatToShow(answers({ '/public/to-chuc': o, ...more }))
  assert.equal((await show(org, { '/landing/mau.json': samples })).sample, null)
  assert.equal((await show({ ...org, mau: 'truong' }, { '/landing/mau.json': samples })).sample!.org, 'Trường mẫu')
  assert.equal((await show({ ...org, mau: 'truong' })).sample, null, 'without the file it is the front door')
  assert.deepEqual(await show(new TypeError('Failed to fetch')), { org: null, sample: null })
})

test('the front door: the organization, one main button, a paper to check', async () => {
  const html = await renderSfc('features/front/FrontDoor.vue', { org, login: () => {}, services: async () => [] })
  assert.match(html, /<h1[^>]*>Công ty Hòa Bình<\/h1>/)
  assert.equal(html.replace(/<details[^]*?<\/details>/g, '').match(/bg-blue text-canvas hover/g)!.length, 1)
  assert.match(html, /Trang này do Công ty Hòa Bình vận hành/)
  assert.ok(html.includes('Kiểm tra một văn bản bạn đang cầm') && html.includes('Chạy bằng PlacetFlow'))
  assert.doesNotMatch(html, /Docker|BPMN|Lấy số|OLP/)
})

test('signing in, taking a number, and a server that does not answer', async () => {
  let signedIn = 0
  const page = await mountSfc('features/front/FrontDoor.vue', { org, login: () => { signedIn++ }, services: async () => [service] })
  await page.click('login')
  assert.equal(signedIn, 1)
  assert.ok(page.find((p) => p.href === '/dich-vu'))
  assert.match(page.text, /Lấy số thứ tự.*Hộ tịch/)
  assert.match(page.text, /Đã lấy số thứ tự\? Mở lại trang này/)
  page.unmount()
  const down = await mountSfc('features/front/FrontDoor.vue', { org: null, login: () => {}, services: async () => { throw new Error('down') } })
  assert.match(down.text, /Chưa kết nối được máy chủ/)
  assert.equal(down.find((p) => p.href === '/dich-vu'), null)
  assert.match(down.text, /Chưa xem được dịch vụ cho người ngoài/)
  assert.doesNotMatch(down.text, /Hiện chưa có dịch vụ/, 'a list that was not read is not an empty one')
  assert.ok(down.el('login'), 'signing in is still offered')
  down.unmount()
})

test('a guest is told when there is nothing for them, and a list that failed is read again', async () => {
  let asked = 0
  const page = await mountSfc('features/front/Guests.vue', { services: async () => { if (!asked++) throw new Error('down'); return [] } })
  await page.settle()
  assert.match(page.text, /Kiểm tra một văn bản bạn đang cầm/)
  await page.press('Thử lại')
  await page.settle()
  assert.match(page.text, /Hiện chưa có dịch vụ qua mạng cho người ngoài.*hãy hỏi nơi bạn đã nộp/)
  assert.doesNotMatch(page.text, /số thứ tự/)
  assert.equal(page.find((p) => String(p.href).startsWith('tel:')), null, 'no number, no line')
  applyConfig({ orgName: 'Công ty Hòa Bình', phone: '0236 000 0000' })
  await page.settle()
  assert.match(page.text, /Điện thoại Công ty Hòa Bình: 0236 000 0000/)
  assert.ok(page.find((p) => p.href === 'tel:02360000000'))
  applyConfig({})
  page.unmount()
})

test('a code opens its page; a wrong one is explained under the field and loses nothing', async () => {
  const opened: string[] = []
  const page = await mountSfc('features/documents/PaperCodeForm.vue', { open: (path: string) => { opened.push(path) } })
  await page.input('paper-code', 'VB-2026-3F9A')
  await page.press('Kiểm tra')
  assert.match(page.text, /Đây là mã rút gọn/)
  assert.equal(page.need('paper-code').props['aria-invalid'], 'true')
  assert.equal(page.focused, 'paper-code')
  await page.input('paper-code', '1b4e28ba-2fa1-11d2-883f-0016d3cca427')
  assert.doesNotMatch(page.text, /Đây là mã rút gọn/)
  await page.press('Kiểm tra')
  assert.deepEqual(opened, ['/v/1b4e28ba-2fa1-11d2-883f-0016d3cca427'])
  page.unmount()
})
