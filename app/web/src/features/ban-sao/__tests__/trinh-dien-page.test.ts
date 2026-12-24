// SPDX-License-Identifier: Apache-2.0
// The showcase as a string (server-rendered, so no stream is opened) and its wiring.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { banSaoHomNay } from '../../../../dev/fixtures.ts'
import { renderSfc } from '../../../../dev/render-sfc.mts'
import { parseRoute } from '../../../core/router.ts'

Object.assign(globalThis, { addEventListener() {}, removeEventListener() {} }) // node has no window
register('../../ekg/__tests__/api-feed-hook.mts', import.meta.url)

test('the page: title, way out, token classes only', async () => {
  const html = await renderSfc('features/ban-sao/TrinhDien.vue')
  for (const s of ['Hoạt động trực tiếp', 'Toàn màn hình', 'href="#/ban-sao"', 'bg-paper-soft']) assert.ok(html.includes(s), s)
  assert.ok(!/class="[^"]*\b(?:bg|text|fill|stroke|border)-\[/.test(html))
})

test('the route and the shell-less branch', () => {
  assert.equal(parseRoute('#/trinh-dien').name, 'trinhDien')
  const app = readFileSync(new URL('../../../App.vue', import.meta.url), 'utf8')
  assert.ok(app.indexOf("route.name === 'trinhDien' && allowed") < app.indexOf('<AppShell'))
  assert.ok(app.includes("['banSao', 'mucToChuc', 'xemTep', 'trinhDien', 'quyChe'].includes"))
})

test('the page aborts its stream on unmount', () => {
  const src = readFileSync(new URL('../TrinhDien.vue', import.meta.url), 'utf8')
  assert.ok(src.includes('abort.abort()'))
})

test('it says when the figures cannot be read, and the wall screen lets go of its timers', async () => {
  ;(globalThis as unknown as { __api: unknown }).__api = async () => { throw new Error('Mạng chậm') }
  const page = await mountSfc('features/ban-sao/TrinhDien.vue', {})
  await page.settle()
  assert.match(page.text, /Chưa đọc được số liệu: Mạng chậm/)
  page.unmount()
})

test('today: a tile per application, the four counts, the latest events', async () => {
  ;(globalThis as unknown as { __api: unknown }).__api = async () => banSaoHomNay('lead')
  const page = await mountSfc('features/ban-sao/TrinhDien.vue', {})
  await page.settle()
  for (const s of ['đang xử lý', 'xong hôm nay', 'Gửi mới', 'Yêu cầu bổ sung', 'Vừa xảy ra']) assert.ok(page.text.includes(s), s)
  assert.ok(page.find((p) => p.role === 'log'))
  page.unmount()
})
