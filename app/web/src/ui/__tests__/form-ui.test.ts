// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { h } from 'vue'
import { renderSfc } from '../../../dev/render-sfc.mts'

const STEPS = [{ id: 'a', name: 'Thông tin chung', errors: 0 }, { id: 'b', name: 'Mục cần điền', errors: 2 }]

test('UiFormSteps: every step is a button, the current one is marked, an error count is text', async () => {
  const html = await renderSfc('ui/UiFormSteps.vue', { steps: STEPS, current: 'b' })
  assert.equal(html.match(/<button/g)!.length, 2)
  assert.equal(html.match(/aria-current="step"/g)!.length, 1)
  assert.match(html, /aria-current="step"[^>]*>[\s\S]*Mục cần điền/)
  assert.match(html, /2 lỗi/)
  assert.doesNotMatch(html, /0 lỗi/)
  assert.match(html, /<ol[^>]*class="relative [^"]*overflow-x-auto/, 'the strip is a containing block, so its sr-only spans are clipped')
})

test('a step without errors shows a tick only once the form has been checked', async () => {
  const steps = [{ id: '1', name: 'A', errors: 0 }, { id: '2', name: 'B', errors: 2 }]
  assert.doesNotMatch(await renderSfc('ui/UiFormSteps.vue', { steps, current: '1' }), /data-icon="check"/)
  const html = await renderSfc('ui/UiFormSteps.vue', { steps, current: '1', checked: true })
  assert.equal(html.match(/data-icon="check"/g)!.length, 1)
  assert.match(html, /sr-only[^>]*>không có lỗi</)
  assert.match(html, /2 lỗi/)
  assert.match(html, /rounded-pill[^>]*>1</)
  assert.match(html, /rounded-pill[^>]*>2</)
})

test('UiField: an error is tied to the control; with no error nothing is added', async () => {
  const control = { default: ({ attrs }: { attrs: Record<string, string> }) => h('input', { id: 'x', ...attrs }) }
  const bad = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên', error: 'Thiếu tên' }, control)
  assert.match(bad, /<input[^>]*aria-invalid="true"/)
  assert.match(bad, /<input[^>]*aria-describedby="x-error"/)
  assert.match(bad, /id="x-error"[^>]*>Thiếu tên/)
  const good = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên' }, control)
  assert.doesNotMatch(good, /aria-invalid|x-error/)
})

test('UiField: a control in a plain slot still renders', async () => {
  const html = await renderSfc('ui/UiField.vue', { id: 'x', label: 'Tên', hint: 'Gợi ý' }, { default: () => h('input', { id: 'x' }) })
  assert.match(html, /<input id="x"/)
  assert.match(html, /Gợi ý/)
})
