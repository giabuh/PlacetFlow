// SPDX-License-Identifier: Apache-2.0
// What a person may send: one card, one way in.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'

const row = (key: string, name: string, over: object = {}) => ({ id: `${key}:1:a`, key, name, fields: [], description: '', department: '', starters: ['kiosk'], steps: [], document: null, congKhai: null, ...over })
const mount = (processes: object[], over: object = {}) => mountSfc('features/requests/Catalog.vue', { processes, loaded: true, ...over } as Parameters<typeof mountSfc>[1])

test('a public service is entered through its number page, never through the request form', async () => {
  const page = await mount([row('ho-tich', 'Hộ tịch', { congKhai: 'ho-tich' }), row('nghi-phep', 'Nghỉ phép')])
  assert.equal(page.need('create-ho-tich').props.href, '#/lay-so/ho-tich')
  assert.match(page.text, /Cấp số thứ tự/)
  assert.equal(page.need('create-nghi-phep').props.href, '#/quy-trinh/nghi-phep')
})

test('a card says who will look at it and what comes out; an office nobody named is not called "Khác"', async () => {
  const page = await mount([row('giay', 'Giấy xác nhận', { document: 'Giấy xác nhận', department: 'Phòng Công tác sinh viên', steps: [{ id: 'a', name: 'Duyệt đơn', state: 'next', who: 'Phòng CTSV', review: true }, { id: 'b', name: 'Ban Giám đốc duyệt', state: 'maybe', who: 'Ban Giám đốc', review: true }, { id: 'issue', name: 'Cấp giấy', state: 'next' }] }), row('la', 'Việc lạ')])
  assert.match(page.text, /Phòng CTSV duyệt, rồi có thể Ban Giám đốc duyệt · nhận Giấy xác nhận/)
  assert.doesNotMatch(page.text, /Khác|Cấp giấy/)
  assert.doesNotMatch(page.text, /Công tác sinh viên/, 'the office is not said a second time')
  assert.match((await mount([row('tu-dong', 'Tra điểm', { department: 'Phòng Đào tạo' })])).text, /Phòng Đào tạo/)
})

test('among thirty, words without accents find the one, also by what it is about; nothing found says so', async () => {
  const page = await mount(Array.from({ length: 30 }, (_, i) => row('p' + i, 'Loại ' + i, i === 7 ? { description: 'Xin nghỉ phép năm' } : {})))
  const type = async (text: string) => { (page.need('catalog-search').props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle() }
  await type('nghi phep')
  assert.ok(page.el('create-p7') && !page.el('create-p8'))
  assert.match(page.text, /1 kết quả/)
  await type('zzz')
  assert.match(page.text, /Không tìm thấy/)
  assert.equal((await mount([row('a', 'A')])).el('catalog-search'), null, 'one card needs no search')
})

test('nothing to send says why', async () => {
  assert.match((await mount([])).text, /Hiện chưa có đề nghị nào bạn gửi được/)
  assert.doesNotMatch((await mount([], { studioCount: 1 })).text, /Hiện chưa có/)
})

test('the last line says whom to ask when the kind somebody needs is missing', async () => {
  assert.match((await mount([row('a', 'A')], { contact: 'trưởng phòng ban của bạn' })).text, /Không thấy loại bạn cần\? Hãy hỏi trưởng phòng ban của bạn\./)
  assert.equal((await mount([row('a', 'A')])).el('catalog-missing'), null, 'the administrator opens it')
  assert.equal((await mount([], { contact: 'x' })).el('catalog-missing'), null, 'nothing to send says so already')
})
