// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mts'
import { NAVIGATE, REFRESH, RUN } from '../../../core/run.ts'
import { amountWords, grouped, isMoney, readAmount, typedAmount, wireValues } from '../amount.ts'

const amount = { id: 'soTien', name: 'Số tiền', type: 'long', required: true, readable: true, writable: true }

test('an amount is read as people write it, and what could mean something else is not', () => {
  for (const [text, n] of [['12.500.000', 12_500_000], ['12.500.000 đ', 12_500_000], ['12.500.000đ', 12_500_000], [' 12 500 000 VNĐ ', 12_500_000], ['12500000', 12_500_000], ['0', 0], ['-5', -5]] as const) assert.equal(readAmount(text), n, text)
  for (const text of ['', '1,5', '12.50', '1,200,000', 'mười triệu', 'đ', '1e5', '99999999999999999999']) assert.equal(readAmount(text), null, text)
})

test('an amount is money when its name says so', () => {
  for (const name of ['Số tiền', 'Số tiền (đồng)', 'Đơn giá', 'Giá trị (VNĐ)', 'Học phí', 'Tiền tạm ứng']) assert.ok(isMoney({ type: 'long', name }), name)
  for (const name of ['Số buổi mỗi tuần', 'Năm sinh', 'Số hợp đồng', 'Số đồng nghiệp', 'Số tiền lệ', 'Số vé miễn phí']) assert.ok(!isMoney({ type: 'long', name }), name)
  assert.ok(!isMoney({ type: 'string', name: 'Số tiền' }))
})

test('thousands stand apart while an amount is typed; a text put in at once is never guessed', () => {
  let box = ''
  for (const key of '12500000') box = typedAmount(box, box + key)
  assert.equal(box, '12.500.000')
  assert.equal(typedAmount(box, box + '.'), box, 'a dot typed by hand')
  assert.equal(typedAmount(box, '12.500.00'), '1.250.000', 'the last digit taken away')
  assert.equal(typedAmount(box, '12..000'), '12.000', 'the middle cut out')
  assert.equal(typedAmount('', '1200.50'), '1200.50')
  assert.equal(typedAmount('', '1200000'), '1.200.000')
  assert.equal(typedAmount('', '12.500.000 đ'), '12.500.000 đ')
  assert.equal(typedAmount('0', '05'), '5')
  assert.equal(grouped('1500000'), '1.500.000')
  assert.equal(grouped('nhiều'), 'nhiều')
})

test('an amount is repeated in words', () => {
  for (const [n, words] of [[12_500_000, '12 triệu 500 nghìn đồng'], [1_200_000_000, '1 tỷ 200 triệu đồng'], [1_234_567, '1 triệu 234 nghìn 567 đồng'], [1_500e9, '1.500 tỷ đồng'], [500, '500 đồng'], [0, '0 đồng']] as const) assert.equal(amountWords(n), words)
})

test('only the fields of the form are sent, and nothing but numbers is rewritten', () => {
  assert.deepEqual(wireValues([amount, { id: 'ma', type: 'string' }, { id: 'thieu', type: 'string' }], { soTien: '', ma: '1.200', la: 'x' }), { soTien: '', ma: '1.200' })
})

test('the check of the form and what it sends agree', async () => {
  const sent: Record<string, unknown>[] = []
  const process = { id: 'tien:1', key: 'tien', name: 'Tờ trình', fields: [amount], steps: [], starters: [], description: '', department: '', document: null, congKhai: null }
  const page = await mountSfc('features/requests/NewRequest.vue', { processKey: 'tien', processes: [process], loaded: true, busy: '',
    callApi: async (path: string, o?: { body?: { values: Record<string, unknown> } }) => { if (path === '/requests') sent.push({ ...o!.body!.values }); return {} },
    provide: { [NAVIGATE]: () => {}, [REFRESH]: async () => {}, [RUN]: async (_: string, fn: () => unknown) => { await fn() } } })
  await page.settle()
  const type = async (text: string) => { const el = page.need('f-soTien'); el.value = text; (el.props['onUpdate:modelValue'] as (v: string) => void)(text); await page.settle(); await page.press('Gửi đề nghị'); await page.settle() }
  await type('12,5 triệu')
  assert.match(page.text, /Nhập số nguyên, ví dụ 12\.500\.000\./)
  assert.equal(sent.length, 0)
  await type('-5')
  assert.match(page.text, /không được âm/)
  assert.equal(sent.length, 0)
  await type('12.500.000 đ')
  assert.deepEqual(sent, [{ soTien: '12500000' }])
  page.unmount()
})
