// SPDX-License-Identifier: Apache-2.0
// The showcase as a string (server-rendered, so no stream is opened) and its wiring.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { renderSfc } from '../../../../dev/render-sfc.mjs'
import { parseRoute } from '../../../core/router.js'

test('the page: bar, status chip, counters, polite log, no app shell, token classes only', async () => {
  const html = await renderSfc('features/ban-sao/TrinhDien.vue')
  for (const s of ['Bản sao số · trực tiếp', 'Đang kết nối…', 'Toàn màn hình', 'href="#/ban-sao"', 'Gửi mới', 'Duyệt', 'Từ chối', 'Yêu cầu bổ sung', 'role="log"', 'aria-live="polite"', 'bg-paper-soft']) assert.ok(html.includes(s), s)
  assert.ok(!/class="[^"]*\b(?:bg|text|fill|stroke|border)-\[/.test(html))
})

test('the route and the shell-less branch', () => {
  assert.equal(parseRoute('#/trinh-dien').name, 'trinhDien')
  const app = readFileSync(new URL('../../../App.vue', import.meta.url), 'utf8')
  assert.ok(app.indexOf("route.name === 'trinhDien' && allowed") < app.indexOf('<AppShell'))
  assert.ok(app.includes("['theoNgay', 'banSao', 'trinhDien', 'quyChe', 'vangMat', 'thayDoi'].includes"))
})

test('the page aborts its stream on unmount', () => {
  const src = readFileSync(new URL('../TrinhDien.vue', import.meta.url), 'utf8')
  assert.ok(src.includes('abort.abort()'))
})
