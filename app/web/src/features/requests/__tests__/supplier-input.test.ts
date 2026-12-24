// SPDX-License-Identifier: Apache-2.0
// A supplier found by name on the start form: what is kept, what the person is told, and the way out for one who is not in the list.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'

const AN_PHAT = { number: '9900100003', name: 'Công ty CP Thiết bị An Phát' }, DAI_PHAT = { number: '9900100008', name: 'Văn phòng phẩm Đại Phát' }
const field = (id: string, name: string, over = {}) => ({ id, name, type: 'string', writable: true, readable: true, required: false, ...over })
const PURCHASE = [field('title', 'Nội dung', { required: true }), field('mstNcc', 'Nhà cung cấp (mã số thuế)', { supplier: { department: 'Phòng Mua hàng', nameField: 'tenNcc' } }), field('tenNcc', 'Tên nhà cung cấp')]
const PAYMENT = [field('mstNcc', 'Bên nhận tiền (mã số thuế)', { required: true, supplier: { department: 'Phòng Mua hàng' } })]

async function form(fields: object[], values: Record<string, string> = {}, answer: (q: string) => unknown = (q) => [AN_PHAT, DAI_PHAT].filter((s) => q === 'phat' || s.number === q)) {
  const asked: string[] = []
  const state = { values }
  const page = await mountSfc('features/requests/Fields.vue', { fields, modelValue: values, definition: 'mua-sam:1:1',
    'onUpdate:modelValue': (next: Record<string, string>) => { state.values = next; void page.give({ modelValue: next }) },
    callApi: async (path: string) => { const u = new URLSearchParams(path.split('?')[1]); asked.push(`${u.get('processId')} ${u.get('field')} ${u.get('q')}`); return answer(u.get('q')!) } } as Parameters<typeof mountSfc>[1]) as MountedPage
  const wait = async () => { await new Promise((r) => setTimeout(r, 300)); for (let i = 0; i < 4; i++) await page.settle() }
  const type = async (text: string) => { (page.need('f-mstNcc').props.onInput as (e: unknown) => void)({ target: { value: text } }); await wait() }
  const key = async (k: string) => { (page.need('f-mstNcc').props.onKeydown as (e: unknown) => void)({ key: k, preventDefault() {}, stopPropagation() {} }); for (let i = 0; i < 4; i++) await page.settle() }
  const leave = async () => { (page.need('f-mstNcc').props.onBlur as () => void)(); await page.settle() }
  await page.settle()
  return { page, state, asked, type, key, leave, wait }
}

test('typing a name offers suppliers; the arrow keys and Enter choose one, and the form keeps its number', async () => {
  const { page, state, asked, type, key } = await form(PURCHASE, { title: 'Máy tính' })
  assert.ok(!page.el('f-tenNcc'), 'the name of an unlisted one is not asked of everybody')
  await type('phat')
  assert.deepEqual(asked, ['mua-sam:1:1 mstNcc phat'])
  assert.match(page.text, /Công ty CP Thiết bị An Phát[\s\S]*Mã số thuế 9900100003[\s\S]*Đại Phát/)
  assert.equal(page.need('f-mstNcc').props['aria-expanded'], true)
  await key('ArrowDown')
  await key('Enter')
  assert.equal(state.values.mstNcc, '9900100008')
  assert.equal(page.need('f-mstNcc').props.value, 'Văn phòng phẩm Đại Phát')
  assert.match(page.text, /Mã số thuế 9900100008/)
  assert.doesNotMatch(page.text, /An Phát/)
  page.unmount()
})

test('a number names its supplier; one that is not in the list stays, and the person is told', async () => {
  const { page, state, type, leave } = await form(PURCHASE)
  await type('9900100003')
  assert.equal(state.values.mstNcc, '9900100003')
  assert.match(page.text, /An Phát/)
  await leave()
  assert.equal(page.need('f-mstNcc').props.value, AN_PHAT.name)
  await type('0310 999 777')
  assert.equal(state.values.mstNcc, '0310999777')
  assert.match(page.text, /Không có nhà cung cấp nào mang mã số này/)
  page.unmount()
})

test('a name nobody chose is no answer, and says so where it stands', async () => {
  const { page, state, type, leave } = await form(PURCHASE, { title: 'x' })
  await type('phat')
  await leave()
  assert.equal(state.values.mstNcc ?? '', '')
  assert.match(page.text, /Chưa chọn nhà cung cấp\. Chọn một tên trong danh sách, hoặc bấm “Chưa chọn, hoặc không thấy trong danh sách”\./)
  page.unmount()
})

test('not in the list: the name is asked instead, filled with what was typed, and the way back is there', async () => {
  const { page, state, type } = await form(PURCHASE, { title: 'x' })
  await type('Cửa hàng Minh')
  assert.match(page.text, /Không có tên nào khớp/)
  await page.press('Chưa chọn, hoặc không thấy trong danh sách')
  await page.settle()
  assert.deepEqual([state.values.mstNcc, state.values.tenNcc], ['', 'Cửa hàng Minh'])
  assert.match(page.text, /Chưa chọn nhà cung cấp nào trong danh sách của Phòng Mua hàng\./)
  assert.ok(page.el('f-tenNcc'))
  await page.press('Tìm lại trong danh sách')
  await page.settle()
  assert.equal(state.values.tenNcc, '')
  assert.ok(!page.el('f-tenNcc'))
  page.unmount()
})

test('a kept form opens as it was left: with the name of its number, or with the name of the one not listed', async () => {
  const known = await form(PURCHASE, { mstNcc: '9900100003' })
  await known.wait()
  assert.equal(known.page.need('f-mstNcc').props.value, AN_PHAT.name)
  known.page.unmount()
  const unlisted = await form(PURCHASE, { tenNcc: 'Cửa hàng Minh' })
  assert.match(unlisted.page.text, /Chưa chọn nhà cung cấp nào trong danh sách/)
  assert.ok(unlisted.page.el('f-tenNcc'))
  unlisted.page.unmount()
})

test('a payment asks for the number, says why and whom to ask, and offers no way around it', async () => {
  const { page } = await form(PAYMENT)
  assert.match(page.text, /Bắt buộc có mã số thuế để tiền về đúng nơi nhận[\s\S]*hỏi Phòng Mua hàng/)
  assert.doesNotMatch(page.text, /Chưa chọn, hoặc/)
  page.unmount()
})

test('a list that does not load leaves the number to type, and can be asked again', async () => {
  let down = true
  const { page, state, type } = await form(PURCHASE, {}, () => { if (down) throw new Error('mất kết nối'); return [AN_PHAT] })
  await type('phat')
  assert.match(page.text, /Chưa tải được danh sách/)
  down = false
  await page.press('Thử lại')
  await page.settle()
  assert.match(page.text, /An Phát/)
  down = true
  await type('9900100009')
  assert.equal(state.values.mstNcc, '9900100009')
  page.unmount()
})
