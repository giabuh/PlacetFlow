// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, GUIDE_URL } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const one = (over = {}, props = {}) => renderSfc('screens/designer/Step1Info.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors: [], creating: true, keyStatus: 'new', userRoles: ['hanh-chinh'], ...props })
const two = (fields, errors = []) => renderSfc('screens/designer/Step2Items.vue', { spec: { ...emptySpec(), fields }, catalog: CATALOG, errors })

test('step 1 asks who may send, with "Mọi người" as an explicit choice', async () => {
  const html = await one()
  for (const label of ['Tên quy trình', 'Mô tả', 'Phòng ban', 'Ai được gửi', 'Mọi người', 'Chỉ các nhóm sau', 'Nhóm quản lý']) assert.ok(html.includes(label), label)
  assert.doesNotMatch(tagWith(html, 'value="all"'), /checked/)
  assert.match(tagWith(await one({ openToAll: true }), 'value="all"'), /checked/)
})

test('the administrator role is never offered; with no eligible role the step says what to do and links the guide', async () => {
  assert.doesNotMatch(await one(), /Quản trị/)
  const html = await one({}, { userRoles: ['quan-tri-quy-trinh', 'nhan-vien'] })
  assert.match(html, /Tài khoản của bạn cần thêm một vai trò của đơn vị/)
  assert.ok(html.includes(GUIDE_URL))
  assert.doesNotMatch(await one(), /cần thêm một vai trò/)
})

test('an error on the name is tied to its control', async () => {
  const html = await one({}, { errors: [{ step: 1, field: 'name', message: 'Tên này trùng một quy trình đã có' }] })
  assert.match(html, /<input[^>]*aria-describedby="d-name-error"/)
  assert.match(html, /Tên này trùng/)
})

test('step 2: one card per item, the four kinds, "Mục" as the word, and what an empty step says', async () => {
  assert.match(await two([]), /Chưa có mục nào/)
  const html = await two([{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'muc2', name: 'Loại', type: 'enum', required: true, values: [{ id: 'c1', name: 'Thiết bị' }] }])
  for (const label of ['Tên mục', 'Kiểu', 'Chữ', 'Số', 'Lựa chọn', 'Tệp', 'Bắt buộc', 'Thêm mục', 'Các lựa chọn', 'Thêm lựa chọn', 'Thiết bị']) assert.ok(html.includes(label), label)
  assert.doesNotMatch(html, /trường/i)
})

test('the title card shows the 200-character limit and locks what the schema locks', async () => {
  const html = await two([{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'muc2', name: 'Khác', type: 'string', required: false }])
  assert.match(html, /tối đa 200 ký tự/)
  assert.match(tagWith(html, 'id="d-item-0-type"'), /\sdisabled[\s=>]/)
  assert.match(tagWith(html, 'id="d-item-0-required"'), /\sdisabled[\s=>]/)
  assert.doesNotMatch(tagWith(html, 'id="d-item-1-type"'), /\sdisabled[\s=>]/)
})

test('a second file item is not offered, and the order buttons stop at the ends', async () => {
  const html = await two([{ id: 'attachment', name: 'Tệp', type: 'file', required: false }, { id: 'title', name: 'Nội dung', type: 'string', required: true }])
  assert.match(html, /<option[^>]*(value="file"[^>]*disabled|disabled[^>]*value="file")/)
  assert.match(tagWith(html, 'id="d-item-0-up"'), /\sdisabled[\s=>]/)
  assert.match(tagWith(html, 'id="d-item-1-down"'), /\sdisabled[\s=>]/)
})

test('a choice error shows at the choice, and an error no control placed shows at the card foot', async () => {
  const fields = [{ id: 'title', name: 'Nội dung', type: 'string', required: true }, { id: 'muc2', name: 'Loại', type: 'enum', required: true, values: [{ id: 'c1', name: '' }] }]
  const html = await two(fields, [
    { step: 2, field: 'fields.1.values.0.name', message: 'Lựa chọn này chưa có tên' },
    { step: 2, field: 'fields.1.id', message: 'Mục này có mã lạ' },
  ])
  assert.match(tagWith(html, 'id="d-item-1-choice-0"'), /aria-describedby="d-item-1-choice-0-error"/)
  assert.match(html, /id="d-item-1-choice-0-error"[^>]*>Lựa chọn này chưa có tên/)
  assert.match(html, /role="alert"[^>]*>[^<]*Mục này có mã lạ/)
  assert.equal(html.split('Lựa chọn này chưa có tên').length, 2, 'the choice error is shown once')
})

test('the role lists of step 1 flow in two columns from md', async () => {
  const html = await one({ starterGroups: ['hanh-chinh'] })
  assert.equal((html.match(/class="[^"]*grid gap-2 md:grid-cols-2"/g) ?? []).length, 2)
})
