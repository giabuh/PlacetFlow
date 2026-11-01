// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, GUIDE_URL } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const three = (over = {}, errors = []) => renderSfc('screens/designer/Step3Sources.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors })
const six = (over = {}, errors = []) => renderSfc('screens/designer/Step6AiDocument.vue', { spec: { ...emptySpec(), ...over }, catalog: CATALOG, errors })
const LOOKUP = { name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }

test('step 3 always says a process can be made without sources, and links the guide', async () => {
  const html = await three()
  assert.match(html, /không cần nguồn dữ liệu/)
  assert.ok(html.includes(GUIDE_URL))
  for (const name of ['Hồ sơ nhân viên', 'Định mức']) assert.ok(html.includes(name), name)
})

test('a chosen source shows every column reviewers will see, in registered order, and asks about not found', async () => {
  const html = await three({ lookups: [LOOKUP] })
  assert.match(html, /Người duyệt sẽ thấy: Mã, Họ tên, Nhóm duyệt/)
  for (const label of ['Tra theo', 'Người gửi', 'Không tìm thấy thì', 'Báo lý do', 'Bỏ qua']) assert.ok(html.includes(label), label)
})

test('a personal source offers no form item', async () => {
  const fields = [{ id: 'title', name: 'Nội dung cần xử lý', type: 'string', required: true }]
  assert.doesNotMatch((await three({ fields, lookups: [LOOKUP] })).split('Tra theo')[1], /Nội dung cần xử lý/)
  assert.match((await three({ fields, lookups: [{ ...LOOKUP, view: 'dinh_muc', column: 'don_vi' }] })).split('Tra theo')[1], /Nội dung cần xử lý/)
})

test('"Không tìm thấy thì" waits for the generated name, and "Báo lý do" shows the reason', async () => {
  const noName = await three({ lookups: [{ view: 'ho_so', column: 'ma', from: 'initiator' }] })
  assert.match(tagWith(noName, 'value="reason"'), /disabled/)
  assert.match(noName, /Đang chuẩn bị/)
  const html = await three({ lookups: [LOOKUP], rules: [{ when: [{ var: 'hs_found', op: '==', value: false }], reason: 'Không có thông tin' }] })
  assert.match(html, /<input[^>]*value="Không có thông tin"/)
  assert.doesNotMatch(tagWith(html, 'value="reason"'), /disabled/)
})

test('a source card shows the errors no control of its own carries, so a count is never without a message', async () => {
  const html = await three({ lookups: [LOOKUP] }, [{ step: 3, field: 'lookups.0.column', message: 'Cột không có trong nguồn' }, { step: 3, field: 'lookups.0.missingOk', message: 'Chọn cách xử lý' }])
  assert.match(html, /role="alert"[^>]*>[^]*Cột không có trong nguồn/)
  assert.match(html, /Chọn cách xử lý/)
})

test('step 6: AI is off by default with only the switch; on shows every control and the hint to measure first', async () => {
  const off = await six()
  assert.match(off, /Dùng AI để sàng lọc/)
  assert.doesNotMatch(off, /Tiêu chí/)
  const html = await six({ fields: [{ id: 'title', name: 'Nội dung', type: 'string', required: true }], lookups: [LOOKUP], ai: { criteria: ['Thiếu nội dung'], fields: ['title'], context: [] } })
  for (const label of ['Tiêu chí cần lưu ý', 'Những điều bình thường', 'AI được đọc các mục', 'AI được đọc dữ liệu từ', 'Đọc cả tệp đính kèm', 'nên đo thử']) assert.ok(html.includes(label), label)
  assert.match(tagWith(html, 'value="attachment"'), /disabled/)
})

test('step 6: a template no longer available stays listed, so showing the step does not change it', async () => {
  const html = await six({ document: { template: 'mau-cu' } })
  assert.match(html, /Mẫu văn bản/)
  assert.match(html, /Phiếu phê duyệt/)
  assert.match(html, /<option[^>]*value="mau-cu"[^>]*>[^<]*không còn dùng được/)
  assert.match(await six({ document: { template: '' } }, [{ step: 6, field: 'document.template', message: 'Chọn mẫu' }]), /aria-describedby="d-template-error"/)
})

test('step 6: the step name is optional and shown as written', async () => {
  const html = await six({ document: { template: 'phieu-phe-duyet', stepName: 'Cấp giấy' } })
  assert.match(html, /<input[^>]*value="Cấp giấy"/)
  assert.match(html, /Tên bước cấp/)
})
