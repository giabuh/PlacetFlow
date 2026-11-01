// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc } from '../../../dev/render-sfc.mjs'
import { emptySpec } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const FIELDS = [{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'tien', name: 'Số tiền', type: 'long', required: true }]
const render = (rules, errors = []) => renderSfc('screens/designer/Step4Rules.vue', { spec: { ...emptySpec(), fields: FIELDS, rules }, catalog: CATALOG, errors })

test('no rules is allowed, and the step says so', async () => {
  const html = await render([])
  assert.match(html, /Chưa có luật nào/)
  assert.match(html, /Thêm luật/)
  assert.doesNotMatch(html, /role="alert"/)
})

test('a rule reads "Nếu … thì báo …", conditions joined by "và"', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }, { var: 'title', op: '==', value: 'x' }], reason: 'Vượt mức' }])
  assert.match(html, /Nếu/)
  assert.match(html, /thì báo/)
  assert.match(html, />\s*và\s*</)
  assert.match(html, /<input[^>]*value="Vượt mức"/)
})

test('wide screens get a read-only table of the rules in words, with no id', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }], reason: 'Vượt mức' }])
  assert.match(html, /<table[^>]*class="[^"]*hidden[^"]*lg:table/)
  assert.match(html, /<td[^>]*>Số tiền lớn hơn 5<\/td>/)
  assert.doesNotMatch(html.split('<table')[1], /tien/)
})

test('a reason error is tied to its control', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }], reason: '' }], [{ step: 4, field: 'rules.0.reason', message: 'Hãy nêu lý do' }])
  assert.match(html, /<input[^>]*aria-describedby="d-rule-0-reason-error"/)
})

test('an error the card has no control for shows at its foot, so a count never has nothing to read', async () => {
  const html = await render([{ when: [{ var: 'tien', op: '>', value: 5 }], reason: 'x' }], [{ step: 4, field: 'rules.0', message: 'Luật này thiếu điều kiện' }])
  assert.match(html, /role="alert"[^>]*>Luật này thiếu điều kiện</)
})

test('an item without an id yet gets the note that new items come after the check', async () => {
  const html = await renderSfc('screens/designer/Step4Rules.vue', { spec: { ...emptySpec(), fields: [...FIELDS, { name: 'Mới', type: 'string', required: true }], rules: [] }, catalog: CATALOG })
  assert.match(html, /Các mục mới sẽ có ở đây sau khi hệ thống kiểm tra xong/)
  assert.doesNotMatch(await render([]), /Các mục mới sẽ có/)
})
